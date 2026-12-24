/* The watercolour brush: every shape is a wash of colour, then a line of ink.
   Also provides sprite caching, textured fills, limbs, ribbons, blinking, faces, and painted extras. */

import { TAU, hash, lerp, mix, noise, random } from '../math.js';
import { state } from '../state.js';

export const SEPIA = '#54331f';
export const FINE = 0.68;

let inkSeed = 1;
let svgProbe = null;
let grainCanvas = null;

export const sprites = [];
const tints = new Map();

export function getInkSeed() {
  return inkSeed;
}

export function setInkSeed(seed) {
  inkSeed = seed;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function getProbe() {
  if (!svgProbe) {
    svgProbe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  }
  return svgProbe;
}

export function trace(d, step) {
  const probe = getProbe();
  return d.split(/(?=M)/).map(segment => {
    probe.setAttribute('d', segment);
    const length = probe.getTotalLength();
    const count = Math.max(2, Math.ceil(length / step));
    const points = [];
    for (let i = 0; i <= count; i++) {
      const q = probe.getPointAtLength((length * i) / count);
      points.push([q.x, q.y]);
    }
    return { p: points, closed: /z/i.test(segment) };
  });
}

export function line(ctx, points, closed = false) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (closed) ctx.closePath();
}

export function shake(points, amp, freq, seed) {
  return points.map(([x, y]) => [
    x + (noise(x * freq, y * freq, seed) - 0.5) * 2 * amp,
    y + (noise(x * freq + 40, y * freq + 9, seed) - 0.5) * 2 * amp,
  ]);
}

export function getGrain() {
  if (!grainCanvas) {
    const n = 160;
    const c = canvas(n, n);
    const g = c.getContext('2d');
    const img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 0.5 * hash(x, y, 3) + 0.5 * noise(x / 3.2, y / 3.2, 5);
        const idx = (y * n + x) * 4;
        const k = 255 - Math.max(0, v - 0.4) * 62;
        img.data[idx] = k;
        img.data[idx + 1] = k - 3;
        img.data[idx + 2] = k - 8;
        img.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    grainCanvas = c;
  }
  return grainCanvas;
}

export function wash(ctx, points, col, { seed = 1, tone = 1, unit = 1, blots = 5, grain = 1 } = {}) {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const w = x1 - x0;
  const h = y1 - y0;
  const r = random(seed * 97 + Math.round(w * 7 + h * 13) + 1);
  const m = Math.max(w, h);
  const s = Math.min(w, h);

  ctx.save();
  line(ctx, points, true);
  ctx.clip();
  ctx.fillStyle = col;
  ctx.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);

  let grad = ctx.createLinearGradient(x0, y0, x0 + w * 0.45, y1);
  grad.addColorStop(0, `rgba(255,247,220,${0.34 * tone})`);
  grad.addColorStop(0.5, 'rgba(255,240,205,0)');
  grad.addColorStop(1, `rgba(82,34,22,${0.24 * tone})`);
  ctx.fillStyle = grad;
  ctx.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);

  for (let i = 0; i < blots; i++) {
    const x = x0 + r() * w;
    const y = y0 + r() * h;
    const q = m * (0.16 + r() * 0.32);
    const light = r() < 0.55;
    grad = ctx.createRadialGradient(x, y, q * 0.1, x, y, q);
    const rgbStr = light ? '255,246,222' : '88,34,30';
    const alpha = (light ? 0.3 : 0.15) * tone;
    grad.addColorStop(0, `rgba(${rgbStr},${alpha})`);
    grad.addColorStop(0.72, `rgba(${rgbStr},${alpha * 0.7})`);
    grad.addColorStop(1, `rgba(${rgbStr},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x - q, y - q, q * 2, q * 2);
  }

  ctx.globalCompositeOperation = 'multiply';
  const pattern = ctx.createPattern(getGrain(), 'repeat');
  pattern.setTransform(new DOMMatrix().scale(0.5 * Math.min(unit, 1.3)));
  ctx.fillStyle = pattern;
  ctx.globalAlpha = grain;
  ctx.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);

  // Pigment gathers where the wash ends.
  ctx.strokeStyle = mix(col, '#5a2418', 0.35);
  ctx.lineJoin = 'round';
  for (const [k, a] of [[0.34, 0.1], [0.17, 0.13], [0.07, 0.2]]) {
    ctx.globalAlpha = a * tone;
    ctx.lineWidth = Math.min(s * k, 16 * unit);
    line(ctx, points, true);
    ctx.stroke();
  }
  ctx.restore();
}

export function ink(ctx, points, { w = 1.7, col = SEPIA, closed = false, unit = 1 } = {}) {
  ctx.strokeStyle = col;
  ctx.lineCap = 'round';
  const n = points.length;
  const q = closed ? [...points, points[0]] : points;
  for (let i = 1; i < q.length; i++) {
    const [x, y] = q[i - 1];
    const v = noise((x * 0.06) / unit + inkSeed * 7, (y * 0.06) / unit, 11);
    const end = closed ? 1 : Math.min(1, 0.35 + Math.min(i, n - i) / 4);
    ctx.lineWidth = w * FINE * (0.5 + v * 0.95) * end;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(...q[i]);
    ctx.stroke();
  }
}

// One painted shape. `col` may be null for a line only.
export function sh(ctx, d, col, { w = 1.7, seed = 1, unit = 1, tone = 1, line: lc = SEPIA, blots = 5, grain = 1 } = {}) {
  for (const { p, closed } of typeof d === 'string' ? trace(d, 2.2 * unit) : d) {
    if (col) {
      wash(
        ctx,
        shake(p, 0.8 * unit, 0.09 / unit, seed).map(([x, y]) => [x + 0.35 * unit, y + 0.3 * unit]),
        col,
        { seed, tone, unit, blots, grain },
      );
    }
    if (w) {
      ink(ctx, shake(p, 0.55 * unit, 0.13 / unit, seed + inkSeed * 31), { w, closed, unit, col: lc });
    }
  }
}

export const ln = (ctx, d, w = 1.2, col = SEPIA, unit = 1) => sh(ctx, d, null, { w, line: col, unit });

export const el = (x, y, rx, ry) => `M${x - rx},${y}a${rx},${ry} 0 1 1 ${rx * 2},0a${rx},${ry} 0 1 1 ${-rx * 2},0Z`;

export const box = (x, y, w, h) => `M${x},${y}L${x + w},${y}L${x + w},${y + h}L${x},${y + h}Z`;

export const STAR = (x, y, r) =>
  `M${x},${y - r}L${x + r * 0.28},${y - r * 0.28}L${x + r},${y}`
  + `L${x + r * 0.28},${y + r * 0.28}L${x},${y + r}L${x - r * 0.28},${y + r * 0.28}`
  + `L${x - r},${y}L${x - r * 0.28},${y - r * 0.28}Z`;

export const star = (ctx, x, y, r, col = '#f3c355') => sh(ctx, STAR(x, y, r), col, { w: 0, tone: 0.4 });

export function tomePaint(ctx, x, y, w, h, col, gold = '#e0b052') {
  sh(ctx, `M${x + 6},${y}L${x + w},${y}L${x + w},${y + h}L${x + 6},${y + h}Q${x - 4},${y + h / 2} ${x + 6},${y}Z`, col);
  sh(
    ctx,
    `M${x + 15},${y + 3}L${x + w - 2},${y + 3}L${x + w - 3.4},${y + h - 3}L${x + 15},${y + h - 3}`
      + `Q${x + 11},${y + h / 2} ${x + 15},${y + 3}Z`,
    '#f9e9c3',
    { w: 1.1, tone: 0.7 },
  );
  for (let k = y + 5.6; k < y + h - 4; k += 2.8) {
    ln(ctx, `M${x + 17},${k}L${x + w - 5},${k + 0.5}`, 0.6, '#c7a470');
  }
  ln(
    ctx,
    `M${x + 5},${y + 2.6}Q${x - 1},${y + h / 2} ${x + 5},${y + h - 2.6}`
      + `M${x + 9.5},${y + 2.6}Q${x + 3.5},${y + h / 2} ${x + 9.5},${y + h - 2.6}`,
    1.2,
    gold,
  );
}

// Sprites: painted once, inked three times, so the lines breathe.
export function warm(cv, ctx) {
  const keep = canvas(cv.width, cv.height);
  keep.getContext('2d').drawImage(cv, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(255,220,140,.62)';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(keep, 0, 0);
}

export function sprite(w, h, ox, oy, paint, k = 3, inks = 3) {
  let cells = null;
  const make = () => {
    cells = [];
    for (let i = 0; i < inks; i++) {
      const cv = canvas(w * k, h * k);
      const ctx = cv.getContext('2d');
      ctx.scale(k, k);
      ctx.translate(ox, oy);
      inkSeed = i + 1;
      paint(ctx);
      warm(cv, ctx);
      cells.push(cv);
    }
    inkSeed = 1;
  };
  const drawSprite = ctx => {
    if (!cells) make();
    ctx.drawImage(cells[state.boil % inks], -ox, -oy, w, h);
  };
  drawSprite.ready = () => {
    if (cells) return false;
    make();
    return true;
  };
  sprites.push(drawSprite);
  return drawSprite;
}

// A painted texture for limbs, scarves and flying books, which are drawn fresh in every frame.
export function tint(col) {
  if (!tints.has(col)) {
    const cv = canvas(128, 128);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, 128, 128);
    const r = random(col.charCodeAt(2) * 31 + 7);
    for (let i = 0; i < 14; i++) {
      const x = r() * 128;
      const y = r() * 128;
      const q = 14 + r() * 26;
      const light = r() < 0.5;
      for (const [a, b] of [[0, 0], [128, 0], [-128, 0], [0, 128], [0, -128]]) {
        const g = ctx.createRadialGradient(x + a, y + b, 0, x + a, y + b, q);
        g.addColorStop(0, light ? 'rgba(255,244,214,.26)' : 'rgba(84,34,24,.17)');
        g.addColorStop(1, 'rgba(255,240,210,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
      }
    }
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 0, 128, 128);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgba(255,220,140,.62)';
    ctx.fillRect(0, 0, 128, 128);
    const pattern = ctx.createPattern(cv, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(0.4));
    tints.set(col, pattern);
  }
  return tints.get(col);
}

export function shape(ctx, col, w = 1.6) {
  ctx.fillStyle = tint(col);
  ctx.fill();
  ctx.strokeStyle = SEPIA;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function limb(ctx, [x0, y0], [x1, y1], col, w = 4.4, bend = 4) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const mx = (x0 + x1) / 2 - (dy / l) * bend;
  const my = (y0 + y1) / 2 + (dx / l) * bend;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.strokeStyle = SEPIA;
  ctx.lineWidth = w + 2.6;
  ctx.stroke();
  ctx.strokeStyle = tint(col);
  ctx.lineWidth = w;
  ctx.stroke();
}

export function ribbon(ctx, x, y, len, w, ang, A, amp, col, sp = 6.5) {
  const N = 9;
  const a = [];
  const b = [];
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const s = u * len;
    const v = Math.sin(A * sp - u * 5.2) * amp * u + Math.sin(A * sp * 0.6 - u * 3) * amp * 0.4 * u;
    const px = x + ca * s - sa * v;
    const py = y + sa * s + ca * v;
    const h = w * (0.5 + 0.18 * u) * (u < 0.12 ? 0.75 + u * 2 : 1);
    a.push([px - sa * -h, py - ca * h]);
    b.push([px + sa * -h, py + ca * h]);
  }
  ctx.beginPath();
  ctx.moveTo(...a[0]);
  for (const p of a.slice(1)) ctx.lineTo(...p);
  const e = a[N];
  const f = b[N];
  ctx.lineTo((e[0] + f[0]) / 2 - ca * w * 0.5, (e[1] + f[1]) / 2 - sa * w * 0.5);
  for (const p of b.reverse()) ctx.lineTo(...p);
  ctx.closePath();
  shape(ctx, col);
}

// Eyes close for a moment every two or three seconds, and sometimes twice.
export function blink(A, s) {
  const P = 2.7;
  const u = A / P + s * 0.37;
  const n = Math.floor(u);
  const x = (u - n) * P;
  const b = 0.3 + hash(n, s, 21) * 1.7;
  const d = Math.min(Math.abs(x - b), hash(n, s, 22) > 0.66 ? Math.abs(x - b - 0.32) : 9);
  return Math.min(1, d / 0.13);
}

export function face(
  ctx,
  x,
  y,
  { gap = 8, r = 2.7, look = [0, 0], shut = 0, mouth = 'smile', ink: inkCol = '#33201a', cheek = '#e2795c', A = 0, s = 0, brow = 0 } = {},
) {
  look = look || [0, 0];
  ctx.fillStyle = cheek;
  ctx.globalAlpha = 0.42;
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + k * (gap + 4), y + 7, 4.2, 2.8, 0, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ctx.fillStyle = inkCol;
  ctx.lineCap = 'round';
  const open = blink(A, s);
  for (const k of [-1, 1]) {
    const ex = x + k * gap + look[0] * 1.6;
    const ey = y + look[1] * 1.4;
    if (shut) {
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(ex - 3.6, y);
      ctx.quadraticCurveTo(ex, y + (shut < 0 ? -4.6 : 4.6), ex + 3.6, y);
      ctx.stroke();
    } else {
      ctx.fillStyle = inkCol;
      ctx.beginPath();
      ctx.ellipse(ex, ey, r, Math.max(0.5, r * 1.45 * open), 0, 0, TAU);
      ctx.fill();
      if (open > 0.5) {
        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.arc(ex + 0.8 + look[0] * 0.5, ey - r * 0.6, r * 0.38, 0, TAU);
        ctx.fill();
      }
    }
    if (brow) {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ex - 3.4, y - r * 1.5 - 4 - brow + k * 0.6);
      ctx.quadraticCurveTo(ex, y - r * 1.5 - 6.4 - brow, ex + 3.4, y - r * 1.5 - 4 - brow - k * 0.6);
      ctx.stroke();
    }
  }
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  const mx = x + look[0] * 1.2;
  const my = y + 6.8 + look[1] * 0.8;
  if (mouth === 'o') {
    ctx.fillStyle = '#8c3a2a';
    ctx.ellipse(mx, my + 1.6, 2.2, 2.8, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else if (mouth === 'big') {
    ctx.fillStyle = '#8c3a2a';
    ctx.moveTo(mx - 4.6, my - 0.6);
    ctx.quadraticCurveTo(mx, my + 8, mx + 4.6, my - 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.moveTo(mx - 3.4, my);
    ctx.quadraticCurveTo(mx, my + (mouth === 'small' ? 1.6 : 3.6), mx + 3.4, my);
    ctx.stroke();
  }
}

export function resetBrushCaches() {
  svgProbe = null;
  grainCanvas = null;
  tints.clear();
  sprites.length = 0;
  inkSeed = 1;
}

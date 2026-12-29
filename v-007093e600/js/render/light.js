/* Light in the room: lamps, glows and shadows on the ground, and the evening that falls while the friends read. */

import { TAU, hash, lerp, prog, soft } from '../math.js';
import { state } from '../state.js';
import { lumaAt } from '../animation/paths.js';
import { launch } from '../animation/timeline.js';
import { canvas } from './brush.js';

// The specks of light that fly from Luma to the shelves.
const FLIES = Array.from({ length: 44 }, (_, i) => ({
  to: i % 20,
  a: hash(i, 1, 4) * TAU,
  d: hash(i, 2, 4),
  s: 0.7 + hash(i, 3, 4) * 0.8,
}));

let shadowCanvas = null;
let shadowCtx = null;

export function ground(c, x, y, w, a = 0.2) {
  c.fillStyle = `rgba(74,34,16,${a})`;
  c.beginPath();
  c.ellipse(x, y + 2, w, w * 0.17, 0, 0, TAU);
  c.fill();
}

export function lamp(x, y, r, a = 1, col = '255,206,120') {
  state.lights.push([x, y, r, a, col]);
}

export function halo(c, x, y, r, a, col = '255,214,130') {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col},${a})`);
  g.addColorStop(0.35, `rgba(${col},${a * 0.42})`);
  g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// Evening falls: darken everything, except near a light. `n`: how dark it is. Drawn on the whole picture.
export function drawEvening(c, n) {
  if (n <= 0.01) return;
  const { cam } = state;
  const { w, h } = state.view;
  if (!shadowCanvas) {
    shadowCanvas = canvas(8, 8);
    shadowCtx = shadowCanvas.getContext('2d');
  }
  const q = 0.125;
  const g = shadowCtx;
  const sw = Math.ceil(w * q);
  const shh = Math.ceil(h * q);
  if (shadowCanvas.width !== sw || shadowCanvas.height !== shh) {
    shadowCanvas.width = sw;
    shadowCanvas.height = shh;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  const m = [[255, 128], [255, 108], [255, 146]].map(([a, b]) => Math.round(lerp(a, b, n)));
  g.fillStyle = `rgb(${m})`;
  g.fillRect(0, 0, sw, shh);
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, r, a, col] of state.lights) {
    const X = (w / 2 + (x - cam.x) * cam.s) * q;
    const Y = (h / 2 + (y - cam.y) * cam.s) * q;
    const R = r * cam.s * q;
    if (X < -R || Y < -R || X > sw + R || Y > shh + R) continue;
    const grad = g.createRadialGradient(X, Y, 0, X, Y, R);
    grad.addColorStop(0, `rgba(${col},${a * n * 0.8})`);
    grad.addColorStop(0.5, `rgba(${col},${a * n * 0.34})`);
    grad.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grad;
    g.fillRect(X - R, Y - R, R * 2, R * 2);
  }
  c.globalCompositeOperation = 'multiply';
  c.drawImage(shadowCanvas, 0, 0, w, h);
}

// Stars in the window, when it is dark.
function drawStars(c, n) {
  for (let i = 0; i < 34; i++) {
    const x = 1040 + hash(i, 1, 9) * 320;
    const y = 215 + hash(i, 2, 9) * 270;
    const a = n * 0.8 * (0.5 + 0.5 * Math.sin(state.A * 1.4 + i * 1.9));
    if (a > 0.02) halo(c, x, y, 4 + hash(i, 3, 9) * 4, a, '255,250,225');
  }
}

// Dust in the sun, as long as it is day.
function drawDust(c, n) {
  if (n >= 0.99) return;
  const { A } = state;
  for (let i = 0; i < 22; i++) {
    const x = 1080 + ((hash(i, 5, 2) * 420 + A * (5 + hash(i, 6, 2) * 7)) % 420);
    const y = 420 + ((hash(i, 7, 2) * 660 + A * 4) % 660);
    halo(c, x, y, 5, (1 - n) * 0.5 * (0.5 + 0.5 * Math.sin(A + i * 2)), '255,246,214');
  }
}

function drawFlies(c, t) {
  if (t <= 1.1) return;
  for (const f of FLIES) {
    const a = 1.12 + f.d * 0.35;
    const b = launch(f.to) - 0.3 + f.d * 0.25;
    const e = prog(t, a, b);
    const o = e < 1 ? 1 : 1 - prog(t, b, b + 0.5);
    if (e <= 0 || o <= 0) continue;
    const s = state.found[f.to];
    const q = soft(Math.pow(e, 0.8));
    const x = lerp(1264, s.x, q) + Math.cos(f.a + t * 2.3 * f.s) * 58 * Math.sin(e * Math.PI);
    const y = lerp(905, s.y, q) + Math.sin(f.a + t * 3 * f.s) * 46 * Math.sin(e * Math.PI) - Math.sin(e * Math.PI) * 70;
    halo(c, x, y, 17 * f.s, 0.95 * o);
  }
}

// Everything that shines, on top of the evening. `n`: how dark it is.
export function drawShine(c, t, n) {
  c.globalCompositeOperation = 'screen';
  drawStars(c, n);
  const lu = lumaAt(t);
  halo(c, lu.x, lu.y - 68, (90 + 60 * n) * (state.K.none && t > state.K.S4 + 0.4 ? 0.7 : 1), 0.3 + 0.28 * n);
  for (const [x, y, r, a] of state.lights) {
    if (r === 260 || r === 130) halo(c, x, y, r * 0.36, a * 0.5 * (0.35 + 0.65 * n));
  }
  drawDust(c, n);
  drawFlies(c, t);
  c.globalCompositeOperation = 'source-over';
}

/* Painted books: flying open books, cover textures, grade stars, and the large open answer book. */

import { clamp, mix } from '../math.js';
import { state } from '../state.js';
import { STAR, box, canvas, ln, setInkSeed, sh, sprite, star } from './brush.js';
import { CAST, STILL } from './cast.js';
import { CELL, MARGIN, getStageGL, pose, wipe } from './stage-gl.js';

export const COVERS = ['#b0492f', '#4f7f86', '#c98f35', '#6f8a58', '#795f9c', '#96522e', '#3f6a7c', '#a83d3a'];
export const FLAPS = 7;
export const BOOKW = 84;
export const bookAtSize = BOOKW / 718;

const openTomes = [];
let tomes = null;
let starArtSprite = null;

export function getTomes() {
  if (!tomes) {
    tomes = COVERS.map(k =>
      sprite(
        72,
        20,
        36,
        17,
        c => {
          sh(c, 'M-31,-13L31,-13Q34,-6.5 31,0L-31,0Q-34,-6.5 -31,-13Z', k, { w: 1.5, tone: 0.3 });
          for (const x of [-25, -21, 21, 25]) ln(c, `M${x},-12L${x},-1`, 1.3, '#f6d98c');
          sh(c, box(-9, -9.6, 18, 6), '#f9e8bd', { w: 0.7, tone: 0.3 });
        },
        3,
        1,
      ),
    );
  }
  return tomes;
}

export function getStarArt() {
  if (!starArtSprite) {
    starArtSprite = sprite(44, 44, 22, 22, c => sh(c, STAR(0, 0, 19), '#f6c64f', { w: 2.2, tone: 0.5 }), 3, 1);
  }
  return starArtSprite;
}

// Twenty open books fly at once, so the positions of their wings are drawn once and kept.
export function bindBooks() {
  const stageGL = getStageGL();
  COVERS.forEach((k, n) => {
    openTomes[n] = Array.from({ length: FLAPS }, (_, f) => {
      wipe();
      pose(CAST.tome, { ...STILL, A: 0, flap: -0.05 + (f / (FLAPS - 1)) * 0.75, tint: n === 0 ? null : k }, 0);
      const cv = canvas(400, 200);
      const m = 718 + MARGIN * 2;
      cv.getContext('2d').drawImage(
        stageGL,
        0,
        0,
        CELL,
        CELL,
        200 - ((358 + MARGIN) * 400) / 760,
        150 - ((118 + MARGIN) * 400) / 760,
        (m * 400) / 760,
        (m * 400) / 760,
      );
      return cv;
    });
  });
}

export function openBook(ctx, k, flap = 0.2, page = 0) {
  const set = openTomes[k];
  if (!set) {
    if (state.artReady) ctx.drawImage(CAST.tome.img, -BOOKW / 2, -118 * bookAtSize, BOOKW, 130 * bookAtSize);
    return;
  }
  const f = clamp(Math.round(((flap + 0.05) / 0.75) * (FLAPS - 1)), 0, FLAPS - 1);
  const z = (760 * bookAtSize) / 400;
  ctx.drawImage(set[f], -200 * z, -150 * z, 400 * z, 200 * z);

  if (page > 0 && page < 1) {
    const a = page * Math.PI;
    const x = Math.cos(a) * 33;
    const y = -9 - Math.sin(a) * 22 - flap * 9;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.quadraticCurveTo(x * 0.35, y * 1.05 - 5, x, y);
    ctx.lineTo(x * 1.04, y + 6);
    ctx.quadraticCurveTo(x * 0.42, y * 0.8 + 2, 0, -1);
    ctx.closePath();
    ctx.fillStyle = '#fff3d8';
    ctx.fill();
    ctx.strokeStyle = '#8a5c3a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

/* The large book that opens with the answer. */
export function paintBig(w, h, dpr) {
  const half = w / 2;
  const pad = 26;
  const make = drawFn => {
    const c = canvas((half + pad * 2) * dpr, (h + pad * 2) * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.translate(pad, pad);
    setInkSeed(1);
    drawFn(g);
    return c;
  };

  const side = (dir, leafOnly) => g => {
    if (dir < 0) {
      g.translate(half, 0);
      g.scale(-1, 1);
    }
    if (!leafOnly) sh(g, box(-2, -9, half + 11, h + 18), '#8a4a2c', { unit: 3, w: 2.6, blots: 6 });
    for (let k = leafOnly ? 0 : 4; k >= 0; k--) {
      sh(
        g,
        `M0,${2 + k * 1.6}L${half - 6 + k * 2.2},${-1 + k * 1.6}L${half - 6 + k * 2.2},${h - 8 + k * 1.8}L0,${h - 6 + k * 1.8}Z`,
        k ? '#ecd6a5' : '#fff6df',
        { unit: 3, w: k ? 0.9 : 1.5, tone: k ? 0.6 : 0.3, blots: k ? 0 : 4, seed: k + 3, grain: 0.3 },
      );
    }
    const q = g.createLinearGradient(0, 0, half * 0.22, 0);
    q.addColorStop(0, 'rgba(110,62,30,.42)');
    q.addColorStop(0.3, 'rgba(130,80,40,.16)');
    q.addColorStop(1, 'rgba(130,80,40,0)');
    g.fillStyle = q;
    g.fillRect(0, 1, half * 0.22, h - 8);

    const leaf = (x, y, a, l, col) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      sh(g, `M0,0Q${l * 0.4},${-l * 0.36} ${l},0Q${l * 0.4},${l * 0.36} 0,0Z`, col, { w: 1.1, seed: Math.round(l) });
      g.restore();
    };
    const z = Math.min(1, half / 480);
    g.save();
    g.translate(half - 16, h - 26);
    g.scale(z, z);
    ln(g, 'M0,0C-40,4 -84,-6 -128,10', 2, '#7a5233');
    [
      [-20, 1, -2.4, 26],
      [-38, 2, 2.5, 24],
      [-58, 0, -2.5, 24],
      [-78, -1, 2.6, 22],
      [-100, 3, -2.6, 20],
      [-122, 9, 3, 18],
    ].forEach(([x, y, a, l], i) => leaf(x, y, a, l, ['#8fa069', '#c98544', '#bd6a3c', '#a8b070'][i % 4]));
    g.restore();
  };

  state.big = {
    w,
    h,
    pad,
    half,
    right: make(side(1)),
    left: make(side(-1)),
    leafR: make(side(1, 1)),
    leafL: make(side(-1, 1)),
    covers: new Map(),
    make,
  };
  return state.big;
}

export function cover(title, author, col) {
  const big = state.big;
  const key = title + col;
  if (!big.covers.has(key)) {
    const { half, h } = big;
    big.covers.set(
      key,
      big.make(g => {
        sh(g, box(-2, -9, half + 11, h + 18), col, { unit: 4, w: 3, blots: 9, tone: 0.42 });
        const f = Math.min(half, h) * 0.07;
        ln(g, box(f, f, half - f * 2 + 6, h - f * 2), 3.2, '#f0cd7e', 3);
        ln(g, box(f + 9, f + 9, half - f * 2 - 12, h - f * 2 - 18), 1.3, '#f0cd7e', 3);
        ln(g, `M${half * 0.045},-6L${half * 0.045},${h + 6}`, 2, mix(col, '#2a120a', 0.4), 3);
        g.fillStyle = '#fbe6b4';
        g.textAlign = 'center';
        let size = Math.min(half * 0.115, 50);
        const words = title.split(' ');
        let lines;
        for (;;) {
          g.font = `700 ${size}px Amiri,Palatino,serif`;
          lines = [''];
          for (const w of words) {
            const t = (lines.at(-1) + ' ' + w).trim();
            if (g.measureText(t).width > half * 0.7 && lines.at(-1)) lines.push(w);
            else lines[lines.length - 1] = t;
          }
          if (lines.length < 5 || size < 18) break;
          size *= 0.9;
        }
        const y0 = h * 0.36 - (lines.length - 1) * size * 0.55;
        lines.forEach((t, i) => g.fillText(t, half / 2 + 2, y0 + i * size * 1.12));
        g.font = `400 ${size * 0.5}px Amiri,Palatino,serif`;
        g.fillText(author, half / 2 + 2, y0 + lines.length * size * 1.12 + size * 0.2);
        star(g, half / 2 + 2, h * 0.74, half * 0.06, '#f0cd7e');
      }),
    );
  }
  return big.covers.get(key);
}

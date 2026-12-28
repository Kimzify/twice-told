/* Plays the act of a friend: the pose of this moment, and everything that flies around it. Used when the mouse
   is over a friend in the library and in the cabinet. Measured in units of the room; `k` makes it larger. */

import { TAU, hash, lerp, prog, soft } from '../math.js';
import { ANTICS, REST, dropAt, inkAt } from '../animation/antics.js';
import { folioArm, moriArms } from './arms.js';
import { COVERS, getStarArt, getTomes } from './books.js';
import { halo } from './draw-scene.js';
import { drawGlass, holdGlass } from './glass.js';
import { act, also, anchor } from './stage-gl.js';

const WHO = { luma: 'Luma', mori: 'Mori', folio: 'Folio', gfolio: 'Folio', pip: 'Pip', nook: 'Nook', nova: 'Nova', inki: 'Inki', feather: 'Quill' };

function sparks(c, x, y, e, clock) {
  const art = getStarArt();
  for (let i = 0; i < 7; i++) {
    const v = (clock * 0.45 + hash(i, 1, 96)) % 1;
    const a = hash(i, 2, 96) * TAU + clock * 0.3;
    const r = 42 + v * 46;
    c.save();
    c.globalAlpha = e * Math.sin(v * Math.PI);
    c.translate(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8 - v * 14);
    c.rotate(a + clock);
    const s = 0.22 + hash(i, 3, 96) * 0.2;
    c.scale(s, s);
    art(c);
    c.restore();
  }
}

// Folio's loose pages fly one round in the air and come back.
function pagesAround(c, x, u, front) {
  if (u <= 0 || u >= 1) return;
  for (let i = 0; i < 7; i++) {
    const v = prog(u, i * 0.035, 0.79 + i * 0.035);
    if (v <= 0 || v >= 1) continue;
    const a = -0.6 + i * 0.92 + soft(v) * TAU * 1.25;
    if (Math.sin(a) > 0 !== front) continue;
    const far = Math.sin(v * Math.PI) ** 0.7;
    const turn = Math.cos(a * 2 + i);
    c.save();
    c.translate(x + Math.cos(a) * 74 * far, -64 - far * (18 + (i % 3) * 17) + Math.sin(a) * 15 * far);
    c.rotate(Math.sin(a + i) * 0.5);
    c.scale(0.35 + 0.65 * Math.abs(turn), 1);
    c.beginPath();
    c.moveTo(-9, -12);
    c.quadraticCurveTo(0, -14 - turn * 4, 9, -12);
    c.lineTo(9, 12);
    c.quadraticCurveTo(0, 10 - turn * 4, -9, 12);
    c.closePath();
    c.fillStyle = turn > 0 ? '#fff3d6' : '#f0dcae';
    c.fill();
    c.strokeStyle = '#7a4d30';
    c.lineWidth = 1.1;
    c.stroke();
    c.lineWidth = 0.8;
    c.beginPath();
    for (let n = 0; n < 4; n++) {
      c.moveTo(-6, -7 + n * 4.4);
      c.lineTo(n === 3 ? 1 : 6, -7 + n * 4.4);
    }
    c.stroke();
    c.restore();
  }
}

function inkLine(c, { to, fade }, colour) {
  if (to <= 0 || fade <= 0) return;
  c.save();
  c.globalAlpha = fade;
  c.strokeStyle = colour;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(...inkAt(0));
  for (let q = 0.008; q < to; q += 0.008) c.lineTo(...inkAt(q));
  c.lineTo(...inkAt(to));
  c.stroke();
  c.restore();
}

// Books fall on Nook, stay there for a moment, and jump up again.
function catches(c, u, tilt, [x, y]) {
  const tomes = getTomes();
  for (let n = 0; n < 3; n++) {
    const up = dropAt(n, u);
    if (up == null) continue;
    c.save();
    c.globalAlpha = 1 - prog(up, 0.72, 1);
    c.translate(x + tilt * n * 4 + Math.sin(n * 7) * 4, y - n * 12 - up * 110);
    c.rotate(0.06 + tilt * 0.1 + up * (n - 1) * 0.5);
    c.scale(0.95, 0.95);
    tomes[(n * 3 + 1) % COVERS.length](c);
    c.restore();
  }
}

// Where the friend is now. `u`: the moment of the act, from 0 to 1.
export const poseAt = (name, u) => ANTICS[WHO[name]].pose(u || 0);

// `x`, `y`: where the friend stands, `p`: how they stand without the act, `s`: the size of the picture.
// `ink`: the colour of Quill's line, `aside`: how far to the left Quill writes it.
export function enact(name, x, y, p, s, u, { k = 1, clock, shine = 0, ink = '#33285a', aside = 0 }) {
  const a = poseAt(name, u);
  const dx = (a.dx || 0) - aside * (a.away || 0);
  const dy = a.dy || 0;
  const q = { ...p, A: p.A ?? clock };
  for (const [key, v] of Object.entries(a.p)) {
    q[key] = key === 'wind' || key === 'arms' ? Math.max(q[key] || 0, v) : (q[key] || 0) + v;
  }
  if (a.look) q.look = a.look;
  if (name === 'mori') q.under = c => moriArms(c, {}, q, 0);
  if (name === 'folio') {
    q.under = c => folioArm(c, 'far', null, q, 0);
    q.over = c => folioArm(c, 'near', null, q, 0);
  }

  const here = fn => also(c => {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    fn(c);
    c.restore();
  });

  if (name === 'luma') here(c => halo(c, 0, dy - 80, 118, shine * (0.42 + Math.sin(clock * 2.1) * 0.04) + (a.glow || 0) * 0.5));
  if (name === 'inki') {
    const [lx, ly] = anchor('inki', dx, dy, q, s, 437, 290);
    here(c => halo(c, lx, ly, 46 + 62 * (a.lantern || 0), shine * 0.5 + (a.lantern || 0) * 0.4));
  }
  if (a.pages) here(c => pagesAround(c, 0, a.pages, false));
  if (a.ink) {
    here(c => {
      c.translate(-REST[0] - aside, 0);
      inkLine(c, a.ink, ink);
    });
  }

  act(name, x + dx * k, y + dy * k, q, s * k);

  if (a.pages) here(c => pagesAround(c, 0, a.pages, true));
  if (a.glow) here(c => sparks(c, 0, dy - 86, a.glow, clock));
  if (a.catches) here(c => catches(c, a.catches, q.tilt, anchor('nook', 0, dy, q, s, 272, 48)));
  if (a.glass?.on > 0) {
    const g = holdGlass(0, dx, dy, q, s, { ...a.glass, i: 0, slow: true, full: 35 });
    here(c => drawGlass(c, g));
  }
}

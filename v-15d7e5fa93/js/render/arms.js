/* The reaching arms of Mori and Folio, drawn in the colours and the ink line of the painting. */

import { TAU, clamp, lerp, prog } from '../math.js';
import { state } from '../state.js';
import { folioTakes, moriReach } from '../animation/hands.js';
import { canvas, line } from './brush.js';
import { CAST, MORI_SHOULDER, STILL, deformPoint } from './cast.js';
import { settle, toPicture } from './stage-gl.js';

const INK = '#3a1d12';
const GLOVE = '#6a4534';
// Sizes are picture pixels. `long`: an arm may stretch a little, as in a cartoon, but not more.
const MORI = { light: '#f3d29b', shade: '#dda868', glove: GLOVE, thick: 1, hand: 1, long: 225, joint: 165, elbow: 46 };

function arm(c, [x, y], [tx, ty], closed, as = MORI, bend = 1) {
  const far = Math.hypot(tx - x, ty - y) || 1;
  const k = Math.min(1, as.long / far);
  const hx = x + (tx - x) * k;
  const hy = y + (ty - y) * k;
  const d = far * k;
  const ux = (hx - x) / d;
  const uy = (hy - y) / d;
  const elbow = (clamp((as.joint - d) / as.joint) * as.elbow + 4) * bend;
  const ex = (x + hx) / 2 - uy * elbow;
  const ey = (y + hy) / 2 + ux * elbow;
  const path = (dx = 0, dy = 0) => {
    c.beginPath();
    c.moveTo(x + dx, y + dy);
    c.quadraticCurveTo(ex + dx, ey + dy, hx - ux * 5 + dx, hy - uy * 5 + dy);
  };
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [w, col, dx, dy] of [[23, INK, 0, 0], [17.5, as.shade, 0, 0], [12, as.light, -1.6, -1.6]]) {
    path(dx, dy);
    c.lineWidth = w * as.thick;
    c.strokeStyle = col;
    c.stroke();
  }

  // The glove: open while it reaches, round when it holds.
  const a = Math.atan2(hy - ey, hx - ex);
  c.save();
  c.translate(hx, hy);
  c.rotate(a);
  c.scale(as.hand, as.hand);
  c.strokeStyle = INK;
  c.fillStyle = as.glove;
  c.lineWidth = 3;
  if (!closed) {
    for (const [r, l] of [[-0.55, 19], [0, 22], [0.55, 19]]) {
      for (const [w, col] of [[11, INK], [6, as.glove]]) {
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(r) * l, Math.sin(r) * l);
        c.lineWidth = w;
        c.strokeStyle = col;
        c.stroke();
      }
    }
  }
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.beginPath();
  c.ellipse(1, 0, 14, 12.5, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.restore();
}

// Drawn behind the bookmark. `at`: where Mori stands, `p`: the pose, `t`: the moment.
export function moriArms(c, at, p, t) {
  const k = CAST.mori;
  const pose = { ...STILL, A: state.A, ...p };
  const shoulder = (x, y) => {
    const pt = settle(k, pose, { x, y });
    return [pt.x, pt.y];
  };
  const S = shoulder(...MORI_SHOULDER);
  const r = moriReach(t);
  const swing = Math.sin(pose.A * 2) * 0.05 + (p.swing || 0) * -1.2 - (p.air || 0) * 1.5;
  const rest = [S[0] + 13 * Math.cos(swing) - 98 * Math.sin(swing), S[1] + 98 * Math.cos(swing) + 13 * Math.sin(swing)];
  if (!r || !r.w) return arm(c, S, rest, true);

  const H = toPicture('mori', r.x, r.y, at);
  if (r.both > 0.02) {
    const B = shoulder(392, 352);
    const from = [B[0] + 10, B[1] + 20];
    arm(c, B, [lerp(from[0], H[0] - 4, r.both), lerp(from[1], H[1] + 44, r.both)], r.closed);
  }
  return arm(c, S, [lerp(rest[0], H[0], r.w), lerp(rest[1], H[1], r.w)], r.closed);
}

// The fingers lie over the book, so the hand really closes around it. Drawn after the books, in the room.
function fingers(c, r, i, colour, second = 0) {
  const half = state.found[i].w / 2;
  const grip = (y, e) => {
    for (let n = 0; n < 3; n++) {
      for (const [w, col] of [[4.4, INK], [2.8, colour]]) {
        c.beginPath();
        c.moveTo(-(half + 1.5), y + n * 4.1);
        c.lineTo(-(half + 1.5) + (half * 1.25 + (n === 1 ? 1.5 : 0)) * e, y + n * 4.1 + 0.6);
        c.lineWidth = w;
        c.strokeStyle = col;
        c.stroke();
      }
    }
  };
  c.save();
  c.translate(r.x, r.y);
  c.rotate(r.rot);
  c.scale(r.dir, 1);
  c.lineCap = 'round';
  grip(-4, 1);
  if (second > 0.6) grip(9, prog(second, 0.6, 1));
  c.restore();
}

export function moriFingers(c, t) {
  const r = moriReach(t);
  if (r?.closed) fingers(c, r, r.i, GLOVE, r.both);
}

/* Folio. The hands are the painted ones: cut out of the picture where Folio reads. */

const SLEEVE = { dark: '#4c362e', mid: '#664b40', light: '#876a5a', ink: '#2b1611' };
const HANDS = {
  // [outline, the middle of the palm]
  near: [[[196, 303], [203, 297], [209, 293], [217, 293], [222, 297], [238, 303], [240, 311], [238, 319], [234, 322], [232, 328], [220, 331], [209, 329], [199, 323], [194, 313]], [215, 311]],
  far: [[[407, 290], [414, 284], [424, 281], [432, 284], [435, 293], [432, 304], [426, 313], [418, 318], [410, 316], [405, 309], [405, 297]], [420, 300]],
};
const cuts = {};

function cutOut(key, art, outline) {
  if (cuts[key]) return cuts[key];
  const k = CAST[art];
  const xs = outline.map(p => p[0]);
  const ys = outline.map(p => p[1]);
  const x = Math.min(...xs) - 3;
  const y = Math.min(...ys) - 3;
  const w = Math.max(...xs) + 3 - x;
  const h = Math.max(...ys) + 3 - y;
  const z = 4;
  const cv = canvas(Math.ceil(w * z), Math.ceil(h * z));
  const g = cv.getContext('2d');
  g.scale(z, z);
  g.translate(-x, -y);
  g.save();
  line(g, outline, true);
  g.clip();
  g.drawImage(k.img, 0, 0, k.w, k.h);
  g.restore();
  line(g, outline, true);
  g.strokeStyle = SLEEVE.ink;
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.stroke();
  cuts[key] = { cv, x, y, w, h };
  return cuts[key];
}

function hand(c, which, x, y, rot, size = 1) {
  const [outline, [px, py]] = HANDS[which];
  const art = cutOut(which, 'gfolio', outline);
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(size, size);
  c.drawImage(art.cv, art.x - px, art.y - py, art.w, art.h);
  c.restore();
}

// A short sleeve: wide at the shoulder, soft at the elbow, narrow at the wrist. Gives the direction of the wrist.
function sleeve(c, [x, y], [hx, hy], bend, wide = 17, thin = 12) {
  const d = Math.hypot(hx - x, hy - y) || 1;
  const ux = (hx - x) / d;
  const uy = (hy - y) / d;
  const elbow = Math.min(34, d * 0.34, d < 170 ? Math.sqrt(170 * 170 - d * d) * 0.3 : 0) + 5;
  const ex = (x + hx) / 2 - uy * elbow * bend;
  const ey = (y + hy) / 2 + ux * elbow * bend;
  const left = [];
  const right = [];
  const middle = [];
  for (let n = 0; n <= 12; n++) {
    const e = n / 12;
    const px = (1 - e) ** 2 * x + 2 * e * (1 - e) * ex + e * e * hx;
    const py = (1 - e) ** 2 * y + 2 * e * (1 - e) * ey + e * e * hy;
    const tx = (1 - e) * (ex - x) + e * (hx - ex);
    const ty = (1 - e) * (ey - y) + e * (hy - ey);
    const l = Math.hypot(tx, ty) || 1;
    const w = lerp(wide, thin, e) + Math.sin(e * 9 + 1) * 0.7;
    left.push([px + (ty / l) * w, py - (tx / l) * w]);
    right.unshift([px - (ty / l) * w, py + (tx / l) * w]);
    middle.push([px + (ty / l) * w * 0.35, py - (tx / l) * w * 0.35]);
  }
  c.lineJoin = c.lineCap = 'round';
  line(c, [...left, ...right], true);
  const g = c.createLinearGradient(x, y, hx, hy);
  g.addColorStop(0, SLEEVE.dark);
  g.addColorStop(0.45, SLEEVE.mid);
  g.addColorStop(1, SLEEVE.mid);
  c.fillStyle = g;
  c.fill();
  c.save();
  c.globalAlpha *= 0.55;
  line(c, middle.slice(2, 11));
  c.strokeStyle = SLEEVE.light;
  c.lineWidth = 7;
  c.stroke();
  c.restore();
  line(c, [...left, ...right], true);
  c.strokeStyle = SLEEVE.ink;
  c.lineWidth = 4;
  c.stroke();
  return Math.atan2(hy - ey, hx - ex);
}

// The near arm is the painted one with a real hand. It swings from its shoulder at the bag.
const ARM = [[195, 366], [203, 357], [214, 358], [232, 346], [240, 332], [252, 324], [268, 325], [279, 336], [280, 352], [273, 363], [262, 368], [251, 384], [236, 396], [218, 402], [203, 399], [195, 388]];
const NEAR = [210, 384];
const FAR = [458, 368];
const LONG = 205; // in picture pixels. Longer arms look like sticks.
let held = null; // the hand that closes around a book, drawn after the books

const placeOf = (name, pose, x, y) => {
  const pt = settle(CAST[name], pose, deformPoint(CAST[name], x, y, pose, pose.A));
  return [pt.x, pt.y];
};

// Folio's arms while standing. `at`: where Folio stands, or null when there is nothing to take.
export function folioArm(c, which, at, p, t) {
  const pose = { ...STILL, A: state.A, ...p };
  const step = Math.sin((pose.ph || 0) * TAU) * (pose.walk || 0);
  const up = pose.arms || 0;
  if (which === 'near') {
    const [x, y] = settlePoint(pose, ...NEAR);
    c.save();
    c.translate(x, y);
    c.rotate(step * 0.32 - up * 0.75 + Math.sin(pose.A * 2.1) * 0.03);
    c.translate(-NEAR[0], -NEAR[1]);
    const shape = cutOut('arm', 'folio', ARM);
    c.drawImage(shape.cv, shape.x, shape.y, shape.w, shape.h);
    hand(c, 'near', 264, 345, -0.72, 1.2);
    c.restore();
    return;
  }

  held = null;
  const S = settlePoint(pose, ...FAR);
  let to = [500 - step * 26 + up * 4, 402 - up * 140];
  const r = at ? folioTakes(t) : null;
  if (r?.w) {
    const H = toPicture('folio', r.x, r.y, at);
    to = [lerp(to[0], H[0], r.w) + Math.sin(r.w * Math.PI) * 30, lerp(to[1], H[1], r.w)]; // around the glasses, not across them
  }
  const d = Math.hypot(to[0] - S[0], to[1] - S[1]) || 1;
  const k = Math.min(1, LONG / d);
  to = [S[0] + (to[0] - S[0]) * k, S[1] + (to[1] - S[1]) * k];
  const wrist = Math.max(0.2, 1 - 15 / (d * k));
  const a = sleeve(c, S, [lerp(S[0], to[0], wrist), lerp(S[1], to[1], wrist)], -1);
  if (r?.closed) held = { m: c.getTransform(), to, a };
  else hand(c, 'near', ...to, a, 1.25);
}

function settlePoint(pose, x, y) {
  const pt = settle(CAST.folio, pose, { x, y });
  return [pt.x, pt.y];
}

// The hand lies over the book, so it really closes around it. Drawn after the books, in the room.
export function folioFingers(c) {
  if (!held) return;
  c.save();
  c.setTransform(held.m);
  hand(c, 'near', ...held.to, held.a * 0.5, 1.25);
  c.restore();
  held = null;
}

// The book in Folio's hands: its cover, and what can be seen of it behind the hand on the left.
const COVER = [[231, 237], [337, 268], [346, 274], [371, 271], [455, 219], [440, 262], [428, 283], [413, 320], [407, 332], [397, 336], [395, 349], [345, 367], [306, 370], [205, 351], [211, 331], [220, 331], [232, 328], [239, 319], [240, 304], [223, 296]];
const PAGES = [352, 264]; // between the two sides

// Reading at the table: the cover gets the colour of the book, a page turns, and the free hand turns it.
export function folioBook(c, p, r, cover) {
  const pose = { ...STILL, A: state.A, ...p };
  const on = (x, y) => placeOf('gfolio', pose, x, y);
  const outline = COVER.map(q => on(...q));
  if (cover) {
    c.save();
    c.globalAlpha *= 0.9;
    c.globalCompositeOperation = 'color';
    line(c, outline, true);
    c.fillStyle = cover;
    c.fill();
    c.restore();
  }

  const a = r.page * Math.PI;
  const tip = [338 + Math.cos(a) * 92, 219 - Math.sin(a) * 34];
  // Only what is above the covers can be seen of the pages and of the arm behind the book.
  const opening = [[231, 237], [337, 268], [346, 273], [371, 270], [455, 219], [452, 100], [225, 100]].map(q => on(...q));
  const behind = fn => {
    c.save();
    line(c, opening, true);
    c.clip();
    fn();
    c.restore();
  };
  if (r.page > 0.01 && r.page < 0.99) {
    behind(() => {
      const [gx, gy] = on(...PAGES);
      const [tx, ty] = on(...tip);
      const mx = lerp(gx, tx, 0.45);
      const my = lerp(gy, ty, 0.75) - 12 * Math.sin(a);
      c.beginPath();
      c.moveTo(gx, gy);
      c.quadraticCurveTo(mx, my, tx, ty);
      c.lineTo(tx + 5 * Math.cos(a), ty + 70);
      c.lineTo(gx, gy + 60);
      c.closePath();
      c.fillStyle = r.page < 0.5 ? '#fff6df' : '#f8e6bd';
      c.fill();
      c.lineJoin = 'round';
      c.strokeStyle = '#8a5c3a';
      c.lineWidth = 2;
      c.stroke();
      c.globalAlpha *= 0.4;
      c.lineWidth = 1.6;
      for (const y of [16, 26, 36]) {
        c.beginPath();
        c.moveTo(lerp(gx, tx, 0.3), lerp(gy, ty, 0.3) + y * 0.8);
        c.quadraticCurveTo(lerp(gx, tx, 0.55), lerp(gy, ty, 0.7) + y - 6, lerp(gx, tx, 0.85), lerp(gy, ty, 0.88) + y);
        c.stroke();
      }
    });
  }

  // From the edge of the book, around the corner, to the page. The hand lets go before the page has fallen.
  const rest = [420 + r.give * 16, 300 - r.give * 6];
  const far = Math.min(a, 1.05);
  const grasp = [348 + Math.cos(far) * 92, 226 - Math.sin(far) * 34];
  const e = r.hand;
  const x = lerp(rest[0], grasp[0], e) + Math.sin(e * Math.PI) * 22;
  const y = lerp(rest[1], grasp[1], e);
  const H = on(x, y);
  if (x < 432 && y < 270) {
    // A short sleeve that comes up from behind the book.
    behind(() => sleeve(c, [H[0] + 26, H[1] + 66], [H[0] + 5, H[1] + 13], 0.4, 13, 10));
  }
  hand(c, 'far', ...H, lerp(0, 0.5, e) - r.give * 0.2, 1 + 0.08 * e);
}

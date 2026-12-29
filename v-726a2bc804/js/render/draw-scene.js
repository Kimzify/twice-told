/* One picture of the animation: the room with the shelves, the books on their way, the friends, the light,
   and in front of it the large book with the answer. */

import { back, io, lerp, prog, soft, within } from '../math.js';
import { currentStory, state } from '../state.js';
import { camera, dusk } from '../animation/camera.js';
import { tugAt } from '../animation/hands.js';
import { bookAt, goHome, launch, order, winners } from '../animation/timeline.js';
import { folioFingers, moriFingers } from './arms.js';
import { getStarArt, openBook } from './books.js';
import { canvas, line, shape } from './brush.js';
import { drawFriends } from './friends.js';
import { drawSign, getTwigArt } from './furniture.js';
import { drawGlass } from './glass.js';
import { gapIn, getRoom, getRoomScale, spine } from './library.js';
import { drawEvening, drawShine, lamp } from './light.js';
import { drawBig } from './open-book.js';

export { drawWriters } from './writers.js';

let behindCanvas = null;
let behindAt = -1e9;
let behindT = -1;

// The books that were taken leave a space, and shine before they go.
function drawShelves(c, t, books) {
  for (const i of order) {
    const end = goHome(i) + 1.15;
    const win = state.rankOf[i] < winners();
    if (t >= launch(i) && (win || t < end)) {
      gapIn(c, state.found[i], t - launch(i), win ? 0 : soft(prog(t, end - 0.3, end - 0.04)));
    }
  }
  for (const i of order) {
    const a = within(t, launch(i) - 0.4, launch(i) + 0.35, 0.25);
    const s = state.found[i];
    if (a > 0 && !books[i].b) {
      const q = tugAt(i, t);
      c.save();
      gapIn(c, s, 0);
      c.translate(s.x, s.y + q.y);
      c.rotate(q.rot);
      spine(c, s);
      c.globalAlpha = a * 0.3;
      c.globalCompositeOperation = 'screen';
      c.fillStyle = '#ffe29a';
      c.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      c.restore();
    }
    if (a > 0) lamp(s.x, s.y, 130, a * 0.8);
  }
}

// A book on its way, closed or open. `b` says where it is.
function drawBook(c, t, i, b) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.rot);
  const z = b.size;
  if (b.open < 0.5) {
    const f = 1 - b.open * 1.6;
    c.rotate(((b.up || 0) - 1) * (Math.PI / 2));
    c.scale(z * Math.max(0.2, f), z);
    spine(c, state.found[i]);
  } else {
    const f = prog(b.open, 0.5, 1);
    c.scale(z * lerp(0.25, 1, f), z);
    openBook(
      c,
      state.found[i].col,
      0.26 + Math.sin(t * 2.4 + i) * 0.14,
      b.page || 0,
    );
  }
  c.restore();
  if (b.stars) drawGrade(c, i, b);
  if (b.open) lamp(b.x, b.y, 90 * z, 0.32 * b.open);
  if (b.glow) lamp(b.x, b.y, 260, b.glow);
}

// The stars above a book that was chosen.
function drawGrade(c, i, b) {
  const starArt = getStarArt();
  const z = b.size;
  const g = currentStory().results[state.rankOf[i]].grade;
  const bw = 13 * z;
  for (let k = 0; k < g; k++) {
    const e = back(prog(b.stars, k * 0.2, k * 0.2 + 0.5));
    const u = k - (g - 1) / 2;
    if (e <= 0) continue;
    c.save();
    c.translate(b.x + u * bw * 1.5, b.y - 25 * z - Math.cos(u) * bw * 0.4);
    c.rotate(u * 0.2 + (1 - e) * 2);
    c.scale((e * bw) / 19 * 0.7, (e * bw) / 19 * 0.7);
    starArt(c);
    c.restore();
  }
}

// Leaves close to us, so the room feels deep.
function drawTwigs(c) {
  const { w, h } = state.view;
  const twigArt = getTwigArt();
  const z = Math.max(0.75, Math.min(1.5, h / 640)) * lerp(1.12, 0.94, prog(state.cam.h, 820, 1270));
  for (const [x, f, r] of [[w + 16, -1, -0.04], [-16, 1, 0.02]]) {
    c.save();
    c.translate(x, -6 * z);
    c.scale(f * z, z);
    c.rotate(r + Math.sin(state.A * 0.8 + f) * 0.018);
    twigArt(c);
    c.restore();
  }
}

// The story flies from the card to Luma.
function drawLetter(c, t) {
  if (t <= 0 || t >= 1.2) return;
  const { cam } = state;
  const { w, h } = state.view;
  const e = prog(t, 0.08, 1.12);
  const q = io(e);
  const lx = w / 2 + (1264 - cam.x) * cam.s;
  const ly = h / 2 + (868 - cam.y) * cam.s;
  const x = lerp(state.cardAt.x, lx, q);
  const y = lerp(state.cardAt.y, ly, q) - Math.sin(q * Math.PI) * h * 0.17;
  const s = lerp(1.9, 0.28, q) * (1 - prog(t, 1.08, 1.18));
  c.save();
  c.translate(x, y);
  c.rotate(Math.sin(e * 8) * 0.22);
  c.scale(s * (0.55 + 0.45 * Math.abs(Math.cos(e * 9))), s);
  line(c, [[-60, -76], [60, -76], [60, 76], [-60, 76]], true);
  shape(c, '#fdf5e0', 2);
  c.strokeStyle = '#8b6a52';
  c.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    c.moveTo(-44, -54 + i * 15);
    c.lineTo(i === 7 ? 6 : 44 - ((i * 13) % 21), -54 + i * 15);
    c.stroke();
  }
  c.restore();
}

export function drawRoom(c, dpr) {
  const { w, h } = state.view;
  const t = state.T;
  const room = getRoom();
  const BK = getRoomScale();

  state.cam = camera(t);
  const cam = state.cam;
  state.lights = [];
  const n = dusk(t);

  // Two ways to measure: in pixels of the screen, or in places of the room.
  const screen = () => c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const world = () => c.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * (w / 2 - cam.x * cam.s), dpr * (h / 2 - cam.y * cam.s));
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  world();

  const x0 = cam.x - cam.w / 2;
  const y0 = cam.y - cam.h / 2;
  c.drawImage(room, x0 * BK, y0 * BK, cam.w * BK, cam.h * BK, x0, y0, cam.w, cam.h);
  drawSign(c);

  const books = order.map(i => ({ i, b: bookAt(i, t) }));
  drawShelves(c, t, books);
  drawFriends(c, t);

  for (const x of [565, 1835]) lamp(x, 100, 300, 0.65 * n);
  lamp(1200, 560, 420, 0.35 + 0.1 * n, '210,205,255');

  const flying = books.filter(o => o.b && !o.b.reading).sort((p, q) => p.b.z - q.b.z);
  for (const { i, b } of flying) drawBook(c, t, i, b);

  if (state.artReady) {
    moriFingers(c, t);
    folioFingers(c);
    drawGlass(c, state.lens);
  }

  screen();
  drawEvening(c, n);
  world();
  drawShine(c, t, n);
  screen();
  drawTwigs(c);
  drawLetter(c, t);
}

export function draw(c, dpr, viewEl) {
  // Behind the large book the room moves a few times a second, which leaves time for the pages.
  if (!state.K.none && state.T >= state.K.S6) {
    if (!behindCanvas) behindCanvas = canvas(8, 8);
    const now = performance.now();
    state.cam = camera(state.T);
    if (now - behindAt > 220 || behindCanvas.width !== viewEl.width || Math.abs(state.T - behindT) > 0.6) {
      if (behindCanvas.width !== viewEl.width || behindCanvas.height !== viewEl.height) {
        behindCanvas.width = viewEl.width;
        behindCanvas.height = viewEl.height;
      }
      drawRoom(behindCanvas.getContext('2d'), dpr);
      behindAt = now;
      behindT = state.T;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.drawImage(behindCanvas, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else {
    drawRoom(c, dpr);
    behindT = -1;
  }
  drawBig(c, state.T);
}

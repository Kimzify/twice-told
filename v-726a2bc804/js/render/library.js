/* The library: its room, painted once onto a large canvas, and its books. Chooses the books for each search,
   and draws the spine of a book and the space it leaves on the shelf. */

import { prog, random } from '../math.js';
import { state } from '../state.js';
import { planPaths } from '../animation/paths.js';
import { canvas } from './brush.js';
import { H, W, jobs, planRoom, slots } from './room.js';

export { slots };

// Three friends search, each in their own part of the library. Book i belongs to PLACES[i % 4]:
// Mori, Pip, and Folio twice, because Folio takes two books at every stop. Luma only gives light.
export const PLACES = [
  // [floor, row, the five stops in the order of the walk]
  [172, 2, [[1842, 2040], [1480, 1660], [838, 985], [600, 790], [420, 550]]],
  [700, 3, [[1930, 2040], [1842, 1930], [1730, 1820], [1600, 1690], [1500, 1560]]],
  // Folio goes from one stop to the next in short walks: to the left first, and then back.
  [700, 2, [[586, 650], [495, 558], [385, 455], [655, 718], [728, 800]]],
  [700, 3, [[586, 650], [495, 558], [385, 455], [655, 718], [728, 800]]],
];

let roomCanvas = null;
let roomCtx = null;
let roomScale = 2;
let painted = 0;

export function getRoom() {
  return roomCanvas;
}

export function getRoomScale() {
  return roomScale;
}

export function isRoomPainted() {
  return painted >= jobs.length;
}

export function initLibrary() {
  const small = typeof innerWidth !== 'undefined' && Math.min(innerWidth, innerHeight) < 600;
  roomScale = small ? 1.35 : 2;
  roomCanvas = canvas(W * roomScale, H * roomScale);
  roomCtx = roomCanvas.getContext('2d');
  roomCtx.scale(roomScale, roomScale);
  roomCtx.fillStyle = '#f6e9cd';
  roomCtx.fillRect(0, 0, W, H);
  planRoom();
  painted = 0;
}

export function spineArt(s) {
  const z = 3;
  const cv = canvas((s.w + 8) * z, (s.h + 8) * z);
  const c = cv.getContext('2d');
  c.scale(z, z);
  c.translate(4 + s.w / 2 - s.x, 4 + s.h / 2 - s.y);
  s.paint(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const keep = canvas(cv.width, cv.height);
  keep.getContext('2d').drawImage(cv, 0, 0);
  c.globalCompositeOperation = 'soft-light';
  c.fillStyle = 'rgba(255,214,128,.5)';
  c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(keep, 0, 0);
  return cv;
}

export const spine = (c, s) => c.drawImage(s.art, -s.w / 2 - 4, -s.h / 2 - 4, s.w + 8, s.h + 8);

// When a book is gone we see the wall behind it, and the book beside it leans into the space.
export function patchArt(s) {
  const l = [s, s.side].filter(Boolean);
  const x0 = Math.min(...l.map(o => o.x - o.w / 2)) - 0.2;
  const x1 = Math.max(...l.map(o => o.x + o.w / 2)) + 0.2;
  const y0 = Math.min(...l.map(o => o.y - o.h / 2)) - 4;
  const y1 = s.base + 0.6;
  const z = 3;
  const cv = canvas((x1 - x0) * z, (y1 - y0) * z);
  const c = cv.getContext('2d');
  c.scale(z, z);
  c.translate(-x0, -y0);
  s.wall(c);
  c.globalCompositeOperation = 'soft-light';
  c.fillStyle = 'rgba(255,214,128,.5)';
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  c.globalCompositeOperation = 'source-over';
  let g = c.createLinearGradient(x0, 0, x0 + 9, 0);
  g.addColorStop(0, 'rgba(60,28,12,.3)');
  g.addColorStop(1, 'rgba(60,28,12,0)');
  c.fillStyle = g;
  c.fillRect(x0, y0 + 5, 9, y1 - y0);
  g = c.createLinearGradient(0, y1 - 9, 0, y1);
  g.addColorStop(0, 'rgba(60,28,12,0)');
  g.addColorStop(1, 'rgba(60,28,12,.28)');
  c.fillStyle = g;
  c.fillRect(x0, y1 - 9, x1 - x0, 9);
  return { cv, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// `since`: seconds after the book left. `back`: 1 when it has returned.
export function gapIn(c, s, since, back = 0) {
  const p = s.patch;
  const o = s.side;
  c.drawImage(p.cv, p.x, p.y, p.w, p.h);
  if (!o) return;
  const d = since - 0.14;
  const q = prog(d, 0, 0.3);
  const fall = d <= 0 ? 0 : q < 1 ? q * q : 1 - Math.abs(Math.sin((d - 0.3) * 11)) * Math.exp(-(d - 0.3) * 7) * 0.28;
  const left = o === s.prev;
  const a = Math.asin(Math.min(0.5, (s.w - 0.4) / o.h)) * fall * (1 - back);
  c.save();
  c.translate(o.x + (left ? 1 : -1) * (o.w / 2), o.base);
  c.rotate(left ? a : -a);
  c.translate(left ? -o.w / 2 : o.w / 2, -o.h / 2);
  spine(c, o);
  c.restore();
}

export function newSearch(seed = 1 + Math.floor(Math.random() * 2147483000), st = state, { renderArt = true } = {}) {
  const r = random(seed);
  const any = arr => arr[Math.floor(r() * arr.length)];
  for (let i = 0; i < 5; i++) r();

  const last = new Set(st.found);
  const pick = [];
  const apart = s => pick.every(p => p.top !== s.top || p.row !== s.row || Math.abs(p.x - s.x) > 62);

  for (let i = 0; i < 20; i++) {
    const [top, row, stops] = PLACES[i % 4];
    const [a, b] = stops[i >> 2];
    const here = slots.filter(s => s.col >= 0 && s.top === top && s.row === row && s.x > a && s.x < b);
    const best = here.filter(s => !last.has(s) && apart(s));
    const fallback = here.filter(apart);
    pick.push(any(best.length ? best : fallback.length ? fallback : here));
  }

  st.found = pick;
  for (const s of st.found) {
    if (renderArt) s.art ??= spineArt(s);
    const near = [s.prev, s.next].filter(o => o && !st.found.includes(o) && o.h > 60);
    s.side = near.length ? any(near) : null;
    if (renderArt) {
      if (s.side) s.side.art ??= spineArt(s.side);
      s.patch = patchArt(s);
    }
  }

  const stackHeights = list => {
    let h = 0;
    const out = list.map(s => {
      const y = h + s.w / 2;
      h += s.w + 0.5;
      return y;
    });
    out.total = h;
    return out;
  };
  st.pile = stackHeights(st.found);
  st.second = stackHeights([...st.found].reverse());

  // Which of the twenty will win: three that do not lie side by side.
  let win;
  do {
    win = [0, 1, 2].map(() => 2 + Math.floor(r() * 16));
  } while (Math.abs(win[0] - win[1]) < 4 || Math.abs(win[0] - win[2]) < 4 || Math.abs(win[1] - win[2]) < 4);

  st.rankOf = [];
  win.forEach((idx, rank) => (st.rankOf[idx] = rank));
  let k = 3;
  for (let i = 0; i < 20; i++) st.rankOf[i] ??= k++;

  planPaths(st);
}

export function paintRoom(ms) {
  const end = performance.now() + ms;
  while (painted < jobs.length && performance.now() < end) {
    jobs[painted++](roomCtx);
  }
}

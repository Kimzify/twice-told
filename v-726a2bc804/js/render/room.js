/* The painting of the room behind the friends. It is made once, in many small jobs, so that the page stays quick
   while library.js paints them one after the other. */

import { TAU, lerp, random } from '../math.js';
import { SEPIA, box, el, ink, line, ln, sh, shake, star, tomePaint, trace, wash } from './brush.js';
import { COVERS } from './books.js';

export const W = 2400;
export const H = 1350;

const OAK = '#a9713f';
const DARK = '#7d5230';
const PALE = '#c48e57';

export const BAYS = [
  [64, 300],
  [322, 558],
  [580, 816],
  [838, 994],
  [1406, 1562],
  [1584, 1820],
  [1842, 2078],
  [2100, 2336],
];

const FLOORS = [172, 700]; // the top of the shelves on each floor
const ROWS = 4;
const ROW = 103; // the height of one shelf

export const jobs = [];
export const slots = []; // the books that can be taken from the shelves

// A job that paints one shape.
const add = (d, col, o = {}) => jobs.push(c => sh(c, d, col, { unit: 1.7, w: 2.3, ...o }));

export function rect(x, y, w, h, n = 26) {
  const p = [];
  const go = (ax, ay, bx, by) => {
    const k = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / n));
    for (let i = 0; i < k; i++) p.push([lerp(ax, bx, i / k), lerp(ay, by, i / k)]);
  };
  go(x, y, x + w, y);
  go(x + w, y, x + w, y + h);
  go(x + w, y + h, x, y + h);
  go(x, y + h, x, y);
  return [{ p, closed: true }];
}

export function paintBook(c, x, y, w, h, k, seed) {
  const p = rect(x, y, w, h, 14)[0].p;
  wash(c, shake(p, 0.9, 0.05, seed), k, { seed, unit: 1.3, blots: 2 });
  ink(c, shake(p, 0.7, 0.07, seed + 9), { w: 1.6, closed: true, unit: 1.5 });
  if (h < 30) return;
  c.strokeStyle = '#f6dc9a';
  c.globalAlpha = 0.85;
  c.lineWidth = 1.5;
  const m = seed % 4;
  c.beginPath();
  c.moveTo(x + 2.5, y + 9);
  c.lineTo(x + w - 2.5, y + 9.4);
  c.moveTo(x + 2.5, y + h - 9);
  c.lineTo(x + w - 2.5, y + h - 8.6);
  if (m > 1) {
    c.moveTo(x + 2.5, y + 13);
    c.lineTo(x + w - 2.5, y + 13.4);
  }
  c.stroke();
  if (m === 1 && w > 15) {
    c.fillStyle = '#f9e8bd';
    c.fillRect(x + 3.4, y + 18, w - 7, 16);
  }
  if (m === 3) {
    c.beginPath();
    c.ellipse(x + w / 2, y + h * 0.45, w * 0.2, w * 0.34, 0, 0, TAU);
    c.fillStyle = '#f6dc9a';
    c.fill();
  }
  c.globalAlpha = 1;
}

function paintWall() {
  jobs.push(c => {
    wash(c, rect(-10, -10, W + 20, 1130, 60)[0].p, '#ecd5a6', { unit: 3, blots: 16, tone: 0.8 });
  });
}

function paintVault() {
  for (const x of [190, 565, 940, 1460, 1835, 2210]) {
    add(`M${x - 185},165C${x - 170},60 ${x - 90},8 ${x},8C${x + 90},8 ${x + 170},60 ${x + 185},165`, null, {
      w: 3.2,
      line: '#8d6238',
    });
  }
  add(box(-20, 132, 1030, 30), PALE);
  add(box(1390, 132, 1030, 30), PALE);
}

const WINDOW = 'M1030,952L1030,352C1030,236 1104,172 1200,172C1296,172 1370,236 1370,352L1370,952Z';

function paintSky(c) {
  const p = trace(WINDOW, 5)[0].p;
  wash(c, p, '#f8e3ad', { unit: 3, blots: 0, tone: 0.4 });
  c.save();
  line(c, p, true);
  c.clip();
  let g = c.createLinearGradient(0, 170, 0, 780);
  g.addColorStop(0, '#a9c8c4');
  g.addColorStop(0.5, '#f3e3b4');
  g.addColorStop(1, '#fbe9b6');
  c.globalAlpha = 0.85;
  c.fillStyle = g;
  c.fillRect(1030, 170, 340, 800);
  c.globalAlpha = 1;
  g = c.createRadialGradient(1275, 540, 6, 1275, 540, 170);
  g.addColorStop(0, '#fffbe6');
  g.addColorStop(0.22, '#fff3c4');
  g.addColorStop(1, 'rgba(255,240,190,0)');
  c.fillStyle = g;
  c.fillRect(1030, 300, 340, 480);
  const cloud = (x, y, s) => {
    for (const [a, b, r] of [[0, 0, 26], [28, -9, 32], [62, -2, 27], [90, 6, 18], [34, 9, 30]]) {
      const q = c.createRadialGradient(x + a * s, y + b * s, 2, x + a * s, y + b * s, r * s);
      q.addColorStop(0, 'rgba(255,252,238,.9)');
      q.addColorStop(0.7, 'rgba(255,250,232,.55)');
      q.addColorStop(1, 'rgba(255,250,232,0)');
      c.fillStyle = q;
      c.fillRect(x - 80, y - 80, 260, 160);
    }
  };
  cloud(1062, 330, 1);
  cloud(1235, 262, 0.8);
  cloud(1120, 455, 0.6);
  c.restore();
}

function paintHills(c) {
  c.save();
  line(c, trace(WINDOW, 5)[0].p, true);
  c.clip();
  const o = { unit: 2, w: 1.2, tone: 1 };
  sh(c, 'M1010,742C1070,668 1130,690 1180,706C1240,650 1320,660 1390,716L1390,980L1010,980Z', '#b9c6ae', o);
  sh(c, 'M1010,796C1080,752 1150,790 1215,774C1290,738 1340,756 1390,778L1390,980L1010,980Z', '#a3b488', o);
  sh(c, 'M1010,868C1090,826 1180,868 1250,846C1310,824 1350,838 1390,846L1390,980L1010,980Z', '#8aa06c', o);
  for (const [x, y, s] of [[1062, 832, 1], [1096, 842, 0.8], [1328, 820, 1.1], [1300, 838, 0.75], [1354, 846, 0.9]]) {
    sh(c, `M${x - 3 * s},${y + 30 * s}L${x - 2 * s},${y}L${x + 2 * s},${y}L${x + 3 * s},${y + 30 * s}Z`, '#7a5a3a', {
      unit: 1,
      w: 0.9,
    });
    sh(
      c,
      `M${x - 24 * s},${y + 6 * s}C${x - 38 * s},${y - 14 * s} ${x - 22 * s},${y - 34 * s} ${x - 8 * s},${y - 34 * s}`
        + `C${x},${y - 52 * s} ${x + 22 * s},${y - 42 * s} ${x + 21 * s},${y - 27 * s}`
        + `C${x + 37 * s},${y - 16 * s} ${x + 28 * s},${y + 8 * s} ${x + 10 * s},${y + 8 * s}`
        + `C${x},${y + 14 * s} ${x - 14 * s},${y + 14 * s} ${x - 24 * s},${y + 6 * s}Z`,
      '#75905a',
      { unit: 1.4, w: 1.2, seed: Math.round(x) },
    );
  }
  c.restore();
}

// The window: the world outside, and the wood in front of it.
function paintWindow() {
  add('M1004,972L1004,350C1004,214 1094,144 1200,144C1306,144 1396,214 1396,350L1396,972Z', OAK, { w: 3 });
  jobs.push(paintSky, paintHills);

  for (const d of [
    'M1116,200L1116,952',
    'M1284,200L1284,952',
    'M1030,352L1370,352',
    'M1030,552L1370,552',
    'M1030,752L1370,752',
    'M1116,352C1116,260 1150,214 1200,214C1250,214 1284,260 1284,352',
  ]) {
    jobs.push(c => {
      ln(c, d, 11, SEPIA, 2);
      ln(c, d, 7, '#b27a46', 2);
    });
  }
  add(WINDOW, null, { w: 3 });
  add(box(988, 950, 424, 24), PALE);
  add(box(1010, 974, 380, 138), '#c79a63');
  for (const x of [1030, 1150, 1270]) add(box(x, 996, 100, 92), '#d3aa72', { w: 1.5 });
}

// Two floors on each side of the window. Every book that stands upright gets a place in `slots`.
function paintShelves() {
  const rnd = random(11);
  const book = (...args) => jobs.push(c => paintBook(c, ...args));
  const extras = ['#d8b878', '#8f9c6a', '#b96f4c', '#5f7a88'];
  let n = 0;

  for (const top of FLOORS) {
    for (const [a, b] of BAYS) {
      add(box(a - 12, top - 8, b - a + 24, ROWS * ROW + 16), '#96683c', { w: 2.4, blots: 9 });
      for (let r = 0; r < ROWS; r++) {
        const base = top + (r + 1) * ROW;
        let x = a + 3;
        let last = null;
        while (x < b - 12) {
          const w = 13 + rnd() * 13;
          if (x + w > b - 2) break;
          const h = 66 + rnd() * 25;
          const u = rnd();
          if (u < 0.05) {
            x += 12 + rnd() * 14;
            last = null;
            continue;
          }
          if (u < 0.09 && x + 74 < b) {
            for (let k = 0; k < 3; k++) {
              book(x, base - 13 * (k + 1), 62 - k * 7, 12.4, COVERS[(n + k * 3) % 8], n + k + 50);
            }
            x += 70;
            n++;
            last = null;
            continue;
          }
          const k = rnd() < 0.75 ? COVERS[Math.floor(rnd() * 8)] : extras[Math.floor(rnd() * 4)];
          const seed = ++n;
          const bx = x;
          book(x, base - h, w, h, k, seed);
          const me = {
            x: x + w / 2,
            y: base - h / 2,
            w,
            h,
            base,
            col: COVERS.indexOf(k),
            row: r,
            top,
            prev: last,
            next: null,
            paint: c => paintBook(c, bx, base - h, w, h, k, seed),
            wall: c => sh(c, box(a - 12, top - 8, b - a + 24, ROWS * ROW + 16), '#96683c', { unit: 1.7, w: 2.4, blots: 9 }),
          };
          if (last) last.next = me;
          last = me;
          slots.push(me);
          x += w + 0.8;
        }
        add(box(a - 12, base, b - a + 24, 11), PALE, { w: 1.9, blots: 3 });
      }
      for (const x of [a - 20, b + 4]) add(box(x, top - 12, 16, ROWS * ROW + 34), OAK, { w: 2, blots: 4 });
      add(box(a - 26, top - 26, b - a + 52, 18), PALE, { w: 2.2 });
    }
  }
}

function paintGallery() {
  for (const [x, w] of [[-10, 1012], [1398, 1012]]) {
    add(box(x, 604, w, 34), OAK, { w: 2.6, blots: 8 });
    add(box(x, 638, w, 40), DARK, { w: 1.8, blots: 8 });
    for (let k = x + 16; k < x + w - 8; k += 31) {
      add(
        `M${k - 3},604L${k - 3},590C${k - 9},574 ${k - 6},562 ${k - 2.6},553L${k - 2.6},540L${k + 2.6},540`
          + `L${k + 2.6},553C${k + 6},562 ${k + 9},574 ${k + 3},590L${k + 3},604Z`,
        PALE,
        { w: 1.4, unit: 1, blots: 1 },
      );
    }
    add(box(x, 530, w, 11), PALE, { w: 2 });
  }
}

function paintFloor() {
  jobs.push(c => wash(c, rect(-20, 1112, W + 40, 260, 60)[0].p, '#d6a86c', { unit: 3, blots: 22, tone: 0.9 }));
  jobs.push(c => {
    for (let x = -1300; x < 3800; x += 118) {
      ln(c, `M${x},1114L${1200 + (x - 1200) * 1.75},1356`, 1.8, '#8d6238', 2);
    }
    for (const [x, y] of [[300, 1170], [620, 1240], [980, 1290], [1560, 1210], [1790, 1290], [2080, 1160], [2200, 1260], [120, 1260]]) {
      ln(c, `M${x},${y}l${86},2`, 1.6, '#8d6238', 2);
    }
  });
  add(box(-20, 1102, 1030, 14), DARK, { w: 2 });
  add(box(1390, 1102, 1030, 14), DARK, { w: 2 });
}

function paintRug() {
  jobs.push(c => {
    sh(c, el(1200, 1196, 470, 82), '#b4573c', { unit: 2.4, w: 2.6, blots: 10 });
    sh(c, el(1200, 1194, 424, 68), '#e3b866', { unit: 2, w: 1.8 });
    sh(c, el(1200, 1193, 392, 59), '#a8483a', { unit: 2, w: 1.8, blots: 8 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU;
      star(c, 1200 + Math.cos(a) * 408, 1193.5 + Math.sin(a) * 63.5, 6, '#8f3f2c');
    }
    ln(c, el(1200, 1192, 300, 42), 2, '#e3b866', 2);
  });
}

function paintLadders() {
  const ladder = x =>
    jobs.push(c => {
      for (let y = 1092; y > 650; y -= 37) {
        const k = ((1112 - y) / 470) * 10;
        ln(c, `M${x - 20 + k},${y}L${x + 20 + k},${y}`, 8.4, SEPIA, 1.6);
        ln(c, `M${x - 20 + k},${y}L${x + 20 + k},${y}`, 5, '#c9904f', 1.6);
      }
      for (const s of [-22, 22]) {
        ln(c, `M${x + s},1116L${x + s + 11},636`, 10.6, SEPIA, 1.6);
        ln(c, `M${x + s},1116L${x + s + 11},636`, 6.8, '#a9713f', 1.6);
      }
    });
  ladder(450);
  ladder(1694);
}

function paintPlants() {
  const leaf = (c, x, y, a, l, k) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    sh(c, `M0,0C${l * 0.2},${-l * 0.24} ${l * 0.7},${-l * 0.2} ${l},0C${l * 0.7},${l * 0.2} ${l * 0.2},${l * 0.24} 0,0Z`, k, {
      w: 1.5,
      seed: Math.round(l + a * 9),
    });
    ln(c, `M2,0L${l - 5},0`, 0.9);
    c.restore();
  };
  const plant = (x, y, s) =>
    jobs.push(c => {
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      [-2.7, -2.35, -2, -1.75, -1.5, -1.25, -0.95, -0.6, -0.35].forEach((a, i) =>
        leaf(c, 0, -44, a, [60, 78, 90, 98, 104, 96, 88, 76, 58][i], ['#7f9a62', '#93a86c', '#6d8a58'][i % 3]),
      );
      sh(c, 'M-26,-48L26,-48L19,0L-19,0Z', '#c4693f');
      sh(c, 'M-30,-58L30,-58L29,-46L-29,-46Z', '#d07a4c');
      c.restore();
    });
  plant(1010, 1124, 1.25);
  plant(1392, 1124, 1.1);
  plant(2360, 1136, 1.5);
}

function paintGlobe() {
  jobs.push(c => {
    c.save();
    c.translate(268, 1140);
    c.scale(1.35, 1.35);
    sh(c, 'M-4,-50L4,-50L6,-12L26,0L-26,0L-6,-12Z', '#8f5731');
    sh(c, el(0, -86, 38, 38), '#8fb3b4');
    sh(c, 'M-24,-104C-10,-116 4,-108 2,-96C12,-88 0,-74 -8,-78C-20,-80 -32,-92 -24,-104Z', '#b8ac6c', { w: 1 });
    sh(c, 'M10,-78C24,-86 34,-76 28,-64C20,-54 8,-60 10,-78Z', '#b8ac6c', { w: 1 });
    ln(c, 'M-30,-122C-58,-94 -42,-46 0,-42', 3.4, '#b9803a');
    c.restore();
  });
}

// Books on the floor.
function paintStacks() {
  jobs.push(c => {
    [
      [2180, 1148, 92, 20, 0],
      [2186, 1129, 80, 18, 3],
      [2178, 1112, 86, 17, 6],
      [92, 1156, 96, 21, 2],
      [100, 1136, 78, 19, 7],
    ].forEach(([x, y, w, h, k]) => tomePaint(c, x, y, w, h, COVERS[k]));
  });
}

function paintLamps() {
  for (const x of [565, 1835]) {
    jobs.push(c => {
      ln(c, `M${x},0L${x},70`, 3);
      c.save();
      c.translate(x, 62);
      c.scale(1.9, 1.9);
      ln(c, 'M-7,4Q0,-8 7,4', 2.2, '#8a5a28');
      sh(c, 'M-7,7L7,7L9.5,27L-9.5,27Z', '#ffe7a3', { tone: 0.5 });
      sh(c, 'M-9.5,3L9.5,3L7.5,8L-7.5,8ZM-11,26L11,26L11,31.5L-11,31.5Z', '#98652d');
      c.restore();
    });
  }
}

// A warm golden wash across the whole room.
function paintSunlight() {
  jobs.push(c => {
    c.save();
    c.globalCompositeOperation = 'soft-light';
    c.fillStyle = 'rgba(255,214,128,.5)';
    c.fillRect(0, 0, W, H);
    c.restore();
  });
}

export function planRoom() {
  jobs.length = 0;
  slots.length = 0;
  paintWall();
  paintVault();
  paintWindow();
  paintShelves();
  paintGallery();
  paintFloor();
  paintRug();
  paintLadders();
  paintPlants();
  paintGlobe();
  paintStacks();
  paintLamps();
  paintSunlight();
}

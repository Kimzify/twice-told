/* The library room: painted once onto a large offscreen canvas, plus book shelf slots,
   book selection for each search, spine art, and leaning neighbour gap patches. */

import { TAU, lerp, prog, random } from '../math.js';
import { state } from '../state.js';
import { planPaths } from '../animation/paths.js';
import { SEPIA, box, canvas, el, ink, ln, sh, shake, sprite, star, tomePaint, trace, wash, line } from './brush.js';
import { COVERS } from './books.js';

export const W = 2400;
export const H = 1350;

const OAK = '#a9713f';
const DARK = '#7d5230';
const PALE = '#c48e57';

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

export const jobs = [];
export const slots = [];

let roomCanvas = null;
let roomCtx = null;
let roomScale = 2;
let painted = 0;
let tableArtSprite = null;
let stoolSprite = null;
let twigArtSprite = null;

export function getRoom() {
  return roomCanvas;
}

export function getRoomScale() {
  return roomScale;
}

export function isRoomPainted() {
  return painted >= jobs.length;
}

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

export function buildLibraryJobs() {
  jobs.length = 0;
  slots.length = 0;
  painted = 0;

  const rnd = random(11);
  const J = (d, col, o = {}) => jobs.push(c => sh(c, d, col, { unit: 1.7, w: 2.3, ...o }));

  jobs.push(c => {
    wash(c, rect(-10, -10, W + 20, 1130, 60)[0].p, '#ecd5a6', { unit: 3, blots: 16, tone: 0.8 });
  });

  // The vault
  for (const x of [190, 565, 940, 1460, 1835, 2210]) {
    J(`M${x - 185},165C${x - 170},60 ${x - 90},8 ${x},8C${x + 90},8 ${x + 170},60 ${x + 185},165`, null, {
      w: 3.2,
      line: '#8d6238',
    });
  }
  J(box(-20, 132, 1030, 30), PALE);
  J(box(1390, 132, 1030, 30), PALE);

  // The window and the world outside
  const arch = 'M1030,952L1030,352C1030,236 1104,172 1200,172C1296,172 1370,236 1370,352L1370,952Z';
  J('M1004,972L1004,350C1004,214 1094,144 1200,144C1306,144 1396,214 1396,350L1396,972Z', OAK, { w: 3 });
  jobs.push(c => {
    const p = trace(arch, 5)[0].p;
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
  });

  jobs.push(c => {
    c.save();
    line(c, trace(arch, 5)[0].p, true);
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
  });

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
  J(arch, null, { w: 3 });
  J(box(988, 950, 424, 24), PALE);
  J(box(1010, 974, 380, 138), '#c79a63');
  for (const x of [1030, 1150, 1270]) J(box(x, 996, 100, 92), '#d3aa72', { w: 1.5 });

  // Shelves: two floors on each side of the window
  const book = (...args) => jobs.push(c => paintBook(c, ...args));
  const extras = ['#d8b878', '#8f9c6a', '#b96f4c', '#5f7a88'];
  let n = 0;

  for (const [top, rows] of [[172, 4], [700, 4]]) {
    for (const [a, b] of BAYS) {
      J(box(a - 12, top - 8, b - a + 24, rows * 103 + 16), '#96683c', { w: 2.4, blots: 9 });
      for (let r = 0; r < rows; r++) {
        const base = top + (r + 1) * 103;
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
            wall: c => sh(c, box(a - 12, top - 8, b - a + 24, rows * 103 + 16), '#96683c', { unit: 1.7, w: 2.4, blots: 9 }),
          };
          if (last) last.next = me;
          last = me;
          slots.push(me);
          x += w + 0.8;
        }
        J(box(a - 12, base, b - a + 24, 11), PALE, { w: 1.9, blots: 3 });
      }
      for (const x of [a - 20, b + 4]) J(box(x, top - 12, 16, rows * 103 + 34), OAK, { w: 2, blots: 4 });
      J(box(a - 26, top - 26, b - a + 52, 18), PALE, { w: 2.2 });
    }
  }

  // The gallery
  for (const [x, w] of [[-10, 1012], [1398, 1012]]) {
    J(box(x, 604, w, 34), OAK, { w: 2.6, blots: 8 });
    J(box(x, 638, w, 40), DARK, { w: 1.8, blots: 8 });
    for (let k = x + 16; k < x + w - 8; k += 31) {
      J(
        `M${k - 3},604L${k - 3},590C${k - 9},574 ${k - 6},562 ${k - 2.6},553L${k - 2.6},540L${k + 2.6},540`
          + `L${k + 2.6},553C${k + 6},562 ${k + 9},574 ${k + 3},590L${k + 3},604Z`,
        PALE,
        { w: 1.4, unit: 1, blots: 1 },
      );
    }
    J(box(x, 530, w, 11), PALE, { w: 2 });
  }

  // The floor
  jobs.push(c => wash(c, rect(-20, 1112, W + 40, 260, 60)[0].p, '#d6a86c', { unit: 3, blots: 22, tone: 0.9 }));
  jobs.push(c => {
    for (let x = -1300; x < 3800; x += 118) {
      ln(c, `M${x},1114L${1200 + (x - 1200) * 1.75},1356`, 1.8, '#8d6238', 2);
    }
    for (const [x, y] of [[300, 1170], [620, 1240], [980, 1290], [1560, 1210], [1790, 1290], [2080, 1160], [2200, 1260], [120, 1260]]) {
      ln(c, `M${x},${y}l${86},2`, 1.6, '#8d6238', 2);
    }
  });
  J(box(-20, 1102, 1030, 14), DARK, { w: 2 });
  J(box(1390, 1102, 1030, 14), DARK, { w: 2 });

  // Rug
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

  // Ladders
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

  // Potted plants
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

  // Globe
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

  // Floor book stacks
  jobs.push(c => {
    [
      [2180, 1148, 92, 20, 0],
      [2186, 1129, 80, 18, 3],
      [2178, 1112, 86, 17, 6],
      [92, 1156, 96, 21, 2],
      [100, 1136, 78, 19, 7],
    ].forEach(([x, y, w, h, k]) => tomePaint(c, x, y, w, h, COVERS[k]));
  });

  // Hanging lamps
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

  // Final warm golden wash across the whole room
  jobs.push(c => {
    c.save();
    c.globalCompositeOperation = 'soft-light';
    c.fillStyle = 'rgba(255,214,128,.5)';
    c.fillRect(0, 0, W, H);
    c.restore();
  });

  return slots;
}

// The name of the site: two planks in the window, one for each word. Not a part of the room, because the card to
// share uses the room too, and Luma would stand before the name there. Drawn by draw-scene.js, hung by ui/brand.js.
function paintSign(c) {
  const plank = (x, y, w, h, seed) => {
    sh(c, `M${x},${y + 4}L${x + w - 5},${y}L${x + w},${y + h * 0.4}L${x + w - 3},${y + h}L${x + 6},${y + h - 3}L${x + 1},${y + h * 0.6}Z`, '#74391a', {
      unit: 1.6, w: 3, blots: 3, tone: 0.6, seed,
    });
    for (const k of [0.2, 0.52, 0.82]) ln(c, `M${x + 14},${y + h * k}Q${x + w / 2},${y + h * k + 5} ${x + w - 14},${y + h * k - 1}`, 1.1, '#4d2410', 2);
  };
  const rope = (x, y0, y1) => {
    ln(c, `M${x},${y0}L${x},${y1}`, 6, SEPIA, 1.4);
    ln(c, `M${x},${y0}L${x},${y1}`, 3.4, '#d9b06c', 1.4);
  };
  const word = (t, x, y) => {
    c.font = '700 80px Amiri, Palatino, serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.fillStyle = '#3c1d0c';
    c.fillText(t, x + 3, y + 4);
    c.fillStyle = '#ffe3a0';
    c.fillText(t, x, y);
  };
  for (const x of [1096, 1304]) rope(x, 236, 500);
  for (const x of [1112, 1288]) rope(x, 566, 588);
  plank(1076, 496, 248, 74, 3);
  plank(1092, 584, 216, 74, 8);
  word('Twice', 1200, 557);
  word('Told', 1200, 645);
}

const SIGN = [1066, 226, 268, 442]; // x, y, width, height
let sign = null;

export function hangSign() {
  sign = sprite(SIGN[2], SIGN[3], -SIGN[0], -SIGN[1], paintSign, 2, 1);
}

export function drawSign(c) {
  sign?.(c);
}

export function initLibrary() {
  const small = typeof innerWidth !== 'undefined' && Math.min(innerWidth, innerHeight) < 600;
  roomScale = small ? 1.35 : 2;
  roomCanvas = canvas(W * roomScale, H * roomScale);
  roomCtx = roomCanvas.getContext('2d');
  roomCtx.scale(roomScale, roomScale);
  roomCtx.fillStyle = '#f6e9cd';
  roomCtx.fillRect(0, 0, W, H);
  buildLibraryJobs();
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

export function getTableArt() {
  if (!tableArtSprite) {
    tableArtSprite = sprite(
      520,
      176,
      260,
      10,
      c => {
        const o = { unit: 1.5, w: 2.1 };
        for (const x of [-206, 180]) sh(c, `M${x},18L${x + 26},18L${x + 22},150L${x + 4},150Z`, '#8f5731', o);
        sh(c, box(-222, 14, 444, 24), '#8f5731', o);
        ln(c, 'M-200,27L200,27', 1.2, '#5b3a26', 1.5);
        sh(c, 'M-240,0L240,0L236,17L-236,17Z', '#bd8148', { ...o, blots: 8 });
        for (const x of [-150, -20, 96]) ln(c, `M${x},7q40,4 86,1`, 1, '#8f5731', 1.5);
      },
      2.6,
      1,
    );
  }
  return tableArtSprite;
}

export function getStool() {
  if (!stoolSprite) {
    stoolSprite = sprite(
      84,
      136,
      42,
      6,
      c => {
        ln(c, 'M-18,8L-28,124M18,8L28,124', 8.6);
        ln(c, 'M-18,8L-28,124M18,8L28,124', 5.4, '#8f5731');
        ln(c, 'M-24,78L24,78', 7);
        ln(c, 'M-24,78L24,78', 4, '#a9713f');
        sh(c, 'M-32,0L32,0L29,13L-29,13Z', '#b27a46', { w: 2 });
      },
      2.6,
      1,
    );
  }
  return stoolSprite;
}

export function getTwigArt() {
  if (!twigArtSprite) {
    twigArtSprite = sprite(
      330,
      130,
      20,
      30,
      c => {
        ln(c, 'M0,0C80,22 190,14 296,58', 4, '#7a5233');
        for (let i = 0; i < 13; i++) {
          const t = i / 12.5;
          const x = 10 + t * 286;
          const y = 4 + t * t * 48;
          const u = i % 2 ? 1 : -1;
          c.save();
          c.translate(x, y);
          c.rotate(u * (0.9 - t * 0.3) + 0.2);
          const l = 46 - t * 14;
          sh(c, `M0,0Q${l * 0.4},${-l * 0.36} ${l},0Q${l * 0.4},${l * 0.36} 0,0Z`, ['#8fa069', '#c98544', '#a8b070', '#bd6a3c', '#7f9560'][i % 5], {
            w: 1.5,
            seed: i + 1,
          });
          ln(c, `M3,0L${l - 6},0`, 0.9);
          c.restore();
        }
      },
      2.4,
      1,
    );
  }
  return twigArtSprite;
}

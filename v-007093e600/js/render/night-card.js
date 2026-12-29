/* The night scene of the card to share: the painted library after dark, open to the sky,
   and all eight friends in Luma's light. The words are written over it by ui/share-card.js. */

import { TAU, random } from '../math.js';
import { canvas } from './brush.js';
import { getRoom, isRoomPainted, paintRoom } from './library.js';

export const CREAM = '#fff3da';
export const GOLD = '#ffcf7a';
const ROOM_FLOOR = 1120; // the line in the painting of the room where the friends stand

// Where everybody is, measured from the middle of the group on the floor: [picture, x, floor, height].
// Luma is in the middle and at the back, so that the light falls on all the others.
const GROUP = [
  ['inki', -312, -140, 372],
  ['nova', 326, -140, 352],
  ['luma', 6, -134, 450],
  ['nook', -390, 2, 226],
  ['gfolio', 252, -2, 262],
  ['pip', 414, 10, 250],
  ['gmori', -98, 14, 292],
];
const LAMP = [-2, -355];
const LANTERN = [-196, -262];

// The places on each shape of the card. "mine" is with the person's own story, which needs more room for words.
// group: middle, floor, size. text: x, y, width, height. quill: x, floor, height. moon: x, y, radius.
// room: size of the painting. fade: where the shelves come out of the sky.
const PLANS = {
  post: {
    group: [540, 1262, 1], text: [130, 76, 820, 574], quill: [968, 742, 176], moon: [78, 112, 34], room: 0.9, fade: [330, 800], reach: 760,
  },
  postMine: {
    group: [540, 1272, 0.8], text: [130, 70, 820, 720], quill: [962, 870, 150], moon: [78, 112, 34], room: 0.78, fade: [440, 900], reach: 640,
  },
  story: {
    group: [540, 1600, 1], text: [130, 256, 820, 700], quill: [950, 1080, 200], moon: [540, 158, 50], room: 1.05, fade: [560, 1120], reach: 860,
  },
  storyMine: {
    group: [540, 1604, 0.86], text: [130, 250, 820, 838], quill: [952, 1172, 170], moon: [540, 150, 46], room: 0.95, fade: [660, 1220], reach: 740,
  },
  wide: {
    group: [886, 640, 0.565], text: [56, 50, 510, 530], quill: [1122, 236, 128], moon: [650, 104, 30], room: 0.6, fade: [-200, 260], reach: 560,
  },
};
export const planOf = (shape, mine) => (mine && PLANS[`${shape}Mine`]) || PLANS[shape];

const art = {};
let loading = null;

// The pictures are the ones the page already uses, so the browser has them. One that fails is left out.
export function loadFriends(folder = 'assets/characters') {
  loading ??= Promise.all(
    [...GROUP.map(f => f[0]), 'feather', 'tome'].map(async name => {
      const img = new Image();
      try {
        // Not decode(): in a tab that nobody looks at, some browsers never finish it.
        await new Promise((ready, failed) => {
          img.onload = ready;
          img.onerror = failed;
          img.src = `${folder}/${name}.webp`;
        });
        art[name] = img;
      } catch {
        loading = null; // try again when the window opens the next time
      }
    }),
  );
  return loading;
}

export function star(g, x, y, r, color, turn = 0) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + turn - TAU / 4;
    const d = i % 2 ? r * 0.3 : r;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function grain(g, w, h, strength, seed = 5) {
  const n = 256;
  const c = canvas(n, n);
  const x = c.getContext('2d');
  const d = x.createImageData(n, n);
  const r = random(1 + seed * 7919);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = r() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  g.save();
  g.globalCompositeOperation = 'soft-light';
  g.globalAlpha = strength;
  g.fillStyle = g.createPattern(c, 'repeat');
  g.fillRect(0, 0, w, h);
  g.restore();
}

function clouds(g, w, h, colors, count, seed, size = 0.34) {
  const r = random(1 + seed * 7919);
  for (let i = 0; i < count; i++) {
    const [x, y, s] = [r() * w, r() * h, (0.4 + r() * 0.8) * Math.max(w, h) * size];
    const f = g.createRadialGradient(x, y, 0, x, y, s);
    const c = colors[(r() * colors.length) | 0];
    f.addColorStop(0, c + '55');
    f.addColorStop(0.7, c + '22');
    f.addColorStop(1, c + '00');
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
  }
}

function glow(g, x, y, r, rgb, a) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, `rgba(${rgb},${a})`);
  f.addColorStop(0.35, `rgba(${rgb},${a * 0.45})`);
  f.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = f;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// One friend in the light of the lamp: warm on the near side, plum where the light doesn't reach.
function lit(g, img, x, y, h, lamp, k) {
  const w = (img.width * h) / img.height;
  const c = canvas(w, h);
  const p = c.getContext('2d');
  p.drawImage(img, 0, 0, w, h);
  p.globalCompositeOperation = 'multiply';
  const f = p.createRadialGradient(lamp[0] - x + w / 2, lamp[1] - y + h, 40 * k, lamp[0] - x + w / 2, lamp[1] - y + h, 640 * k);
  f.addColorStop(0, '#fff8e6');
  f.addColorStop(0.4, '#ffe2b4');
  f.addColorStop(1, '#c39aa6');
  p.fillStyle = f;
  p.fillRect(0, 0, w, h);
  p.globalCompositeOperation = 'destination-in';
  p.drawImage(img, 0, 0, w, h);
  g.save();
  g.shadowColor = 'rgba(255,186,92,.6)';
  g.shadowBlur = 26 * k;
  g.drawImage(c, x - w / 2, y - h);
  g.restore();
}

// Large books on the floor for the friends at the back: [x, floor, width, colour].
const PILES = [
  [-300, -2, 330, '#c98a8a'], [-322, -54, 300, '#8fb0a0'], [-304, -101, 280, '#b79ad0'],
  [8, -6, 340, '#9fa8d8'], [-8, -59, 306, '#d09a80'], [10, -107, 270, '#93b59a'],
  [318, -2, 330, '#c7a06c'], [336, -54, 300, '#b08cc0'], [322, -101, 276, '#cf8f86'],
];

function tinted(img, color) {
  const c = canvas(img.width, img.height);
  const p = c.getContext('2d');
  p.drawImage(img, 0, 0);
  p.globalCompositeOperation = 'multiply';
  p.fillStyle = color;
  p.fillRect(0, 0, c.width, c.height);
  p.globalCompositeOperation = 'destination-in';
  p.drawImage(img, 0, 0);
  return c;
}

function shadow(g, x, y, w, a) {
  g.save();
  g.translate(x, y);
  g.scale(1, 0.16);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, w);
  f.addColorStop(0, `rgba(18,8,24,${a})`);
  f.addColorStop(1, 'rgba(18,8,24,0)');
  g.fillStyle = f;
  g.fillRect(-w, -w, w * 2, w * 2);
  g.restore();
}

// The library at night: dark and plum, as the site is during a search, and painted again in warm light around the lamp.
function nightRoom(g, w, h, room, cx, floor, z, lamp, reach, fade) {
  const paint = tone => {
    const c = canvas(w, h);
    const p = c.getContext('2d');
    p.drawImage(room, cx - 1200 * z, floor - ROOM_FLOOR * z, 2400 * z, 1350 * z);
    p.globalCompositeOperation = 'multiply';
    p.fillStyle = tone;
    p.fillRect(0, 0, w, h);
    return [c, p];
  };
  const keep = (p, f) => {
    p.globalCompositeOperation = 'destination-in';
    p.fillStyle = f;
    p.fillRect(0, 0, w, h);
  };
  const up = p => {
    const f = p.createLinearGradient(0, fade[0], 0, fade[1]);
    f.addColorStop(0, '#0000');
    f.addColorStop(1, '#000');
    keep(p, f);
  };
  const [dark, dp] = paint('#7a4c66');
  up(dp);
  g.drawImage(dark, 0, 0);
  const [warm, wp] = paint('#ffc184');
  up(wp);
  const f = wp.createRadialGradient(...lamp, 0, ...lamp, reach);
  f.addColorStop(0, '#000f');
  f.addColorStop(0.35, '#000a');
  f.addColorStop(1, '#0000');
  keep(wp, f);
  g.drawImage(warm, 0, 0);
}
function moon(g, x, y, r) {
  glow(g, x, y, r * 4.4, '255,226,160', 0.34);
  const c = canvas(r * 2.4, r * 2.4);
  const p = c.getContext('2d');
  const m = r * 1.2;
  p.fillStyle = '#ffe9b8';
  p.beginPath();
  p.arc(m, m, r, 0, TAU);
  p.fill();
  p.globalCompositeOperation = 'destination-out';
  p.beginPath();
  p.arc(m + r * 0.46, m - r * 0.24, r * 0.86, 0, TAU);
  p.fill();
  g.drawImage(c, x - m, y - m);
}

function paint(g, w, h, shape, mine) {
  const wide = shape === 'wide';
  const u = wide ? 0.62 : 1;
  const { group: [cx, floor, k], text: [x, y, bw, bh], quill, moon: sickle, room: z, fade, reach } = planOf(shape, mine);
  if (!isRoomPainted()) paintRoom(Infinity);
  const place = ([a, b]) => [cx + a * k, floor + b * k];
  const lamp = place(LAMP);

  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2b1730');
  sky.addColorStop(0.45, '#54283f');
  sky.addColorStop(1, '#5a2c22');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  clouds(g, w, h * 0.7, ['#6b3a6a', '#8a4038', '#4d3675'], 14, 3);
  nightRoom(g, w, h, getRoom(), cx, floor, z, lamp, reach, fade);
  if (wide) {
    // The words need a quiet place.
    const f = g.createLinearGradient(0, 0, 680, 0);
    f.addColorStop(0, '#2b1730');
    f.addColorStop(0.72, '#341b33d9');
    f.addColorStop(1, '#341b3300');
    g.fillStyle = f;
    g.fillRect(0, 0, 680, h);
  }
  const end = g.createLinearGradient(0, floor - 30 * k, 0, h);
  end.addColorStop(0, '#24110f00');
  end.addColorStop(shape === 'story' ? 0.68 : 1, '#24110f');
  g.fillStyle = end;
  g.fillRect(0, floor - 30 * k, w, h);

  const onWords = (a, b) => a > x - 20 && a < x + bw + 20 && b > y - 20 && b < y + bh + 10;
  const r = random(1 + 21 * 7919);
  for (let i = 0; i < 260; i++) {
    const [sx, sy] = [r() * w, r() ** 1.4 * fade[1]];
    const big = r() > 0.88;
    if (onWords(sx, sy) || Math.hypot(sx - sickle[0], sy - sickle[1]) < sickle[2] * 1.6) continue;
    if (big) star(g, sx, sy, (7 + r() * 8) * u, `rgba(255,240,205,${0.5 + r() * 0.4})`);
    else { g.fillStyle = `rgba(255,246,224,${0.2 + r() * 0.6})`; g.beginPath(); g.arc(sx, sy, (0.8 + r() * 1.7) * u, 0, TAU); g.fill(); }
  }
  moon(g, ...sickle);

  g.save();
  g.globalCompositeOperation = 'screen';
  glow(g, ...lamp, 620 * k, '255,150,60', 0.5);
  glow(g, ...lamp, 300 * k, '255,206,120', 0.6);
  g.restore();

  const book = place([-98, -60]);
  const pen = [quill[0] - quill[2] * 0.34, quill[1] - 6 * u];

  const sparks = random(1 + 33 * 7919);
  for (let i = 0; i < 60; i++) {
    const a = -sparks() * Math.PI;
    const d = (170 + sparks() * 420) * k;
    const [sx, sy] = [lamp[0] + Math.cos(a) * d, lamp[1] + Math.sin(a) * d * 0.62 + 40 * k];
    if (!onWords(sx, sy) && sx > 10 && sx < w - 10 && (wide ? sx > 640 : sy > fade[1] - 90)) star(g, sx, sy, (3 + sparks() * 9) * u, `rgba(255,222,150,${0.35 + sparks() * 0.6})`);
  }
  for (const x of [-305, 5, 325]) shadow(g, ...place([x, -8]), 230 * k, 0.8);
  for (const [dx, dy, width, color] of PILES) {
    if (!art.tome) break;
    const pages = tinted(art.tome, color);
    lit(g, pages, ...place([dx, dy]), (width * k * pages.height) / pages.width, lamp, k);
  }
  for (const [name, dx, dy, height] of GROUP) {
    if (!art[name]) continue;
    const [px, py] = place([dx, dy]);
    if (dy > -100) shadow(g, px, py - 4 * k, height * 0.62 * k, 0.75);
    lit(g, art[name], px, py, height * k, lamp, k);
    if (name === 'luma') {
      g.save();
      g.globalCompositeOperation = 'screen';
      glow(g, ...lamp, 250 * k, '255,196,100', 0.5);
      g.restore();
    }
    if (name === 'inki') {
      g.save();
      g.globalCompositeOperation = 'screen';
      glow(g, ...place(LANTERN), 130 * k, '255,190,90', 0.55);
      g.restore();
    }
  }
  g.save();
  g.globalCompositeOperation = 'screen';
  glow(g, book[0], book[1], 250 * k, '255,214,140', 0.32);
  g.restore();
  if (art.feather) lit(g, art.feather, ...quill, pen, u);

  grain(g, w, h, 0.05); // more would make the file much larger
}

let kept = { key: '', scene: null };

// The scene without words. Kept, so that another line of the book appears at once.
export function nightScene(shape, mine, [w, h]) {
  const key = `${shape} ${mine} ${Object.keys(art).length}`;
  if (kept.key !== key) {
    const scene = canvas(w, h);
    paint(scene.getContext('2d'), w, h, shape, mine);
    kept = { key, scene };
  }
  return kept.scene;
}

/* The cabinet of friends: a painted piece of furniture with one niche for everybody.
   It is painted once for a size, with the same brush as the library. The friends are drawn over it. */

import { TAU, hash } from '../math.js';
import { SEPIA, box, canvas, el, ln, sh, star, tomePaint, warm } from './brush.js';
import { COVERS } from './books.js';
import { paintBook } from './library.js';

const OAK = '#a3602f';
const DARK = '#572b15';
const PALE = '#bd7c40';
const PAPER = '#fbeecb';

const whole = v => Math.abs(Math.round(v)) + 1; // the brush needs a positive whole number as its seed

const arch = ({ x, y, w, h }) => {
  const r = Math.min(h * 0.46, w * 0.4);
  return `M${x},${y + h}L${x},${y + r}C${x},${y + r * 0.3} ${x + w * 0.2},${y} ${x + w / 2},${y}`
    + `C${x + w * 0.8},${y} ${x + w},${y + r * 0.3} ${x + w},${y + r}L${x + w},${y + h}Z`;
};

// A row of books that stands on the floor of a niche. x and y are its lower left corner.
function row(c, x, y, sizes, seed) {
  sizes.forEach(([w, h], n) => {
    paintBook(c, x, y - h, w, h, COVERS[Math.floor(hash(n, seed, 81) * 8)], seed + n);
    x += w + 0.8;
  });
}

function sheet(c, x, y, w, h, a, lines = 5) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  sh(c, box(-w / 2, -h / 2, w, h), PAPER, { w: 1.2, tone: 0.5, seed: whole(x) });
  for (let i = 0; i < lines; i++) {
    const k = -h / 2 + (h * (i + 1)) / (lines + 1);
    ln(c, `M${-w * 0.36},${k}L${w * (i === lines - 1 ? 0.05 : 0.36)},${k}`, 0.9, '#9a7455');
  }
  c.restore();
}

// What belongs to each friend. Drawn inside the niche, in a space of 200 by 200 that stands on the floor.
const PROPS = {
  Luma: {
    wall: '#4a6275',
    paint(c) {
      sh(c, 'M52,-176C30,-170 26,-138 50,-130C36,-142 38,-164 52,-176Z', '#f8dc8c', { w: 1.2, tone: 0.4 });
      for (const [x, y, r] of [[-62, -120, 7], [-38, -164, 5], [72, -104, 5], [8, -184, 4], [-78, -76, 4], [-8, -158, 3]]) {
        star(c, x, y, r, '#f8dc8c');
      }
    },
  },
  Mori: {
    wall: '#9a5a45',
    paint(c) {
      row(c, -94, 0, [[17, 92], [14, 78], [20, 98], [15, 84]], 12);
      row(c, 56, 0, [[16, 82], [19, 96]], 31);
    },
  },
  Folio: {
    wall: '#8b7a4b',
    paint(c) {
      sheet(c, -62, -140, 34, 44, -0.16);
      sheet(c, 58, -132, 36, 46, 0.12);
      sheet(c, 4, -164, 30, 36, 0.05, 4);
      tomePaint(c, -92, -17, 60, 17, COVERS[1]);
    },
  },
  Pip: {
    wall: '#5f7d68',
    paint(c) {
      row(c, -96, 0, [[14, 74], [18, 90]], 44);
      row(c, 36, 0, [[17, 88], [14, 76], [18, 94], [13, 80]], 63);
    },
  },
  Nook: {
    wall: '#77638a',
    paint(c) {
      for (const x of [56, 80]) ln(c, `M${x},0L${x + 6},-196`, 5, '#5c3a20', 1.4);
      for (let y = -22; y > -190; y -= 27) ln(c, `M${57 - y * 0.03},${y}L${79 - y * 0.03},${y}`, 4.4, '#c8935a', 1.4);
      tomePaint(c, -94, -16, 46, 16, COVERS[6]);
      tomePaint(c, -90, -31, 40, 15, COVERS[2]);
    },
  },
  Nova: {
    wall: '#b07d3a',
    paint(c) {
      sh(c, el(0, -128, 62, 62), '#f3dca2', { w: 2, tone: 0.5 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const r = i % 3 ? 52 : 48;
        ln(c, `M${Math.cos(a) * r},${-128 + Math.sin(a) * r}L${Math.cos(a) * 57},${-128 + Math.sin(a) * 57}`, i % 3 ? 1.2 : 2.4, '#8a5a28');
      }
      ln(c, 'M0,-128L-30,-158M0,-128L22,-172', 2.6, '#6b4320');
    },
  },
  Inki: {
    wall: '#5b4a7c',
    paint(c) {
      const bottle = (x, k, s) => {
        c.save();
        c.translate(x, 0);
        c.scale(s, s);
        sh(c, 'M-15,0L-17,-24Q-17,-32 -7,-34L-7,-42L7,-42L7,-34Q17,-32 17,-24L15,0Z', k, { w: 1.6 });
        sh(c, box(-8, -50, 16, 9), '#b9844e', { w: 1.3 });
        c.restore();
      };
      bottle(-82, '#3f4f86', 0.95);
      bottle(84, '#8c3d52', 1.1);
      for (const [x, y, r] of [[-60, -150, 10], [-42, -164, 5], [-76, -132, 4], [66, -140, 7], [80, -154, 3]]) {
        sh(c, el(x, y, r, r * 0.9), '#33285a', { w: 0, seed: r });
      }
    },
  },
  Quill: {
    wall: '#8f4f5c',
    paint(c) {
      sheet(c, 4, -62, 150, 104, -0.02, 0);
      tomePaint(c, 44, -17, 54, 17, COVERS[4]);
    },
  },
};

function paintNiche(c, name, r) {
  const { wall, paint } = PROPS[name];
  const shapeOf = arch(r);
  sh(c, arch({ x: r.x - 8, y: r.y - 8, w: r.w + 16, h: r.h + 8 }), PALE, { unit: 1.6, w: 2.2, blots: 8, seed: whole(r.x) });
  sh(c, shapeOf, wall, { unit: 2, w: 1.8, blots: 12, tone: 1.1, seed: whole(r.x + r.y) });

  c.save();
  c.clip(new Path2D(shapeOf));
  // Deep inside it is darker.
  const g = c.createRadialGradient(r.x + r.w / 2, r.y + r.h * 0.72, r.h * 0.2, r.x + r.w / 2, r.y + r.h * 0.6, r.h * 0.95);
  g.addColorStop(0, 'rgba(255,226,160,.22)');
  g.addColorStop(0.5, 'rgba(60,24,20,0)');
  g.addColorStop(1, 'rgba(44,16,18,.5)');
  c.fillStyle = g;
  c.fillRect(r.x, r.y, r.w, r.h);
  c.translate(r.x + r.w / 2, r.y + r.h + 1);
  const k = Math.min(r.h / 205, r.w / 120);
  c.scale(k, k);
  paint(c);
  c.restore();
}

// `niches`: name, x, y, w, h. `title` and `page`: the places of the ribbon and of the sheet with the text.
export function paintCabinet({ w, h, dpr, niches, title, page }) {
  const cv = canvas(w * dpr, h * dpr);
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const mid = w / 2;
  const top = title.y + title.h;
  const foot = page.y + page.h * 0.5;

  // The carved top, the body, and two pillars.
  sh(
    c,
    `M18,${top + 10}C${w * 0.12},${top + 6} ${w * 0.16},${top - 24} ${w * 0.27},${top - 26}`
      + `C${w * 0.36},${top - 28} ${w * 0.38},6 ${mid},5C${w * 0.62},6 ${w * 0.64},${top - 28} ${w * 0.73},${top - 26}`
      + `C${w * 0.84},${top - 24} ${w * 0.88},${top + 6} ${w - 18},${top + 10}Z`,
    OAK,
    { unit: 3, w: 3, blots: 10, tone: 0.6 },
  );
  sh(c, box(14, top + 6, w - 28, foot - top), DARK, { unit: 3, w: 3, blots: 14, tone: 0.5 });
  for (let y = top + 60; y < foot; y += 58) ln(c, `M36,${y}Q${mid},${y + 5} ${w - 36},${y}`, 1.6, '#4a2413', 3);
  for (const x of [7, w - 29]) {
    sh(c, box(x, top + 16, 22, foot - top - 10), OAK, { unit: 2, w: 2.4, blots: 8, tone: 0.7 });
    ln(c, `M${x + 7},${top + 34}L${x + 7},${foot - 12}M${x + 15},${top + 34}L${x + 15},${foot - 12}`, 1.2, '#6b3f1f', 2);
  }
  sh(c, box(3, top + 2, w - 6, 16), PALE, { unit: 2, w: 2.4, blots: 6, tone: 0.6 });

  for (const n of niches) paintNiche(c, n.name, n);

  // The shelves, with a paper label for every name.
  for (const y of new Set(niches.map(n => n.y + n.h))) {
    sh(c, box(12, y, w - 24, 15), PALE, { unit: 2, w: 2.2, blots: 8, tone: 0.6, seed: whole(y) });
    c.fillStyle = 'rgba(40,16,10,.3)';
    c.fillRect(28, y + 16, w - 56, 7);
  }
  for (const n of niches) {
    const x = n.x + n.w / 2;
    const y = n.y + n.h + 3;
    const u = Math.min(52, n.w * 0.42);
    sh(c, `M${x - u},${y + 1}L${x + u},${y}L${x + u + 7},${y + 14}L${x + u - 1},${y + 28}L${x - u + 1},${y + 29}L${x - u - 7},${y + 14}Z`, PAPER, { w: 1.6, tone: 0.6, seed: whole(x) });
    for (const s of [-1, 1]) sh(c, el(x + s * (u - 1), y + 14, 2.2, 2.2), '#b98433', { w: 0.8 });
  }

  // Leaves hang over both ends of the carved top.
  for (const s of [-1, 1]) {
    const z = Math.min(1, w / 900);
    const at = u => [mid + s * (w / 2 - 22 - u * 190 * z), top + 4 - Math.sin(u * Math.PI) * 9 * z + (1 - u) ** 6 * 34 * z];
    ln(c, `M${at(0)}` + Array.from({ length: 14 }, (_, i) => `L${at((i + 1) / 14)}`).join(''), 2, '#6b4a28');
    for (let i = 0; i < 15; i++) {
      const [x, y] = at(i / 14);
      c.save();
      c.translate(x, y);
      c.rotate((s > 0 ? Math.PI : 0) + (i % 2 ? -0.75 : 0.8) * s + (hash(i, s, 93) - 0.5) * 0.5);
      const l = (20 + hash(i, s, 94) * 11) * z;
      sh(c, `M0,0Q${l * 0.4},${-l * 0.36} ${l},0Q${l * 0.4},${l * 0.36} 0,0Z`, ['#7f9558', '#c98544', '#a9532f', '#a3ab62'][(i * 3 + (s > 0 ? 1 : 0)) % 4], { w: 1.2, seed: i + 1 });
      c.restore();
    }
  }

  // A ribbon for the title.
  const { x: tx, y: ty, w: tw, h: th } = title;
  for (const s of [-1, 1]) {
    const e = mid + (s * tw) / 2;
    sh(c, `M${e - s * 16},${ty + 14}L${e + s * 38},${ty + 12}L${e + s * 24},${ty + th * 0.5 + 12}L${e + s * 40},${ty + th + 9}L${e - s * 16},${ty + th + 10}Z`, '#8d3322', { unit: 1.5, w: 2 });
  }
  sh(
    c,
    `M${tx},${ty + 5}Q${mid},${ty - 7} ${tx + tw},${ty + 5}L${tx + tw},${ty + th + 3}Q${mid},${ty + th - 9} ${tx},${ty + th + 3}Z`,
    '#b5452e',
    { unit: 2, w: 2.2, blots: 7 },
  );

  // The sheet of paper in front of it, where the friend of this moment is described.
  const p = page;
  c.save();
  c.shadowColor = 'rgba(40,16,10,.5)';
  c.shadowBlur = 16 * dpr;
  c.shadowOffsetY = 6 * dpr;
  c.fillStyle = PAPER;
  c.fillRect(p.x + 4, p.y + 4, p.w - 8, p.h - 10);
  c.restore();
  const edge = [];
  const go = (ax, ay, bx, by) => {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 9);
    for (let i = 0; i < n; i++) {
      edge.push([ax + ((bx - ax) * i) / n + (hash(i, ax, 91) - 0.5) * 3.4, ay + ((by - ay) * i) / n + (hash(i, ay, 92) - 0.5) * 3.4]);
    }
  };
  go(p.x, p.y, p.x + p.w, p.y + 2);
  go(p.x + p.w, p.y + 2, p.x + p.w - 2, p.y + p.h - 4);
  go(p.x + p.w - 2, p.y + p.h - 4, p.x + 2, p.y + p.h - 5);
  go(p.x + 2, p.y + p.h - 5, p.x, p.y);
  sh(c, [{ p: edge, closed: true }], '#fdf3d7', { unit: 2, w: 1.8, blots: 9, tone: 0.55, grain: 0.6 });

  // Leaves in its corner, as on the pages of the large book.
  c.save();
  c.translate(p.x + p.w - 20, p.y + p.h - 22);
  ln(c, 'M0,0C-40,4 -84,-6 -128,10', 1.8, '#7a5233');
  [[-20, 1, -2.4, 24], [-38, 2, 2.5, 22], [-58, 0, -2.5, 22], [-78, -1, 2.6, 20], [-100, 3, -2.6, 18], [-122, 9, 3, 16]].forEach(([x, y, a, l], i) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    sh(c, `M0,0Q${l * 0.4},${-l * 0.36} ${l},0Q${l * 0.4},${l * 0.36} 0,0Z`, ['#8fa069', '#c98544', '#bd6a3c', '#a8b070'][i % 4], { w: 1.1, line: SEPIA, seed: l });
    c.restore();
  });
  c.restore();
  warm(cv, c);
  return cv;
}

export const nichePath = r => new Path2D(arch(r));

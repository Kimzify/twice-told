/* The friends: painted characters cut from the character sheet.
   Each character is laid onto a soft mesh. `bend` moves vertices of that sheet, so a scarf
   ripples and a leg steps while the paint itself stays unchanged. All numbers are picture pixels.
   foot: point that stands on the ground.
   eyes: [x, y, half width, half height, how far the look reaches]. */

import { TAU, clamp, sm } from '../math.js';

export const SIZE = 0.3; // how large one picture pixel is in the room
export const HAT = [236, 104]; // where Quill stands, behind Inki's hat

export const STILL = {
  wind: 0.1,
  walk: 0,
  ph: 0,
  head: 0,
  lift: 0,
  swing: 0,
  both: 0,
  arms: 0,
  tool: 0,
  tilt: 0,
  ruffle: 0,
  curl: 0,
  flap: 0,
  lean: 0,
  squash: 0,
  shut: 0,
  look: [0, 0],
  tint: null,
};

export const bobbing = ph => -Math.abs(Math.sin(ph * TAU)) * 3.4;

export function step(ph, offset) {
  const a = (ph + offset) * TAU;
  return [Math.sin(a), Math.max(0, Math.cos(a))]; // [swing, lift]
}

export function turnBy(pt, cx, cy, angle, weight = 1) {
  if (weight < 0.001 || !angle) return;
  const a = angle * weight;
  const s = Math.sin(a);
  const k = Math.cos(a);
  const x = pt.x - cx;
  const y = pt.y - cy;
  pt.x = cx + x * k - y * s;
  pt.y = cy + x * s + y * k;
}

const LUMA_ARMS = [
  [
    [[160, 380], [184, 375], [183, 396], [173, 407], [169, 416], [162, 430], [161, 442], [150, 456], [118, 457], [112, 430], [137, 420], [150, 398]],
    [[184, 377], [182, 397], [174, 409]],
    [177, 386],
    1,
  ],
  [
    [[303, 368], [313, 382], [326, 395], [340, 415], [368, 425], [370, 440], [354, 457], [338, 459], [330, 445], [314, 429], [303, 413], [298, 400], [295, 385], [295, 368]],
    [[296, 370], [298, 398], [304, 413]],
    [301, 382],
    -1,
  ],
].map(([edge, seam, at, dir]) => ({
  edge,
  seam,
  bend(x, y, p, A, pt) {
    turnBy(pt, at[0], at[1], dir * (p.arms * 1.5 + Math.sin(A * 2 + dir) * 0.05 * (1 + p.arms)));
    turnBy(pt, 235, 348, p.head * 0.5);
  },
}));

// Mori's painted arms. The front one is only cut away: it is drawn fresh, because it must reach for books.
// The back one is a loose piece that swings, and goes behind the bookmark when both hands hold a book.
export const MORI_SHOULDER = [424, 320];
const MORI_ARMS = [
  {
    hidden: true,
    edge: [[422, 309], [430, 315], [441, 332], [449, 355], [456, 383], [459, 399], [463, 417], [449, 433], [439, 430], [439.5, 403], [438, 373], [435, 353], [431, 333]],
    seam: [[422, 309], [431, 333], [435, 353], [438, 373], [439, 403], [439, 430]],
  },
  {
    edge: [[267, 314], [276, 315], [278, 331], [276, 347], [273, 359], [259, 379], [243, 415], [238, 431], [233, 447], [216, 451], [207, 439], [208, 426], [219, 420], [230, 391], [246, 357], [257, 333]],
    seam: [[277, 315], [279, 331], [276, 349], [271, 363]],
    bend(x, y, p, A, pt) {
      turnBy(pt, 272, 322, -p.both * 1.5 + p.swing + Math.sin(A * 2) * 0.04);
    },
  },
];

export const CAST = {
  mori: {
    arms: MORI_ARMS,
    w: 462,
    h: 626,
    foot: [285, 615],
    eyes: [[301, 176, 14, 27, 30], [387, 153, 13, 25, 28]],
    bend(x, y, p, A, pt) {
      const edge = 265 - (y - 290) * 0.35;
      const d = clamp((edge - x) / 215);
      const t = d * sm(262, 305, y);
      if (t > 0) {
        turnBy(pt, 262, 292, (p.wind - 0.25) * 0.75, t);
        // The speed of the wave never changes. Wind only makes it larger: with a speed that depends on the
        // wind, every small change of the wind moves the whole wave at once, and the scarf shakes.
        pt.y += Math.sin(A * 5.4 - d * 4.4) * (5 + p.wind * 16) * t * d;
        pt.x += Math.sin(A * 2.7 - d * 3) * 5 * t * d;
      }
      const hair = sm(165, 60, x) * sm(300, 250, y);
      pt.y += Math.sin(A * 3.4 + x * 0.02) * (2 + p.wind * 7) * hair;
      pt.x += Math.sin(A * 2.7 + y * 0.02) * (2 + p.wind * 4) * hair;
      const low = sm(360, 610, y) * (1 - sm(0, 0.1, d));
      pt.x += Math.sin(p.ph * TAU) * 20 * p.walk * low;
      for (const [s, , o] of [[-1, 215, 0], [1, 362, 0.5]]) {
        const w = (s < 0 ? sm(300, 255, x) : sm(300, 340, x)) * sm(575, 600, y);
        if (w) {
          const q = step(p.ph, o);
          pt.x += q[0] * 17 * p.walk * w;
          pt.y -= q[1] * 15 * p.walk * w;
        }
      }
      turnBy(pt, 325, 278, p.head, sm(300, 245, y));
    },
  },
  gmori: {
    w: 639,
    h: 451,
    foot: [320, 440],
    eyes: [[306, 166, 14, 27, 30], [382, 139, 13, 25, 28]],
    bend(x, y, p, A, pt) {
      const t = sm(235, 120, x) * sm(255, 300, y) * sm(372, 345, y);
      pt.y += Math.sin(A * 2.2 - x * 0.02) * 4 * t;
      const hair = sm(175, 80, x) * sm(290, 240, y);
      pt.y += Math.sin(A * 2.6 + x * 0.02) * 3 * hair;
      turnBy(pt, 330, 335, p.head + Math.sin(A * 0.9) * 0.016, sm(345, 235, y));
    },
  },
  folio: {
    w: 507,
    h: 511,
    foot: [325, 503],
    eyes: [[306, 243, 11, 20, 28], [414, 223, 10, 19, 24]],
    smiles: 1,
    // The arm in the painting cannot move. It is painted over, and arms.js draws two that can.
    gone: {
      edge: [[195, 366], [203, 357], [214, 358], [232, 346], [240, 332], [252, 324], [268, 325], [279, 336], [280, 352], [273, 363], [262, 368], [251, 384], [236, 396], [218, 402], [203, 399], [195, 388]],
      seam: [[212, 352], [219, 366], [223, 384], [224, 404]],
    },
    bend(x, y, p, A, pt) {
      const out = Math.max(sm(205, 40, x), sm(130, 20, y)) * sm(365, 325, y);
      const a = Math.atan2(y - 260, x - 280);
      const r = Math.sin(A * 2.4 + a * 5) * (3 + p.ruffle * 9)
        + Math.sin(A * 19 + a * 8) * p.ruffle * 8
        + p.ruffle * 16;
      pt.x += Math.cos(a) * r * out;
      pt.y += Math.sin(a) * r * out;
      const bag = sm(232, 200, x) * sm(335, 365, y);
      turnBy(pt, 170, 345, Math.sin(p.ph * TAU) * 0.1 * p.walk + Math.sin(A * 1.8) * 0.018, bag);
      for (const [cx, cy, o, m] of [[255, 448, 0, sm(322, 300, x)], [380, 440, 0.5, sm(335, 350, x)]]) {
        const w = m * sm(cy, cy + 14, y) * sm(225, 236, x);
        if (w) {
          const q = step(p.ph, o);
          turnBy(pt, cx, cy, -q[0] * 0.5 * p.walk + (o ? 0.42 : 0) * (1 - p.walk), w);
          pt.y -= q[1] * 9 * p.walk * w;
        }
      }
    },
  },
  gfolio: {
    w: 460,
    h: 377,
    foot: [225, 366],
    eyes: [],
    // The hand on the right moves: it is taken out here, and arms.js draws it. What lies outside the book is cut away.
    gone: {
      edge: [[408, 289], [415, 283], [424, 280], [432, 283], [436, 293], [433, 305], [427, 314], [418, 319], [410, 317], [405, 310], [404, 297]],
      seam: [[431, 276], [427, 284], [420, 302], [413, 320]],
      paint: [128, 74, 38],
      cut: true,
    },
    bend(x, y, p, A, pt) {
      const out = Math.max(sm(160, 30, x), sm(90, 10, y)) * sm(262, 225, y);
      const a = Math.atan2(y - 200, x - 230);
      const r = Math.sin(A * 2.1 + a * 5) * 2.6 + p.ruffle * 16;
      pt.x += Math.cos(a) * r * out;
      pt.y += Math.sin(a) * r * out;
      pt.y += Math.sin(A * 1.3) * 2.4 * sm(225, 255, y) * sm(365, 330, y) * sm(195, 235, x);
      turnBy(pt, 250, 300, Math.sin(A * 0.8) * 0.014 + p.head, sm(300, 200, y));
    },
  },
  inki: {
    w: 497,
    h: 481,
    foot: [260, 472],
    eyes: [[235, 197, 25, 34, 25], [322, 185, 20, 32, 20]],
    bend(x, y, p, A, pt) {
      // A heavy knitted scarf: it hangs from the knot and swings slowly, more at the ends.
      const tail = sm(178, 60, x) * sm(300, 375, y);
      if (tail) {
        const far = clamp((178 - x) / 170);
        turnBy(pt, 180, 312, (p.wind - 0.12) * 0.4 + Math.sin(A * 1.25) * 0.03, tail);
        pt.y += Math.sin(A * 1.25 - 0.9 - far * 1.5) * 4 * far * tail;
      }
      turnBy(pt, 98, 52, Math.sin(A * 2.1) * 0.09 + p.wind * 0.2, sm(105, 40, x) * sm(150, 105, y));
      const arm = sm(368, 420, x) * sm(195, 235, y);
      pt.y -= p.lift * arm;
      turnBy(pt, 437, 222 - p.lift, p.swing + Math.sin(A * 2.3) * 0.05, sm(380, 402, x) * sm(205, 232, y));
      for (const [o, m] of [[0, sm(275, 250, x)], [0.5, sm(275, 300, x)]]) {
        const w = m * sm(415, 455, y) * (1 - tail);
        if (w) {
          const q = step(p.ph, o);
          pt.x += q[0] * 13 * p.walk * w;
          pt.y -= q[1] * 12 * p.walk * w;
        }
      }
      turnBy(pt, 262, 262, p.head, sm(290, 235, y) * (1 - sm(380, 400, x) * sm(205, 232, y)));
    },
  },
  luma: {
    w: 429,
    h: 538,
    foot: [228, 528],
    // The arms are loose pieces behind the coat: outline, coat edge to redraw, turning point, direction.
    arms: LUMA_ARMS,
    eyes: [[187, 238, 14, 26, 29], [280, 221, 13, 25, 27]],
    bend(x, y, p, A, pt) {
      pt.x += Math.sin(A * 2.2) * 4 * sm(385, 470, y) * sm(485, 460, y) * sm(200, 225, x) * sm(305, 285, x);
      for (const [o, m] of [[0, sm(235, 220, x)], [0.5, sm(235, 250, x)]]) {
        const w = m * sm(486, 505, y);
        const q = step(p.ph, o);
        pt.x += q[0] * 9 * p.walk * w;
        pt.y -= q[1] * 9 * p.walk * w;
      }
      turnBy(pt, 235, 348, p.head + Math.sin(A * 1.1) * 0.018, sm(372, 325, y));
    },
  },
  pip: {
    fine: 1,
    w: 434,
    h: 499,
    foot: [262, 490],
    eyes: [[190, 207, 18, 34, 36], [294, 185, 17, 32, 34]],
    bend(x, y, p, A, pt) {
      const far = Math.hypot(x - 224, y - 208);
      const q = step(p.ph, 0);
      const r = step(p.ph, 0.5);
      const calm = 1 - p.walk;
      turnBy(pt, 214, 372, -0.5 * calm + (-0.42 + q[0] * 0.5) * p.walk, sm(226, 206, x) * sm(362, 384, y) * sm(172, 180, far));
      pt.y -= q[1] * 12 * p.walk * sm(226, 206, x) * sm(380, 430, y);
      turnBy(
        pt,
        252,
        380,
        0.34 * calm + (0.3 - r[0] * -0.5) * p.walk,
        sm(236, 252, x) * sm(376, 396, y) * (1 - sm(346, 358, x) * sm(412, 402, y)),
      );
      pt.y -= r[1] * 12 * p.walk * sm(236, 252, x) * sm(396, 440, y);
      turnBy(
        pt,
        316,
        352,
        p.tool + Math.sin(A * 2.2) * 0.03,
        sm(308, 326, x) * sm(235, 262, y) * sm(171, 182, far) * sm(410, 396, y),
      );
      turnBy(pt, 95, 235, Math.sin(A * 2) * 0.012, sm(160, 90, x) * sm(260, 200, y));
    },
  },
  nook: {
    w: 498,
    h: 429,
    foot: [245, 420],
    eyes: [[268, 297, 31, 38, 25], [370, 299, 26, 36, 21]],
    bend(x, y, p, A, pt) {
      pt.x += Math.sin(A * 2.2) * 5 * sm(352, 420, y) * sm(350, 365, x);
      for (const [o, m] of [[0, sm(165, 140, x)], [0.5, sm(335, 348, x) * sm(400, 385, x)]]) {
        const w = m * sm(376, 396, y);
        const q = step(p.ph, o);
        pt.x += q[0] * 14 * p.walk * w;
        pt.y -= q[1] * 11 * p.walk * w;
      }
      const up = (420 - y) / 420;
      pt.x += p.tilt * 70 * Math.pow(clamp(up), 1.5);
      pt.y += Math.sin(A * 1.6 + 0.6) * 1.6 * sm(250, 232, y) + Math.sin(A * 1.6 + 1.5) * 1.8 * sm(135, 115, y);
    },
  },
  feather: {
    w: 386,
    h: 445,
    foot: [12, 415],
    eyes: [[112, 248, 11, 19, 20]],
    bend(x, y, p, A, pt) {
      const u = clamp((415 - y) / 415);
      pt.x += (Math.sin(A * 1.7) * 9 + p.curl * 40) * u * u;
      pt.y += Math.sin(A * 1.7 + 1) * 4 * u * u;
      const c = sm(345, 375, y) * sm(30, 70, x);
      turnBy(pt, 30, 385, Math.sin(A * 2) * 0.07, c);
    },
  },
  nova: {
    w: 439,
    h: 500,
    foot: [285, 482],
    eyes: [[186, 137, 13, 25, 26], [270, 118, 12, 24, 25]],
    bend(x, y, p, A, pt) {
      const cape = sm(150, 70, x) * sm(285, 400, y);
      pt.x += Math.sin(A * 2.4 - y * 0.02) * (7 + p.wind * 10) * cape;
      pt.y += Math.sin(A * 2.9 - x * 0.03) * 6 * cape;
      const low = sm(0, 14, y - (470 - (x - 150) * 0.27)) * sm(165, 185, x);
      for (const [o, m] of [[0, sm(305, 290, x)], [0.5, sm(305, 320, x)]]) {
        const q = step(p.ph, o);
        pt.x += q[0] * 9 * p.walk * low * m;
        pt.y -= q[1] * 6 * p.walk * low * m;
      }
    },
  },
  tome: {
    w: 718,
    h: 130,
    foot: [358, 118],
    eyes: [],
    bend(x, y, p, _A, pt) {
      const u = Math.abs(x - 358) / 358;
      const v = Math.pow(u, 1.5);
      pt.y -= p.flap * 115 * v;
      pt.x = 358 + (x - 358) * (1 - Math.abs(p.flap) * 0.13 * u);
    },
  },
};

export const CHARACTER_NAMES = Object.keys(CAST);

export function deformPoint(part, x, y, params, A) {
  const pt = { x, y };
  part.bend(x, y, params, A, pt);
  return pt;
}

export function hatAt(x, y, s) {
  return [x + (HAT[0] - CAST.inki.foot[0]) * s, y - (CAST.inki.foot[1] - HAT[1]) * s];
}

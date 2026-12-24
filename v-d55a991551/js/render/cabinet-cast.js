/* The friends alive in their cabinet: they breathe, blink, look at the mouse, and play their act.
   Positions are measured in a niche of 200 by 205 that stands on the floor, as in cabinet.js. */

import { TAU, clamp, lerp, pulse } from '../math.js';
import { REST } from '../animation/antics.js';
import { blink } from './brush.js';
import { nichePath } from './cabinet.js';
import { CAST } from './cast.js';
import { ground } from './draw-scene.js';
import { enact, poseAt } from './flair.js';
import { also, perform } from './stage-gl.js';

const SIZES = { luma: 0.262, mori: 0.238, folio: 0.262, pip: 0.275, nook: 0.272, nova: 0.278, inki: 0.272, feather: 0.3 };

// How far the lowest foot of the picture is below the point where the friend stands.
const LIFT = { pip: 11, nova: 7, folio: 4 };

// How many pixels one unit is. In a narrow niche of a phone the friend may be cut a little less than the props.
export const unitOf = r => Math.min(r.h / 205, r.w / 120);

const sand = A => c => {
  for (let i = 0; i < 7; i++) {
    const e = (A * 0.9 + i / 7) % 1;
    c.fillStyle = i % 2 ? '#b96f1c' : '#f2bd55';
    c.beginPath();
    c.arc(lerp(243, 256, e) + Math.sin(i * 9) * 2.4, lerp(232, 314, e * e), 3, 0, TAU);
    c.fill();
  }
};

function one(f, r, o) {
  const name = f.art;
  const k = unitOf(r);
  const s = SIZES[name];
  const x = name === 'feather' ? REST[0] : (CAST[name].foot[0] - CAST[name].w / 2) * s * 0.85;
  const X = r.x + r.w / 2 + x * k;
  const Y = r.y + r.h - 1;
  const hop = (LIFT[name] || 2) + 13 * pulse(o.hop, 0.15, 0.75);
  const a = poseAt(name, o.u);

  // They look at the mouse, or around when there is none.
  const eye = [o.mouse ? o.mouse[0] - X : Math.sin(o.clock * 0.5 + o.seed) * r.w, (o.mouse ? o.mouse[1] : Y) - (Y - 90 * k)];
  const far = Math.hypot(...eye) + 60 * k;
  const look = [(eye[0] / far) * 1.1, (eye[1] / far) * 0.8];
  const p = {
    A: o.clock + o.seed * 1.7,
    blink: blink(o.clock, o.seed * 3 + 5),
    look,
    head: look[0] * 0.05,
    squash: pulse(o.hop, 0, 0.16) * 0.6 + pulse(o.hop, 0.75, 1) * 0.6,
    flip: 1,
  };
  if (name === 'nova') p.over = sand(o.clock);

  if (name !== 'feather') {
    const up = (a.dy || 0) - hop;
    also(c => {
      c.save();
      c.translate(X + (a.dx || 0) * k, Y);
      c.scale(k, k);
      ground(c, 0, -1, 46 * (1 + up / 130), 0.34 * (1 + up / 110));
      c.restore();
    });
  }
  enact(name, X, Y - hop * k, p, s, o.u, { k, clock: o.clock, shine: 1 });

  // The niche is dark until its light goes on, and a little darker while somebody else is chosen.
  if (o.dark > 0.004) {
    also(c => {
      c.fillStyle = `rgba(42,18,16,${o.dark})`;
      c.fill(nichePath(r));
    });
  }
}

// `moods[i]`: u (moment of the act), hop, dark, seed. The chosen friend is drawn last, in front of the others.
export function drawCast(c, { friends, niches, moods, active, clock, mouse }) {
  const list = friends.map((f, i) => i).sort((a, b) => (a === active) - (b === active));
  for (const i of list) one(friends[i], niches[i], { ...moods[i], seed: i, clock, mouse });
  perform(c);
}

// Where everything stands, for the size of the window.
export function planCabinet(vw, vh, names) {
  const narrow = vw < 700;
  const w = Math.min(1010, vw - (narrow ? 12 : 48));
  const side = narrow ? 27 : 54;
  const gap = narrow ? 11 : 30;
  const title = { w: Math.min(w * (narrow ? 0.62 : 0.4), 360), h: narrow ? 38 : 48, y: narrow ? 20 : 24 };
  title.x = (w - title.w) / 2;
  const page = { w: Math.min(w - (narrow ? 20 : 170), 700), h: narrow ? 196 : 142 };
  page.x = (w - page.w) / 2;
  const top = title.y + title.h + (narrow ? 34 : 38);
  const step = narrow ? 42 : 48; // from the floor of a niche to the next niche
  const nw = (w - side * 2 - gap * 3) / 4;
  const nh = clamp((Math.min(vh - 28, 830) - top - page.h - step * 2) / 2, 104, narrow ? 124 : 218);
  const niches = names.map((name, i) => ({
    name,
    x: side + (i % 4) * (nw + gap),
    y: top + ((i / 4) | 0) * (nh + step),
    w: nw,
    h: nh,
  }));
  page.y = top + (nh + step) * 2 - 4;
  return { w, h: page.y + page.h + 8, niches, title, page, narrow };
}

/* The timeline: every picture is worked out from one number, T (seconds). */

import { hash, io, lerp, prog, pulse, soft, within } from '../math.js';
import { currentStory, state } from '../state.js';
import { bobbing } from '../render/cast.js';
import { freeAt, heldAt } from './hands.js';

export const order = [...Array(20).keys()];
export const READ = 9.25;
export const DESK = 985;
export const AGAIN = 14.8;
export const ROUND = 1.5;
export const READS = [0.28, 0.68]; // in every round, the book lies under Folio's hands between these moments
export const PEER = [0.86, 1.24]; // and then Pip looks at it
export const CH = 1.32;
export const NOOK_TOP = 86; // how high a load stands on Nook
export const FOLIO = 1054;
export const PIP = 1314;
export const PIP_HOME = 1400; // on the first page: under the table, left of the pile of books (pile.css)
export const LUMA = 1195;
export const INKI = 1450; // places at the table while they read

export const launch = i => 2.1 + i * 0.25;
export const land = i => launch(i) + 1.05;

// Folio opens the books one by one and passes them to Pip: slowly at first, then faster and faster.
export const STEPS = [0, 1.6, 1.25, 0.75, 0.48, 0.34, 0.26, 0.2, ...Array(12).fill(0.15)].reduce(
  (list, v) => [...list, (list.at(-1) || 0) + v],
  [],
);

export const reads = j => READ + (4.3 * STEPS[j]) / STEPS[19];
export const stay = j => Math.max(0.07, (reads(Math.min(19, j + 1)) - reads(Math.min(18, j))) * 0.8);
export const passes = j => reads(j) + stay(j);
export const looks = j => passes(j) + 0.28;
export const puts = j => looks(j) + stay(j);
export const rests = j => puts(j) + 0.5;
export const leave = i => reads(19 - i) - 0.36; // j=0 is the top of Nook's pile

export const winners = (st = state) => (st.K.none ? 0 : currentStory(st).results.length);

export const rounds = (t, st = state) => Math.max(0, Math.floor((Math.min(t, st.K.S4) - AGAIN) / ROUND + 1e-6));
export const waits = (t, st = state) => t >= AGAIN && t < st.K.S4;
export const inRound = (t, st = state) => t - AGAIN - rounds(t, st) * ROUND;
export const inPile = (j, t, st = state) => (((j - rounds(t, st)) % 20) + 20) % 20; // 0 is the lowest book of the finished pile

export const pulls = (r, st = state) => st.K.S4 + 1 + (winners(st) - 1 - r) * 0.5;
export const goHome = (i, st = state) =>
  st.K.S4 + (st.K.none ? 2.3 : 1.15 + winners(st) * 0.5) + (19 - inPile(19 - i, st.K.S4, st)) * 0.035;

export function times(st = state) {
  const ending = st.ending;
  const late = ending === 'slow' ? 27 : 1.5 + currentStory(st).seconds;
  const S4 = AGAIN + Math.max(0, Math.ceil((late - AGAIN) / ROUND - 1e-6)) * ROUND;
  const none = ending === 'none';
  const S5 = S4 + 3.4;
  const S7 = S5 + 1.95;
  return {
    none,
    S4,
    S5,
    S6: S5 + 0.95,
    S7,
    W: [S7 + 0.35, S7 + 1.15, S7 + 1.65, S7 + 2.45], // write the title, dip, write the author, done
    END: none ? S4 + 5.2 : S7 + 3.2,
  };
}

export function written(t, st = state) {
  const [a, b, c, d] = st.K.W;
  return t < b ? 0.5 * prog(t, a, b) : 0.5 + 0.5 * prog(t, c, d);
}

// Follow points in time: [seconds, x, y]. Gives place, speed and steps walked.
export function way(t, keys) {
  const at = time => {
    let i = 0;
    while (i < keys.length - 2 && time >= keys[i + 1][0]) i++;
    const a = keys[i];
    const b = keys[i + 1];
    const e = soft(prog(time, a[0], b[0]));
    return [lerp(a[1], b[1], e), lerp(a[2], b[2], e), i, e];
  };
  const [x, y, i, e] = at(t);
  const [x2, y2] = at(t + 0.03);
  let d = 0;
  for (let k = 0; k < i; k++) d += Math.abs(keys[k + 1][1] - keys[k][1]);
  d += Math.abs(keys[i + 1][1] - keys[i][1]) * e;
  return { x, y, vx: (x2 - x) / 0.03, vy: (y2 - y) / 0.03, ph: d / 62 };
}

export function nookAt(t) {
  const n = way(t, [
    [0, 1040, 1150],
    [0.55, 1040, 1150],
    [1.8, 858, 1136], // leaves room for Folio at the last shelf
    [READ - 1.3, 858, 1136],
    [READ - 0.5, 862, 1140],
    [99, 862, 1140],
  ]);
  const busy = within(t, 1.9, READ - 1.35, 0.4);
  n.x += Math.sin(t * 3.3) * 11 * busy;
  n.busy = busy;
  return n;
}

export const held = t => order.filter(i => t >= land(i) && t < leave(i)).length;

export const jolt = t =>
  order.reduce((sum, i) => {
    const d = t - land(i);
    return d > 0 && d < 0.5 ? sum + Math.exp(-d * 9) * Math.cos(d * 20) : sum;
  }, 0);

export function stackAt(i, t, st = state) {
  const n = nookAt(t);
  const u = st.pile[i] / st.pile.total;
  const k = held(t) / 20;
  const lean =
    (Math.sin(t * 2.9) * 20 + Math.sin(t * 4.7) * 7 - n.vx * 0.12)
    * Math.pow(u, 1.5)
    * (0.35 + 0.65 * k)
    * (1 + 1.5 * pulse(t, READ - 1.4, READ - 0.4));
  const bob = n.vx ? bobbing(n.ph) * CH : 0;
  return {
    x: n.x + lean + (hash(i, 3, 1) - 0.5) * 8 + 2,
    y: n.y - NOOK_TOP * CH - st.pile[i] + bob + jolt(t) * 2.4 * (1 - u * 0.4),
    rot: lean * 0.0042 + (hash(i, 7, 2) - 0.5) * 0.05,
  };
}

// Folio holds a book here, in front of the body. It stands upright, as in the painting.
export const openSpot = () => ({ x: FOLIO + 34, y: DESK - 20, size: 1, rot: 0, up: 1, z: 5 });
export const glassSpot = () => ({ x: PIP - 96, y: DESK - 5, size: 1.35, rot: 0.03, z: 5 });

// The second pile stands on the floor beside the table. When a book is pulled out, the ones above drop.
export function doneAt(j, t, st = state) {
  const thick = idx => st.found[19 - idx].w + 0.5;
  const at = inPile(j, t, st);
  let y = 0;
  let shakes = 0;
  for (let k = 0; k < 20; k++) {
    if (inPile(k, t, st) < at) y += thick(k);
  }
  y += thick(j) / 2;
  const u = y / st.second.total;
  y = 1138 - y;
  if (waits(t, st) && at > 0) {
    y += thick(rounds(t, st) % 20) * Math.pow(prog(inRound(t, st), 0.04, 0.26), 2);
  }
  for (let r = 0; r < winners(st); r++) {
    const g = pulls(r, st);
    const k = 19 - st.rankOf.indexOf(r);
    if (inPile(k, t, st) < at) y += thick(k) * Math.pow(prog(t, g + 0.06, g + 0.24), 2);
    shakes += pulse(t, g - 0.05, g + 0.4);
  }
  return {
    x: 1565 + (hash(j, 5, 1) - 0.5) * 9 + Math.sin(t * 3.1) * 5 * u * u + Math.sin(t * 38) * 3 * shakes * u,
    y,
    rot: (hash(j, 6, 1) - 0.5) * 0.06,
    size: 1,
    z: -0.5 + at * 0.001,
  };
}

export function stageAt(r, st = state) {
  const n = st.view.narrow ? st.cam.w * 0.3 : 245;
  return [
    { x: 1200, y: 560, size: 2.5 },
    { x: 1200 - n, y: 610, size: 1.8 },
    { x: 1200 + n, y: 610, size: 1.8 },
  ][r];
}

export const blend = (a, b, e, hop = 0) => ({
  x: lerp(a.x, b.x, e),
  y: lerp(a.y, b.y, e) - Math.sin(e * Math.PI) * hop,
  size: lerp(a.size ?? 1, b.size ?? 1, e),
  rot: lerp(a.rot || 0, b.rot || 0, e),
  up: lerp(a.up || 0, b.up || 0, e),
  z: b.z ?? a.z ?? 0,
});

// Where book i is, how far it is open, and what it does. up: 1 stands as on the shelf, 0 lies flat.
export function bookAt(i, t, st = state) {
  const s = st.found[i];
  const r = st.rankOf[i];
  const j = 19 - i;
  const home = { x: s.x, y: s.y, rot: 0, size: 1, z: 0, up: 1 };
  const L = launch(i);
  const go = (a, b, t0, t1, hop) => blend(a, b, soft(prog(t, t0, t1)), hop);

  if (t < L) return null;
  if (t < land(i)) {
    const free = freeAt(i);
    if (t < free) return heldAt(i, t, st);
    const q = soft(prog(t, free, land(i)));
    const p = blend(heldAt(i, free, st), { ...stackAt(i, land(i), st), size: 1 }, q, 130);
    p.rot += Math.sin(q * Math.PI) * (i % 2 ? 0.7 : -0.7);
    p.z = 3;
    return { ...p, open: 0 };
  }

  const a = leave(i);
  const b = reads(j);
  const c = passes(j);
  const d = looks(j);
  const e = puts(j);
  const f = rests(j);

  if (t < a) return { ...stackAt(i, t, st), size: 1, open: 0, z: -i * 0.001 };
  if (t < b) return { ...go(stackAt(i, a, st), openSpot(), a, b, 90), open: 0, z: 5 };
  if (t < c) return { ...openSpot(), open: 1, reading: 1 };
  if (t < d) {
    const p = go(openSpot(), glassSpot(), c, d, 52);
    p.rot += Math.sin(prog(t, c, d) * Math.PI) * 0.35;
    return { ...p, open: 1, z: 6 };
  }
  if (t < e) return { ...glassSpot(), open: 1, page: soft(prog(t, d, e)) };
  if (t < f) {
    const p = go(glassSpot(), doneAt(j, f, st), e, f, 200);
    p.rot += Math.sin(prog(t, e, f) * Math.PI) * 0.8;
    return { ...p, open: 1 - soft(prog(t, e, e + 0.18)), z: 6 };
  }

  if (waits(t, st) && inPile(j, t, st) === 0) {
    const x = inRound(t, st);
    const t0 = t - x;
    const fly = (from, to, p, q, h, w) => {
      const v = go(from, to, t0 + p, t0 + q, h);
      v.rot += Math.sin(prog(x, p, q) * Math.PI) * w;
      v.z = 6;
      return v;
    };
    if (x < READS[0]) return { ...fly(doneAt(j, t0, st), openSpot(), 0, READS[0], 170, -0.7), open: 0 };
    if (x < READS[1]) return { ...openSpot(), open: 1, reading: 1 };
    if (x < PEER[0]) return { ...fly(openSpot(), glassSpot(), READS[1], PEER[0], 52, 0.35), open: 1 };
    if (x < PEER[1]) return { ...glassSpot(), open: 1, page: soft(prog(x, ...PEER)) };
    return { ...fly(glassSpot(), doneAt(j, t0 + ROUND, st), PEER[1], ROUND, 190, 0.8), open: 1 - soft(prog(x, PEER[1], PEER[1] + 0.14)) };
  }

  if (r < winners(st)) {
    const g = pulls(r, st);
    const from = doneAt(j, Math.min(t, g), st);
    if (t < g) return { ...from, open: 0 };
    if (r === 0 && t >= st.K.S5) return null;
    const out = soft(prog(t, g, g + 0.13));
    const side = { ...from, x: from.x - 74 * out, z: 8 - r };
    const to = stageAt(r, st);
    const q = io(prog(t, g + 0.12, g + 0.8));
    return {
      ...blend(side, { ...to, y: to.y + Math.sin(t * 1.8 + r) * 6, rot: Math.sin(t * 1.2 + r * 2) * 0.03, z: 9 - r }, q, 60),
      open: soft(prog(t, g + 0.2, g + 0.6)),
      glow: prog(t, g, g + 0.2) * (r ? 0.6 : 1),
      stars: prog(t, g + 0.6, g + 1.1),
    };
  }

  const h = goHome(i, st);
  if (t < h) return { ...doneAt(j, t, st), open: 0 };
  if (t >= h + 1.15) return null;
  return { ...blend(doneAt(j, h, st), home, io(prog(t, h, h + 1.15)), 90), open: 0 };
}

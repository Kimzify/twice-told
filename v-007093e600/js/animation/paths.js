/* Character movement paths: planned fresh for every search based on the 20 chosen shelf books. */

import { clamp, io, lerp, prog, soft } from '../math.js';
import { state } from '../state.js';
import { DESK, FOLIO, LUMA, PIP, PIP_HOME, READ, launch, way } from './timeline.js';

const FOLIO_STEP = 56; // how far Folio stands from the books
const FOLIO_JUMP = 64; // the upper book is higher than Folio can reach
export const COMES = 0.3; // seconds before the first of two books Folio arrives
export const GOES = 0.33; // and leaves this long after it, with the second one still in the hands

export const PIP_STEP = 104; // how far Pip stands from the book under the glass

const STILL_MOTION = { air: 0, rise: 0, walk: 0, ph: 0, vx: 0 };

export function planPaths(st = state) {
  const at = k => st.found.filter((_, i) => i % 4 === k);
  const when = k => [0, 1, 2, 3, 4].map(n => launch(n * 4 + k));

  // Mori stands beside each book, with the front shoulder below it, and faces the outer wall.
  st.stops = at(0).map(s => {
    const dir = s.x > 1200 ? 1 : -1;
    return { x: s.x - dir * 56, dir };
  });
  const m = st.stops.map(s => s.x);
  const w = when(0);

  // Jumps: [start, end, x, y, x2, y2, height of the jump]
  const leaps = [
    [0.4, 0.95, 1215, 1142, 1490, 1136, 95],
    [0.95, 1.3, 1490, 1136, 1620, 1136, 0],
    [1.3, w[0] - 0.34, 1620, 1136, m[0], 606, 60],
  ];
  for (let k = 1; k < 5; k++) {
    leaps.push([w[k - 1] + 0.3, w[k] - 0.34, m[k - 1], 606, m[k], 606, m[k - 1] > 1200 && m[k] < 1200 ? 170 : 80]);
  }
  leaps.push(
    [w[4] + 0.42, READ - 2, m[4], 606, 960, 1136, 130],
    [READ - 2, READ - 1.75, 960, 1136, 1040, 1136, 0],
    [READ - 1.75, READ - 1.2, 1040, 1136, 1215, 1142, 70],
  );
  st.leaps = leaps;

  // Two books at every stop, one above the other. Folio always looks at them, and walks forwards.
  let from = 820;
  const below = at(3);
  st.folioStops = at(2).map((s, n) => {
    const mid = (s.x + below[n].x) / 2;
    const dir = mid < from ? -1 : 1;
    from = mid - dir * FOLIO_STEP;
    const at = launch(n * 4 + 2);
    return { x: from, dir, at, goes: at + (n === 4 ? 0.64 : GOES) }; // at the last stop there is time to throw first
  });
  st.paths = {
    // Pip stops a step away from the book, because the glass goes between them.
    pip: [
      [0, PIP_HOME, 1136],
      [0.7, PIP_HOME, 1136],
      ...at(1).flatMap((s, n) => [
        [when(1)[n] - 0.5, s.x + PIP_STEP, 1136],
        [when(1)[n] + 0.12, s.x + PIP_STEP, 1136],
      ]),
      [READ - 1.8, 1592, 1136],
      [99, 1592, 1136],
    ],
    folio: [
      [0, 820, 1136],
      [1.75, 820, 1136],
      ...st.folioStops.flatMap(s => [
        [s.at - COMES, s.x, 1136],
        [s.goes, s.x, 1136],
      ]),
      [READ - 1.55, 930, 1136],
      [99, 930, 1136],
    ],
    // Luma never goes to the shelves. Luma rises above the table and gives everybody light.
    luma: [
      [0, 1264, DESK],
      [1.5, 1264, DESK],
      [2.9, LUMA, 805],
      [999, LUMA, 805],
    ],
  };
}

// A jump between two places: x, y and how high in the air (0 to 1).
export function hopTo(t, a, b, x, y, x2, y2, h) {
  const e = prog(t, a, b);
  return {
    x: lerp(x, x2, e),
    y: lerp(y, y2, e) - Math.sin(e * Math.PI) * h,
    air: Math.sin(e * Math.PI),
    rise: Math.cos(e * Math.PI),
  };
}

export function walker(t, keys) {
  const p = way(t, keys);
  return { ...STILL_MOTION, ...p, walk: clamp(Math.abs(p.vx) / 90), ph: p.ph * 1.2 };
}

export function folioAt(t, st = state) {
  if (t < 1.15) return { ...STILL_MOTION, x: 1112, y: DESK };
  if (t < 1.75) return { ...STILL_MOTION, ...hopTo(t, 1.15, 1.75, 1112, DESK, 820, 1136, 80), turn: -1 };
  if (t < READ - 1.55) {
    const w = walker(t, st.paths.folio);
    const k = st.folioStops.findLastIndex(s => t >= s.at - COMES);
    const here = st.folioStops[k];
    const next = st.folioStops[k + 1]?.dir ?? 1;
    const u = here ? prog(t, here.at - 0.22, here.at + 0.2) : 0;
    const air = Math.sin(u * Math.PI);
    return {
      ...w,
      y: w.y - FOLIO_JUMP * air,
      jump: air,
      since: here ? t - here.at : -9,
      // 1 looks to the right, -1 to the left. Between them the hands cross over softly.
      turn: here ? lerp(here.dir, next, soft(prog(t, here.goes, here.goes + 0.14))) : next,
    };
  }
  return { ...STILL_MOTION, ...hopTo(t, READ - 1.55, READ - 0.95, 930, 1136, FOLIO, DESK, 90) };
}

export function pipAt(t, st = state) {
  const s = st.K.S4 + 0.1;
  if (t < READ - 1.8) return walker(t, st.paths.pip);
  if (t < s) return { ...STILL_MOTION, ...hopTo(t, READ - 1.8, READ - 1.1, 1592, 1136, PIP, DESK, 120) };
  return { ...STILL_MOTION, ...hopTo(t, s, s + 0.6, PIP, DESK, 1468, 1140, 50) };
}

export function lumaAt(t, st = state) {
  const l = way(t, st.paths.luma);
  const down = st.K.S4 + 2.5;
  const q = io(prog(t, down, down + 1.1));
  const float = soft(prog(t, 1.5, 1.9)) * (1 - q);
  return {
    x: lerp(l.x, 1245, q),
    y: lerp(l.y, DESK, q) + Math.sin(st.A * 1.9) * 7 * float,
    vx: l.vx * (1 - q),
    float,
  };
}

export function moriAt(t, st = state) {
  const leaps = st.leaps;
  let k = leaps[0];
  for (const l of leaps) {
    if (t >= l[0]) k = l;
  }
  const e = prog(t, k[0], k[1]);
  const on = t > k[0] && t < k[1];
  const run = on && !k[6];
  const q = run ? e : soft(e);
  return {
    x: lerp(k[2], k[4], q),
    y: lerp(k[3], k[5], q) - Math.sin(e * Math.PI) * k[6],
    dir: Math.sign(k[4] - k[2]),
    air: on && !run ? Math.sin(e * Math.PI) : 0,
    run,
    ph: Math.abs(lerp(k[2], k[4], q) - k[2]) / 58,
    rise: on && !run ? Math.cos(e * Math.PI) + (k[3] - k[5]) / 500 : 0,
    land: Math.min(...leaps.filter(l => t >= l[1]).map(l => t - l[1]), 9),
  };
}

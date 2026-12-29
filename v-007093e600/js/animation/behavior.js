/* Being alive: every friend looks at what happens and never stands quite still. */

import { clamp, hash, lerp, prog, pulse, soft } from '../math.js';
import { state } from '../state.js';
import { folioAt, lumaAt, moriAt, pipAt } from './paths.js';
import { AGAIN, PIP_HOME, READ, bookAt, launch, nookAt, pulls, reads, rounds, winners } from './timeline.js';

// Something worth looking at. `n` changes about once a second, so everyone chooses anew independently.
export function sight(n, s, t, st = state) {
  const r = hash(n, s, 31);
  const S4 = st.K.S4;
  const spot = o => o && [o.x, o.y - 60];

  if (t <= 0.02) {
    return r < 0.3 ? null : r < 0.55 ? [480, 760] : r < 0.7 ? [1215, 1080] : r < 0.85 ? [1264, 900] : [PIP_HOME, 1050];
  }
  if (t < 1.5) return [lerp(700, 1264, prog(t, 0.1, 1)), 880];
  if (t < READ - 0.9) {
    if (r < 0.62) {
      const i = clamp(Math.floor((t - launch(0)) / (launch(1) - launch(0))) - Math.floor(r * 9), 0, 19);
      const b = bookAt(i, t, st);
      return b ? [b.x, b.y] : spot(nookAt(t));
    }
    return r < 0.74 ? spot(moriAt(t, st)) : r < 0.86 ? spot(lumaAt(t, st)) : r < 0.94 ? spot(pipAt(t, st)) : null;
  }
  if (t < S4) {
    if (r < 0.75 && t >= AGAIN) {
      const b = bookAt(19 - (rounds(t, st) % 20), t, st);
      return b && [b.x, b.y - 14];
    }
    if (r < 0.75) {
      let j = 19;
      while (j > 0 && t < reads(j) - 0.2) j--;
      const b = bookAt(19 - Math.max(0, j - (r < 0.3 ? 1 : 0)), t, st);
      return b && [b.x, b.y - 14];
    }
    return r < 0.85 ? spot(lumaAt(t, st)) : r < 0.93 ? spot(folioAt(t, st)) : null;
  }
  if (st.K.none) {
    return t < S4 + 1.6
      ? spot(pipAt(t, st))
      : t < S4 + 3.6
        ? [lerp(1565, r * 2000, prog(t, S4 + 2.3, S4 + 3.6)), 800]
        : [1200, 1300];
  }
  for (let k = 0; k < winners(st); k++) {
    if (t > pulls(k, st) - 0.1) {
      const b = bookAt(st.rankOf.indexOf(k), t, st);
      if (b) return [b.x, b.y];
    }
  }
  return t < pulls(0, st) ? spot(pipAt(t, st)) : r < 0.5 ? [1200, 600] : null;
}

export function gaze(x, y, t, s, st = state) {
  const c = t > 0.02 ? t : st.A;
  const P = 0.85 + hash(s, 3, 32) * 0.5;
  const u = c / P + s * 0.31;
  const n = Math.floor(u);
  const to = idx => {
    const p = sight(idx, s, t, st);
    if (!p) return [0, 0];
    const dx = p[0] - x;
    const dy = p[1] - y;
    const d = Math.hypot(dx, dy) + 60;
    return [dx / d, dy / d];
  };
  const a = to(n - 1);
  const b = to(n);
  const q = soft(clamp(((u - n) * P) / 0.17));
  return [lerp(a[0], b[0], q), lerp(a[1], b[1], q)];
}

// Small things a body does while it waits: a hop, a tilt, a stretch.
export function fidget(s, A = state.A) {
  const P = 2.5 + hash(s, 1, 41) * 1.5;
  const u = A / P + s * 0.43;
  const n = Math.floor(u);
  const x = (u - n) * P;
  const k = hash(n, s, 42);
  const b = (a, z) => pulse(x, a, z);

  if (k < 0.3) return { hop: b(0.35, 0.65) * 9 + b(0.72, 0.92) * 4, tilt: 0, squash: b(0.15, 0.36) * 0.55 + b(0.64, 0.74) * 0.4 };
  if (k < 0.6) return { hop: 0, tilt: b(0.2, 1.3) * 0.09 * (k < 0.45 ? 1 : -1), squash: 0 };
  if (k < 0.8) return { hop: 0, tilt: 0, squash: -b(0.2, 1.1) * 0.45 + b(1.05, 1.3) * 0.3 };
  return { hop: 0, tilt: Math.sin(x * 9) * 0.035 * b(0.2, 1.2), squash: 0 };
}

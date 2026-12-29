/* Inki and Quill beside the open book, where they write the title page. They are drawn on a sheet above the page,
   so the letters never shine through them. */

import { clamp, io, lerp, prog, pulse } from '../math.js';
import { $, state } from '../state.js';
import { DESK, INKI } from '../animation/timeline.js';
import { SIZE, hatAt } from './cast.js';
import { enact } from './flair.js';
import { act, perform } from './stage-gl.js';

let penSheet = null;
let penCtx = null;
let topUsed = false;

export function drawWriters(dpr, t, viewEl, penPosition) {
  if (!penSheet) {
    penSheet = $('#pen');
    penCtx = penSheet.getContext('2d');
  }
  const on = !state.K.none && t >= state.K.S6 && state.big;
  if (!on && !topUsed) return;
  if (penSheet.width !== viewEl.width || penSheet.height !== viewEl.height) {
    penSheet.width = viewEl.width;
    penSheet.height = viewEl.height;
  }
  penCtx.setTransform(1, 0, 0, 1, 0, 0);
  penCtx.clearRect(0, 0, penSheet.width, penSheet.height);
  topUsed = Boolean(on);
  if (!on) return;

  penCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = state.view.narrow;
  const R = state.bookRect;
  const cam = state.cam;
  const s = n ? 0.2 : (0.3 - 0.06 * (1 - prog(R.x, 70, 190))) * clamp(R.h / 560, 0.7, 1.15);
  const half = 250 * s;
  // Where there is little room beside the book, Inki stands lower, so that the story stays readable.
  const tight = n ? 0 : 1 - prog(R.x, 70, 190);
  const spot = n ? { x: R.x + R.w - half - 6, y: R.y + R.h - 16 } : { x: Math.max(half * 0.9, R.x - half * 0.72), y: R.y + R.h + 4 + tight * 62 };
  const [a, b, c, d] = state.K.W;

  // Inki jumps from the table to the side of the page.
  const e = prog(t, state.K.S6, state.K.S7 - 0.1);
  const q = io(e);
  const x = lerp(state.view.w / 2 + (INKI - cam.x) * cam.s, spot.x, q);
  const y = lerp(state.view.h / 2 + (DESK - cam.y) * cam.s, spot.y, q) - Math.sin(q * Math.PI) * state.view.h * 0.2;
  const z = lerp(0.25 * cam.s, s, q);
  const alpha = n ? 1 - prog(t, d + 0.1, state.K.END - 0.1) : 1;
  if (alpha <= 0) return;

  const [hx, hy] = hatAt(x, y, z);
  const dip = pulse(t, (b + c) / 2 - 0.12, (b + c) / 2 + 0.22) + pulse(t, state.K.S7 - 0.15, state.K.S7 + 0.1) + pulse(t, d + 0.55, d + 0.75);
  const inki = {
    squash: dip * 0.7 + pulse(t, state.K.S7 - 0.15, state.K.S7 + 0.15),
    rot: e < 1 ? Math.sin(e * Math.PI) * 0.12 : 0,
    wind: e < 1 ? 0.6 : 0.1,
    look: t > a && t < d ? [0.9, -0.9] : [0.2, 0],
    shut: t > d + 0.5 && t < d + 0.8 ? 0.95 : 0,
    alpha,
  };

  let out = 0;
  let m = null;
  if (t > state.K.S7 - 0.1 && t < state.K.END - 0.02) {
    m = penPosition();
    out =
      t < a
        ? io(prog(t, state.K.S7 - 0.1, a))
        : t < b
          ? 1
          : t < c
            ? Math.abs(io(prog(t, b, c)) * 2 - 1)
            : t < d
              ? 1
              : 1 - io(prog(t, d, state.K.END - 0.05));
  }

  const writes = (t > a && t < b) || (t > c && t < d);
  const fx = m ? lerp(hx, m.x, out) : hx;
  const fy = (m ? lerp(hy, m.y, out) : hy) - Math.sin(out * Math.PI) * 40 * (n ? 0.6 : 1) + (writes ? Math.sin(t * 31) * 1.6 : 0);
  const feather = {
    rot: lerp(Math.sin(state.A * 0.9) * 0.03, 0.05 + (writes ? Math.sin(t * 23) * 0.05 : 0), out),
    curl: writes ? Math.sin(t * 23) * 0.25 : 0,
    look: out > 0.5 ? [-0.5, 0.8] : [0, 0],
    shut: t >= state.K.END - 0.1 ? 0.95 : 0,
    alpha,
  };

  if (out < 0.06) {
    // When the page is written they rest beside the book, and wake up when the mouse comes.
    const beside = (name, who, px, py, p) => {
      if (t < state.K.END) return act(name, px, py, p, z);
      state.standing.set(who, { who, name, x: px, y: py, size: z, flip: 1, onPage: true });
      const u = state.turns.get(who)?.u;
      if (!u) return act(name, px, py, p, z);
      return enact(name, px, py, { ...p, shut: 0 }, SIZE, u, { k: z / SIZE, clock: state.A, ink: '#e9ab3f', aside: 48 });
    };
    beside('feather', 'Quill', hx, hy, feather);
    beside('inki', 'Inki', x, y, inki);
  } else {
    act('inki', x, y, inki, z);
    act('feather', fx, fy, feather, lerp(z, z * 1.1, out));
  }
  perform(penCtx);
}

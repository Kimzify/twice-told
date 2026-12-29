/* The large book with the answer: it flies out of the room, opens, and its pages turn. */

import { io, lerp, prog } from '../math.js';
import { $, currentStory, state } from '../state.js';
import { order, stageAt } from '../animation/timeline.js';
import { COVERS, cover } from './books.js';

export function drawBig(c, t) {
  const big = state.big;
  if (state.K.none || t < state.K.S5 || !big) return;
  const res = currentStory().results[0];
  const i = order.find(idx => state.rankOf[idx] === 0);
  const e = io(prog(t, state.K.S5, state.K.S6));
  const o = io(prog(t, state.K.S6, state.K.S7));
  const from = stageAt(0);
  const cam = state.cam;
  const R = state.bookRect;
  const sx = state.view.w / 2 + (from.x - cam.x) * cam.s;
  const sy = state.view.h / 2 + (from.y - cam.y) * cam.s;

  c.fillStyle = `rgba(52,26,14,${0.34 * e})`;
  c.fillRect(0, 0, state.view.w, state.view.h);

  const k = lerp(0.16, 1, e);
  const cx = lerp(sx, R.x + R.w / 2, e);
  const cy = lerp(sy, R.y + R.h / 2, e) - Math.sin(e * Math.PI) * 30;
  const { half, h, pad } = big;
  const shift = state.view.narrow ? 0 : -(1 - o) * (half / 2);

  c.save();
  c.translate(cx, cy);
  c.scale(k, k);
  c.rotate((1 - e) * -0.12);
  if (state.view.narrow) c.translate(-half / 2, 0);
  else c.translate(shift, 0);

  const g = c.createRadialGradient((half * (1 - o)) / 2, 0, h * 0.2, (half * (1 - o)) / 2, 0, h * 1.05);
  g.addColorStop(0, 'rgba(255,222,140,.6)');
  g.addColorStop(1, 'rgba(255,222,140,0)');
  c.fillStyle = g;
  c.fillRect(-half * 1.8, -h * 1.1, half * 3.6, h * 2.2);

  const img = (cv, x, w) => {
    c.save();
    c.translate(x, 0);
    c.scale(w, 1);
    c.drawImage(cv, -pad, -h / 2 - pad, half + pad * 2, h + pad * 2);
    c.restore();
  };
  img(big.right, 0, 1);

  const art = cover(res.title, res.author, COVERS[state.found[i].col]);
  const a = Math.cos(o * Math.PI);
  const leftIn = (w, cv = big.left) => {
    c.save();
    c.scale(w, 1);
    c.drawImage(cv, -half - pad, -h / 2 - pad, half + pad * 2, h + pad * 2);
    c.restore();
  };

  if (!state.view.narrow) {
    if (a > 0) img(art, 0, Math.max(0.001, a));
    else leftIn(Math.max(0.001, -a));
  } else if (a > 0) {
    img(art, 0, Math.max(0.001, a));
  }

  if (state.flip < 1) {
    const f = Math.cos(io(state.flip) * Math.PI);
    if (f > 0) img(big.leafR, 0, Math.max(0.001, f));
    else if (!state.view.narrow) leftIn(Math.max(0.001, -f), big.leafL);
  }
  c.restore();
}

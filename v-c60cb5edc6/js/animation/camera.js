/* Camera framing across the library room and evening dusk transition. */

import { clamp, io, lerp, prog, soft } from '../math.js';
import { state } from '../state.js';
import { READ } from './timeline.js';

export const ROOM_W = 2400;
export const ROOM_H = 1350;
const FLOOR = 1150; // where the friends on the floor stand
const PILE = h => (h > 640 ? 84 : 52); // the height of the books on a phone, with the room under them: two rows, or one

export function camera(t, st = state) {
  const aspect = st.view.w / st.view.h;
  const narrow = st.view.narrow;
  const fit = (x, y, h, w) => ({ x, y, h: Math.max(h, w / aspect) });

  // Phones: the friends on the floor stand right above the pile of books (pile.css), also on a low one.
  const start = fit(1245, 700, 900, 600);
  if (narrow) start.y = FLOOR - (st.view.h / 2 - PILE(st.view.h)) * (start.h / st.view.h);

  const shots = narrow
    ? [
        [0, start],
        [1.1, start],
        [2.2, fit(1780, 760, 900, 600)],
        [3, fit(1640, 740, 900, 600)],
        [READ - 4.4, fit(700, 740, 900, 600)],
        [READ - 3.1, fit(640, 780, 900, 600)],
        [READ - 1.8, fit(820, 800, 900, 600)],
        [READ - 0.9, fit(860, 800, 900, 600)],
        [READ, fit(1193, 862, 640, 350)],
      ]
    : [
        [0, fit(1085, 850, 800, 1260)],
        [0.9, fit(1085, 850, 800, 1260)],
        [2.5, fit(1200, 690, 1270, 1900)],
        [READ - 2, fit(1170, 700, 1240, 1850)],
        [READ, fit(1200, 868, 650, 1130)],
      ];

  const read = shots.at(-1)[1];
  const pick = narrow ? fit(1480, 800, 900, 500) : fit(1240, 800, 930, 1290);
  const endShot = fit(1200, narrow ? 760 : 828, narrow ? 880 : 850, narrow ? 580 : 1080);

  shots.push(
    [st.K.S4, read],
    [st.K.S4 + 0.9, pick],
    [st.K.S4 + (narrow ? 2 : 2.5), pick],
    [st.K.S4 + (narrow ? 3 : 3.7), endShot],
    [999, endShot],
  );

  let i = 0;
  while (i < shots.length - 2 && t >= shots[i + 1][0]) i++;
  const e = io(prog(t, shots[i][0], shots[i + 1][0]));
  const p = shots[i][1];
  const q = shots[i + 1][1];
  const h = Math.min(Math.exp(lerp(Math.log(p.h), Math.log(q.h), e)), ROOM_H, ROOM_W / aspect);
  const w = h * aspect;

  return {
    x: clamp(lerp(p.x, q.x, e), w / 2, ROOM_W - w / 2),
    y: clamp(lerp(p.y, q.y, e), h / 2, ROOM_H - h / 2),
    h,
    w,
    s: st.view.h / h,
  };
}

export function dusk(t, st = state) {
  return soft(prog(t, 0.9, 3.2)) * (st.K.none ? 1 - soft(prog(t, st.K.S4 + 1.6, st.K.S4 + 4.4)) : 1);
}

/* Hands: how a book really leaves the shelf. Mori reaches up, closes a hand around the book, pulls it
   out, holds it with both hands and throws it. The hand is planned first, and the book follows it. */

import { hash, lerp, prog, pulse, soft, within } from '../math.js';
import { state } from '../state.js';
import { folioAt } from './paths.js';
import { PEER, READ, READS, inRound, launch, looks, order, passes, reads, rounds, waits } from './timeline.js';

export const GRIP = 0.26; // where the hand holds a book: this part of its height below the middle
export const THROW = 0.3; // seconds between leaving the shelf and leaving Mori's hands

// The four stops of one round: Mori, Pip, and twice Folio, who takes two books at every stop.
export const byMori = i => i % 4 === 0;
export const byFolio = i => i % 4 > 1;
const FOLIO_THROW = { 2: 0.21, 3: 0.38 };
const FOLIO_LATE = 0.1; // the lower book waits until the hand is back from the throw

// Where Mori's front hand is. `w`: how much the arm follows it. `both`: the second hand helps.
export function moriReach(t, st = state) {
  const k = st.stops.findIndex((_, n) => t > launch(n * 4) - 0.46 && t < launch(n * 4) + 0.5);
  if (k < 0) return null;
  const { x, dir } = st.stops[k];
  const i = k * 4;
  const s = st.found[i];
  const L = launch(i);
  const grip = { x: s.x, y: s.y + s.h * GRIP - 3 * soft(prog(t, L - 0.14, L)) };
  const hold = { x: x + 66 * dir, y: 566 };
  const high = { x: x + 84 * dir, y: 508 };
  const p = soft(prog(t, L, L + 0.17));
  const q = prog(t, L + 0.17, L + THROW) ** 2;
  return {
    i,
    dir,
    w: soft(prog(t, L - 0.44, L - 0.2)) * (1 - soft(prog(t, L + THROW + 0.02, L + 0.48))),
    both: soft(prog(t, L - 0.02, L + 0.12)) * (1 - prog(t, L + THROW, L + 0.4)),
    closed: t > L - 0.17 && t < L + THROW,
    up: 1 - p,
    x: lerp(lerp(grip.x, hold.x, p) + Math.sin(p * Math.PI) * 12 * dir, high.x, q),
    y: lerp(lerp(grip.y, hold.y, p), high.y, q),
    rot: dir * (0.07 * soft(prog(t, L - 0.14, L)) + Math.sin(p * Math.PI) * 0.22 - q * 0.35),
  };
}

// The short nudge while a book is being pulled, before it is free.
export function tugAt(i, t) {
  const L = launch(i) + (i % 4 === 3 ? FOLIO_LATE : 0);
  const from = L - (byFolio(i) ? 0.08 : 0.14);
  return {
    y: -3 * soft(prog(t, from, L)),
    rot: (byMori(i) ? Math.sign(state.stops[i / 4].dir) : i % 4 === 1 ? -1 : state.folioStops[i >> 2].dir) * 0.07 * soft(prog(t, from, L))
      + (hash(i, 4, 8) - 0.5) * 0.05 * pulse(t, L - 0.24, L - 0.12),
  };
}

export const freeAt = i => launch(i) + (byMori(i) ? THROW : byFolio(i) ? FOLIO_THROW[i % 4] : 0.14);

// A book that has left the shelf but is still in somebody's hands.
export function heldAt(i, t, st = state) {
  const s = st.found[i];
  const L = launch(i);
  if (byMori(i)) {
    const r = moriReach(t, st);
    const size = 1 + 0.12 * soft(prog(t, L, L + 0.17));
    const d = s.h * GRIP * size;
    return { x: r.x + Math.sin(r.rot) * d, y: r.y - Math.cos(r.rot) * d, rot: r.rot, size, z: 3, up: 1, open: 0 };
  }
  if (byFolio(i)) {
    const r = folioGrip(i, t, st);
    const size = 1 + 0.1 * soft(prog(t, L + 0.1, L + 0.25));
    const d = s.h * GRIP * size;
    return { x: r.x + Math.sin(r.rot) * d, y: r.y - Math.cos(r.rot) * d, rot: r.rot, size, z: 3, up: 1, open: 0 };
  }
  const e = soft(prog(t, L, L + 0.14)); // Pip stands on the right of the book
  return { x: s.x + 22 * e, y: s.y - 3 + 10 * e, rot: -0.07 - 0.12 * e, size: 1 + 0.1 * e, z: 3, up: 1, open: 0 };
}

// The hand of Folio that holds book i. One hand does it all: it takes the upper book in a jump, throws it,
// and then takes the lower one. The other arm would have to cross the whole body, and that looks wrong.
export function folioGrip(i, t, st = state) {
  const s = st.found[i];
  const high = i % 4 === 2;
  const L = launch(i) + (high ? 0 : FOLIO_LATE);
  const free = freeAt(i);
  const b = folioAt(t, st);
  const dir = st.folioStops[i >> 2].dir;
  const grip = { x: s.x, y: s.y + s.h * GRIP - 3 * soft(prog(t, L - 0.08, L)) };
  const hold = high ? { x: b.x + 58 * b.turn, y: b.y - 74 } : { x: b.x + 60 * b.turn, y: b.y - 46 };
  const top = { x: b.x + 55 * b.turn, y: b.y - 88 };
  const p = soft(prog(t, L, L + (high ? 0.12 : 0.15)));
  const q = prog(t, free - 0.09, free) ** 2;
  return {
    i,
    w: soft(prog(t, L - (high ? 0.32 : 0.14), L - 0.05)) * (1 - soft(prog(t, free + 0.01, free + (high ? 0.1 : 0.2)))),
    closed: t > L - 0.06 && t < free,
    x: lerp(lerp(grip.x, hold.x, p) + Math.sin(p * Math.PI) * 8 * b.turn, top.x, q),
    y: lerp(lerp(grip.y, hold.y, p), top.y, q),
    rot: dir * 0.07 * soft(prog(t, L - 0.08, L)) + b.turn * (Math.sin(p * Math.PI) * 0.16 + 0.1 * p - q * 0.4),
  };
}

// What the hand does at the shelves: null, or where it is and how much the arm follows it.
export function folioTakes(t, st = state) {
  if (t < 1.75 || t > READ - 1.55) return null;
  let best = null;
  for (const i of order) {
    if (!byFolio(i) || t < launch(i) - 0.34 || t > freeAt(i) + 0.24) continue;
    const r = folioGrip(i, t, st);
    if (!best || r.w > best.w) best = r;
  }
  return best;
}

// Folio sits at the table and reads, with the book in both hands. `i`: the book from the library, or null when
// it is Folio's own brown one. `page`: the page that turns now, from right (0) to left (1). `hand`: how far the
// free hand has gone for it (0 holds the book, 1 is at the page). `give`: the push to Pip.
export const sits = (t, st = state) => t < 0.95 || (t > READ - 0.74 && t < st.K.S4) || t > st.K.S4 + 2.7;

const turnOver = u => ({
  hand: soft(prog(u, 0.02, 0.3)) * (1 - soft(prog(u, 0.62, 0.92))),
  page: soft(prog(u, 0.3, 0.76)),
});

export function folioReads(t, st = state) {
  const own = { i: null, give: 0, ...turnOver((st.A % 5.4) / 1.5) };
  if (t < reads(0) || t >= st.K.S4) return own;
  if (waits(t, st)) {
    const x = inRound(t, st);
    if (x < READS[0] || x > PEER[0]) return { i: null, give: 0, hand: 0, page: 0 };
    return {
      i: 19 - (rounds(t, st) % 20),
      give: pulse(x, READS[1] - 0.06, PEER[0]),
      ...turnOver(prog(x, READS[0], READS[1])),
    };
  }
  const j = order.findLastIndex(n => t >= reads(n));
  if (t > looks(j)) return { i: null, give: 0, hand: 0, page: 0 };
  const [start, end] = [reads(j), passes(j)];
  if (end - start > 0.3) {
    return { i: 19 - j, give: pulse(t, end - 0.06, end + 0.2), ...turnOver(prog(t, start, end)) };
  }
  // Too fast to read: the pages run through the fingers.
  const busy = within(t, reads(3), looks(19), 0.2);
  return { i: 19 - j, give: 0, hand: busy * (0.86 + 0.14 * Math.sin(t * 22)), page: (t * 4.6) % 1 };
}

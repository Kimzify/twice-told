/* Every friend has an act of their own when the mouse is over them, or a finger touches them: on the first page
   all of them, and beside the open book Inki and Quill. While a search is shown nobody reacts. */

import { advanceTurn, beginTurn, newTurn } from '../animation/antics.js';
import { canvas } from '../render/brush.js';
import { CAST } from '../render/cast.js';
import { toPicture } from '../render/stage-gl.js';
import { $, state } from '../state.js';

const probe = canvas(1, 1).getContext('2d', { willReadFrequently: true });
const NEAR = 22; // picture pixels: a thin feather or a leg does not need an exact hit
let over = null;
let place = null;

const placeNow = () => (state.T === 0 ? 'library' : state.T >= state.K.END && !state.K.none ? 'book' : null);

// Is there paint of this friend under the point?
function hits({ name, x, y, size, flip }, X, Y) {
  const k = CAST[name];
  const [px, py] = toPicture(name, X, Y, { x, y, size, flip });
  if (px < -NEAR || py < -NEAR || px > k.w + NEAR || py > k.h + NEAR) return false;
  const z = k.img.width / k.w;
  probe.clearRect(0, 0, 1, 1);
  probe.drawImage(k.img, (px - NEAR) * z, (py - NEAR) * z, NEAR * 2 * z, NEAR * 2 * z, 0, 0, 1, 1);
  return probe.getImageData(0, 0, 1, 1).data[3] > 70;
}

function friendAt(e) {
  if (!place || !state.artReady || e.target.closest('form, button, a')) return null;
  const r = $('#stage').getBoundingClientRect();
  const { cam, view } = state;
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  const room = [cam.x + (x - view.w / 2) / cam.s, cam.y + (y - view.h / 2) / cam.s];
  return [...state.standing.values()].reverse().find(f => hits(f, ...(f.onPage ? [x, y] : room)))?.who ?? null;
}

const turnOf = who => {
  if (!state.turns.has(who)) state.turns.set(who, newTurn());
  return state.turns.get(who);
};

export function stepHover(dt, quiet) {
  const now = quiet ? null : placeNow();
  if (now !== place) {
    place = now;
    over = null;
    state.turns.clear();
    state.standing.clear();
  }
  for (const [who, turn] of state.turns) advanceTurn(turn, who, dt, over === who);
}

export function initHover() {
  const stage = $('#stage');
  stage.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const who = friendAt(e);
    if (who && who !== over) beginTurn(turnOf(who));
    over = who;
  });
  stage.addEventListener('pointerleave', () => { over = null; });
  stage.addEventListener('pointerdown', e => {
    const who = friendAt(e);
    if (who) beginTurn(turnOf(who));
  });
}

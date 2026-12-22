/* Thumbs up or down under an answer. The server adds the vote to the saved search. Not shown when the person
   asked us not to save the story, and not in the preview: then there is nothing to add a vote to. */

import { createElement, state } from '../state.js';
import { send as tell } from './server.js';
import { problem, track } from './track.js';

const THUMB = 'M7 10.5v9H3.8v-9zM7 10.5l3.6-7c1.4 0 2.4 1 2.4 2.4V9h5.2c1.3 0 2.2 1.1 2 2.4l-1 6.3c-.2 1-1 1.8-2.1 1.8H7';
const NOTE = 'Your answer helps me to make the search better.';
const SAID = { up: 'Saved. Good to know, thank you.', down: 'Saved. Thank you, this helps too.' };
const WRONG = 'It could not be saved. Please try again.';
const OLD = 'This answer is not saved any more. Search again to rate it.';

const votes = new Map(); // "search id, scene": up or down
let sending = false;

function thumb(vote, label) {
  const b = createElement('button', '', `thumb ${vote}`);
  b.type = 'button';
  b.dataset.vote = vote;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="${THUMB}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  return b;
}

const sceneNow = () => (state.K.none ? null : state.shown);
const keyNow = () => `${state.live.id},${sceneNow()}`;

function show(message = '') {
  const vote = votes.get(keyNow());
  for (const box of document.querySelectorAll('.rate')) {
    box.hidden = !state.live.id;
    for (const b of box.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', b.dataset.vote === vote);
    }
    box.querySelector('small').textContent = message || (vote ? SAID[vote] : NOTE);
  }
}

export const refreshFeedback = () => show();

async function send(vote) {
  const key = keyNow();
  if (sending || votes.get(key) === vote) return;
  sending = true;
  const before = votes.get(key);
  votes.set(key, vote);
  show('Saving…');
  let wrong = '';
  let why = '';
  try {
    const reply = await tell('/api/feedback', { id: state.live.id, vote, scene: sceneNow() });
    if (!reply.ok) [wrong, why] = [reply.status === 404 ? OLD : WRONG, reply.status];
  } catch {
    [wrong, why] = [WRONG, 'offline'];
  }
  sending = false;
  if (wrong) problem('thumb', { why });
  else track('thumb', { vote, scene: key.endsWith('null') ? 'none' : state.shown + 1 });
  if (wrong) {
    if (before) votes.set(key, before);
    else votes.delete(key);
  }
  // The person may look at another scene by now. Its box must not get this message.
  show(key === keyNow() ? wrong : '');
}

export function initFeedback() {
  for (const box of document.querySelectorAll('.rate')) {
    const row = createElement('div');
    row.append(createElement('span', box.dataset.ask), thumb('up', 'Yes, a good answer'), thumb('down', 'No, not a good answer'));
    const note = createElement('small');
    note.setAttribute('role', 'status');
    box.append(row, note);
    box.onclick = e => {
      const b = e.target.closest('.thumb');
      if (b) send(b.dataset.vote);
    };
  }
  show();
}

/* Thumbs up or down under an answer, and the saving of the story when the person ticked that before the search.
   Without the tick, nothing goes to our server: the thumb is only counted in the visitor statistics.
   A saved story can be deleted on the privacy page. Not shown in the preview. */

import { createElement, state } from '../state.js';
import { remember, send as tell } from './server.js';
import { problem, track } from './track.js';

const THUMB = 'M7 10.5v9H3.8v-9zM7 10.5l3.6-7c1.4 0 2.4 1 2.4 2.4V9h5.2c1.3 0 2.2 1.1 2 2.4l-1 6.3c-.2 1-1 1.8-2.1 1.8H7';
const THANKS = 'Thanks!';
const WRONG = 'Try again';

const votes = new Map(); // scene (or null when nothing was shown): up or down
let search = null; // the receipt of the search that these votes are about
let voting = false;

const sceneNow = () => (state.K.none ? null : state.shown);

function thumb(vote, label) {
  const b = createElement('button', '', `thumb ${vote}`);
  b.type = 'button';
  b.onclick = () => rate(vote);
  b.dataset.vote = vote;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="${THUMB}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  return b;
}

function show(message = '') {
  const vote = votes.get(sceneNow());
  for (const box of document.querySelectorAll('.rate')) {
    box.hidden = !state.live.receipt;
    for (const b of box.querySelectorAll('.thumb')) b.setAttribute('aria-pressed', b.dataset.vote === vote);
    box.querySelector('.label').textContent = message || (vote ? THANKS : box.dataset.ask);
  }
}

// Called for every scene that is shown. A new receipt means a new search.
export function refreshFeedback() {
  if (state.live.receipt !== search) {
    search = state.live.receipt;
    votes.clear();
    if (search && state.live.save) save();
  }
  show();
}

// Asks the server. Gives the reply, or nothing when it went wrong.
async function post(path, body, what) {
  let why = 'offline';
  try {
    const reply = await tell(path, body);
    if (reply.ok || reply.status === 404) return reply; // 404: the person has deleted this story
    why = reply.status;
  } catch {
    // Offline.
  }
  problem(what, { why });
  return null;
}

const sendVote = (scene, vote, id) => post('/api/feedback', { id, vote, scene }, 'thumb');

async function rate(vote) {
  const scene = sceneNow();
  const before = votes.get(scene);
  if (voting || before === vote) return;
  votes.set(scene, vote);
  track('thumb', { vote, scene: scene === null ? 'none' : scene + 1 });
  show();
  if (!state.live.id) return; // not saved, or not yet: then save() sends it
  const mine = search;
  voting = true;
  const reply = await sendVote(scene, vote, state.live.id);
  voting = false;
  if (reply || mine !== search) return;
  if (before) votes.set(scene, before);
  else votes.delete(scene);
  show(scene === sceneNow() ? WRONG : '');
}

async function save() {
  const mine = search;
  const reply = await post('/api/keep', { receipt: mine }, 'save');
  const id = reply?.ok && (await reply.json()).id;
  if (!id) return;
  remember(id); // also when a new story has started: this one is saved
  if (mine !== search) return;
  state.live.id = id;
  for (const [scene, vote] of [...votes]) await sendVote(scene, vote, id);
}

export function initFeedback() {
  for (const box of document.querySelectorAll('.rate')) {
    const thumbs = createElement('div', '', 'thumbs');
    const label = createElement('span', '', 'label');
    label.setAttribute('role', 'status');
    thumbs.append(label, thumb('up', 'Yes'), thumb('down', 'No'));
    box.append(thumbs);
  }
  show();
}

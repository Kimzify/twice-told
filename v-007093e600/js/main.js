/* Entry point: loads the example data, paints the library, wires the page, and runs the frame loop. */

import { state } from './state.js';
import { bindBooks, getStarArt, getTomes } from './render/books.js';
import { forgetPages } from './render/glass.js';
import { getStool, getTableArt, getTwigArt } from './render/furniture.js';
import { initLibrary, newSearch } from './render/library.js';
import { loadCastArt } from './render/stage-gl.js';
import { initCoffee } from './ui/coffee.js';
import { initBrand } from './ui/brand.js';
import { initFeedback } from './ui/feedback.js';
import { initFriends } from './ui/friends.js';
import { initLive } from './ui/live-search.js';
import { fill, frame, home, initPage, layout, start } from './ui/page.js';
import { plan } from './ui/results-book.js';
import { initShare } from './ui/share-card.js';
import { initStoryForm } from './ui/story-form.js';
import { problem, watchForErrors } from './ui/track.js';

// The server marks the page as live and gives the real size of the library.
// Without it, the page is the preview, and keeps the numbers that match its saved searches.
export function readLibrary(dataset) {
  if (dataset.live !== 'true') return null;
  return { scenes: Number(dataset.scenes), books: Number(dataset.books), unit: dataset.unit || 'books' };
}

// The same order as the original page: the room, the painted sprites, then the characters.
export function prepareArt(artUrl = 'assets/characters') {
  initLibrary();
  getTomes();
  getTableArt();
  getStool();
  getTwigArt();
  getStarArt();
  return loadCastArt(artUrl, bindBooks);
}

async function main() {
  watchForErrors();
  state.data = await (await fetch('data/examples.json')).json();
  state.library = readLibrary(document.body.dataset) ?? state.library;

  prepareArt().catch(e => problem('pictures', { why: e?.name ?? 'unknown' }));
  initBrand();
  initCoffee();
  initStoryForm();
  initShare();
  initFriends();
  initFeedback();
  initPage();

  newSearch();
  plan();
  layout();
  fill();
  document.fonts?.ready.then(() => state.big && (state.big.covers.clear(), forgetPages()));
  requestAnimationFrame(function loop(now) {
    frame(now);
    requestAnimationFrame(loop);
  });

  if (document.body.dataset.live === 'true') initLive({ plan, fill, start, home, layout });
}

if (typeof window !== 'undefined' && !window.__TWICE_TOLD_TEST__) main();

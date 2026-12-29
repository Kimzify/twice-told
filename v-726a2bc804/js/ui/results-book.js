/* The page around the painting: captions, timeline chapters, open result book, and UI sync. */

import { $, askedStory, createElement, currentStory, state } from '../state.js';
import { AGAIN, READ, times, written } from '../animation/timeline.js';
import { refreshFeedback } from './feedback.js';
import { hint, measure } from './story-form.js';
import { click } from './track.js';

const languageOf = text => (/[\u067e\u0686\u0698\u06af\u06a9\u06cc]/u.test(text) ? 'fa' : '');

// The same rule as dir="auto": the first letter decides.
const startsRight = text => /^\P{L}*[\u0590-\u08ff]/u.test(text);

// The novels print chapter names in capitals. Keep only Roman numbers that way.
export function placeName(p) {
  return p
    .replace(/\.$/, '')
    .replace(/^[IVXLC]+$/, 'Chapter $&')
    .replace(/[A-Z]{2,}/g, w =>
      /^[IVXLC]+$/.test(w) ? w : /^(AND|OF|THE|IN)$/.test(w) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase(),
    )
    .replace(/(\p{Ll}['\u2019])S\b/gu, '$1s')
    .replace(/: the/, ': The');
}

export function formatLibraryCaption(library = state.library) {
  return `${library.scenes.toLocaleString('en')} scenes from ${library.books} ${library.unit}`;
}

export function CHAPTERS(st = state) {
  return st.K.none
    ? [['Story', 0], ['Search', 1.5], ['Carry', READ - 1.7], ['Read', READ], ['Check', st.K.S4]]
    : [['Story', 0], ['Search', 1.5], ['Carry', READ - 1.7], ['Read', READ], ['Choose', st.K.S4], ['Open', st.K.S5]];
}

export function SAY(t, st = state) {
  if (t < 0.15) return null;
  if (t < 1.6) {
    return st.own
      ? ['Playing an example search', 'This preview cannot search your own story yet.']
      : ['Your story is on its way', 'It becomes 1,536 numbers that hold its meaning.'];
  }
  if (t < READ - 2.1) return ['Looking along every shelf', `The story is compared with ${formatLibraryCaption(st.library)}.`];
  if (t < READ) return ['Twenty scenes could fit', 'The closest ones are carried to the table.'];
  if (t < st.K.S4) {
    return t > AGAIN + 2.1
      ? ['This one needs a little longer', 'Some answers take up to a minute. Nova is keeping time.']
      : ['Folio reads, Pip looks closely', 'All twenty scenes are compared with your story.'];
  }
  if (st.K.none) return t < st.K.S4 + 3.3 ? ['Pip checks every one', 'Only scenes that are truly close may stay.'] : null;
  if (t < st.K.S5 - 0.2) return ['Pip chooses the closest', 'Three at most, and only one from each novel.'];
  return null;
}

export function away(selector, hide) {
  const el = $(selector);
  el.classList.toggle('away', hide);
  el.inert = hide;
}

export function mark() {
  const { results } = currentStory();
  $('#more').hidden = results.length < 2;
  $('#place').textContent = `${state.shown + 1} of ${results.length}`;
  for (const [id, name, i] of [['#prev', 'Previous', state.shown - 1], ['#next', 'Next', state.shown + 1]]) {
    // Not "disabled": then the keyboard would lose its place at the last scene.
    $(id).setAttribute('aria-disabled', !results[i]);
    $(id).setAttribute('aria-label', results[i] ? `${name} scene: ${results[i].title}` : `${name} scene`);
  }
  [...$('#titles').children].forEach((tab, i) => tab.setAttribute('aria-current', i === state.shown));
}

// Quill writes the title first, and after a dip in the ink the author.
const lines = () => ['#book h2', '#book .by'].map(q => $(q));

export function writeTitle(p) {
  const key = Math.round(p * 1000);
  if (key === state.lastDone) return;
  state.lastDone = key;
  lines().forEach((line, i) => {
    const text = line.textContent;
    const n = Math.round(text.length * Math.min(1, Math.max(0, p * 2 - i)));
    line.firstChild.textContent = text.slice(0, n);
    line.lastChild.textContent = text.slice(n);
  });
}

// Where the point of the feather is: before the first letter that is not written, or after the last one.
export function pen() {
  const [title, by] = lines();
  const line = title.lastChild.textContent ? title : by;
  const [done, rest] = [line.firstChild.firstChild, line.lastChild.firstChild];
  const k = $('#stage').getBoundingClientRect();
  const node = rest?.length ? rest : done;
  if (!node?.length) return { x: state.bookRect.x + state.bookRect.w * 0.2, y: state.bookRect.y + state.bookRect.h * 0.2 };
  const r = document.createRange();
  const at = node === rest ? 0 : node.length - 1;
  r.setStart(node, at);
  r.setEnd(node, at + 1);
  const q = r.getBoundingClientRect();
  return { x: (node === rest ? q.left : q.right) - k.left, y: q.bottom - k.top - 5 };
}

export function sync() {
  away('#ask', state.T > 0.02);
  const say = SAY(state.T);
  away('#say', !say);
  if (say && $('#say b').textContent !== say[0]) {
    $('#say b').textContent = say[0];
    $('#say span').textContent = say[1];
  }
  const open = !state.K.none && state.T >= state.K.S7 - 0.12;
  away('#book', !open);
  if (open) $('#book').style.opacity = state.flip < 0.62 ? 0 : '';
  else $('#book').style.opacity = '';
  const ready = open && state.T > state.K.S7 + 0.6;
  away('#above', !ready);
  away('#below', !ready);
  $('#pile').classList.toggle('beside', ready);
  $('#read').target = ready ? '_blank' : ''; // the scenes that were found stay open
  away('#none', !(state.K.none && state.T > state.K.S4 + 3.6));

  if (open) writeTitle(written(state.T));
  if (document.activeElement !== $('#time') || state.playing) {
    $('#time').value = (state.T / state.K.END) * 1000;
  }
  $('#time').setAttribute('aria-valuetext', `${state.T.toFixed(1)} of ${state.K.END.toFixed(1)} seconds`);

  const ch = CHAPTERS();
  document.querySelectorAll('.track li').forEach((li, i) =>
    li.setAttribute('aria-current', state.T >= ch[i][1] && (i === ch.length - 1 || state.T < ch[i + 1][1])),
  );
  $('#play').textContent = state.playing ? 'Pause' : state.T >= state.K.END ? 'Replay' : 'Play';
}

export function plan() {
  state.ending = $('#ending').value;
  state.K = times();
  $('.track ol').replaceChildren(
    ...CHAPTERS().map(([name, at]) => {
      const li = createElement('li');
      const b = createElement('button', name);
      b.type = 'button';
      b.onclick = () => {
        state.T = at + 0.01;
        sync();
      };
      if (name === 'Carry') li.className = 'tight';
      li.style.left = `${(at / state.K.END) * 100}%`;
      li.append(b);
      return li;
    }),
  );
  state.T = Math.min(state.T, state.K.END);
}

export function turnTo(i, now, reducedMotion = false) {
  const write = () => {
    const r = currentStory().results[i];
    const b = $('#book');
    state.shown = i;
    const [title, by] = lines();
    title.replaceChildren(createElement('span', r.title), createElement('i'));
    by.replaceChildren(createElement('span', `Told first by ${r.author}, ${placeName(r.place)}`), createElement('i'));
    b.classList.toggle('example', Boolean(state.own));
    b.querySelector('.yours b').textContent = state.own ? 'These scenes are not for your story' : 'Told again by you';
    const ownStory = state.own
      ? `This preview is not connected to the search yet. It shows what was found for an example: \u201c${currentStory().story}\u201d`
      : currentStory().story;
    const yours = b.querySelector('.yours span');
    yours.textContent = ownStory;
    yours.lang = languageOf(ownStory);
    // The heading stands on the side where the story starts.
    b.querySelector('.yours').dir = startsRight(ownStory) ? 'rtl' : 'ltr';
    b.querySelector('.text').replaceChildren(
      ...r.text
        .split('\n\n')
        .map((p, k, all) => {
          const paragraph = createElement(
            'p',
            (k === 0 && r.before ? '… ' : '') + p + (k === all.length - 1 && r.after ? ' …' : ''),
          );
          paragraph.dir = 'auto';
          paragraph.lang = languageOf(p);
          return paragraph;
        }),
    );
    b.scrollTop = 0;
    b.querySelectorAll('div').forEach(d => (d.scrollTop = 0));
    state.lastDone = -1;
    mark();
    refreshFeedback();
  };

  if (now || reducedMotion) return write();
  if (i === state.shown) return;
  state.T = state.K.END;
  $('#book').style.opacity = 0;
  state.flip = 0;
  setTimeout(() => {
    write();
    sync();
  }, 420);
}

export function fill({ onOpenShare, onHome, isReducedMotion = () => false }) {
  state.ending = $('#ending').value;
  state.lastAsked = askedStory();
  $('#story').value = state.own || askedStory();
  hint();
  measure();
  const open = i => {
    if (!currentStory().results[i] || i === state.shown) return;
    click('other scene', { number: i + 1 });
    turnTo(i, false, isReducedMotion());
  };
  // A large screen shows the names of the books, a small one the arrows (book.css).
  $('#titles').replaceChildren(
    ...currentStory().results.map((r, i) => {
      const tab = createElement('button', r.title.split(/[;:] /)[0]); // without a long second title
      tab.type = 'button';
      tab.title = r.title;
      tab.onclick = () => open(i);
      return tab;
    }),
  );
  $('#prev').onclick = () => open(state.shown - 1);
  $('#next').onclick = () => open(state.shown + 1);
  turnTo(0, true, isReducedMotion());
  $('#give').hidden = Boolean(state.own);
  $('#give').onclick = () => {
    click('share');
    onOpenShare();
  };
  $('#back').onclick = () => {
    click('another story', { from: 'book' });
    onHome();
  };
  mark();
}

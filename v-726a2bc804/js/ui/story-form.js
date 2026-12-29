/* The story box: character length validation and browser speech-to-text input. */

import { $, askedStory, state } from '../state.js';
import { click, problem } from './track.js';

// The stories we tested had 60 to 677 characters. Below 50 there is too little to compare.
export const LIMIT = { min: 50, max: 1000 };

export const LANGUAGE_CODES = [
  'ar-SA',
  'zh-CN',
  'nl-NL',
  'en-US',
  'fr-FR',
  'de-DE',
  'hi-IN',
  'it-IT',
  'ja-JP',
  'ko-KR',
  'fa-IR',
  'pt-BR',
  'ru-RU',
  'es-ES',
  'tr-TR',
  'uk-UA',
];

export const TROUBLE = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser, then try again.',
  'service-not-allowed': 'The microphone is blocked. Allow it in your browser, then try again.',
  'audio-capture': 'No microphone was found.',
  'no-speech': 'Nothing was heard. Press Speak and try again.',
  'language-not-supported': 'This browser does not know that language. Try Chrome, or type your story.',
};

const LISTENING = 'Listening. Tell it as you would tell a friend. Your browser’s own service turns your voice into text.';

export const sizeOf = s => [...s.replace(/\s+/g, ' ').trim()].length;

export function countLabel(n) {
  if (n > LIMIT.max) return `${n - LIMIT.max} too many`;
  // Numbers only when they help: near the start and near the end.
  if (n && n < LIMIT.min) return 'A little more…';
  return n > LIMIT.max - 150 ? `${LIMIT.max - n} left` : '';
}

export function validationHint(n) {
  if (n < LIMIT.min) {
    return `A little more, please: at least ${LIMIT.min} characters. What happened, and how did it feel?`;
  }
  if (n > LIMIT.max) {
    return `Your story is ${n - LIMIT.max} characters too long. Keep the moment that matters most.`;
  }
  return '';
}

export function hint(text = '') {
  $('#hint').textContent = text;
}

// The stories that come with the page. The one a person typed has no name.
export const examples = () => state.data.stories.filter(s => s.name).map(s => s.story.trim());

export function measure() {
  const n = sizeOf($('#story').value);
  const c = $('#count');
  c.className = n > LIMIT.max ? 'bad' : '';
  c.textContent = countLabel(n);
  // An example may only take the place of an empty box or of another example, never of somebody's own words.
  const typed = $('#story').value.trim();
  $('#example').hidden = Boolean(typed) && !examples().includes(typed);
  return n;
}

function syncOwn() {
  const typed = $('#story').value.trim();
  state.own = typed && typed !== askedStory().trim() ? typed : '';
}

// The real page starts with an empty box, so that the guide can be read and nobody has to delete an example.
export function clearStory() {
  $('#story').value = '';
  measure();
  syncOwn();
}

export function longEnough() {
  const n = measure();
  if (n >= LIMIT.min && n <= LIMIT.max) return true;
  problem('story length', { why: n > LIMIT.max ? 'too long' : n ? 'too short' : 'empty' });
  hint(validationHint(n));
  $('#story').focus();
  return false;
}

let ear = null;

export function hearing(on) {
  state.listening = on;
  $('#mic').setAttribute('aria-pressed', on);
  $('#mic').setAttribute('aria-label', on ? 'Stop' : 'Speak');
  if (on) $('#tongue').hidden = false;
}

export function hush() {
  if (ear) {
    const active = ear;
    ear = null;
    active.onresult = active.onend = active.onerror = null;
    active.abort();
  }
  hearing(false);
}

export function initStoryForm() {
  $('#story').oninput = () => {
    hint();
    measure();
    syncOwn();
  };

  // Speech to text by the browser. The final site can send the sound to our own server instead.
  const Ear = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mine = navigator.language.slice(0, 2);
  const selectedLang = LANGUAGE_CODES.some(c => c.startsWith(mine)) ? mine : 'en';

  $('#tongue').append(
    ...LANGUAGE_CODES.map(code => {
      const option = document.createElement('option');
      const two = code.slice(0, 2);
      option.value = code;
      option.textContent = new Intl.DisplayNames([two], { type: 'language' }).of(two);
      option.selected = two === selectedLang;
      return option;
    }),
  );

  // Another language while somebody speaks: listen again, in that language.
  $('#tongue').onchange = () => {
    if (!state.listening) return;
    hush();
    $('#mic').click();
  };

  $('#mic').onclick = () => {
    if (state.listening) {
      ear?.stop();
      return;
    }
    click('speak', { language: $('#tongue').value });
    if (!Ear) {
      problem('microphone', { why: 'not supported' });
      hint('This browser cannot turn speech into text. Chrome, Edge and Safari can.');
      return;
    }
    const box = $('#story');
    const before = box.value;
    const kept = before === askedStory() ? '' : before.trim();
    let heard = false;
    let wrong = '';

    ear = new Ear();
    ear.lang = $('#tongue').value;
    ear.continuous = true;
    ear.interimResults = true;

    ear.onresult = e => {
      let transcript = '';
      for (const r of e.results) transcript += r[0].transcript;
      heard = true;
      box.value = [kept, transcript.trim()].filter(Boolean).join(' ');
      box.scrollTop = box.scrollHeight;
      hint(LISTENING);
      if (measure() >= LIMIT.max) ear.stop();
      syncOwn();
    };
    ear.onerror = e => {
      if (e.error !== 'aborted') {
        problem('microphone', { why: e.error });
        wrong = TROUBLE[e.error] || 'Voice does not work in this browser. Try Chrome or Safari, or type your story.';
      }
    };
    ear.onend = () => {
      ear = null;
      hearing(false);
      if (!heard) box.value = before;
      hint(wrong);
      measure();
      syncOwn();
    };

    try {
      ear.start();
      if (!kept) {
        box.value = '';
        measure();
      }
      hearing(true);
      hint(LISTENING);
    } catch (e) {
      problem('microphone', { why: e?.name ?? 'unknown' });
      hush();
      box.value = before;
      hint(TROUBLE['not-allowed']);
    }
  };
}

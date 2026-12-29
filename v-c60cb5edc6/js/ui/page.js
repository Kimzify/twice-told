/* The page around the painting: starting and stopping a search, layout, the frame loop, and the controls. */

import { READ } from '../animation/timeline.js';
import { clamp, noise } from '../math.js';
import { $, askedStory, state } from '../state.js';
import { sprites } from '../render/brush.js';
import { paintBig } from '../render/books.js';
import { draw, drawWriters } from '../render/draw-scene.js';
import { isRoomPainted, newSearch, paintRoom } from '../render/library.js';
import { fill as fillBook, pen, plan, sync } from './results-book.js';
import { openShare } from './share-card.js';
import { initHover, stepHover } from './hover.js';
import { hush, longEnough } from './story-form.js';
import { click } from './track.js';

let still = { matches: false };
let viewEl = null;
let ctx = null;
let edge = null;
let before = 0;
let began = 0;

export function poses() {
  return state.K.none
    ? [0, 4.2, READ - 1.3, READ + 0.5, state.K.S4 + 1.9, state.K.END]
    : [0, 4.2, READ - 1.3, READ + 0.5, state.K.S4 + 2.9, state.K.END];
}

export function fill() {
  fillBook({ onOpenShare: openShare, onHome: home, isReducedMotion: () => still.matches });
}

export function start() {
  const c = $('#ask').getBoundingClientRect();
  const s = $('#stage').getBoundingClientRect();
  state.cardAt = { x: c.left - s.left + c.width / 2, y: c.top - s.top + c.height / 2 };
  if (state.T >= state.K.END) state.T = 0;
  if (state.T === 0) {
    const v = $('#story').value.trim();
    state.own = v && v !== askedStory().trim() ? v : '';
    fill();
    newSearch();
    state.T = 0.001;
  }
  state.playing = true;
  began = performance.now();
  document.activeElement?.blur?.();
  sync();
}

export function home() {
  state.playing = false;
  state.T = 0;
  state.flip = 1;
  sync();
  fill();
  setTimeout(() => state.T === 0 && !state.playing && $('#story').focus(), 520);
}

export function bookRectFor(w, h, narrow) {
  // Above the book: the way back. Below it: the bar.
  if (narrow) return { w: w * 0.95, h: Math.min(h * 0.76, h - 148), x: w * 0.025, y: 50 };
  const top = 62;
  const room = top + 92;
  const bw = Math.min(w * 0.86, 1120, h * 1.3);
  const R = { w: bw, h: Math.min(bw * 0.62, h * 0.74, h - room) };
  R.x = (w - R.w) / 2;
  R.y = top + Math.max(0, (h - R.h - room) / 2);
  return R;
}

export function layout() {
  const s = $('#stage');
  const w = s.clientWidth;
  const h = s.clientHeight;
  state.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (w * h))) * state.quality;
  state.view = { w, h, narrow: innerWidth <= 820 };
  viewEl.width = w * state.dpr;
  viewEl.height = h * state.dpr;

  const R = bookRectFor(w, h, state.view.narrow);
  state.bookRect = R;
  Object.assign($('#book').style, {
    left: R.x + 'px',
    top: R.y + 'px',
    width: R.w + 'px',
    height: R.h - (state.view.narrow ? 34 : 8) + 'px',
  });
  // The pile of books also stands beside the open book, where its words stay large enough to read (pile.css).
  const beside = Math.min(210, w - R.x - R.w - Math.min(34, w * 0.022) - 10);
  s.classList.toggle('wide', !state.view.narrow && beside >= 150);
  $('#pile').style.setProperty('--beside', beside + 'px');
  $('#below').classList.toggle('roomy', !state.view.narrow && R.w >= 740);
  $('#below').style.setProperty('--book', R.w + 'px');
  $('#below').style.top = R.y + R.h + (state.view.narrow ? 12 : 16) + 'px';
  Object.assign($('#above').style, { left: R.x + 'px', width: R.w + 'px', top: R.y - (state.view.narrow ? 42 : 48) + 'px' });
  paintBig(state.view.narrow ? R.w * 2 : R.w, R.h, state.dpr);

  // Paper shows around the painting, as if the paint stopped there.
  const q = 3;
  const ew = Math.ceil(w / q);
  const eh = Math.ceil(h / q);
  edge.width = ew;
  edge.height = eh;
  const g = edge.getContext('2d');
  const d = g.createImageData(ew, eh);
  const reach = Math.min(ew, eh) * 0.05;
  for (let y = 0; y < eh; y++) {
    for (let x = 0; x < ew; x++) {
      const b = Math.min(x, y, ew - 1 - x, eh - 1 - y);
      if (b > reach * 2.2) continue;
      const v = b / reach - 0.1 - noise(x / 13, y / 13, 4) * 0.75 - noise(x / 4, y / 4, 6) * 0.32;
      const i = (y * ew + x) * 4;
      d.data[i] = 246;
      d.data[i + 1] = 233;
      d.data[i + 2] = 205;
      d.data[i + 3] = 255 * (1 - clamp(v * 2.6));
    }
  }
  g.putImageData(d, 0, 0);
}

// One picture: move the clock, then draw the room and the writers.
export function frame(now) {
  const dt = clamp((now - before) / 1000, 0, 0.05);
  before = now;
  state.frames++;

  if (!isRoomPainted()) {
    paintRoom(state.T > 0 ? 400 : 13);
  } else if (state.T === 0) {
    const end = performance.now() + 9;
    for (const s of sprites) if (s.ready() && performance.now() > end) break;
  }

  // On a slow computer, use fewer pixels instead of fewer pictures per second.
  if (state.playing && now - began > 400) {
    state.late = clamp(state.late + (dt > 0.034 ? 1 : -1), 0, 60);
    if (state.late >= 24 && state.quality === 1) {
      state.quality = 0.7;
      state.late = 0;
      const s = $('#stage');
      state.dpr *= state.quality;
      viewEl.width = s.clientWidth * state.dpr;
      viewEl.height = s.clientHeight * state.dpr;
    }
  }

  if (state.playing) {
    state.T = Math.min(state.K.END, state.T + dt * +$('#speed').value);
    if (state.T >= state.K.END) state.playing = false;
  }
  if (state.playing || state.T === 0 || state.T >= state.K.END) state.A += still.matches ? 0 : dt;
  stepHover(dt, still.matches);
  if (state.flip < 1) state.flip = Math.min(1, state.flip + dt / 0.85);
  state.boil = still.matches ? 0 : Math.floor(state.A * 5);
  sync();

  const real = state.T;
  if (still.matches) state.T = poses().filter(p => p <= state.T + 0.01).at(-1);
  draw(ctx, state.dpr, viewEl);
  drawWriters(state.dpr, state.T, viewEl, pen);
  state.T = real;
}

export function initPage() {
  still = matchMedia('(prefers-reduced-motion: reduce)');
  viewEl = $('#view');
  ctx = viewEl.getContext('2d');
  edge = $('#edge');
  before = performance.now();
  initHover();

  const examples = state.data.stories.length;
  let next = 0;
  $('#example').onclick = () => {
    hush();
    state.own = '';
    if ($('#ending').value === 'none') $('#ending').value = 'found';
    state.chosen = next++ % examples;
    click('example', { number: state.chosen + 1 });
    plan();
    fill();
    $('#example').textContent = 'Another example';
  };

  $('#ask').onsubmit = e => {
    e.preventDefault();
    if (!longEnough()) return;
    hush();
    state.T = 0;
    start();
  };
  $('#none button').onclick = () => {
    click('another story', { from: 'nothing fits' });
    home();
  };
  $('#maker').onclick = () => click('github');
  $('#read').onclick = () => click('scenes to read');
  $('#play').onclick = () => {
    if (state.playing) {
      state.playing = false;
      sync();
    } else start();
  };
  $('#time').oninput = e => {
    state.playing = false;
    state.T = (e.target.value / 1000) * state.K.END;
    if (state.T < 0.03) state.T = 0;
    sync();
  };
  $('#ending').onchange = () => {
    if (!state.own) {
      const typed = $('#story').value.trim();
      state.own = typed === state.lastAsked.trim() ? '' : typed;
    }
    plan();
    fill();
    sync();
  };
  $('#hide').onclick = () => {
    document.body.classList.add('bare');
    layout();
    $('#show').focus();
  };
  $('#show').onclick = () => {
    document.body.classList.remove('bare');
    layout();
    $('#hide').focus();
  };
  addEventListener('keydown', e => {
    if (e.code === 'Space' && !/TEXTAREA|BUTTON|SELECT|INPUT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      $('#play').click();
    }
  });
  addEventListener('resize', layout);
}

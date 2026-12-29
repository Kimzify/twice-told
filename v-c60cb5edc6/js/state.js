/* Centralized mutable application state and lightweight DOM helpers. */

export const $ = selector => document.querySelector(selector);

export function createElement(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function createState() {
  return {
    data: { stories: [], none: '' },
    library: { scenes: 10116, books: 40, unit: 'novels' },
    chosen: 0,
    own: '',
    lastAsked: '',
    ending: 'found',
    K: { none: false, S4: 13.4, S5: 16.8, S6: 17.75, S7: 18.75, W: [19.1, 20.45, 21.15, 22.5], END: 23.25 },
    T: 0,
    A: 0,
    playing: false,
    listening: false,
    boil: 0,
    dpr: 1,
    quality: 1,
    late: 0,
    frames: 0,
    shown: 0,
    lastDone: -1,
    flip: 1,
    view: { w: 1, h: 1, narrow: false },
    cam: { x: 1200, y: 675, h: 1350, w: 2400, s: 1 },
    cardAt: { x: 300, y: 300 },
    bookRect: { x: 0, y: 0, w: 100, h: 100 },
    found: [],
    rankOf: [],
    pile: [],
    second: [],
    leaps: [],
    stops: [],
    folioStops: [],
    lens: null,
    standing: new Map(), // the friends who react to the mouse, and where they stand
    turns: new Map(), // whose act is playing, and how far it is
    paths: {},
    lights: [],
    big: null,
    artReady: false,
    live: { active: false, busy: false, found: false, save: false, receipt: null, id: null },
  };
}

export const state = createState();

export const currentStory = (st = state) => st.data.stories[st.chosen];

export function askedStory(st = state) {
  return st.ending === 'none' ? st.data.none : currentStory(st).story;
}

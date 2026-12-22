/* Who is who: the names of the friends, what they do in the library, and what the search really does then. */

import { clamp, lerp, prog, soft } from '../math.js';
import { $, createElement } from '../state.js';
import { advanceTurn, beginTurn, newTurn } from '../animation/antics.js';
import { drawCast, planCabinet } from '../render/cabinet-cast.js';
import { paintCabinet } from '../render/cabinet.js';
import { click } from './track.js';

export const FRIENDS = [
  {
    name: 'Luma', art: 'luma', is: 'the lamp',
    does: 'Takes your story and gives everybody light.',
    really: 'Your story becomes 1,536 numbers that hold its meaning.',
  },
  {
    name: 'Mori', art: 'mori', is: 'the bookmark',
    does: 'Jumps along the high shelves and pulls out books by hand.',
    really: 'The scenes closest in meaning to your story are found.',
  },
  {
    name: 'Folio', art: 'folio', is: 'the loose pages',
    does: 'Finds books on the low shelves, then opens each one on the table.',
    really: 'A language model gets your story and all twenty scenes.',
  },
  {
    name: 'Pip', art: 'pip', is: 'the magnifying glass',
    does: 'Looks closely, and chooses the best books at the end.',
    really: 'The model grades the scenes. Weak ones are never shown.',
  },
  {
    name: 'Nook', art: 'nook', is: 'the stack of books',
    does: 'Catches all twenty books and carries them to the table.',
    really: 'Only the twenty closest scenes go on to the next step.',
  },
  {
    name: 'Nova', art: 'nova', is: 'the hourglass',
    does: 'Keeps the time, and turns over when it takes long.',
    really: 'Some answers are quick. Others can take up to a minute.',
  },
  {
    name: 'Inki', art: 'inki', is: 'the drop of ink',
    does: 'Waits on the table with a lantern, and brings ink to the page.',
    really: 'The book opens at the scene that fits your story best.',
  },
  {
    name: 'Quill', art: 'feather', is: 'the feather',
    does: 'Lives in Inki’s hat and writes the title and the author.',
    really: 'Every word of a scene comes from the novel, never from the model.',
  },
];

// Shown on the sheet of paper until somebody is chosen.
const HELLO = {
  name: 'Eight friends, one search', is: '',
  does: 'Everything they do in the library is a real step of the search.',
  really: 'Choose a friend to see what they do.',
};

export function initFriends() {
  const box = $('#friends');
  const sheet = $('#who');
  const wood = box.querySelector('.wood');
  const alive = box.querySelector('.alive');
  const ctx = alive.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const names = FRIENDS.map(f => f.name);
  let plan = null;
  let painted = '';
  let active = -1;
  let over = -1; // the friend under the mouse or the keyboard: the act repeats while it stays
  let mouse = null;
  let clock = 0;
  let opened = 0;
  let before = 0;
  let acts = [];

  const put = (el, r) => Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

  function tell(f) {
    const h = createElement('h3', f.name);
    if (f.is) h.append(createElement('small', f.is));
    const text = createElement('div');
    text.append(h, createElement('p', f.does, 'does'), createElement('p', f.really, 'really'));
    sheet.replaceChildren(text);
  }

  function choose(i) {
    if (i !== active) tell(FRIENDS[i]);
    active = i;
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
    if (!still.matches) beginTurn(acts[i]);
  }

  const buttons = FRIENDS.map((f, i) => {
    const b = createElement('button', '', 'friend');
    b.type = 'button';
    b.append(createElement('span', f.name));
    b.onpointerenter = e => {
      if (e.pointerType === 'touch') return;
      over = i;
      choose(i);
    };
    b.onpointerleave = () => { over = -1; };
    b.onfocus = () => b.matches(':focus-visible') && choose(i);
    b.onclick = () => {
      click('friend', { name: f.name });
      choose(i);
    };
    return b;
  });
  $('#cast').append(...buttons.map(b => {
    const li = createElement('li');
    li.append(b);
    return li;
  }));

  // The furniture is painted once for every size of the window.
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    plan = planCabinet(innerWidth, innerHeight, names);
    const key = [innerWidth, innerHeight, dpr].join();
    if (key === painted) return;
    painted = key;
    const cv = paintCabinet({ ...plan, dpr });
    for (const c of [wood, alive]) {
      c.width = cv.width;
      c.height = cv.height;
    }
    wood.getContext('2d').drawImage(cv, 0, 0);
    box.classList.toggle('narrow', plan.narrow);
    Object.assign(box.firstElementChild.style, { width: `${plan.w}px`, height: `${plan.h}px` });
    put($('#friendsName'), plan.title);
    put(sheet, plan.page);
    plan.niches.forEach((n, i) => put(buttons[i], { ...n, h: n.h + 34 }));
  }

  function loop(now) {
    if (!box.open) return;
    const dt = clamp((now - before) / 1000, 0, 0.05);
    before = now;
    if (!still.matches) clock += dt;
    const t = still.matches ? 9 : (now - opened) / 1000;
    const dpr = alive.width / plan.w;

    acts.forEach((a, i) => {
      advanceTurn(a, FRIENDS[i].name, dt, over === i && !still.matches);
      // The lights go on from the left to the right, and everybody makes a small jump.
      const turn = 0.25 + (i % 4) * 0.11 + ((i / 4) | 0) * 0.2;
      const lit = soft(prog(t, turn, turn + 0.4));
      a.dim = lerp(a.dim, active >= 0 && active !== i ? 0.22 : 0, still.matches ? 1 : 1 - Math.exp(-dt * 9));
      a.dark = lerp(0.72, a.dim, lit);
      a.hop = prog(t, turn, turn + 0.6);
    });

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, alive.width, alive.height);
    ctx.scale(dpr, dpr);
    drawCast(ctx, { friends: FRIENDS, niches: plan.niches, moods: acts, active, clock, mouse });
    requestAnimationFrame(loop);
  }

  const close = () => box.close();
  $('#meet').onclick = () => {
    click('meet the friends');
    active = over = -1;
    mouse = null;
    acts = FRIENDS.map(() => ({ ...newTurn(), dim: 0, dark: 0.72, hop: 0 }));
    buttons.forEach(b => b.setAttribute('aria-pressed', 'false'));
    tell(HELLO);
    build();
    box.showModal();
    opened = before = performance.now();
    requestAnimationFrame(loop);
  };
  box.onpointermove = e => {
    const r = alive.getBoundingClientRect();
    mouse = [e.clientX - r.left, e.clientY - r.top];
  };
  box.querySelector('.x').onclick = close;
  box.onclick = e => {
    if (e.target === box) close();
  };
  addEventListener('resize', () => box.open && build());
}

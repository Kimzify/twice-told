/* The card to share: the words of the book over the library at night (render/night-card.js). */

import { $, currentStory, state } from '../state.js';
import { rightToLeft } from '../render/glass.js';
import { CREAM, GOLD, loadFriends, nightScene, planOf, star } from '../render/night-card.js';
import { placeName } from './results-book.js';
import { click, problem, track } from './track.js';

export const SHAPES = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 675] };
export const SERIF = 'Amiri,"Iowan Old Style",Palatino,serif';
export const UI = 'Vazirmatn,system-ui,sans-serif';

let card = { lines: [], at: 0 };
let cardFile = null;

// The model's quote comes first. The others, and all of them when there is no quote, are the
// sentences that share the most words with the reason and the story.
export function bestLines(r, story = currentStory().story) {
  const parts = [];
  for (const p of r.text.replace(/_/g, '').replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+["'\u201d\u2019)]*\s*/g) || [r.text]) {
    if (parts.length && /\b(Mr|Mrs|Dr|St|Ms)\.\s*$/.test(parts.at(-1))) parts[parts.length - 1] += p;
    else parts.push(p);
  }
  const key = s => (s.toLowerCase().match(/[a-z]{4,}/g) || []).map(w => w.slice(0, 5));
  const want = new Set(key(r.reason + ' ' + story));
  const all = [];
  for (let i = 0; i < parts.length; i++) {
    for (let k = 1; k < 5 && i + k <= parts.length; k++) {
      const s = parts.slice(i, i + k).join('').trim();
      if (s.length < 70 || s.length > 230) continue;
      all.push({ i, k, s, v: new Set(key(s).filter(w => want.has(w))).size / Math.pow(s.length, 0.3) });
    }
  }
  const best = [];
  for (const a of all.sort((p, q) => q.v - p.v)) {
    if (best.length < 6 && best.every(b => a.i >= b.i + b.k || b.i >= a.i + a.k)) best.push(a);
  }
  const lines = best.map(b => b.s);
  if (r.quote) return [r.quote, ...lines.filter(s => !s.includes(r.quote) && !r.quote.includes(s))].slice(0, 6);
  return lines.length ? lines : [r.text.replace(/\s+/g, ' ').slice(0, 200).replace(/\s\S*$/, '') + ' \u2026'];
}

// The words as a quotation. Where someone speaks in them, the marks of the book stay, and only a
// mark that was cut off is added.
export function marked(quote) {
  const marks = quote.match(/["\u201c\u201d]/g) || [];
  if (!marks.length || marks.includes('"')) return '\u201c' + quote.replace(/^["\u201c]|["\u201d]$/g, '') + '\u201d';
  return (marks[0] === '\u201d' ? '\u201c' : '') + quote + (marks.at(-1) === '\u201c' ? '\u201d' : '');
}

export function wrap(g, text, width) {
  const rows = [''];
  for (const w of text.split(/\s+/)) {
    const t = rows.at(-1) ? rows.at(-1) + ' ' + w : w;
    if (g.measureText(t).width <= width) {
      rows[rows.length - 1] = t;
      continue;
    }
    if (rows.at(-1)) rows.push('');
    for (const ch of w) {
      if (g.measureText(rows.at(-1) + ch).width > width && rows.at(-1)) rows.push('');
      rows[rows.length - 1] += ch;
    }
  }
  return rows;
}

// The same number of lines, but all about as long, so that no word is left alone at the end.
export function balanced(g, text, width) {
  const count = wrap(g, text, width).length;
  let low = Math.min(width, Math.max(...text.split(/\s+/).map(w => g.measureText(w).width)));
  let high = width;
  while (high - low > 4) {
    const mid = (low + high) / 2;
    if (wrap(g, text, mid).length <= count) high = mid;
    else low = mid;
  }
  return wrap(g, text, high);
}

// Every row of the card. The quote and the person's story get smaller until everything fits, the rest only a little.
export function setRows(g, parts, w, h) {
  for (let z = 1; ; z *= 0.96) {
    const rows = [];
    let tall = 0;
    for (const p of parts) {
      const s = p.s * (p.body ? z : Math.max(z, 0.8));
      const font = `${p.b || 400} ${s}px ${p.f}`;
      g.font = font;
      for (const t of balanced(g, p.t, p.w ?? w)) {
        rows.push({ t, font, color: p.c, y: tall + s * 0.92, rtl: rightToLeft(p.t) });
        tall += s * (p.lh || 1.25);
      }
      tall += p.after * Math.max(z, 0.6);
    }
    if (tall <= h || z < 0.25) return { rows, tall };
  }
}

const ADDRESS = 'kimzify.github.io/twice-told';
const cut = (text, most) => ([...text].length > most ? [...text].slice(0, most).join('').replace(/\s\S*$/, '') + ' \u2026' : text);

export function paintCard(shape, r, quote, mine) {
  const [w, h] = SHAPES[shape];
  const cv = $('#card');
  const g = cv.getContext('2d');
  const wide = shape === 'wide';
  const u = wide ? 0.7 : 1;
  cv.width = w;
  cv.height = h;
  g.drawImage(nightScene(shape, mine, [w, h]), 0, 0);

  const place = `${r.author}, ${placeName(r.place)}`;
  const beside = wide ? undefined : 660; // Quill is next to the title
  const label = (t, after) => ({ t, s: 36 * u, c: GOLD, f: UI, b: 500, after: after * u });
  const parts = mine
    ? [
        label('My story', 8),
        { t: cut(currentStory().story, 230), s: 48 * u, c: CREAM, f: SERIF, lh: 1.24, after: 34 * u, body: true },
        label('A book already told it', 8),
      ]
    : [label('A book already told my story', 16)];
  parts.push(
    { t: marked(quote), s: (mine ? 62 : shape === 'story' ? 92 : 80) * u, c: CREAM, f: SERIF, lh: 1.15, after: 22 * u, body: true },
    { t: r.title, w: beside, s: 54 * u, c: GOLD, f: SERIF, b: 700, lh: 1.1, after: 6 * u },
    { t: place, w: beside, s: 33 * u, c: '#f3e3cf', f: UI, lh: 1.3, after: 0 },
  );

  const [x, y, bw, bh] = planOf(shape, mine).text;
  const { rows, tall } = setRows(g, parts, bw, bh);
  const top = y + Math.max(0, (bh - tall) / 2);
  g.save();
  g.textBaseline = 'alphabetic';
  g.shadowColor = '#200d1c';
  g.shadowBlur = 18 * u;
  for (const row of rows) {
    g.font = row.font;
    g.fillStyle = row.color;
    g.direction = row.rtl ? 'rtl' : 'ltr';
    // The wide card has the words at the side, so every text starts where its language starts.
    g.textAlign = !wide ? 'center' : row.rtl ? 'right' : 'left';
    g.fillText(row.t, !wide ? x + bw / 2 : row.rtl ? x + bw : x, top + row.y);
  }

  // The name at the end, and where to find it: the picture travels without a link.
  const s = wide ? 46 : 58;
  const fy = shape === 'story' ? h - 208 : h - (wide ? 72 : 34);
  g.direction = 'ltr';
  g.textAlign = 'left';
  g.font = `700 ${s}px ${SERIF}`;
  const left = wide ? x : 70;
  g.fillStyle = CREAM;
  g.fillText('Twice Told', left + s, fy);
  g.font = `500 ${wide ? 22 : 30}px ${UI}`;
  g.textAlign = wide ? 'left' : 'right'; // on the wide card the friends stand at the right, so it goes below the name
  g.fillStyle = GOLD;
  g.fillText(ADDRESS, wide ? x : w - left, wide ? fy + 38 : fy);
  g.restore();
  star(g, left + s * 0.36, fy - s * 0.3, s * 0.44, GOLD);

  cv.setAttribute('aria-label', `Card: ${quote} ${r.title}, ${place}`);
}

export function refreshCard() {
  const r = currentStory().results[state.shown];
  paintCard($('[name=shape]:checked').value, r, card.lines[card.at], $('#mine').checked);
  $('#said').textContent = '';
  $('#line').hidden = card.lines.length < 2;
  // The file is made now, because a phone only opens its share sheet directly after a tap.
  cardFile = null;
  $('#card').toBlob(b => {
    cardFile = new File([b], 'twice-told.png', { type: 'image/png' });
    $('#send').hidden = !navigator.canShare?.({ files: [cardFile] });
  }, 'image/png');
}

export async function openShare() {
  const r = currentStory().results[state.shown];
  card = { lines: bestLines(r), at: 0 };
  // With the words: a browser only loads the letters it needs, and Persian ones are a separate file.
  const all = [currentStory().story, r.title, r.author, r.place, ...card.lines].join(' ');
  $('#mine').checked = false;
  $('#share').showModal();
  refreshCard();
  await Promise.allSettled([
    loadFriends(),
    ...['400 40px Amiri', '700 40px Amiri', '400 30px Vazirmatn', '500 30px Vazirmatn'].map(f => document.fonts.load(f, all)),
  ]);
  if ($('#share').open) refreshCard();
}

export function shareText() {
  const r = currentStory().results[state.shown];
  return `A book already told my story: ${r.title} by ${r.author}. #TwiceTold`;
}

function savePicture() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(cardFile);
  a.download = 'twice-told.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function initShare() {
  loadFriends();
  document.querySelectorAll('[name=shape],#mine').forEach(e => (e.onchange = () => {
    if (e.id === 'mine') click('my story on the card', { ticked: e.checked });
    else click('card shape', { shape: e.value });
    refreshCard();
  }));
  $('#line').onclick = () => {
    click('another line');
    card.at = (card.at + 1) % card.lines.length;
    refreshCard();
  };
  $('#send').onclick = async () => {
    if (!cardFile) return;
    try {
      await navigator.share({ files: [cardFile], text: shareText() });
      track('share', { how: 'share' });
    } catch (e) {
      if (e.name === 'AbortError') return; // the person changed their mind
      problem('share', { how: 'share', why: e.name });
      $('#said').textContent = 'Sharing did not open here. Save the picture instead.';
    }
  };
  $('#keep').onclick = () => {
    if (!cardFile) return;
    savePicture();
    track('share', { how: 'save' });
    $('#said').textContent = 'Saved. You can add it to a post on Instagram, X or anywhere else.';
  };
  // X cannot take a picture from a link, so the picture is copied and the person pastes it.
  $('#post').onclick = async () => {
    if (!cardFile) return;
    let copied = true;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardFile })]);
    } catch (e) {
      problem('share', { how: 'copy', why: e?.name ?? 'unknown' });
      copied = false;
      savePicture();
    }
    $('#said').textContent = copied ? 'The picture is copied. Paste it into your post.' : 'The picture is saved. Add it to your post.';
    track('share', { how: 'x' });
    window.open('https://x.com/intent/post?text=' + encodeURIComponent(shareText()), '_blank', 'noopener');
  };
  $('#share .x').onclick = () => $('#share').close();
  $('#share').onclick = e => {
    if (e.target === $('#share')) $('#share').close();
  };
}

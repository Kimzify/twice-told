/* Pip's magnifying glass. It grows out of the little stick in Pip's hand and stays in that hand.
   Over a shelf it shows the painting itself, larger, with the real title on the spine.
   Over the table it shows the words of the scene that is being read. */

import { TAU, clamp, hash, lerp, prog, soft } from '../math.js';
import { currentStory, state } from '../state.js';
import { AGAIN, PEER, inPile, inRound, launch, looks, order, puts, rounds, stay, waits } from '../animation/timeline.js';
import { canvas } from './brush.js';
import { anchor } from './stage-gl.js';

const SERIF = 'Amiri,"Iowan Old Style",Palatino,serif';
const FIST = [384, 342]; // in Pip's picture
const KNOB = [409, 292]; // the golden end of the stick: the glass grows from here
const SHELF = 54; // radius above the shelves, where the camera is far away
const TABLE = 46;
const PAGE_W = 196;
const ROW = 15;
const DETAIL = 3;

const pages = new Map();

export const rightToLeft = s => /[\u0590-\u08ff]/.test(s);

// The title and the first words of the scene in book i. The live search sends both for all twenty scenes.
// The preview only has the text of its results, so the other books show other parts of those scenes.
export function sceneIn(i, st = state) {
  const story = currentStory(st);
  const b = story.books?.[i];
  const title = typeof b === 'string' ? b : b?.title;
  if (b?.text) return { title, text: b.text };
  const with_text = story.results.filter(r => r.text);
  if (!with_text.length) return { title };
  const own = story.results[st.rankOf[i]]?.text;
  const words = (own || with_text[i % with_text.length].text).split(/\s+/);
  const from = own ? 0 : (i * 23) % Math.max(1, words.length - 60);
  return { title, text: words.slice(from, from + 75).join(' ') };
}

// One page of a book, printed once and kept.
function printed(text) {
  if (pages.has(text)) return pages.get(text);
  if (pages.size > 60) pages.clear();
  const font = `400 12.5px ${SERIF}`;
  const probe = canvas(1, 1).getContext('2d');
  probe.font = font;
  const rows = [''];
  for (const w of text.replace(/_/g, '').split(/\s+/)) {
    const next = rows.at(-1) ? rows.at(-1) + ' ' + w : w;
    if (probe.measureText(next).width > PAGE_W - 20 && rows.at(-1)) rows.push(w);
    else rows[rows.length - 1] = next;
  }
  const h = rows.length * ROW + 24;
  const cv = canvas(PAGE_W * DETAIL, h * DETAIL);
  const c = cv.getContext('2d');
  const rtl = rightToLeft(text);
  c.scale(DETAIL, DETAIL);
  c.font = font;
  c.fillStyle = '#3d2415';
  c.direction = rtl ? 'rtl' : 'ltr';
  c.textAlign = rtl ? 'right' : 'left';
  rows.forEach((r, n) => c.fillText(r, rtl ? PAGE_W - 10 : 10, 22 + n * ROW));
  const page = { cv, h, rtl, rows: rows.length };
  pages.set(text, page);
  return page;
}

export const forgetPages = () => pages.clear();

// When the glass is out, over what, and how large. Also used by Pip's pose.
export function glassAt(t, st = state) {
  for (let i = 1; i < 20; i += 4) {
    const L = launch(i);
    const on = Math.min(soft(prog(t, L - 0.62, L - 0.4)), 1 - soft(prog(t, L - 0.12, L + 0.03)));
    if (on > 0) return { on, shelf: true, i, u: prog(t, L - 0.45, L - 0.1) };
  }
  const on = Math.min(soft(prog(t, looks(0) - 0.6, looks(0) - 0.25)), 1 - soft(prog(t, st.K.S4 - 0.2, st.K.S4)));
  if (on <= 0) return null;

  if (waits(t, st)) {
    const j = order.find(k => inPile(k, t, st) === 0);
    const x = inRound(t, st);
    return { on, i: 19 - j, slow: true, u: prog(x, PEER[0], PEER[1]), paper: Math.min(prog(x, PEER[0] - 0.06, PEER[0] + 0.05), 1 - prog(x, PEER[1], PEER[1] + 0.08)) };
  }
  let j = -1;
  while (j < 19 && t >= looks(j + 1) - 0.05) j++;
  if (j < 0 || t >= AGAIN) return { on, i: null, u: 0, paper: 0 };
  // The last books go by too fast to read. Then the glass skims: new words only at every fourth book.
  const slow = stay(j) > 0.24;
  const end = slow ? puts(j) : puts(19);
  return {
    on,
    i: 19 - (slow ? j : j - (j % 4)),
    slow,
    u: slow ? prog(t, looks(j), puts(j)) : t,
    paper: Math.min(slow ? prog(t, looks(j) - 0.05, looks(j) + 0.06) : 1, 1 - prog(t, end, end + 0.07)),
  };
}

// Where the glass is, worked out from Pip's own hand, so that it can never leave it.
export function holdGlass(t, x, y, pose, size, g = glassAt(t)) {
  if (!g) return null;
  const f = anchor('pip', x, y, pose, size, ...FIST);
  const k = anchor('pip', x, y, pose, size, ...KNOB);
  const d = Math.hypot(k[0] - f[0], k[1] - f[1]);
  const full = g.full ?? (g.shelf ? SHELF : TABLE);
  const r = lerp(4.5, full, g.on);
  const u = [(k[0] - f[0]) / d, (k[1] - f[1]) / d];
  const away = lerp(d, full + 24, g.on);
  return { ...g, r, hand: f, dir: u, x: f[0] + u[0] * away, y: f[1] + u[1] * away };
}

function magnify(c, g, zoom) {
  // What lies under the glass is copied from the painting that is already there.
  const m = c.getTransform();
  const cv = c.canvas;
  const X = m.a * g.x + m.e;
  const Y = m.d * g.y + m.f;
  const q = (g.r * m.a) / zoom;
  c.drawImage(cv, X - q, Y - q, q * 2, q * 2, g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
}

function title(c, g, text, zoom) {
  const s = state.found[g.i];
  const w = Math.min(s.w * zoom - 6, 30);
  const h = s.h * zoom * 0.86;
  c.save();
  c.translate(g.x + (s.x - g.x) * zoom, g.y + (s.y - g.y) * zoom);
  c.rotate(-Math.PI / 2);
  c.globalAlpha = soft(prog(g.on, 0.5, 1));
  c.fillStyle = '#fbeabf';
  c.strokeStyle = '#7a4d26';
  c.lineWidth = 1;
  c.beginPath();
  c.rect(-h / 2, -w / 2, h, w);
  c.fill();
  c.stroke();
  c.fillStyle = '#4a2414';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.min(w * 0.78, 21)}px ${SERIF}`;
  c.fillText(text, 0, 1.5, h - 8);
  c.restore();
}

function words(c, g, text) {
  const p = printed(text);
  const room = Math.max(0, p.h - g.r * 1.4);
  const side = PAGE_W - g.r * 2 + 8;
  let ox;
  let oy;
  if (g.slow) {
    // Along one line as eyes do, and then down to the next.
    const line = (hash(g.i, 2, 71) * Math.max(1, p.rows - 5)) | 0;
    const e = g.u * 1.7;
    const along = soft(clamp(e < 1 ? e : (e - 1.12) / 0.8));
    ox = -4 + side * (p.rtl ? 1 - along : along);
    oy = Math.min(room, line * ROW + ROW * soft(prog(e, 1, 1.15)));
  } else {
    ox = side * 0.35 + Math.sin(g.u * 5) * 12;
    oy = room * (0.5 - 0.5 * Math.cos(g.u * 2.6));
  }
  c.globalAlpha = g.paper;
  c.fillStyle = '#fff4d8';
  c.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
  c.drawImage(p.cv, g.x - g.r - ox, g.y - g.r * 0.8 - oy, PAGE_W, p.h);
  c.globalAlpha = 1;
}

export function drawGlass(c, g) {
  if (!g) return;
  const { x, y, r } = g;
  const [ux, uy] = g.dir;
  const z = r / TABLE;
  const scene = g.i == null ? {} : sceneIn(g.i);

  c.save();
  c.lineCap = 'round';

  // The handle goes from the ring into Pip's hand.
  const a = [x - ux * (r + 1), y - uy * (r + 1)];
  const b = [g.hand[0] - ux * 5, g.hand[1] - uy * 5];
  if (g.on > 0.15) {
    for (const [w, col] of [[9.5, '#3a1d12'], [6.6, '#8a4f28'], [2, '#c98a4e']]) {
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(...b);
      c.lineWidth = w * g.on;
      c.strokeStyle = col;
      c.stroke();
    }
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(a[0] - ux * 7, a[1] - uy * 7);
    c.lineWidth = 8.4 * g.on;
    c.strokeStyle = '#e0a03c';
    c.stroke();
    // The hand closes around it.
    c.beginPath();
    c.arc(g.hand[0], g.hand[1], 4.6, 0, TAU);
    c.fillStyle = '#6b3b1d';
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = '#3a1d12';
    c.stroke();
  }

  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.clip();
  const zoom = lerp(1.1, g.shelf ? 2 : 1.7, g.on);
  magnify(c, g, zoom);
  if (g.shelf && scene.title) title(c, g, scene.title, zoom);
  if (!g.shelf && scene.text && g.paper > 0) words(c, g, scene.text);

  // Thick glass: darker at the edge, with the light of the window on it.
  let s = c.createRadialGradient(x, y, r * 0.62, x, y, r);
  s.addColorStop(0, 'rgba(120,70,30,0)');
  s.addColorStop(0.75, 'rgba(120,70,30,.12)');
  s.addColorStop(1, 'rgba(80,40,14,.42)');
  c.fillStyle = s;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.lineWidth = r * 0.085;
  c.strokeStyle = 'rgba(255,255,255,.62)';
  c.beginPath();
  c.arc(x, y, r * 0.8, -2.75, -1.95);
  c.stroke();
  c.beginPath();
  c.arc(x, y, r * 0.8, -1.78, -1.68);
  c.stroke();
  c.restore();

  for (const [w, col, o] of [[7.4, '#3a1d12', 0], [5, '#c07f2b', 0], [1.5, '#f6d384', -1]]) {
    c.beginPath();
    c.arc(x, y, r + o * z, 0, TAU);
    c.lineWidth = w * Math.max(0.5, z);
    c.strokeStyle = col;
    c.stroke();
  }
  c.restore();
}

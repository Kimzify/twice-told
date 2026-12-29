/* The eight friends in the room, at second `t`: one function for each. Together they fill the list of stage-gl.js,
   from back to front. Where everybody is comes from animation/. */

import { TAU, clamp, hash, io, lerp, prog, pulse, soft, within } from '../math.js';
import { state } from '../state.js';
import { fidget, gaze } from '../animation/behavior.js';
import { dusk } from '../animation/camera.js';
import { folioReads, folioTakes, moriReach, sits } from '../animation/hands.js';
import { folioAt, lumaAt, moriAt, pipAt } from '../animation/paths.js';
import {
  AGAIN,
  DESK,
  INKI,
  READ,
  held,
  inRound,
  jolt,
  launch,
  nookAt,
  order,
  pulls,
  reads,
  rests,
  stay,
  waits,
  winners,
} from '../animation/timeline.js';
import { folioArm, folioBook, moriArms } from './arms.js';
import { BOOKW, COVERS, openBook } from './books.js';
import { SIZE, hatAt } from './cast.js';
import { enact } from './flair.js';
import { getTableArt } from './furniture.js';
import { glassAt, holdGlass } from './glass.js';
import { ground, lamp } from './light.js';
import { act, also, perform } from './stage-gl.js';

const TIRED = [0, 0.95]; // where everybody looks when nothing fits

// On the first page a friend plays an act while the mouse is over them. Everywhere else they just do their work.
function play(name, who, x, y, p, s = SIZE) {
  if (state.T !== 0) return act(name, x, y, p, s);
  state.standing.set(who, { who, name, x, y, size: s, flip: p.flip || 1 });
  const u = state.turns.get(who)?.u;
  return u ? enact(name, x, y, p, s, u, { clock: state.A }) : act(name, x, y, p, s);
}

function inkAndQuill(x, y, s, quill, inki = {}) {
  const [a, b] = hatAt(x, y, s);
  if (quill) play('feather', 'Quill', a, b, quill, s);
  play('inki', 'Inki', x, y, inki, s);
}

// What everybody needs to know about this moment.
function momentAt(t) {
  const { S4, none } = state.K;
  const good = !none && t > S4 + 2.4;
  const sad = none ? prog(t, S4 + 1.6, S4 + 2.8) : 0;
  const calm = 1 - prog(t, S4 + 4.4, S4 + 5.4);
  const shift = soft(prog(t, READ - 2.1, READ - 1.4)); // the ones on the table make room for the books

  // Everybody who is not busy: eyes, head and body follow what happens.
  const live = (x, y, s, o = {}) => {
    const g = sad > 0.5 ? TIRED : gaze(x, y, t, s);
    const f = fidget(s);
    const q = 1 - sad * 0.7;
    return {
      look: g,
      head: g[0] * 0.07 + sad * 0.05,
      lean: g[0] * 0.05,
      rot: f.tilt * q + g[0] * 0.025,
      squash: f.squash * q + sad * 0.25,
      hop: f.hop * q,
      ...o,
    };
  };

  return {
    t,
    S4,
    A: state.A,
    good,
    sad,
    calm,
    shift,
    live,
    night: dusk(t),
    reading: within(t, READ - 0.1, S4, 0.3),
    joy: (s, h) => (good ? Math.abs(Math.sin((t - S4) * 5.1 + s)) * h * calm : 0),
    pop: (a, b) => pulse(t, a, b),
    // Where they are.
    folio: folioAt(t),
    pip: pipAt(t),
    luma: lumaAt(t),
    mori: moriAt(t),
    nook: nookAt(t),
    novaX: lerp(990, 940, shift),
    inkiX: lerp(1398, INKI, shift),
    lies: t < 0.4 || (t >= READ - 1.2 && !good), // Mori
  };
}

// In the air they lean into the jump.
const flyer = p => (p.air ? p.air * 0.16 - p.rise * 0.12 * p.air : 0);

function drawTable({ t, S4, folio: fo, pip: pi, luma: lu, novaX, inkiX }) {
  const tableArt = getTableArt();
  also(ctx => {
    ground(ctx, 1200, 1146, 330, 0.16);
    ctx.save();
    ctx.translate(1200, DESK);
    ctx.scale(1.2, 1);
    tableArt(ctx);
    ctx.restore();
    ground(ctx, novaX, DESK + 1, 44, 0.2);
    ground(ctx, inkiX, DESK + 1, 40, 0.2);
    if (lu.float < 0.2) ground(ctx, lu.x, DESK + 1, 34, 0.2);
    if (t < 1.15 || t > READ - 0.95) ground(ctx, fo.x, DESK + 1, 48, 0.2);
    if (t > READ - 1.1 && t < S4 + 0.1) ground(ctx, pi.x, DESK + 1, 36, 0.2);
  });
}

// The sand in the glass of Nova: it falls, and jumps up a little at the bottom.
function drawSand(ctx, t) {
  const fast = t > 0.02 ? 1.9 : 0.8;
  for (let i = 0; i < 7; i++) {
    const e = (state.A * fast + i / 7) % 1;
    ctx.fillStyle = i % 2 ? '#b96f1c' : '#f2bd55';
    ctx.beginPath();
    ctx.arc(lerp(243, 256, e) + Math.sin(i * 9) * 2.4, lerp(232, 314, e * e), 3, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < 4; i++) {
    const e = (state.A * fast * 1.2 + i / 4) % 1;
    ctx.globalAlpha = 1 - e;
    ctx.fillStyle = '#d8912f';
    ctx.beginPath();
    ctx.arc(257 + (i % 2 ? 1 : -1) * e * (12 + i * 5), 314 - Math.sin(e * Math.PI) * 9 + e * 9, 2.6, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Nova keeps time: the sand falls while the others work.
function drawNova({ t, S4, A, shift, novaX, reading, joy, pop, live }) {
  const late = AGAIN + 1.2;
  const turn = late + Math.max(0, Math.floor((t - late) / 4.2)) * 4.2;
  const slow = t >= late && turn < S4;
  const last = slow ? turn : 0;
  const sp = last ? prog(t, last, last + 0.85) : 1;
  const dozes = t < 0.4 && hash(Math.floor(A / 3.1), 2, 51) < 0.5;
  const nv = live(novaX, 900, 1);

  play(
    'nova',
    'Nova',
    novaX,
    DESK - nv.hop - (last ? pulse(t, last, last + 0.85) * 62 : 0) - joy(0.4, 9) - pop(1, 1.35) * 14,
    {
      ...nv,
      rot: 0.11 + nv.rot + (shift > 0 && shift < 1 ? Math.sin(t * 24) * 0.04 : 0),
      spin: last && sp < 1 ? io(sp) * TAU : 0,
      shut: dozes ? 0.95 : 0,
      wind: 0.2 + reading * 0.5,
      squash: nv.squash + (last ? pulse(t, last + 0.85, last + 1.1) : 0) + pop(0.85, 1),
      over: ctx => drawSand(ctx, t),
    },
    0.275,
  );
}

// Inki and Quill wait on the table and watch. Their work is to write the title page.
function drawInkiAndQuill({ t, S4, A, sad, night, inkiX, joy, live }) {
  if (t >= state.K.S6 && !state.K.none) return;
  const iv = live(inkiX, 910, 2);
  const qv = gaze(inkiX, 800, t, 7);
  const wave = pulse(A % 6.3, 2, 3.4);
  inkAndQuill(
    inkiX,
    DESK - joy(1.9, 10) - iv.hop,
    0.25,
    {
      rot: Math.sin(A * 1.3) * 0.05 + qv[0] * 0.12 + iv.rot,
      curl: qv[0] * 0.5 + Math.sin(A * 2.3) * 0.12 + wave * Math.sin(A * 14) * 0.25,
      look: sad > 0.5 ? TIRED : qv,
      shut: t < 0.02 && hash(Math.floor(A / 2.6), 4, 52) < 0.3 ? 0.9 : 0,
    },
    {
      ...iv,
      wind: 0.12,
      lift: clamp(-iv.look[1], 0, 1) * 20 + wave * 10,
      swing: iv.look[0] * 0.12,
      shut: sad && t > S4 + 3 ? 0.95 : 0,
    },
  );
  lamp(inkiX + 44, DESK - 36, 200, 0.5 + 0.3 * night);
}

// Luma rises above the table and stays there. From that place the light reaches every shelf.
function drawLuma({ t, S4, A, good, sad, calm, night, reading, luma: lu, joy, pop, live }) {
  const lv = live(lu.x, lu.y - 70, 3);
  const burst = pop(1, 1.5);
  const glow = sad ? lerp(1, 0.45, sad) : clamp(0.55 + 0.45 * night + burst * 0.5);

  play(
    'luma',
    'Luma',
    lu.x,
    lu.y - joy(0.8, 12) * (1 - lu.float) - burst * 12 - lv.hop * (1 - lu.float),
    {
      ...lv,
      look:
        t < 0.02
          ? lv.look
          : t < 1.2
            ? [-0.9, -0.5]
            : reading
                ? [clamp(lv.look[0]), 0.8]
                : lv.look,
      arms: Math.max(
        within(t, 0.35, 1.5, 0.3),
        lu.float * (0.28 + Math.sin(A * 2.4) * 0.12),
        reading * 0.4,
        good ? 0.8 * calm : 0,
      ),
      rot: lv.rot + clamp(lu.vx / 2400, -0.22, 0.22),
      head: t > 0.4 && t < 1.2 ? -0.06 : lv.head,
      walk: 0,
      squash: lv.squash * (1 - lu.float) + pop(1.35, 1.6) - lu.float * 0.12,
      shut: sad && t > S4 + 3 ? 0.95 : 0,
    },
    0.275,
  );
  lamp(lu.x, lu.y - 68, sad ? lerp(620, 360, sad) : lerp(260, 620, glow * night) + burst * 200, 0.75 + 0.25 * night, '255,214,132');
}

// Folio searches, then reads every book on the table.
function drawFolio(m) {
  const { t, S4, folio: fo, pop, live } = m;
  const beat =
    order.reduce((s, j) => s + pulse(t, reads(j) - 0.05, reads(j) + Math.min(0.35, stay(j))), 0)
    + (waits(t) ? pulse(inRound(t), 0.28, 0.52) : 0);
  const swap = pop(0.8, 1.1) + pop(READ - 0.9, READ - 0.58) + pop(S4 - 0.12, S4 + 0.15) + pop(S4 + 2.55, S4 + 2.85);
  const fv = live(fo.x, fo.y - 70, 4);
  const onTable = fo.y <= DESK + 1;

  if (!onTable || fo.air) also(ctx => ground(ctx, fo.x, onTable ? DESK : 1136, 44 * (1 - fo.air * 0.4)));
  if (sits(t)) drawFolioReading(m, fv, beat, swap);
  else drawFolioAtTheShelves(m, fv, beat, swap);
}

// Folio reads, with the book in both hands: first the own one, and then every book from the pile.
function drawFolioReading({ t, A, reading, folio: fo }, fv, beat, swap) {
  const r = folioReads(t);
  const p = {
    ruffle: swap * 0.6 + pulse(A % 3.7, 1, 1.6) * 0.35 + reading * (0.1 + clamp(beat) * 0.35),
    squash: swap + fv.squash * 0.6 * (1 - reading) + reading * clamp(beat) * 0.22,
    head: (fv.head * 0.5) * (1 - reading) + Math.sin(A * 0.9) * 0.02 + reading * (r.page - 0.5) * -0.05 * r.hand,
    lean: r.give * 0.12,
    rot: fv.rot * 0.5 * (1 - reading) + r.give * 0.05,
  };
  p.over = ctx => folioBook(ctx, p, r, r.i == null ? null : COVERS[state.found[r.i].col]);
  play('gfolio', 'Folio', fo.x, DESK + 1 - fv.hop * 0.6 * (1 - reading), p, 0.3);
}

// At the shelves: run, jump for the upper book, pull the lower one out, and throw both to Nook.
function drawFolioAtTheShelves({ t, S4, good, reading, folio: fo, joy, pop }, fv, beat, swap) {
  const took = folioTakes(t);
  const turn = fo.turn ?? 1;
  const flip = turn < 0 ? -1 : 1;
  const since = fo.since ?? -9;
  const takes = took?.w || 0;
  const high = took && took.i % 4 === 2;
  const pull = pulse(since, 0, 0.15) + pulse(since, 0.34, 0.5);
  const throws = pulse(since, 0.12, 0.3) + pulse(since, 0.52, 0.74);
  const at = {
    x: fo.x,
    y: fo.y - (fo.walk && !fo.jump ? Math.abs(Math.sin(fo.ph * TAU)) * 5 * fo.walk : 0) - joy(0, 10),
    size: 0.275,
    flip,
    rot: flyer(fo) * flip * 0.6 + (takes ? 0 : fv.rot),
  };
  const p = {
    ...fv,
    flip,
    walk: fo.walk,
    ph: fo.ph,
    arms: good ? clamp(joy(0, 1)) * 0.9 : fo.air,
    ruffle: fo.air * 0.9 + (fo.jump || 0) * 0.6 + throws * 0.35 + reading * (0.12 + clamp(beat) * 0.3) + pop(S4, S4 + 0.5),
    look: takes > 0.1 ? [0.95, high ? -0.95 : 0.45] : fo.walk > 0.2 ? [0.85, -0.25] : [fv.look[0] * flip, fv.look[1]],
    lean: takes * 0.1 - pull * 0.16 + throws * 0.14 + fo.walk * 0.1,
    rot: at.rot,
    squash:
      swap - fo.air * 0.4 - (fo.jump || 0) * 0.35
      + pulse(since, -0.32, -0.18) * 0.8 + pulse(since, 0.18, 0.32) * 0.75 - throws * 0.3
      + reading * beat * 0.18 + pop(1.02, 1.16) + pop(1.75, 1.92) + pop(READ - 0.95, READ - 0.75),
  };
  p.under = ctx => folioArm(ctx, 'far', at, p, t);
  p.over = ctx => folioArm(ctx, 'near', at, p, t);
  act('folio', at.x, at.y, p, at.size);
}

// Nook collects the books.
function drawNook({ t, nook: n, joy, pop, live }) {
  const nw = Math.abs(n.vx) > 12;
  const load = held(t);
  const nv2 = live(n.x, n.y - 40, 5);
  also(ctx => ground(ctx, n.x, n.y, 60));
  play('nook', 'Nook', n.x, n.y - (nw || n.busy ? Math.abs(Math.sin((nw ? n.ph * 1.5 : t * 1.05) * TAU)) * 4 : 0) - joy(0.2, 7) - (load ? 0 : nv2.hop), {
    ...nv2,
    flip: n.vx < -12 ? -1 : 1,
    walk: nw ? 1 : n.busy * 0.6,
    ph: nw ? n.ph * 1.5 : t * 1.05,
    tilt: load ? ((Math.sin(t * 2.9) * 0.35 * load) / 20) * (1 + 2 * pop(READ - 1.4, READ - 0.4)) - n.vx * 0.0012 : nv2.look[0] * 0.12,
    rot: load ? 0 : nv2.rot * 0.6,
    lean: 0,
    squash: clamp(jolt(t), -0.6, 1) * 0.6 + pop(0.35, 0.7) * 0.8 + (load ? 0 : nv2.squash),
    look: load && t < READ ? [nv2.look[0] * 0.6, -1] : nv2.look,
  });
}

// Does the friend who takes every fourth book from `k` on pull one out now?
function tug(t, k) {
  let v = 0;
  for (let i = k; i < 20; i += 4) v += pulse(t, launch(i) - 0.16, launch(i) + 0.22);
  return v;
}

// Pip searches, looks closely, and chooses.
function drawPip({ t, S4, A, good, reading, pip: pi, joy, pop, live }) {
  const pl = tug(t, 1);
  const n0 = winners();
  const hit = order.reduce((s, i) => s + (state.rankOf[i] < n0 ? pulse(t, pulls(state.rankOf[i]) - 0.2, pulls(state.rankOf[i]) + 0.25) : 0), 0);
  const chooses = within(t, S4 + 0.6, S4 + 2.6, 0.2);
  const no = state.K.none ? within(t, S4 + 1.5, S4 + 2.6, 0.2) : 0;
  const pv = live(pi.x, pi.y - 80, 6);
  const desk = t > READ - 1.1 && t < S4 + 0.1;
  const glass = glassAt(t);
  const near = glass?.shelf ? glass.on : 0;
  const peers = glass && !glass.shelf ? glass.on : 0;
  const along = glass?.slow ? glass.u - 0.5 : 0;

  if (!desk) also(ctx => ground(ctx, pi.x, 1138, 36 * (1 - pi.air * 0.4)));
  const pipY = pi.y - Math.abs(Math.sin(pi.ph * TAU)) * 5 * pi.walk - hit * 16 - pl * 7 - (desk || chooses || good || (t > 0.7 && t < READ - 1.8) ? 0 : pv.hop) - joy(1.3, 14);
  const pip = {
    ...pv,
    flip: t >= S4 + 0.1 ? (good ? -1 : 1) : t > 0.7 && t < READ - 1.8 ? (t < launch(1) - 0.62 ? 1 : -1) : t >= READ - 1.8 ? -1 : 1,
    walk: pi.walk,
    ph: pi.ph,
    lean: pl * 0.12 + pi.walk * 0.06 + near * 0.08 + reading * 0.08 + peers * along * 0.05 + hit * 0.1,
    rot: flyer(pi) * (t < S4 ? -1 : 1) + no * Math.sin(t * 17) * 0.09 + reading * 0.05 + (reading || chooses || near ? 0 : pv.rot),
    tool:
      pl * -0.35 * (1 - near)
      + near * (0.7 - (glass?.u || 0) * 0.1)
      - hit * 0.85
      + peers * (0.8 + along * 0.1)
      - (good ? 0.5 : 0)
      - chooses * 0.2
      + Math.sin(A * 1.7) * 0.05,
    look:
      pl > 0.1 || near > 0.3
        ? [1.2, 0.3]
        : reading
          ? [1.3, 0.9 + along * 0.4]
          : chooses
            ? [0.9, -0.5 + Math.sin(t * 5) * 0.5]
            : pi.walk > 0.2
              ? [0.9, -0.1]
              : t > 0.7
                ? [pv.look[0] * (good || t < S4 ? -1 : 1), pv.look[1]]
                : pv.look,
    head: 0,
    squash: (reading || chooses ? 0 : pv.squash) - hit * 0.4 - pl * 0.3 - pi.air * 0.4 + pop(READ - 1.92, READ - 1.78) + pop(READ - 1.1, READ - 0.9) + pop(S4 + 0.7, S4 + 0.9),
  };
  play('pip', 'Pip', pi.x, pipY, pip);
  state.lens = holdGlass(t, pi.x, pipY, pip, SIZE);
}

// The book that Mori reads on the floor.
function drawLyingBook() {
  also(ctx => {
    ctx.save();
    ctx.translate(1215, 1141);
    ctx.scale(190 / BOOKW, 190 / BOOKW);
    openBook(ctx, 2, 0.02);
    ctx.restore();
  });
}

// Mori jumps between the shelves, then lies down with a book to watch.
function drawMori(m) {
  if (m.lies) return drawMoriLying(m);
  drawLyingBook();
  if (m.good) drawMoriGlad(m);
  else drawMoriSearching(m);
}

// Mori lies on the floor with a book.
function drawMoriLying({ t, A, pop, live }) {
  const mv = live(1215, 1060, 8);
  also(ctx => ground(ctx, 1215, 1142, 86));
  // For the act Mori jumps up from the book, and lies down again at the end.
  const u = t === 0 ? state.turns.get('Mori')?.u || 0 : 0;
  const up = u > 0.09 && u < 0.91;
  if (up) {
    drawLyingBook();
    enact('mori', 1215, 1136, { ...mv, rot: 0, squash: 0 }, SIZE, u, { clock: A });
  } else {
    const pose = {
      ...mv,
      rot: mv.rot * 0.3,
      head: mv.head * 1.3 + Math.sin(A * 1.1) * 0.02,
      squash: mv.squash * 0.6 + pop(READ - 1.2, READ - 0.9) - pop(0.2, 0.4) * 0.6 + prog(u, 0, 0.09) + (u ? 1 - prog(u, 0.91, 1) : 0) * (u > 0.5),
    };
    act('gmori', 1215, 1142 - mv.hop * 0.4, pose);
  }
  if (t === 0) state.standing.set('Mori', { who: 'Mori', name: 'gmori', x: 1215, y: 1142, size: SIZE, flip: 1 });
}

// A scene fits: Mori jumps for joy.
function drawMoriGlad({ t, S4, joy, pop, live }) {
  const mv = live(1215, 1060, 8);
  const p = { ...mv, air: clamp(joy(0.6, 1)) * 1.4, wind: 0.3 + joy(0.6, 0.4), squash: pop(S4 + 2.4, S4 + 2.6) };
  act('mori', 1330, 1140 - joy(0.6, 30), { ...p, under: ctx => moriArms(ctx, {}, p, t) });
}

// Mori runs and jumps along the upper shelves.
function drawMoriSearching({ t, mori: m }) {
  const grab = moriReach(t);
  if (!m.air) also(ctx => ground(ctx, m.x, m.y, 30));
  // Tiptoes to reach the book, a small sink when its weight arrives, and a push with the throw.
  const w = grab?.w || 0;
  const up = w * (grab?.up || 0);
  const L = grab ? launch(grab.i) : 0;
  const stands = !m.air && !m.run;
  const flip = grab && (stands || w > 0.4) ? grab.dir : m.dir;
  const y = m.y - (m.run ? Math.abs(Math.sin(m.ph * TAU)) * 9 : 0) - up * (stands ? 9 : 0);
  const p = {
    flip,
    air: m.air * (1 - w),
    wind: m.run || m.air ? 0.3 + 0.7 * Math.max(m.air, m.run ? 1 : 0) : 0.3,
    walk: m.run ? 1 : 0,
    ph: m.ph,
    swing: m.run ? Math.sin(m.ph * TAU) * 0.5 : 0,
    both: grab?.both || 0,
    rot: (m.air * 0.2 - m.rise * 0.16 * m.air) * (1 - w) + (m.run ? 0.1 : 0),
    squash:
      (m.land < 0.2 && stands ? Math.sin((m.land / 0.2) * Math.PI) * 0.7 * (1 - up) : -m.air * 0.35)
      - up * 0.25
      + (grab ? pulse(t, L + 0.08, L + 0.26) * 0.5 - pulse(t, L + 0.22, L + 0.42) * 0.4 : 0),
    head: up * -0.1 + (grab ? (1 - grab.up) * w * 0.06 : 0),
    look: grab ? [0.7, lerp(0.5, -1, grab.up)] : [0.7, m.air ? -0.6 : 0],
  };
  act('mori', m.x, y, { ...p, under: ctx => moriArms(ctx, { x: m.x, y, flip, rot: p.rot }, p, t) });
}

// A little light on every face, so nobody disappears at night.
function lightFaces({ t, S4, good, night, lies, nook: n, pip: pi, folio: fo, mori: m, novaX, inkiX }) {
  const load = held(t);
  for (const [x, y] of [
    [n.x, n.y - 60],
    [pi.x, pi.y - 85],
    [fo.x, fo.y - 65],
    lies ? [1215, 1080] : good ? [1330, 1050] : [m.x, m.y - 90],
    [novaX, 920],
    [inkiX, 900],
  ]) {
    lamp(x, y, 170, 0.46 * night, '255,232,205');
  }
  if (load) lamp(n.x, n.y - 120 - (state.pile.total * load) / 40, 300, (0.5 * night * load) / 20);
  const done = order.filter(j => t > rests(j)).length;
  if (done && t < S4 + 4) lamp(1565, 1100 - (state.second.total * done) / 40, 300, 0.55 * night);
}

export function drawFriends(c, t) {
  const m = momentAt(t);
  drawTable(m);
  drawNova(m);
  drawInkiAndQuill(m);
  drawLuma(m);
  drawFolio(m);
  drawNook(m);
  drawPip(m);
  drawMori(m);
  lightFaces(m);
  perform(c);
}

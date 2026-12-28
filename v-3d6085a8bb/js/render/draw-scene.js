/* Frame renderer: friends, magnifying glass, evening lighting, flying story/books,
   open answer book, and Inki & Quill writing on the overlay canvas. */

import { TAU, back, clamp, hash, io, lerp, prog, pulse, soft, within } from '../math.js';
import { $, currentStory, state } from '../state.js';
import { fidget, gaze } from '../animation/behavior.js';
import { folioReads, folioTakes, moriReach, sits, tugAt } from '../animation/hands.js';
import { camera, dusk } from '../animation/camera.js';
import { folioAt, lumaAt, moriAt, pipAt } from '../animation/paths.js';
import {
  AGAIN,
  CH,
  DESK,
  INKI,
  READ,
  bookAt,
  goHome,
  held,
  inRound,
  jolt,
  launch,
  nookAt,
  order,
  pulls,
  reads,
  rests,
  stageAt,
  stay,
  waits,
  winners,
} from '../animation/timeline.js';
import { folioArm, folioBook, folioFingers, moriArms, moriFingers } from './arms.js';
import { canvas, line, shape } from './brush.js';
import { BOOKW, COVERS, cover, getStarArt, openBook } from './books.js';
import { SIZE, hatAt } from './cast.js';
import { drawGlass, glassAt, holdGlass } from './glass.js';
import { enact } from './flair.js';
import { drawSign, gapIn, getRoom, getRoomScale, getTableArt, getTwigArt, spine } from './library.js';
import { act, also, perform } from './stage-gl.js';

const FLIES = Array.from({ length: 44 }, (_, i) => ({
  to: i % 20,
  a: hash(i, 1, 4) * TAU,
  d: hash(i, 2, 4),
  s: 0.7 + hash(i, 3, 4) * 0.8,
}));

let behindCanvas = null;
let behindAt = -1e9;
let behindT = -1;
let shadowCanvas = null;
let shadowCtx = null;
let penSheet = null;
let penCtx = null;
let topUsed = false;

export function put(c, x, y, flip, fn, s = CH) {
  c.save();
  c.translate(x, y);
  c.scale(flip < 0 ? -s : s, s);
  fn(c);
  c.restore();
}

export function ground(c, x, y, w, a = 0.2) {
  c.fillStyle = `rgba(74,34,16,${a})`;
  c.beginPath();
  c.ellipse(x, y + 2, w, w * 0.17, 0, 0, TAU);
  c.fill();
}

export function lamp(x, y, r, a = 1, col = '255,206,120') {
  state.lights.push([x, y, r, a, col]);
}

export function halo(c, x, y, r, a, col = '255,214,130') {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col},${a})`);
  g.addColorStop(0.35, `rgba(${col},${a * 0.42})`);
  g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// On the first page a friend plays an act while the mouse is over them. Everywhere else they just do their work.
export function play(name, who, x, y, p, s = SIZE) {
  if (state.T !== 0) return act(name, x, y, p, s);
  state.standing.set(who, { who, name, x, y, size: s, flip: p.flip || 1 });
  const u = state.turns.get(who)?.u;
  return u ? enact(name, x, y, p, s, u, { clock: state.A }) : act(name, x, y, p, s);
}

export function inkAndQuill(x, y, s, quill, inki = {}) {
  const [a, b] = hatAt(x, y, s);
  if (quill) play('feather', 'Quill', a, b, quill, s);
  play('inki', 'Inki', x, y, inki, s);
}

export function drawFriends(c, t) {
  const S4 = state.K.S4;
  const A = state.A;
  const n0 = winners();
  const good = !state.K.none && t > S4 + 2.4;
  const sad = state.K.none ? prog(t, S4 + 1.6, S4 + 2.8) : 0;
  const night = dusk(t);
  const calm = 1 - prog(t, S4 + 4.4, S4 + 5.4);
  const reading = within(t, READ - 0.1, S4, 0.3);
  const joy = (s, h) => (good ? Math.abs(Math.sin((t - S4) * 5.1 + s)) * h * calm : 0);
  const pop = (a, b) => pulse(t, a, b);
  const low = [0, 0.95];

  // Everybody who is not busy: eyes, head and body follow what happens.
  const live = (x, y, s, o = {}) => {
    const g = sad > 0.5 ? low : gaze(x, y, t, s);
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

  // The four who search: where they are, and whether they pull a book out now.
  const tug = k => {
    let v = 0;
    for (let i = k; i < 20; i += 4) v += pulse(t, launch(i) - 0.16, launch(i) + 0.22);
    return v;
  };
  const flyer = p => (p.air ? p.air * 0.16 - p.rise * 0.12 * p.air : 0);

  const fo = folioAt(t);
  const pi = pipAt(t);
  const lu = lumaAt(t);
  const m = moriAt(t);
  const n = nookAt(t);
  const shift = soft(prog(t, READ - 2.1, READ - 1.4));
  const novaX = lerp(990, 940, shift);
  const inkiX = lerp(1398, INKI, shift);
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

  // Nova keeps time: the sand falls while the others work.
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
      over: ctx => {
        const fast = t > 0.02 ? 1.9 : 0.8;
        for (let i = 0; i < 7; i++) {
          const e = (A * fast + i / 7) % 1;
          ctx.fillStyle = i % 2 ? '#b96f1c' : '#f2bd55';
          ctx.beginPath();
          ctx.arc(lerp(243, 256, e) + Math.sin(i * 9) * 2.4, lerp(232, 314, e * e), 3, 0, TAU);
          ctx.fill();
        }
        for (let i = 0; i < 4; i++) {
          const e = (A * fast * 1.2 + i / 4) % 1;
          ctx.globalAlpha = 1 - e;
          ctx.fillStyle = '#d8912f';
          ctx.beginPath();
          ctx.arc(257 + (i % 2 ? 1 : -1) * e * (12 + i * 5), 314 - Math.sin(e * Math.PI) * 9 + e * 9, 2.6, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    },
    0.275,
  );

  // Inki and Quill wait on the table and watch. Their work is to write the title page.
  if (t < state.K.S6 || state.K.none) {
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
        look: sad > 0.5 ? low : qv,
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

  // Folio searches, then reads every book on the table.
  const beat =
    order.reduce((s, j) => s + pulse(t, reads(j) - 0.05, reads(j) + Math.min(0.35, stay(j))), 0)
    + (waits(t) ? pulse(inRound(t), 0.28, 0.52) : 0);
  const rest = sits(t);
  const swap = pop(0.8, 1.1) + pop(READ - 0.9, READ - 0.58) + pop(S4 - 0.12, S4 + 0.15) + pop(S4 + 2.55, S4 + 2.85);
  const fv = live(fo.x, fo.y - 70, 4);
  const onTable = fo.y <= DESK + 1;

  if (!onTable || fo.air) also(ctx => ground(ctx, fo.x, onTable ? DESK : 1136, 44 * (1 - fo.air * 0.4)));
  if (rest) {
    // Folio reads, with the book in both hands: first the own one, and then every book from the pile.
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
  } else {
    // At the shelves: run, jump for the upper book, pull the lower one out, and throw both to Nook.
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

  // Nook collects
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

  // Pip searches, looks closely, and chooses
  const pl = tug(1);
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

  // Mori jumps between the shelves, then lies down with a book to watch
  const lies = t < 0.4 || (t >= READ - 1.2 && !good);
  const grab = moriReach(t);
  const mv = live(1215, 1060, 8);
  const lyingBook = () => also(ctx => {
    ctx.save();
    ctx.translate(1215, 1141);
    ctx.scale(190 / BOOKW, 190 / BOOKW);
    openBook(ctx, 2, 0.02);
    ctx.restore();
  });
  if (lies) {
    also(ctx => ground(ctx, 1215, 1142, 86));
    // For the act Mori jumps up from the book, and lies down again at the end.
    const u = t === 0 ? state.turns.get('Mori')?.u || 0 : 0;
    const up = u > 0.09 && u < 0.91;
    if (up) {
      lyingBook();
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
  } else {
    lyingBook();
    if (good) {
      const p = { ...mv, air: clamp(joy(0.6, 1)) * 1.4, wind: 0.3 + joy(0.6, 0.4), squash: pop(S4 + 2.4, S4 + 2.6) };
      act('mori', 1330, 1140 - joy(0.6, 30), { ...p, under: ctx => moriArms(ctx, {}, p, t) });
    } else {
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
  }

  // A little light on every face, so nobody disappears at night.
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

  perform(c);
}

export function drawRoom(c, dpr) {
  const { w, h } = state.view;
  const t = state.T;
  const A = state.A;
  const room = getRoom();
  const BK = getRoomScale();
  const starArt = getStarArt();
  const twigArt = getTwigArt();

  state.cam = camera(t);
  const cam = state.cam;
  state.lights = [];
  const n = dusk(t);

  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  const world = () => c.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * (w / 2 - cam.x * cam.s), dpr * (h / 2 - cam.y * cam.s));
  world();

  const x0 = cam.x - cam.w / 2;
  const y0 = cam.y - cam.h / 2;
  c.drawImage(room, x0 * BK, y0 * BK, cam.w * BK, cam.h * BK, x0, y0, cam.w, cam.h);
  drawSign(c);

  const books = order.map(i => ({ i, b: bookAt(i, t) }));
  for (const i of order) {
    const end = goHome(i) + 1.15;
    const win = state.rankOf[i] < winners();
    if (t >= launch(i) && (win || t < end)) {
      gapIn(c, state.found[i], t - launch(i), win ? 0 : soft(prog(t, end - 0.3, end - 0.04)));
    }
  }
  for (const i of order) {
    const a = within(t, launch(i) - 0.4, launch(i) + 0.35, 0.25);
    const s = state.found[i];
    if (a > 0 && !books[i].b) {
      const q = tugAt(i, t);
      c.save();
      gapIn(c, s, 0);
      c.translate(s.x, s.y + q.y);
      c.rotate(q.rot);
      spine(c, s);
      c.globalAlpha = a * 0.3;
      c.globalCompositeOperation = 'screen';
      c.fillStyle = '#ffe29a';
      c.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      c.restore();
    }
    if (a > 0) lamp(s.x, s.y, 130, a * 0.8);
  }

  drawFriends(c, t);

  for (const x of [565, 1835]) lamp(x, 100, 300, 0.65 * n);
  lamp(1200, 560, 420, 0.35 + 0.1 * n, '210,205,255');

  for (const { i, b } of books.filter(o => o.b && !o.b.reading).sort((p, q) => p.b.z - q.b.z)) {
    c.save();
    c.translate(b.x, b.y);
    c.rotate(b.rot);
    const z = b.size;
    if (b.open < 0.5) {
      const f = 1 - b.open * 1.6;
      c.rotate(((b.up || 0) - 1) * (Math.PI / 2));
      c.scale(z * Math.max(0.2, f), z);
      spine(c, state.found[i]);
    } else {
      const f = prog(b.open, 0.5, 1);
      c.scale(z * lerp(0.25, 1, f), z);
      openBook(
        c,
        state.found[i].col,
        0.26 + Math.sin(t * 2.4 + i) * 0.14,
        b.page || 0,
      );
    }
    c.restore();
    if (b.stars) {
      const g = currentStory().results[state.rankOf[i]].grade;
      const bw = 13 * z;
      for (let k = 0; k < g; k++) {
        const e = back(prog(b.stars, k * 0.2, k * 0.2 + 0.5));
        const u = k - (g - 1) / 2;
        if (e <= 0) continue;
        c.save();
        c.translate(b.x + u * bw * 1.5, b.y - 25 * z - Math.cos(u) * bw * 0.4);
        c.rotate(u * 0.2 + (1 - e) * 2);
        c.scale((e * bw) / 19 * 0.7, (e * bw) / 19 * 0.7);
        starArt(c);
        c.restore();
      }
    }
    if (b.open) lamp(b.x, b.y, 90 * z, 0.32 * b.open);
    if (b.glow) lamp(b.x, b.y, 260, b.glow);
  }

  if (state.artReady) {
    moriFingers(c, t);
    folioFingers(c);
    drawGlass(c, state.lens);
  }

  // Evening falls: darken everything, except near a light.
  if (n > 0.01) {
    if (!shadowCanvas) {
      shadowCanvas = canvas(8, 8);
      shadowCtx = shadowCanvas.getContext('2d');
    }
    const q = 0.125;
    const g = shadowCtx;
    const sw = Math.ceil(w * q);
    const shh = Math.ceil(h * q);
    if (shadowCanvas.width !== sw || shadowCanvas.height !== shh) {
      shadowCanvas.width = sw;
      shadowCanvas.height = shh;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    const m = [[255, 128], [255, 108], [255, 146]].map(([a, b]) => Math.round(lerp(a, b, n)));
    g.fillStyle = `rgb(${m})`;
    g.fillRect(0, 0, sw, shh);
    g.globalCompositeOperation = 'lighter';
    for (const [x, y, r, a, col] of state.lights) {
      const X = (w / 2 + (x - cam.x) * cam.s) * q;
      const Y = (h / 2 + (y - cam.y) * cam.s) * q;
      const R = r * cam.s * q;
      if (X < -R || Y < -R || X > sw + R || Y > shh + R) continue;
      const grad = g.createRadialGradient(X, Y, 0, X, Y, R);
      grad.addColorStop(0, `rgba(${col},${a * n * 0.8})`);
      grad.addColorStop(0.5, `rgba(${col},${a * n * 0.34})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = grad;
      g.fillRect(X - R, Y - R, R * 2, R * 2);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = 'multiply';
    c.drawImage(shadowCanvas, 0, 0, w, h);
    world();
  }

  c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 34; i++) {
    const x = 1040 + hash(i, 1, 9) * 320;
    const y = 215 + hash(i, 2, 9) * 270;
    const a = n * 0.8 * (0.5 + 0.5 * Math.sin(A * 1.4 + i * 1.9));
    if (a > 0.02) halo(c, x, y, 4 + hash(i, 3, 9) * 4, a, '255,250,225');
  }
  const lu = lumaAt(t);
  halo(c, lu.x, lu.y - 68, (90 + 60 * n) * (state.K.none && t > state.K.S4 + 0.4 ? 0.7 : 1), 0.3 + 0.28 * n);
  for (const [x, y, r, a] of state.lights) {
    if (r === 260 || r === 130) halo(c, x, y, r * 0.36, a * 0.5 * (0.35 + 0.65 * n));
  }
  if (n < 0.99) {
    for (let i = 0; i < 22; i++) {
      const x = 1080 + ((hash(i, 5, 2) * 420 + A * (5 + hash(i, 6, 2) * 7)) % 420);
      const y = 420 + ((hash(i, 7, 2) * 660 + A * 4) % 660);
      halo(c, x, y, 5, (1 - n) * 0.5 * (0.5 + 0.5 * Math.sin(A + i * 2)), '255,246,214');
    }
  }
  if (t > 1.1) {
    for (const f of FLIES) {
      const a = 1.12 + f.d * 0.35;
      const b = launch(f.to) - 0.3 + f.d * 0.25;
      const e = prog(t, a, b);
      const o = e < 1 ? 1 : 1 - prog(t, b, b + 0.5);
      if (e <= 0 || o <= 0) continue;
      const s = state.found[f.to];
      const q = soft(Math.pow(e, 0.8));
      const x = lerp(1264, s.x, q) + Math.cos(f.a + t * 2.3 * f.s) * 58 * Math.sin(e * Math.PI);
      const y = lerp(905, s.y, q) + Math.sin(f.a + t * 3 * f.s) * 46 * Math.sin(e * Math.PI) - Math.sin(e * Math.PI) * 70;
      halo(c, x, y, 17 * f.s, 0.95 * o);
    }
  }

  c.globalCompositeOperation = 'source-over';
  c.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Leaves close to us, so the room feels deep.
  const z = Math.max(0.75, Math.min(1.5, h / 640)) * lerp(1.12, 0.94, prog(cam.h, 820, 1270));
  for (const [x, f, r] of [[w + 16, -1, -0.04], [-16, 1, 0.02]]) {
    c.save();
    c.translate(x, -6 * z);
    c.scale(f * z, z);
    c.rotate(r + Math.sin(A * 0.8 + f) * 0.018);
    twigArt(c);
    c.restore();
  }

  // The story flies from the card to Luma.
  if (t > 0 && t < 1.2) {
    const e = prog(t, 0.08, 1.12);
    const q = io(e);
    const lx = w / 2 + (1264 - cam.x) * cam.s;
    const ly = h / 2 + (868 - cam.y) * cam.s;
    const x = lerp(state.cardAt.x, lx, q);
    const y = lerp(state.cardAt.y, ly, q) - Math.sin(q * Math.PI) * h * 0.17;
    const s = lerp(1.9, 0.28, q) * (1 - prog(t, 1.08, 1.18));
    c.save();
    c.translate(x, y);
    c.rotate(Math.sin(e * 8) * 0.22);
    c.scale(s * (0.55 + 0.45 * Math.abs(Math.cos(e * 9))), s);
    line(c, [[-60, -76], [60, -76], [60, 76], [-60, 76]], true);
    shape(c, '#fdf5e0', 2);
    c.strokeStyle = '#8b6a52';
    c.lineWidth = 2.4;
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.moveTo(-44, -54 + i * 15);
      c.lineTo(i === 7 ? 6 : 44 - ((i * 13) % 21), -54 + i * 15);
      c.stroke();
    }
    c.restore();
  }
}

export function drawBig(c, t) {
  const big = state.big;
  if (state.K.none || t < state.K.S5 || !big) return;
  const res = currentStory().results[0];
  const i = order.find(idx => state.rankOf[idx] === 0);
  const e = io(prog(t, state.K.S5, state.K.S6));
  const o = io(prog(t, state.K.S6, state.K.S7));
  const from = stageAt(0);
  const cam = state.cam;
  const R = state.bookRect;
  const sx = state.view.w / 2 + (from.x - cam.x) * cam.s;
  const sy = state.view.h / 2 + (from.y - cam.y) * cam.s;

  c.fillStyle = `rgba(52,26,14,${0.34 * e})`;
  c.fillRect(0, 0, state.view.w, state.view.h);

  const k = lerp(0.16, 1, e);
  const cx = lerp(sx, R.x + R.w / 2, e);
  const cy = lerp(sy, R.y + R.h / 2, e) - Math.sin(e * Math.PI) * 30;
  const { half, h, pad } = big;
  const shift = state.view.narrow ? 0 : -(1 - o) * (half / 2);

  c.save();
  c.translate(cx, cy);
  c.scale(k, k);
  c.rotate((1 - e) * -0.12);
  if (state.view.narrow) c.translate(-half / 2, 0);
  else c.translate(shift, 0);

  const g = c.createRadialGradient((half * (1 - o)) / 2, 0, h * 0.2, (half * (1 - o)) / 2, 0, h * 1.05);
  g.addColorStop(0, 'rgba(255,222,140,.6)');
  g.addColorStop(1, 'rgba(255,222,140,0)');
  c.fillStyle = g;
  c.fillRect(-half * 1.8, -h * 1.1, half * 3.6, h * 2.2);

  const img = (cv, x, w) => {
    c.save();
    c.translate(x, 0);
    c.scale(w, 1);
    c.drawImage(cv, -pad, -h / 2 - pad, half + pad * 2, h + pad * 2);
    c.restore();
  };
  img(big.right, 0, 1);

  const art = cover(res.title, res.author, COVERS[state.found[i].col]);
  const a = Math.cos(o * Math.PI);
  const leftIn = (w, cv = big.left) => {
    c.save();
    c.scale(w, 1);
    c.drawImage(cv, -half - pad, -h / 2 - pad, half + pad * 2, h + pad * 2);
    c.restore();
  };

  if (!state.view.narrow) {
    if (a > 0) img(art, 0, Math.max(0.001, a));
    else leftIn(Math.max(0.001, -a));
  } else if (a > 0) {
    img(art, 0, Math.max(0.001, a));
  }

  if (state.flip < 1) {
    const f = Math.cos(io(state.flip) * Math.PI);
    if (f > 0) img(big.leafR, 0, Math.max(0.001, f));
    else if (!state.view.narrow) leftIn(Math.max(0.001, -f), big.leafL);
  }
  c.restore();
}

export function draw(c, dpr, viewEl) {
  // Behind the large book the room moves a few times a second, which leaves time for the pages.
  if (!state.K.none && state.T >= state.K.S6) {
    if (!behindCanvas) behindCanvas = canvas(8, 8);
    const now = performance.now();
    state.cam = camera(state.T);
    if (now - behindAt > 220 || behindCanvas.width !== viewEl.width || Math.abs(state.T - behindT) > 0.6) {
      if (behindCanvas.width !== viewEl.width || behindCanvas.height !== viewEl.height) {
        behindCanvas.width = viewEl.width;
        behindCanvas.height = viewEl.height;
      }
      drawRoom(behindCanvas.getContext('2d'), dpr);
      behindAt = now;
      behindT = state.T;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.drawImage(behindCanvas, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else {
    drawRoom(c, dpr);
    behindT = -1;
  }
  drawBig(c, state.T);
}

// Inki and Quill are drawn on a sheet above the page, so the letters never shine through them.
export function drawWriters(dpr, t, viewEl, penPosition) {
  if (!penSheet) {
    penSheet = $('#pen');
    penCtx = penSheet.getContext('2d');
  }
  const on = !state.K.none && t >= state.K.S6 && state.big;
  if (!on && !topUsed) return;
  if (penSheet.width !== viewEl.width || penSheet.height !== viewEl.height) {
    penSheet.width = viewEl.width;
    penSheet.height = viewEl.height;
  }
  penCtx.setTransform(1, 0, 0, 1, 0, 0);
  penCtx.clearRect(0, 0, penSheet.width, penSheet.height);
  topUsed = Boolean(on);
  if (!on) return;

  penCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = state.view.narrow;
  const R = state.bookRect;
  const cam = state.cam;
  const s = n ? 0.2 : (0.3 - 0.06 * (1 - prog(R.x, 70, 190))) * clamp(R.h / 560, 0.7, 1.15);
  const half = 250 * s;
  // Where there is little room beside the book, Inki stands lower, so that the story stays readable.
  const tight = n ? 0 : 1 - prog(R.x, 70, 190);
  const spot = n ? { x: R.x + R.w - half - 6, y: R.y + R.h - 16 } : { x: Math.max(half * 0.9, R.x - half * 0.72), y: R.y + R.h + 4 + tight * 62 };
  const [a, b, c, d] = state.K.W;

  // Inki jumps from the table to the side of the page.
  const e = prog(t, state.K.S6, state.K.S7 - 0.1);
  const q = io(e);
  const x = lerp(state.view.w / 2 + (INKI - cam.x) * cam.s, spot.x, q);
  const y = lerp(state.view.h / 2 + (DESK - cam.y) * cam.s, spot.y, q) - Math.sin(q * Math.PI) * state.view.h * 0.2;
  const z = lerp(0.25 * cam.s, s, q);
  const alpha = n ? 1 - prog(t, d + 0.1, state.K.END - 0.1) : 1;
  if (alpha <= 0) return;

  const [hx, hy] = hatAt(x, y, z);
  const dip = pulse(t, (b + c) / 2 - 0.12, (b + c) / 2 + 0.22) + pulse(t, state.K.S7 - 0.15, state.K.S7 + 0.1) + pulse(t, d + 0.55, d + 0.75);
  const inki = {
    squash: dip * 0.7 + pulse(t, state.K.S7 - 0.15, state.K.S7 + 0.15),
    rot: e < 1 ? Math.sin(e * Math.PI) * 0.12 : 0,
    wind: e < 1 ? 0.6 : 0.1,
    look: t > a && t < d ? [0.9, -0.9] : [0.2, 0],
    shut: t > d + 0.5 && t < d + 0.8 ? 0.95 : 0,
    alpha,
  };

  let out = 0;
  let m = null;
  if (t > state.K.S7 - 0.1 && t < state.K.END - 0.02) {
    m = penPosition();
    out =
      t < a
        ? io(prog(t, state.K.S7 - 0.1, a))
        : t < b
          ? 1
          : t < c
            ? Math.abs(io(prog(t, b, c)) * 2 - 1)
            : t < d
              ? 1
              : 1 - io(prog(t, d, state.K.END - 0.05));
  }

  const writes = (t > a && t < b) || (t > c && t < d);
  const fx = m ? lerp(hx, m.x, out) : hx;
  const fy = (m ? lerp(hy, m.y, out) : hy) - Math.sin(out * Math.PI) * 40 * (n ? 0.6 : 1) + (writes ? Math.sin(t * 31) * 1.6 : 0);
  const feather = {
    rot: lerp(Math.sin(state.A * 0.9) * 0.03, 0.05 + (writes ? Math.sin(t * 23) * 0.05 : 0), out),
    curl: writes ? Math.sin(t * 23) * 0.25 : 0,
    look: out > 0.5 ? [-0.5, 0.8] : [0, 0],
    shut: t >= state.K.END - 0.1 ? 0.95 : 0,
    alpha,
  };

  if (out < 0.06) {
    // When the page is written they rest beside the book, and wake up when the mouse comes.
    const beside = (name, who, px, py, p) => {
      if (t < state.K.END) return act(name, px, py, p, z);
      state.standing.set(who, { who, name, x: px, y: py, size: z, flip: 1, onPage: true });
      const u = state.turns.get(who)?.u;
      if (!u) return act(name, px, py, p, z);
      return enact(name, px, py, { ...p, shut: 0 }, SIZE, u, { k: z / SIZE, clock: state.A, ink: '#e9ab3f', aside: 48 });
    };
    beside('feather', 'Quill', hx, hy, feather);
    beside('inki', 'Inki', x, y, inki);
  } else {
    act('inki', x, y, inki, z);
    act('feather', fx, fy, feather, lerp(z, z * 1.1, out));
  }
  perform(penCtx);
}

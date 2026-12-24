/* What each friend does in the cabinet when the mouse is over them. Every act is one round that begins and
   ends standing still (u goes from 0 to 1), so it always ends softly, also when the mouse leaves in the middle. */

import { TAU, hash, io, lerp, prog, pulse, soft } from '../math.js';

const hold = (u, a = 0.18, b = 0.8) => soft(prog(u, 0, a)) * (1 - soft(prog(u, b, 1)));

// Seconds of one round, and the pose at moment u. dx, dy: how far the friend moves (in the units of the room).
export const ANTICS = {
  Luma: {
    seconds: 2.6,
    pose(u) {
      const e = hold(u);
      return {
        dy: -20 * e - Math.sin(u * TAU * 2) * 4 * e,
        glow: e,
        p: { arms: e * 1.05, squash: pulse(u, 0, 0.12) * 0.5 - e * 0.15 + pulse(u, 0.92, 1) * 0.4, rot: Math.sin(u * TAU * 2) * 0.06 * e },
      };
    },
  },
  Mori: {
    seconds: 1.9,
    pose(u) {
      const a = pulse(u, 0.1, 0.42);
      const b = pulse(u, 0.52, 0.88);
      const air = Math.max(a * 0.75, b);
      return {
        dy: -30 * a - 46 * b,
        p: {
          air: air * 1.3,
          wind: 0.3 + 0.6 * hold(u, 0.2, 0.75),
          rot: (a - b) * 0.09,
          squash: pulse(u, 0, 0.11) * 0.8 + pulse(u, 0.42, 0.53) * 0.8 + pulse(u, 0.88, 1) * 0.7 - air * 0.3,
        },
      };
    },
  },
  Folio: {
    seconds: 2.4,
    pose(u) {
      const e = hold(u, 0.12, 0.7);
      return {
        dy: -14 * pulse(u, 0.1, 0.3) - 8 * pulse(u, 0.34, 0.5),
        pages: prog(u, 0.14, 0.96),
        p: { arms: e * (0.8 + Math.sin(u * TAU * 4) * 0.2), ruffle: e * 0.9, squash: pulse(u, 0, 0.12) * 0.7 - pulse(u, 0.1, 0.3) * 0.4, rot: Math.sin(u * TAU * 3) * 0.045 * e },
      };
    },
  },
  Pip: {
    seconds: 3.4,
    pose(u) {
      const e = hold(u, 0.16, 0.84);
      return {
        dx: -42 * e,
        glass: { on: e, u: prog(u, 0.2, 0.82), paper: soft(prog(e, 0.6, 1)) },
        p: { tool: e * (0.5 + Math.sin(u * TAU * 1.5) * 0.06), lean: e * 0.06, squash: pulse(u, 0, 0.1) * 0.5 },
        look: e > 0.3 ? [1.2, 0.2] : null,
      };
    },
  },
  Nook: {
    seconds: 3,
    pose(u) {
      const landed = [0.18, 0.32, 0.46].map(a => pulse(u, a, a + 0.09));
      const e = hold(u, 0.2, 0.82);
      return {
        catches: u,
        dy: -10 * pulse(u, 0.8, 0.94),
        p: {
          tilt: Math.sin(u * TAU * 2.5) * 0.3 * e,
          squash: landed[0] * 0.6 + landed[1] * 0.75 + landed[2] * 0.9 + pulse(u, 0.72, 0.82) * 0.8 - pulse(u, 0.8, 0.94) * 0.4,
        },
        look: u > 0.04 && u < 0.9 ? [0.1, -1] : null,
      };
    },
  },
  Nova: {
    seconds: 2.3,
    pose(u) {
      return {
        dy: -44 * pulse(u, 0.14, 0.72),
        p: {
          spin: u > 0.14 && u < 0.72 ? io(prog(u, 0.14, 0.72)) * TAU : 0,
          squash: pulse(u, 0, 0.14) * 0.9 + pulse(u, 0.72, 0.86) * 0.9,
          wind: 0.2 + hold(u) * 0.7,
          rot: Math.sin(prog(u, 0.74, 1) * TAU * 1.5) * 0.06 * (1 - prog(u, 0.74, 1)),
        },
      };
    },
  },
  Inki: {
    seconds: 2.6,
    pose(u) {
      const e = hold(u);
      return {
        dy: -9 * pulse(u, 0.06, 0.2),
        lantern: e,
        p: {
          lift: 24 * e,
          swing: Math.sin(u * TAU * 2) * 0.34 * e,
          wind: 0.12 + 0.35 * e,
          rot: Math.sin(u * TAU) * 0.05 * e,
          squash: pulse(u, 0, 0.08) * 0.6 + pulse(u, 0.2, 0.3) * 0.5,
        },
        look: e > 0.3 ? [1, -0.5] : null,
      };
    },
  },
  Quill: {
    seconds: 3.6,
    pose(u) {
      const q = prog(u, 0.16, 0.74);
      const e = hold(u, 0.14, 0.82);
      const [x, y] = inkAt(q);
      return {
        away: e,
        dx: (x - REST[0]) * e,
        dy: (y - REST[1]) * e,
        ink: { to: q, fade: 1 - prog(u, 0.84, 1) },
        p: { curl: Math.sin(u * TAU * 5) * 0.16 * e, rot: e * (0.05 + Math.sin(u * TAU * 5) * 0.05) },
        look: e > 0.3 ? [-0.5, 0.9] : null,
      };
    },
  },
};

// Quill's line: loops, as in old handwriting. Measured from the middle of the niche's floor.
export const REST = [-44, 0];
export function inkAt(q) {
  const a = q * TAU * 4;
  return [lerp(-64, 40, q) - Math.sin(a) * 11, -62 - (1 - Math.cos(a)) * 13 * (0.7 + 0.5 * hash(Math.floor(q * 4), 2, 95)) + q * 4];
}

// The books that fall on Nook: how high above the stack (1 is out of sight), and when they leave again.
export const DROPS = [0.18, 0.32, 0.46];
export function dropAt(n, u) {
  const a = DROPS[n];
  if (u < a - 0.16) return null;
  if (u < a) return prog(u, a - 0.16, a) ** 2 * -1 + 1;
  if (u < 0.82) return 0;
  return u < 0.98 ? soft(prog(u, 0.82, 0.98)) : null;
}

// One friend's turn: an act that has begun is always finished, and repeats after a rest while the mouse stays.
const REST_BETWEEN = 0.7;
export const newTurn = () => ({ u: 0, wait: 0 });
export function beginTurn(turn) {
  if (!turn.u) turn.u = 0.0001;
}
export function advanceTurn(turn, who, dt, stays) {
  if (turn.u) {
    turn.u += dt / ANTICS[who].seconds;
    if (turn.u >= 1) Object.assign(turn, { u: 0, wait: REST_BETWEEN });
  } else if (turn.wait > 0) turn.wait -= dt;
  else if (stays) beginTurn(turn);
}

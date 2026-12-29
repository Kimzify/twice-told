/* Small math, easing, noise, and colour helpers shared across rendering and animation. */

export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export const lerp = (a, b, t) => a + (b - a) * t;

export const prog = (t, a, b) => clamp((t - a) / (b - a));

export const io = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export const out = t => 1 - (1 - t) ** 3;

export const back = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

export const soft = t => t * t * (3 - 2 * t);

export const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const pulse = (t, a, b) => (t < a || t > b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));

export const within = (t, a, b, fade = 0.3) => Math.min(prog(t, a, a + fade), 1 - prog(t, b - fade, b));

export const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, y, s = 1) {
  const a = Math.floor(x);
  const b = Math.floor(y);
  const u = soft(x - a);
  const v = soft(y - b);
  return lerp(
    lerp(hash(a, b, s), hash(a + 1, b, s), u),
    lerp(hash(a, b + 1, s), hash(a + 1, b + 1, s), u),
    v,
  );
}

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function mix(a, b, t) {
  const p = rgb(a);
  const q = rgb(b);
  return '#' + p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join('');
}

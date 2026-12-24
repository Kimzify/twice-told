/* WebGL2 character mesh stage: draws every character sheet of one frame side by side,
   then the 2D painting copies them into the library scene. */

import { TAU, clamp, hash, rgb } from '../math.js';
import { state } from '../state.js';
import { blink, canvas, line } from './brush.js';
import { CAST, SIZE, STILL, deformPoint } from './cast.js';

export const CELL = 512;
export const COLS = 4;
export const ROWS = 3;
export const MARGIN = 74;

export const VERTEX_SHADER_SRC = `#version 300 es
in vec4 at;
uniform vec4 box;
out vec2 p;
void main() {
  p = at.zw;
  vec2 q = (at.xy + box.xy) * box.z;
  gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0, 1);
}`;

export const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 p;
out vec4 o;
uniform sampler2D art;
uniform vec2 size;
uniform vec4 eye[2];
uniform float reach[2];
uniform int eyes;
uniform vec2 look;
uniform float open;
uniform vec4 tint;
void main() {
  vec2 q = p;
  for (int i = 0; i < eyes; i++) {
    vec2 c = eye[i].xy;
    vec2 r = eye[i].zw * vec2(1.5, 1.55);
    vec2 d = (q - c) / r;
    if (dot(d, d) < 1.) {
      float L = sqrt(1. - d.x * d.x);
      float v = abs(d.y) / L;
      float e = .68;
      float k = e * open;
      v = v < k ? v * e / k : e + (v - k) * (1. - e) / (1. - k);
      q.y = c.y + sign(d.y) * v * L * r.y;
    }
    d = (q - c) / reach[i];
    float m = 1. - dot(d, d);
    if (m > 0.) q -= look * m * m;
  }
  vec4 t = texture(art, q / size, -.6);
  if (tint.a > 0. && t.a > .01) {
    vec3 u = t.rgb / t.a;
    float m = smoothstep(.74, .6, u.g / max(u.r, .01)) * smoothstep(.2, .4, u.r);
    t.rgb = mix(u, tint.rgb * (.35 + 1.15 * dot(u, vec3(.4, .4, .2))), m * tint.a) * t.a;
  }
  o = t;
}`;

let stageGL = null;
let gl = null;
let grids = null;
const uniforms = {};
const points = new Float32Array(39 * 47 * 4);
let queue = [];

export function getStageGL() {
  return stageGL;
}

export function getGL() {
  return gl;
}

export function getQueue() {
  return queue;
}

export function setQueue(next) {
  queue = next;
}

export function initStageGL() {
  if (stageGL) return gl;
  stageGL = canvas(CELL * COLS, CELL * ROWS);
  gl = stageGL.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true });
  grids = { coarse: [20, 26], fine: [38, 46] };

  if (gl) {
    const compile = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC));
    gl.linkProgram(program);
    gl.useProgram(program);

    for (const name of ['box', 'size', 'eye', 'reach', 'eyes', 'look', 'open', 'tint']) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'at');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 4, gl.FLOAT, false, 0, 0);

    for (const grid of Object.values(grids)) {
      const [nx, ny] = grid;
      const indices = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i;
          const b = a + nx + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      grid.push(gl.createBuffer());
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid[2]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
  }

  return gl;
}

// Closed eyes: the skin around an eye is diffused over it, then one ink line is drawn.
export function closeEyes(k) {
  const c = canvas(k.img.width, k.img.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  const z = k.img.width / k.w;
  g.drawImage(k.img, 0, 0);

  for (const [ex, ey, rx, ry] of k.eyes) {
    const a = rx * 1.22 * z;
    const b = ry * 1.16 * z;
    const x0 = Math.floor(ex * z - a - 2);
    const y0 = Math.floor(ey * z - b - 2);
    const w = Math.ceil(a * 2 + 5);
    const h = Math.ceil(b * 2 + 5);
    const im = g.getImageData(x0, y0, w, h);
    const d = im.data;
    const hole = [];
    const holeSet = new Set();
    const f = new Float32Array(d);

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (((x + x0 - ex * z) / a) ** 2 + ((y + y0 - ey * z) / b) ** 2 < 1) {
          const idx = (y * w + x) * 4;
          hole.push(idx);
          holeSet.add(idx);
        }
      }
    }

    const mean = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < f.length; i += 4) {
      if (!holeSet.has(i)) {
        mean[0] += f[i];
        mean[1] += f[i + 1];
        mean[2] += f[i + 2];
        n++;
      }
    }
    for (const i of hole) {
      for (let q = 0; q < 3; q++) f[i + q] = mean[q] / n;
    }
    for (let t = 0; t < 260; t++) {
      for (const i of hole) {
        for (let q = 0; q < 3; q++) {
          f[i + q] = (f[i + q - 4] + f[i + q + 4] + f[i + q - w * 4] + f[i + q + w * 4]) / 4;
        }
      }
    }
    for (const i of hole) {
      const v = (hash(i, 3, 8) - 0.5) * 7;
      for (let q = 0; q < 3; q++) d[i + q] = f[i + q] + v;
      d[i + 3] = 255;
    }
    g.putImageData(im, x0, y0);

    g.strokeStyle = '#33201a';
    g.lineCap = 'round';
    const len = rx * 1.02 * z;
    const y = (ey + ry * 0.12) * z;
    for (const [lw, offset] of [[4.6 * z, 0], [2.6 * z, 0.7 * z]]) {
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(ex * z - len, y - offset);
      g.quadraticCurveTo(ex * z, y + ry * 0.52 * z, ex * z + len, y - offset);
      g.stroke();
    }
  }
  return c;
}

// Folio smiles with closed eyes in the picture. To read and look around, Folio also needs open ones.
export function openEyes(k) {
  const c = canvas(k.img.width, k.img.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  const z = k.img.width / k.w;
  g.drawImage(k.img, 0, 0);

  for (const [ex, ey, rx, ry] of k.eyes) {
    const a = 25 * z;
    const b = 13 * z;
    const x0 = Math.floor(ex * z - a - 2);
    const y0 = Math.floor(ey * z - b - 2);
    const w = Math.ceil(a * 2 + 5);
    const h = Math.ceil(b * 2 + 5);
    const im = g.getImageData(x0, y0, w, h);
    const d = im.data;
    const f = new Float32Array(d);
    const hole = [];

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (((x + x0 - ex * z) / a) ** 2 + ((y + y0 - ey * z) / b) ** 2 < 1) {
          hole.push((y * w + x) * 4);
        }
      }
    }
    for (const i of hole) {
      f[i] = 250;
      f[i + 1] = 226;
      f[i + 2] = 176;
    }
    for (let t = 0; t < 200; t++) {
      for (const i of hole) {
        for (let q = 0; q < 3; q++) {
          f[i + q] = (f[i + q - 4] + f[i + q + 4] + f[i + q - w * 4] + f[i + q + w * 4]) / 4;
        }
      }
    }
    for (const i of hole) {
      for (let q = 0; q < 3; q++) d[i + q] = f[i + q];
    }
    g.putImageData(im, x0, y0);

    g.save();
    g.translate(ex * z, ey * z);
    g.rotate(-0.1);
    const grad = g.createLinearGradient(0, -ry * z, 0, ry * z);
    grad.addColorStop(0, '#2a1610');
    grad.addColorStop(1, '#5a3018');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, rx * 0.82 * z, ry * 0.86 * z, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#fff8ea';
    g.beginPath();
    g.ellipse(rx * 0.22 * z, -ry * 0.4 * z, rx * 0.3 * z, ry * 0.2 * z, 0, 0, TAU);
    g.fill();
    g.restore();
  }
  return c;
}

// Takes a painted arm away: the colours around it flow into its place.
export function without(src, k) {
  const z = k.img.width / k.w;
  const c = canvas(k.img.width, k.img.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const mask = canvas(c.width, c.height).getContext('2d', { willReadFrequently: true });
  mask.scale(z, z);
  line(mask, k.gone.edge, true);
  mask.fill();
  mask.lineWidth = 5;
  mask.lineJoin = 'round';
  mask.stroke();
  const xs = k.gone.edge.map(p => p[0] * z);
  const ys = k.gone.edge.map(p => p[1] * z);
  const x0 = Math.floor(Math.min(...xs) - 6);
  const y0 = Math.floor(Math.min(...ys) - 6);
  const w = Math.ceil(Math.max(...xs) + 6) - x0;
  const h = Math.ceil(Math.max(...ys) + 6) - y0;
  const im = g.getImageData(x0, y0, w, h);
  const m = mask.getImageData(x0, y0, w, h).data;
  const f = new Float32Array(im.data);
  const hole = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (m[i + 3] > 20) {
        hole.push(i);
        [f[i], f[i + 1], f[i + 2]] = k.gone.paint || [240, 208, 150];
      }
    }
  }
  // Empty places around a hand at the edge would make the colour dark, so there it stays even.
  for (let t = 0; t < (k.gone.cut ? 0 : 300); t++) {
    for (const i of hole) {
      for (let q = 0; q < 3; q++) f[i + q] = (f[i + q - 4] + f[i + q + 4] + f[i + q - w * 4] + f[i + q + w * 4]) / 4;
    }
  }
  for (const i of hole) {
    const v = (hash(i, 5, 8) - 0.5) * 9;
    for (let q = 0; q < 3; q++) im.data[i + q] = f[i + q] + v;
    im.data[i + 3] = 255;
  }
  g.putImageData(im, x0, y0);
  g.scale(z, z);
  if (k.gone.cut) {
    g.globalCompositeOperation = 'destination-out';
    line(g, [...k.gone.seam, [445, 320], [445, 276]], true);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  line(g, k.gone.seam);
  g.strokeStyle = '#3a1d12';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.stroke();
  return c;
}

function createTexture(img) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export async function loadCastArt(baseUrl = 'assets/characters', onReady = () => {}) {
  initStageGL();
  await Promise.all(
    Object.entries(CAST).map(async ([name, k]) => {
      const img = new Image();
      k.img = img;
      img.src = `${baseUrl}/${name}.webp`;
      await img.decode();
      if (!gl) return;

      const loose = k.arms || [];
      const cut = src => {
        const c = canvas(img.width, img.height);
        const g = c.getContext('2d');
        const z = img.width / k.w;
        g.scale(z, z);
        g.drawImage(src, 0, 0, k.w, k.h);
        for (const arm of loose) {
          g.globalCompositeOperation = 'destination-out';
          line(g, arm.edge, true);
          g.fill();
          g.globalCompositeOperation = 'source-over';
          line(g, arm.seam);
          g.strokeStyle = '#3a1d12';
          g.lineWidth = 2.6;
          g.lineCap = 'round';
          g.stroke();
        }
        return c;
      };

      for (const arm of loose.filter(a => !a.hidden)) {
        const c = canvas(img.width, img.height);
        const g = c.getContext('2d');
        const z = img.width / k.w;
        g.scale(z, z);
        line(g, arm.edge, true);
        g.clip();
        g.drawImage(img, 0, 0, k.w, k.h);
        arm.tex = createTexture(c);
      }

      if (k.smiles) {
        k.tex = createTexture(without(openEyes(k), k));
        k.shut = createTexture(without(img, k));
        return;
      }
      k.tex = createTexture(k.gone ? without(img, k) : cut(img));
      k.shut = k.eyes.length ? createTexture(cut(closeEyes(k))) : k.tex;
    }),
  );

  if (gl) onReady();
  state.artReady = true;
}

// The last part of every pose: breathing, squashing and leaning around the point on the ground.
export function settle(k, p, pt) {
  const up = k.foot[1] - pt.y;
  pt.y = k.foot[1] - up * (1 - p.squash * 0.16 + Math.sin(p.A * 2.3 + k.w) * 0.014);
  pt.x =
    k.foot[0]
    + (pt.x - k.foot[0]) * (1 + p.squash * 0.1 - Math.sin(p.A * 2.3 + k.w) * 0.008)
    + p.lean * up * (0.5 + 0.5 * clamp(up / k.h));
  return pt;
}

// Where a point of the picture is in the room, after the pose. Used to put things into a hand.
export function anchor(name, x, y, overrides, size, px, py) {
  const k = CAST[name];
  const p = { ...STILL, A: state.A, ...overrides };
  const pt = settle(k, p, deformPoint(k, px, py, p, p.A));
  const dx = (pt.x - k.foot[0]) * size;
  const dy = (pt.y - k.foot[1]) * size;
  const a = p.rot || 0;
  const rx = dx * Math.cos(a) - dy * Math.sin(a);
  return [x + (p.flip < 0 ? -rx : rx), y + dx * Math.sin(a) + dy * Math.cos(a)];
}

// The other way: a place in the room, as a point of the picture.
export function toPicture(name, X, Y, { x, y, size = SIZE, flip = 1, rot = 0 }) {
  const { foot } = CAST[name];
  const dx = ((X - x) * (flip < 0 ? -1 : 1)) / size;
  const dy = (Y - y) / size;
  return [foot[0] + dx * Math.cos(rot) + dy * Math.sin(rot), foot[1] - dx * Math.sin(rot) + dy * Math.cos(rot)];
}

export function pose(k, p, cell) {
  const { w, h } = k;
  const [nx, ny, orderBuf] = grids[k.fine ? 'fine' : 'coarse'];
  const scale = CELL / (Math.max(w, h) + MARGIN * 2);
  const cx = (cell % COLS) * CELL;
  const cy = ((cell / COLS) | 0) * CELL;
  const open = Math.min(1 - p.shut, p.blink ?? 1);
  const closed = open < 0.45;

  gl.viewport(cx, CELL * ROWS - cy - CELL, CELL, CELL);
  gl.scissor(cx, CELL * ROWS - cy - CELL, CELL, CELL);
  gl.uniform4f(uniforms.box, MARGIN, MARGIN, 1 / (Math.max(w, h) + MARGIN * 2), 0);
  gl.uniform2f(uniforms.size, w, h);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, orderBuf);

  if (k.eyes.length) {
    const e = k.eyes.flatMap(q => q.slice(0, 4));
    const r = k.eyes.map(q => q[4]);
    while (e.length < 8) e.push(0);
    if (r.length < 2) r.push(1);
    gl.uniform4fv(uniforms.eye, e);
    gl.uniform1fv(uniforms.reach, r);
  }
  gl.uniform2f(uniforms.look, (p.look?.[0] || 0) * 8, (p.look?.[1] || 0) * 8);
  gl.uniform1f(uniforms.open, open);
  const t = p.tint ? rgb(p.tint) : null;
  gl.uniform4f(uniforms.tint, ...(t ? [t[0] / 255, t[1] / 255, t[2] / 255, 1] : [0, 0, 0, 0]));

  for (const part of [...(k.arms || []).filter(a => !a.hidden), k]) {
    let n = 0;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = (i / nx) * w;
        const y = (j / ny) * h;
        const pt = settle(k, p, deformPoint(part, x, y, p, p.A));
        points[n++] = pt.x;
        points[n++] = pt.y;
        points[n++] = x;
        points[n++] = y;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, part !== k ? part.tex : closed ? k.shut : k.tex);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, points, 0, n);
    gl.uniform1i(uniforms.eyes, part !== k || closed ? 0 : k.eyes.length);
    gl.drawElements(gl.TRIANGLES, nx * ny * 6, gl.UNSIGNED_SHORT, 0);
  }
  return scale;
}

export function wipe() {
  gl.scissor(0, 0, CELL * COLS, CELL * ROWS);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

// One frame is a list: painted friends and other drawings, from back to front.
export function act(name, x, y, overrides = {}, size = SIZE) {
  const p = { ...STILL, A: state.A, ...overrides };
  if (state.listening && state.T === 0) p.look = [-0.95, -0.1];
  p.blink = p.blink ?? (state.T > 0 && !state.playing && state.T < state.K.END
    ? 1
    : blink(state.A, name.length * 3 + name.charCodeAt(0)));
  queue.push({ name, x, y, size, p });
}

export function also(fn) {
  queue.push({ fn });
}

export function perform(ctx) {
  if (!state.artReady) {
    queue = [];
    return;
  }
  const list = queue.filter(q => q.name);
  if (gl && list.length) {
    wipe();
    list.forEach((q, i) => {
      q.cell = i;
      pose(CAST[q.name], q.p, i);
    });
  }
  for (const q of queue) {
    if (q.fn) {
      q.fn(ctx);
      continue;
    }
    const k = CAST[q.name];
    const m = Math.max(k.w, k.h) + MARGIN * 2;
    const s = q.size;
    ctx.save();
    ctx.translate(q.x, q.y);
    if (q.p.flip < 0) ctx.scale(-1, 1);
    if (q.p.rot) ctx.rotate(q.p.rot);
    if (q.p.spin) {
      const z = k.h * s * 0.5;
      ctx.translate(0, -z);
      ctx.rotate(q.p.spin);
      ctx.translate(0, z);
    }
    if (q.p.alpha != null) ctx.globalAlpha = q.p.alpha;
    if (q.p.under) {
      ctx.save();
      ctx.scale(s, s);
      ctx.translate(-k.foot[0], -k.foot[1]);
      q.p.under(ctx);
      ctx.restore();
    }
    if (gl) {
      ctx.drawImage(
        stageGL,
        (q.cell % COLS) * CELL,
        ((q.cell / COLS) | 0) * CELL,
        CELL,
        CELL,
        -(k.foot[0] + MARGIN) * s,
        -(k.foot[1] + MARGIN) * s,
        m * s,
        m * s,
      );
    }
    if (q.p.over) {
      ctx.save();
      ctx.scale(s, s);
      ctx.translate(-k.foot[0], -k.foot[1]);
      q.p.over(ctx);
      ctx.restore();
    }
    if (!gl) {
      ctx.drawImage(k.img, -k.foot[0] * s, -k.foot[1] * s, k.w * s, k.h * s);
    }
    ctx.restore();
  }
  queue = [];
}

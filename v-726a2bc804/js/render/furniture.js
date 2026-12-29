/* Things in the room that are drawn in every picture and not painted on its wall: the table, the stool,
   the leaves close to us, and the sign with the name of the site. */

import { SEPIA, box, ln, sh, sprite } from './brush.js';

let tableArtSprite = null;
let stoolSprite = null;
let twigArtSprite = null;

export function getTableArt() {
  if (!tableArtSprite) {
    tableArtSprite = sprite(
      520,
      176,
      260,
      10,
      c => {
        const o = { unit: 1.5, w: 2.1 };
        for (const x of [-206, 180]) sh(c, `M${x},18L${x + 26},18L${x + 22},150L${x + 4},150Z`, '#8f5731', o);
        sh(c, box(-222, 14, 444, 24), '#8f5731', o);
        ln(c, 'M-200,27L200,27', 1.2, '#5b3a26', 1.5);
        sh(c, 'M-240,0L240,0L236,17L-236,17Z', '#bd8148', { ...o, blots: 8 });
        for (const x of [-150, -20, 96]) ln(c, `M${x},7q40,4 86,1`, 1, '#8f5731', 1.5);
      },
      2.6,
      1,
    );
  }
  return tableArtSprite;
}

export function getStool() {
  if (!stoolSprite) {
    stoolSprite = sprite(
      84,
      136,
      42,
      6,
      c => {
        ln(c, 'M-18,8L-28,124M18,8L28,124', 8.6);
        ln(c, 'M-18,8L-28,124M18,8L28,124', 5.4, '#8f5731');
        ln(c, 'M-24,78L24,78', 7);
        ln(c, 'M-24,78L24,78', 4, '#a9713f');
        sh(c, 'M-32,0L32,0L29,13L-29,13Z', '#b27a46', { w: 2 });
      },
      2.6,
      1,
    );
  }
  return stoolSprite;
}

export function getTwigArt() {
  if (!twigArtSprite) {
    twigArtSprite = sprite(
      330,
      130,
      20,
      30,
      c => {
        ln(c, 'M0,0C80,22 190,14 296,58', 4, '#7a5233');
        for (let i = 0; i < 13; i++) {
          const t = i / 12.5;
          const x = 10 + t * 286;
          const y = 4 + t * t * 48;
          const u = i % 2 ? 1 : -1;
          c.save();
          c.translate(x, y);
          c.rotate(u * (0.9 - t * 0.3) + 0.2);
          const l = 46 - t * 14;
          sh(c, `M0,0Q${l * 0.4},${-l * 0.36} ${l},0Q${l * 0.4},${l * 0.36} 0,0Z`, ['#8fa069', '#c98544', '#a8b070', '#bd6a3c', '#7f9560'][i % 5], {
            w: 1.5,
            seed: i + 1,
          });
          ln(c, `M3,0L${l - 6},0`, 0.9);
          c.restore();
        }
      },
      2.4,
      1,
    );
  }
  return twigArtSprite;
}

// The name of the site: two planks in the window, one for each word. Not a part of the room, because the card to
// share uses the room too, and Luma would stand before the name there. Drawn by draw-scene.js, hung by ui/brand.js.
function paintSign(c) {
  const plank = (x, y, w, h, seed) => {
    sh(c, `M${x},${y + 4}L${x + w - 5},${y}L${x + w},${y + h * 0.4}L${x + w - 3},${y + h}L${x + 6},${y + h - 3}L${x + 1},${y + h * 0.6}Z`, '#74391a', {
      unit: 1.6, w: 3, blots: 3, tone: 0.6, seed,
    });
    for (const k of [0.2, 0.52, 0.82]) ln(c, `M${x + 14},${y + h * k}Q${x + w / 2},${y + h * k + 5} ${x + w - 14},${y + h * k - 1}`, 1.1, '#4d2410', 2);
  };
  const rope = (x, y0, y1) => {
    ln(c, `M${x},${y0}L${x},${y1}`, 6, SEPIA, 1.4);
    ln(c, `M${x},${y0}L${x},${y1}`, 3.4, '#d9b06c', 1.4);
  };
  const word = (t, x, y) => {
    c.font = '700 80px Amiri, Palatino, serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.fillStyle = '#3c1d0c';
    c.fillText(t, x + 3, y + 4);
    c.fillStyle = '#ffe3a0';
    c.fillText(t, x, y);
  };
  for (const x of [1096, 1304]) rope(x, 236, 500);
  for (const x of [1112, 1288]) rope(x, 566, 588);
  plank(1076, 496, 248, 74, 3);
  plank(1092, 584, 216, 74, 8);
  word('Twice', 1200, 557);
  word('Told', 1200, 645);
}

const SIGN = [1066, 226, 268, 442]; // x, y, width, height
let sign = null;

export function hangSign() {
  sign = sprite(SIGN[2], SIGN[3], -SIGN[0], -SIGN[1], paintSign, 2, 1);
}

export function drawSign(c) {
  sign?.(c);
}

import type { SightLook } from '@aincrad/shared';
import { line, oval, poly } from './fieldScene.ts';

type Ctx = CanvasRenderingContext2D;
const tau = 2 * Math.PI;

export const shade = (c: Ctx, w: number, h = w * 0.24) => oval(c, '#153d443b', 4, 2, w, h);
/** a stone lying at x, y: half its width, its height */
export const stone = (c: Ctx, x: number, y: number, w: number, h: number) => {
  poly(c, '#5f7472', x - w, y, x - w * 0.8, y - h * 0.7, x, y - h, x + w * 0.75, y - h * 0.75, x + w, y - h * 0.1, x + w * 0.4, y + h * 0.18, x - w * 0.6, y + h * 0.16);
  poly(c, '#a5b4ac', x - w, y, x - w * 0.8, y - h * 0.7, x, y - h, x + w * 0.3, y - h * 0.45, x - w * 0.3, y + h * 0.08);
  poly(c, '#d9dfcb', x - w * 0.8, y - h * 0.7, x, y - h, x + w * 0.75, y - h * 0.75, x + w * 0.25, y - h * 0.5);
};
/** a round post standing at x, y */
export const post = (c: Ctx, x: number, y: number, w: number, h: number, head = '#c9ab7c') => {
  poly(c, '#4b3b30', x - w, y, x - w * 0.8, y - h, x + w, y - h - 1, x + w * 1.15, y);
  poly(c, '#8a6c50', x - w, y, x - w * 0.8, y - h, x, y - h, x, y + 1.5);
  oval(c, head, x + w * 0.1, y - h, w * 0.95, w * 0.5);
};
export const curve = (c: Ctx, color: string, width: number, x: number, y: number, bx: number, by: number, tx: number, ty: number) => {
  c.beginPath(); c.lineCap = 'round'; c.lineWidth = width; c.strokeStyle = color; c.moveTo(x, y); c.quadraticCurveTo(bx, by, tx, ty); c.stroke();
};
const mud = (c: Ctx, w = 54, h = 17) => { oval(c, '#7a5f42a0', 0, -4, w + 5, h + 3); oval(c, '#a18157', 0, -5, w, h); oval(c, '#c3a275', -8, -9, w * 0.62, h * 0.5); };
export const water = (c: Ctx) => { oval(c, '#3f6b67', 0, 2, 62, 16); oval(c, '#6fa7a8', 0, 1, 57, 13); oval(c, '#c6e6dc77', -20, -4, 24, 3); };
/** the face of a rock, big enough to have something on it */
const wall = (c: Ctx) => {
  shade(c, 50, 11);
  poly(c, '#57636c', -50, 4, -46, -58, -20, -74, 20, -70, 46, -52, 50, 2, 10, 10, -30, 9);
  poly(c, '#93a0a0', -50, 4, -46, -58, -20, -62, 17, -60, 14, 4, -20, 8);
  poly(c, '#ccd4cb', -46, -58, -20, -74, 20, -70, 46, -52, 17, -60, -20, -62);
};
/** what is left of a tree lying on its side, hollow */
const trunk = (c: Ctx) => {
  shade(c, 56, 12);
  poly(c, '#4b3b30', -50, 2, -52, -20, -40, -30, 34, -34, 50, -22, 48, 2, 0, 9); poly(c, '#80664d', -50, -4, -50, -20, -40, -30, 34, -34, 46, -24, 0, -14); line(c, '#5c4a3b', 1.6, -34, -20, 20, -24);
  oval(c, '#c9ab7c', 43, -13, 12, 18); oval(c, '#3a2e26', 44, -12, 8, 13);
};

const DRAW: Record<SightLook, (c: Ctx) => void> = {
  hill(c) {
    shade(c, 62, 13);
    poly(c, '#4f7a4c', -60, 2, -44, -16, -20, -34, 6, -40, 30, -30, 50, -12, 62, 3, 20, 13, -30, 12);
    poly(c, '#86b35c', -60, 2, -44, -16, -20, -34, 6, -40, 12, -18, -10, 2, -30, 12);
    poly(c, '#b9d977', -44, -16, -20, -34, 6, -40, 30, -30, 8, -28, -18, -22);
    stone(c, 2, -36, 12, 10); stone(c, 3, -45, 8, 8); stone(c, 2, -52, 5, 6);
    line(c, '#5c4a3b', 2.4, 16, -34, 16, -68); poly(c, '#c65b3f', 16, -68, 34, -63, 16, -56);
  },
  bed(c) {
    oval(c, '#4f7a4c', 0, -2, 60, 20); oval(c, '#8fbd61', 0, -3, 53, 16); oval(c, '#c9e085', -4, -4, 38, 10);
    for (let i = 0; i < 26; i++) { const a = i / 26 * tau, x = Math.cos(a) * 55, y = -2 + Math.sin(a) * 17; curve(c, i % 2 ? '#3f6d49' : '#6c9c4d', 2.6, x, y, x + Math.cos(a) * 3, y - 14, x + Math.cos(a) * (12 + i % 3 * 3), y - 19 - i % 4 * 3); }
    for (const [x, y] of [[-20, -6], [-6, -9], [8, -3], [20, -7]] as const) line(c, '#a3c566', 1.8, x, y, x + 9, y - 2);
  },
  tree(c) {
    shade(c, 40, 10);
    for (const [x, tx, ty] of [[-12, -30, 3], [12, 30, 4], [2, 6, 8]] as const) curve(c, '#4b3b30', 6, 0, -14, x, -4, tx, ty);
    poly(c, '#5c4a3b', -13, 0, -11, -40, -16, -58, 14, -60, 11, -38, 14, 0, 0, 6); poly(c, '#7d6550', -13, 0, -11, -40, -16, -58, -3, -58, -2, -30, -4, 4);
    // the bark is off at the height of a hip
    poly(c, '#e0c69a', -9, -12, -8, -30, 4, -33, 6, -14, -1, -9); line(c, '#b48f63', 1.6, -4, -14, -3, -28); line(c, '#b48f63', 1.6, 1, -14, 1, -29);
    for (const [x, y, w, h, light] of [[-24, -68, 24, 14, 0], [22, -70, 24, 14, 0], [0, -82, 30, 17, 0], [-20, -74, 15, 8, 1], [6, -90, 18, 8, 1], [24, -76, 13, 6, 1]] as const) oval(c, light ? '#7fb04f' : '#3c7050', x, y, w, h);
  },
  stump(c) {
    shade(c, 52, 12);
    for (const [x, tx, ty] of [[-30, -52, 3], [30, 52, 4], [4, 12, 11]] as const) curve(c, '#4b3b30', 9, x * 0.5, -12, x, -4, tx, ty);
    poly(c, '#4b3b30', -34, 0, -30, -34, -16, -52, -6, -38, 6, -58, 16, -36, 28, -42, 34, 0, 0, 10); poly(c, '#80664d', -34, 0, -30, -34, -16, -52, -6, -38, 0, -8, -8, 8);
    // it went soft before it broke
    for (const [x, h] of [[-22, 22], [2, 30], [20, 20]] as const) { line(c, '#a9c25a', 6, x, -36, x, -36 + h); oval(c, '#d3e07c', x, -36 + h, 4, 5.5); }
  },
  reeds(c) {
    shade(c, 46, 11);
    for (let i = 0; i < 9; i++) {
      const x = -40 + i * 10, tx = x + (i % 3 - 1) * 7, h = 62 + i * 13 % 26;
      curve(c, i % 2 ? '#5f8a4c' : '#86a95a', 6, x, 4, x, -h * 0.6, tx, -h);
      if (i % 2) for (const f of [0.42, 0.56]) { oval(c, '#2f3b2b', x + (tx - x) * f * 0.5, -h * f, 2.6, 3); oval(c, '#e6ecc0', x + (tx - x) * f * 0.5 - 1, -h * f - 1, 1, 1); }
    }
  },
  scarecrow(c) {
    shade(c, 54, 12);
    for (let i = 0; i < 4; i++) { oval(c, '#8d7350', 0, 5 - i * 6, 58 - i * 9, 7); oval(c, '#c2a676', 0, 3 - i * 6, 56 - i * 9, 5); }
    line(c, '#4b3b30', 4, 0, -14, 0, -70); line(c, '#6c5441', 4, -26, -52, 27, -56);
    poly(c, '#8a5b46', -15, -54, 15, -56, 19, -22, 9, -27, 2, -19, -7, -27, -17, -20); poly(c, '#b27a5b', -15, -54, 0, -55, -1, -22, -7, -27, -17, -20); poly(c, '#e2cf9a', -34, -57, -25, -56, -25, -48, -36, -46); poly(c, '#e2cf9a', 35, -60, 26, -60, 27, -51, 37, -51);
    oval(c, '#e2cf9a', 0, -66, 10, 11); poly(c, '#8f7444', -19, -72, 0, -92, 19, -73, 8, -70, -8, -70);
  },
  sign(c) {
    shade(c, 24, 7); stone(c, -10, 2, 9, 9); stone(c, 9, 3, 7, 7);
    poly(c, '#4b3b30', -4, 0, -4, -78, 4, -80, 5, 0); poly(c, '#80664d', -4, 0, -4, -78, 0, -79, 0, 1);
    poly(c, '#d7b681', -30, -74, 34, -78, 44, -69, 34, -60, -30, -58); poly(c, '#f0d8a6', -30, -74, 34, -78, 40, -72, -30, -69);
    line(c, '#6c4f35', 2, -22, -66, -4, -67); line(c, '#6c4f35', 2, 1, -67, 24, -68.5);
    poly(c, '#a18a69', 26, -50, -24, -53, -33, -45, -24, -38, 26, -38); line(c, '#bfa983', 1.6, -20, -47, 18, -46);
  },
  posts(c) {
    water(c);
    for (const [x, h] of [[-40, 44], [-14, 54], [14, 60], [40, 50]] as const) { post(c, x, 3, 5, h, '#f3efe0'); oval(c, '#dceee5aa', x, 4, 10, 2.6); }
    for (const [x, y, tx, ty] of [[-40, -34, -14, -42], [-14, -42, 14, -48], [14, -48, 40, -38]] as const) curve(c, '#d7bd86', 2.4, x, y, (x + tx) / 2, Math.max(y, ty) + 14, tx, ty);
    oval(c, '#d8a93f', 27, -31, 4, 4.6);
  },
  tower(c) {
    shade(c, 40, 10);
    line(c, '#4b3b30', 5, -30, 3, -14, -58); line(c, '#4b3b30', 5, 32, 3, 16, -58); line(c, '#6c5441', 5, 0, 9, 1, -58); line(c, '#8a6c50', 2.6, -24, -20, 26, -20); line(c, '#8a6c50', 2.6, -20, -36, 21, -36);
    poly(c, '#6c5441', -28, -60, -14, -68, 30, -68, 24, -56, -24, -54); poly(c, '#c9ab7c', -28, -60, -14, -68, 6, -68, 0, -59); poly(c, '#c9ab7c', 14, -68, 30, -68, 24, -60, 9, -59);
    line(c, '#8a6c50', 3, -24, -62, -24, -80); line(c, '#8a6c50', 3, 26, -64, 26, -82); line(c, '#8a6c50', 3, -24, -78, 26, -80);
    for (const [x, h] of [[-46, 34], [-38, 44], [42, 40], [50, 30]] as const) { line(c, '#86a95a', 2.4, x, 6, x + 3, -h); line(c, '#7a5130', 4.4, x + 3, -h, x + 2, -h + 10); }
  },
  ladder(c) {
    shade(c, 40, 9);
    poly(c, '#46574a', -52, -70, 50, -74, 54, -52, 30, -46, -30, -44, -54, -50); poly(c, '#86b35c', -52, -70, 50, -74, 46, -62, -46, -60); poly(c, '#6f624d', -34, -46, 34, -48, 26, 2, -28, 5); poly(c, '#8d7c60', -34, -46, -4, -46, -8, 4, -28, 5);
    line(c, '#e2cf9a', 2.6, -11, -66, -13, 8); line(c, '#e2cf9a', 2.6, 13, -66, 15, 8);
    ['#5f87a3', '#c65b3f', '#d8a93f', '#5f87a3', '#c65b3f', '#eef2ea'].forEach((tie, i) => { const y = -56 + i * 12; line(c, '#f3e6bd', 3.6, -12, y, 14, y - 1); poly(c, tie, 11, y - 3, 19, y - 1, 16, y + 7, 11, y + 4); });
  },
  lamp(c) {
    shade(c, 30, 8); stone(c, -20, 0, 15, 22); stone(c, 17, 1, 12, 15);
    poly(c, '#4b3b30', -3, 0, -3, -70, 3, -70, 4, 0); line(c, '#4b3b30', 4, 0, -68, 22, -72); line(c, '#3a3f48', 1.6, 20, -71, 20, -62);
    oval(c, '#ffd36e38', 20, -48, 34, 30); oval(c, '#ffe08c55', 20, -48, 20, 18);
    poly(c, '#2f3b46', 11, -58, 20, -65, 29, -58, 27, -55, 13, -55); poly(c, '#ffcf5c', 14, -55, 26, -55, 25, -40, 15, -40); oval(c, '#fff7cf', 20, -46, 3, 5.5); poly(c, '#2f3b46', 12, -40, 28, -40, 26, -35, 14, -35);
  },
  hearth(c) {
    shade(c, 48, 12); oval(c, '#7a5f4266', 0, 0, 50, 13);
    oval(c, '#4a4540', 0, 0, 27, 9); oval(c, '#9d978c', 0, -2, 21, 6.5); oval(c, '#c3beb2', -5, -3, 11, 3); line(c, '#3c2f27', 5, -14, 1, 12, -8); line(c, '#3c2f27', 5, -8, -8, 13, 0);
    for (let i = 0; i < 11; i++) { const a = i / 11 * tau; stone(c, Math.cos(a) * 30, 3 + Math.sin(a) * 11, 6, 8); }
    poly(c, '#4b3b30', -60, -2, -54, -16, -30, -24, -26, -16, -48, 1); poly(c, '#8a6c50', -54, -16, -30, -24, -28, -19, -50, -9); oval(c, '#c9ab7c', -56, -8, 5, 7);
  },
  mill(c) {
    shade(c, 40, 10);
    poly(c, '#7d725d', -24, 4, -15, -62, 15, -62, 24, 4, 0, 11); poly(c, '#d8cba6', -24, 4, -15, -62, 2, -62, 0, 11); poly(c, '#4f3a34', -19, -60, 0, -86, 19, -60, 0, -56); poly(c, '#9a5a44', -19, -60, 0, -86, 1, -56);
    poly(c, '#3f342c', -8, 7, -8, -12, 2, -15, 3, 9); oval(c, '#3f342c', 7, -42, 4.6, 6);
    // the sails are off: a hub, and what is left of one arm
    line(c, '#5c4a3b', 3, -3, -58, -17, -70); line(c, '#5c4a3b', 3, -3, -58, 3, -51); oval(c, '#3f342c', -3, -58, 4.6, 4.6);
    line(c, '#8a6c50', 2.4, 20, 8, 12, -46); line(c, '#8a6c50', 2.4, 28, 6, 18, -46); for (let i = 0; i < 6; i++) line(c, '#c9ab7c', 1.8, 19 - i * 1.3, 1 - i * 8, 27 - i * 1.6, -1 - i * 8);
  },
  vent(c) {
    shade(c, 34, 9);
    poly(c, '#6f624d', -30, 4, -24, -28, 0, -36, 24, -28, 30, 4, 0, 12); poly(c, '#b3a58a', -30, 4, -24, -28, 0, -22, 0, 12); for (const [x, y, tx] of [[-28, -8, 0], [-26, -19, 0]] as const) line(c, '#6f624d', 1.6, x, y, tx, y + 9);
    oval(c, '#d8cba6', 0, -29, 25, 9); oval(c, '#2f2a26', 0, -29, 18, 6);
    for (const [x, bx, tx, ty, w] of [[-6, -26, -4, -78, 11], [5, 24, 12, -92, 13], [0, 4, -12, -64, 9]] as const) curve(c, '#f6faf24d', w, x, -32, bx, -54, tx, ty);
  },
  tracks(c) {
    mud(c, 58, 18);
    for (let i = 0; i < 6; i++) {
      const x = -42 + i * 16, y = 3 - i * 3 + i % 2 * 7;
      for (const s of [-1, 1]) poly(c, '#4d3a29', x + s * 1.2, y + 3, x + s * 6, y + 1, x + s * 5.5, y - 5, x + s * 2, y - 8);
    }
    stone(c, -52, -10, 10, 11); stone(c, 52, -8, 7, 8);
  },
  stones(c) {
    shade(c, 58, 12);
    for (const [x, y, w] of [[-42, -4, 13], [-14, 2, 15], [16, -5, 14], [44, 2, 13]] as const) {
      oval(c, '#7a5f42', x, y + 3, w + 4, 6); oval(c, '#c3a275', x - w - 3, y + 5, 5, 2.4);
      // up on one edge, the dark side showing
      poly(c, '#46413a', x - w, y + 2, x - w * 0.3, y - w * 1.5, x + w * 0.9, y - w * 1.1, x + w * 0.5, y + 4); poly(c, '#6d5f4e', x - w, y + 2, x - w * 0.3, y - w * 1.5, x + w * 0.1, y - w * 0.6, x - w * 0.2, y + 4); poly(c, '#d9dfcb', x - w * 0.3, y - w * 1.5, x + w * 0.9, y - w * 1.1, x + w * 0.7, y - w * 0.9, x - w * 0.2, y - w * 1.25);
    }
  },
  swirl(c) {
    for (const [x, y, r] of [[-30, -10, 24], [24, -16, 20], [8, 4, 30]] as const) {
      oval(c, '#8d7350', x, y, r, r * 0.42); oval(c, '#cdb386', x, y, r * 0.9, r * 0.36);
      for (const f of [0.72, 0.5]) { c.beginPath(); c.lineWidth = 2; c.strokeStyle = '#8d7350'; c.ellipse(x, y, r * f, r * f * 0.4, 0, f * 6, f * 6 + 5); c.stroke(); }
      oval(c, '#f0dfb4', x, y, r * 0.24, r * 0.1);
    }
  },
  fruit(c) {
    oval(c, '#3c6a48', 0, -2, 60, 19); oval(c, '#7da85a', 0, -3, 54, 15); oval(c, '#a9c96f', 0, -3, 34, 9);
    for (let i = 0; i < 5; i++) curve(c, '#5c4a3b', 3.4, -58 + i * 28, -14 + i % 2 * 24, -34 + i * 17, 2 - i % 2 * 8, -14 + i * 7, -2);
    for (const [x, y, turn] of [[-14, -4, 0], [4, 3, 1], [12, -8, 2], [-2, -11, 3]] as const) { c.save(); c.translate(x, y); c.rotate(turn * 1.3); poly(c, '#8f2f2a', -9, 2, -5, -8, 6, -8, 10, 1, 1, 6); poly(c, '#e0604b', -9, 2, -5, -8, 1, -5, 0, 4); c.restore(); }
  },
  hole(c) {
    shade(c, 46, 11); oval(c, '#a18157', 0, -2, 46, 14); oval(c, '#c3a275', -26, -8, 16, 6); oval(c, '#c3a275', 28, 0, 14, 5); oval(c, '#3a2e26', 0, -3, 26, 9); oval(c, '#241d18', 2, -1, 20, 6);
    poly(c, '#5f7472', -40, -8, -34, -30, 6, -38, 14, -14, -10, -8); poly(c, '#a5b4ac', -40, -8, -34, -30, 6, -38, -6, -14); poly(c, '#d9dfcb', -34, -30, 6, -38, 10, -32, -28, -25);
    // a purse, empty, and the cord cut through
    poly(c, '#6b4a34', 22, -8, 26, -24, 40, -26, 48, -10, 36, -2); poly(c, '#a5764f', 22, -8, 26, -24, 34, -24, 33, -4); curve(c, '#e2cf9a', 2, 26, -23, 34, -32, 42, -25); curve(c, '#e2cf9a', 2, 44, -28, 52, -34, 56, -24);
  },
  glints(c) {
    oval(c, '#7a5f4266', 0, -2, 56, 16);
    for (let i = 0; i < 9; i++) {
      const x = -46 + i * 11.5, y = -14 + i * 2 + i % 2 * 8;
      if (i % 3 === 0) { oval(c, '#8a6a24', x, y + 1, 5.5, 4); oval(c, '#f1c954', x, y, 5, 3.4); oval(c, '#8a6a24', x, y, 1.4, 1); } else poly(c, i % 3 === 1 ? '#8fd0d6' : '#d9eef0', x - 5, y + 2, x - 1, y - 6, x + 6, y - 2, x + 2, y + 3);
    }
    for (const [x, y] of [[-32, -26], [14, -22], [40, -12]] as const) { line(c, '#fffbe0', 1.8, x - 5, y, x + 5, y); line(c, '#fffbe0', 1.8, x, y - 5, x, y + 5); }
    line(c, '#26303a', 3, 20, 10, 46, 4); poly(c, '#26303a', 28, 7, 40, -1, 48, 3, 38, 8); poly(c, '#4c5d6d', 28, 7, 40, -1, 42, 3);
  },
  heap(c) {
    shade(c, 54, 12);
    for (const [x, n, w] of [[-32, 3, 7], [6, 4, 7], [42, 2, 7]] as const) for (let row = 0; row < n; row++) for (let i = 0; i < n - row; i++) stone(c, x + (i - (n - row - 1) / 2) * w * 1.7, 3 - row * 8, w, 9);
    for (const [x, y] of [[-12, 10], [-4, 7], [22, 11], [30, 8]] as const) oval(c, '#4d3a2977', x, y, 3, 1.6);
  },
  ford(c) {
    water(c); stone(c, 26, 2, 19, 20); oval(c, '#26303a', 24, -7, 4.6, 5.4); stone(c, -40, 3, 11, 9);
    c.beginPath(); c.lineWidth = 1.4; c.strokeStyle = '#e8f6ef99'; c.ellipse(-8, 2, 20, 5, 0, 0, tau); c.stroke();
    curve(c, '#7d8f9a', 2, -24, 3, -4, -12, 12, -26); poly(c, '#eef2ea', -18, 0, -6, -14, 10, -26, 15, -30, 11, -19, -2, -5); poly(c, '#b7c6cc', -18, 0, -4, -9, 15, -30, 11, -19, -2, -5);
  },
  log(c) {
    trunk(c);
    oval(c, '#3a2e26', -6, -26, 26, 7); oval(c, '#a9c25a', -6, -24, 21, 4.6); for (const [x, h] of [[-24, 16], [-8, 22], [10, 14]] as const) { line(c, '#a9c25a', 5, x, -22, x, -22 + h); oval(c, '#d3e07c', x, -22 + h, 3.6, 5); }
  },
  quills(c) {
    trunk(c);
    for (const [x, y, lean] of [[-40, -26, -13], [-30, -22, -9], [-20, -29, -8], [-10, -23, -4], [0, -31, -2], [10, -25, 3], [20, -32, 5]] as const) { line(c, '#4f6675', 2.6, x, y, x + lean, y - 34); poly(c, '#8fa9b5', x + lean * 0.35 - 4, y - 12, x + lean - 3, y - 30, x + lean, y - 38, x + lean + 5, y - 26, x + lean * 0.35 + 4, y - 9); line(c, '#e2edf0', 1.2, x + lean * 0.4, y - 13, x + lean, y - 34); }
  },
  shield(c) {
    shade(c, 40, 10); stone(c, 24, 0, 22, 34); line(c, '#a1815766', 7, -52, 6, -18, 3);
    oval(c, '#4b3b30', -8, -24, 28, 33, -0.16); oval(c, '#a3563f', -9, -25, 25, 30, -0.16); oval(c, '#c9b06a', -9, -25, 27, 32, -0.16); oval(c, '#a3563f', -9, -25, 23, 28, -0.16);
    // driven in at the middle
    oval(c, '#5b2c22', -8, -25, 15, 18, -0.16); oval(c, '#7f4132', -5, -21, 11, 13, -0.16); line(c, '#3f1f18', 1.8, -21, -38, -13, -32); line(c, '#3f1f18', 1.8, 6, -12, 0, -17); line(c, '#3f1f18', 1.8, -22, -13, -15, -18);
  },
  net(c) {
    shade(c, 52, 12); post(c, -46, 2, 4, 46); post(c, 46, 4, 4, 50);
    const x = (i: number) => -46 + i * 11.5, y = (i: number, row: number) => -44 + Math.sin(i / 8 * Math.PI) * 16 + row * 11;
    c.lineWidth = 1.8; c.strokeStyle = '#e8d9ad';
    for (let row = 0; row < 4; row++) { c.beginPath(); for (let i = 0; i <= 8; i++) if (row === 3 && i > 2 && i < 7) c.moveTo(x(i), y(i, row)); else c.lineTo(x(i), y(i, row)); c.stroke(); }
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(x(i), y(i, 0)); c.lineTo(x(i) + (i > 2 && i < 7 ? (i - 4.5) * 3 : 0), y(i, i > 2 && i < 7 ? 2.5 : 3)); c.stroke(); }
    for (const i of [0, 2, 4, 6, 8]) oval(c, '#57636c', x(i), y(i, 0), 3, 3);
  },
  gate(c) {
    shade(c, 48, 11);
    for (const x of [-32, 32]) { poly(c, '#48566a', x - 12, 2, x - 11, -62, x + 11, -64, x + 12, 0, x, 7); poly(c, '#93a7b0', x - 12, 2, x - 11, -62, x + 1, -62, x, 7); for (const y of [-16, -34, -50]) line(c, '#48566a88', 1.6, x - 11, y, x, y + 1); }
    poly(c, '#5d6e7d', -46, -62, -30, -82, 8, -88, 12, -70, -8, -64, -20, -56); poly(c, '#c3cfcd', -46, -62, -30, -82, 8, -88, 10, -80, -24, -73, -38, -58);
    poly(c, '#5d6e7d', 22, -60, 26, -78, 44, -72, 46, -58); poly(c, '#c3cfcd', 26, -78, 44, -72, 45, -67, 25, -71);
    stone(c, 6, 6, 13, 11); stone(c, -10, 9, 8, 7); for (const [x, y] of [[-40, -30], [38, -46], [-26, -10]] as const) oval(c, '#6f9a5c', x, y, 5, 7);
  },
  pillar(c) {
    shade(c, 60, 13); poly(c, '#48566a', 34, 2, 35, -50, 42, -62, 50, -48, 57, -54, 58, 2, 46, 7); poly(c, '#93a7b0', 34, 2, 35, -50, 42, -62, 46, -46, 46, 7);
    poly(c, '#48566a', -58, 6, -60, -14, -50, -26, 14, -40, 26, -30, 25, -10, -42, 10); poly(c, '#93a7b0', -52, -4, -50, -26, 14, -40, 22, -34, 20, -22); poly(c, '#d7ddd9', -50, -26, 14, -40, 20, -36, -46, -20);
    for (const x of [-30, -8, 12]) line(c, '#48566a88', 1.8, x, -28 - (x + 30) * 0.2, x + 5, -2 - (x + 30) * 0.2); oval(c, '#b4c2c4', -54, -5, 9, 14, -0.2); oval(c, '#8a9aa0', -54, -5, 5, 8, -0.2);
  },
  seats(c) {
    shade(c, 58, 12);
    for (let i = 0; i < 4; i++) { const y = 6 - i * 17, x = i * 5; poly(c, '#7d725d', -56 + x, y, -56 + x, y - 13, 52 + x * 0.6, y - 16, 52 + x * 0.6, y - 3); poly(c, '#dccfa9', -56 + x, y - 13, -48 + x, y - 19, 55 + x * 0.6, y - 22, 52 + x * 0.6, y - 16); }
    for (const x of [-24, 12, 36]) line(c, '#5f5644', 1.4, x, 2, x + 1, -9);
    poly(c, '#7c2f38', -6, -62, 0, -70, 25, -71, 22, -61, 4, -58); poly(c, '#b8505a', -6, -62, 0, -70, 25, -71, 20, -65); for (const x of [-2, 3, 8]) line(c, '#5f5644', 1.6, x, -53, x + 3, -46);
  },
  marks(c) {
    wall(c);
    for (let i = 0; i < 5; i++) { line(c, '#46535b', 3.4, -36 + i * 10, -50 + i, -31 + i * 10, -20 + i * 2); line(c, '#e4eadd', 1.2, -34.6 + i * 10, -50 + i, -29.6 + i * 10, -20 + i * 2); }
    line(c, '#46535b', 3, -40, -30, 12, -38); stone(c, 38, 6, 10, 9);
  },
  plan(c) {
    wall(c);
    for (const p of [[-38, -8, -30, -22, -14, -24, -4, -46], [-30, -22, -34, -44], [-14, -24, -6, -10, 8, -12], [-4, -46, 10, -50], [-21, -46, -14, -24]]) { line(c, '#46535b', 4.4, ...p); line(c, '#e4eadd', 1.4, ...p); }
    // shut where it is crossed; at the drop there is water
    for (const [x, y] of [[-34, -48], [12, -13]] as const) { line(c, '#a3392f', 2.6, x - 4, y - 4, x + 4, y + 4); line(c, '#a3392f', 2.6, x + 4, y - 4, x - 4, y + 4); }
    oval(c, '#3f7f94', 11, -48, 3, 4); poly(c, '#3f7f94', 8.4, -49, 11, -56, 13.6, -49); stone(c, 38, 6, 10, 9);
  },
  stairs(c) {
    wall(c); line(c, '#23282d', 3.4, -40, -6, -30, -6, -30, -17, -20, -17, -20, -28, -10, -28, -10, -39, 0, -39, 0, -50, 10, -50);
    for (const [x, y] of [[-35, -8], [-25, -19], [-15, -30], [-5, -41]] as const) { line(c, '#23282d', 2, x, y, x, y - 7); oval(c, '#23282d', x, y - 9, 2, 2.2); }
    line(c, '#23282d', 2, 3, -51, 3, -58, 9, -58, 9, -51); oval(c, '#c9cfc6', -4, 12, 6, 2); line(c, '#23282d', 3, 24, 9, 34, 6);
  },
  holds(c) {
    shade(c, 44, 10); poly(c, '#6f624d', -36, 4, -34, -66, -18, -74, 30, -72, 38, -58, 40, 2, 4, 11); poly(c, '#a3947a', -36, 4, -34, -66, 12, -62, 10, 9); poly(c, '#e2d6bc', -34, -66, -18, -74, 30, -72, 38, -58, 12, -62);
    for (let i = 0; i < 6; i++) { const x = -20 + i % 2 * 15, y = -4 - i * 10; oval(c, '#4d4436', x, y, 6, 3.6); oval(c, '#f0e6cb', x, y + 2.6, 5, 1.4); }
    line(c, '#7a5f42', 3, -31, -46, -24, -44); stone(c, 28, 7, 10, 9);
  },
  ring(c) {
    wall(c); line(c, '#46535b', 3, -22, -46, -6, -40); line(c, '#46535b', 2, 6, -18, 11, -10); line(c, '#46535b', 2, -30, -18, -36, -10);
    c.beginPath(); c.lineWidth = 9; c.strokeStyle = '#2f3b46'; c.ellipse(-12, -30, 18, 21, 0.2, 0.5, 5.2); c.stroke(); c.lineWidth = 5; c.strokeStyle = '#8fa9b5'; c.stroke(); c.lineWidth = 1.4; c.strokeStyle = '#eef6f6'; c.stroke();
    for (const x of [-22, 6]) oval(c, '#4d3a2988', x, 14, 8, 3);
  },
  statue(c) {
    shade(c, 34, 9); poly(c, '#57636c', -26, 6, -26, -10, 26, -12, 27, 4, 0, 13); poly(c, '#a5b1b0', -26, 6, -26, -10, 0, -5, 0, 13); poly(c, '#d5dcd2', -26, -10, -4, -17, 26, -12, 0, -5);
    poly(c, '#657783', -13, -11, -15, -40, -19, -62, -9, -72, 9, -72, 7, -46, 14, -12); poly(c, '#b6c2c0', -13, -11, -15, -40, -19, -62, -9, -72, 0, -70, 0, -9); oval(c, '#657783', -1, -72, 6, 3);
    // one shoulder gone in a single slant
    poly(c, '#e6e9da', 9, -72, 12, -60, 7, -44, 5, -56); line(c, '#657783', 5, -18, -58, -22, -34); line(c, '#b6c2c0', 2, -19, -57, -23, -35); stone(c, 28, 7, 9, 10); line(c, '#46535b', 1.6, -8, -34, -5, -14); line(c, '#46535b', 1.6, 3, -34, 5, -14);
  },
  bull(c) {
    shade(c, 34, 9); poly(c, '#57636c', -26, 6, -26, -10, 26, -12, 27, 4, 0, 13); poly(c, '#a5b1b0', -26, 6, -26, -10, 0, -5, 0, 13); poly(c, '#d5dcd2', -26, -10, -4, -17, 26, -12, 0, -5);
    line(c, '#46535b', 5, 14, -44, 32, -76); poly(c, '#46535b', 20, -76, 28, -94, 50, -84, 43, -66); poly(c, '#8a9aa0', 20, -76, 28, -94, 36, -90, 30, -72);
    poly(c, '#657783', -14, -11, -18, -44, -10, -60, 12, -60, 19, -46, 15, -12); poly(c, '#b6c2c0', -14, -11, -18, -44, -10, -60, 1, -58, 0, -10);
    poly(c, '#657783', -11, -58, -10, -77, 10, -78, 11, -59, 5, -49, -4, -48); poly(c, '#b6c2c0', -11, -58, -10, -77, 0, -77, 0, -49); poly(c, '#e6e9da', -9, -75, -25, -84, -22, -71, -10, -67); poly(c, '#e6e9da', 9, -76, 22, -84, 20, -73, 10, -68); oval(c, '#46535b', -4, -66, 1.8, 2); oval(c, '#46535b', 5, -66, 1.8, 2);
  },
};

/** how high the tallest of them stand; the others are no higher than 74 */
const TALL: Partial<Record<SightLook, number>> = { tree: 99, vent: 99, bull: 95, scarecrow: 93, gate: 89, mill: 87, reeds: 88, tower: 83, sign: 81 };
/** What stands at a place on the map (A77), its foot at x, y in a picture H high: one for each kind of thing one stops at. */
export function drawSight(c: Ctx, look: SightLook, x: number, y: number, H: number) {
  const size = H * 0.7 / (TALL[look] ?? 74);
  c.save(); c.translate(x, y); c.scale(size, size);
  DRAW[look](c);
  c.restore();
}

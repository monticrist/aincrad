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

/* what the first floor's own foes leave behind (A86) */
function track(c: Ctx, x: number, y: number, a: number, size: number) {
  const u = Math.cos(a), v = Math.sin(a);
  oval(c, '#64482f', x + v * size * 2.5, y - u * size * 2.5, 3.3 * size, 4.3 * size, a);
  oval(c, '#745337', x - v * size * 2.6, y + u * size * 2.6, 2.6 * size, 2.2 * size, a);
  oval(c, '#473626', x + v * size * 3, y - u * size * 3, 2.2 * size, 2.8 * size, a);
}

/* and the second floor's (A89) */
type XY = [number, number];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function splitHoof(c: Ctx, x: number, y: number, a: number, s: number, deep = false) {
  const u = Math.cos(a), v = Math.sin(a);
  const p = (h: number, k: number): XY => [x + s * (h * u - k * v), y + s * (h * v + k * u) * 0.72];
  if (deep) {
    oval(c, '#8b603d', x, y + s * 0.5, 5.6 * s, 4.3 * s, a * 0.25);
    oval(c, '#d6b077', x - s * 0.4, y - s * 0.4, 5.4 * s, 4.1 * s, a * 0.25);
  }
  for (const i of [-1, 1]) {
    const half = (ink: string, h: number, k: number) => {
      poly(c, ink, ...p(i * (0.5 + h), -5 + k), ...p(i * (3.2 + h), -2.8 + k), ...p(i * (4 + h), 0.5 + k), ...p(i * (3.4 + h), 3.7 + k), ...p(i * (1.6 + h), 4.5 + k), ...p(i * (0.65 + h), 2.3 + k), ...p(i * (1.1 + h), -1 + k));
    };
    if (deep) { half('#a4784e', 0.6, -1.1); half('#e1bb80', 0.35, 0.7); }
    half(deep ? '#543a2b' : '#694c36', 0, 0);
    poly(c, deep ? '#785036' : '#896545', ...p(i * 0.8, -3.8), ...p(i * 2.9, -1.8), ...p(i * 3.2, 1.4), ...p(i * 1.7, 2.8), ...p(i * 1.6, -0.4));
  }
}

/** all four feet at once, and as often on the same spot as it is told */
function hopCluster(c: Ctx, x: number, y: number, s: number, times = 1) {
  for (let i = times - 1; i >= 0; i--) for (const [u, v, a] of [[-3, -5, 0.83], [7, -6, 0.95], [-8, 3, 0.82], [3, 3, 1.02]] as const) splitHoof(c, x + (u - 2.6 * i) * s, y + (v + 1.5 * (i % 2 ? i : -i)) * s, a - 0.16 * i, s, true);
}

function meadowGrass(c: Ctx, x: number, y: number, h: number, dry: boolean) {
  poly(c, dry ? '#9b743c' : '#557541', x - 5, y, x - 8, y - h * 0.8, x - 2, y - h * 0.35, x - 1, y - h, x + 2, y - h * 0.3, x + 7, y - h * 0.8, x + 4, y);
  poly(c, dry ? '#dfb65e' : '#94ad56', x - 4, y, x - 6, y - h, x, y - h * 0.35, x + 2, y - h * 1.12, x + 3, y - h * 0.22, x + 6, y - h * 0.55, x + 3, y);
}

function brokenClod(c: Ctx, x: number, y: number, d: number) {
  const p = (u: number, v: number): XY => [x + u * d, y + v];
  poly(c, '#543b28', ...p(0, -10), ...p(6, -9), ...p(10, -5), ...p(11, 0), ...p(8, 4), ...p(0, 5), ...p(2, 1), ...p(-1, -2), ...p(2, -6));
  poly(c, '#8e6036', ...p(0, -10), ...p(6, -9), ...p(10, -5), ...p(10, -1), ...p(6, 1), ...p(2, 1), ...p(-1, -2), ...p(2, -6));
  poly(c, '#b98b4d', ...p(0, -10), ...p(5, -9), ...p(8, -6), ...p(4, -5), ...p(2, -6));
  poly(c, '#705037', ...p(0, -10), ...p(2, -6), ...p(-1, -2), ...p(2, 1), ...p(0, 5), ...p(-2, 1), ...p(-3, -3));
  for (const [u, v] of [[4, -6], [7, -3], [4, 0]] as const) line(c, '#d2a862', 1.1, ...p(u - 1.2, v + 0.8), ...p(u + 1.2, v - 0.8));
}

function boneChip(c: Ctx, x: number, y: number, a: number, n: number) {
  const u = Math.cos(a), v = Math.sin(a);
  const p = (h: number, k: number): XY => [x + h * u - k * v, y + (h * v + k * u) * 0.73];
  poly(c, '#b9a98a', ...p(-n, 0), ...p(-n * 0.6, -2.2), ...p(n, -0.5), ...p(n * 0.6, 2), ...p(-n * 0.5, 2.5));
  poly(c, '#eee4c6', ...p(-n, 0), ...p(-n * 0.6, -2.2), ...p(n, -0.5), ...p(n * 0.4, 0.7), ...p(-n * 0.2, 0));
}

function crackedBone(c: Ctx, x: number, y: number, d: number) {
  const p = (u: number, v: number): XY => [x + u * d, y + v + u * (d < 0 ? 0.12 : -0.18)];
  poly(c, '#b3a181', ...p(0, -2), ...p(15, -2.6), ...p(16, 3), ...p(-1, 2.8), ...p(2, 1));
  poly(c, '#eee2c1', ...p(0, -2.8), ...p(15, -3), ...p(16, 1), ...p(-1, 1.8), ...p(2, 0));
  for (const i of [-1, 1]) {
    oval(c, '#bdae8f', ...p(15, i * 2.1), 3.8, 2.8);
    oval(c, '#f0e6ca', ...p(14.6, i * 2.1 - 0.7), 3.4, 2.2);
  }
}

function dentedHelm(c: Ctx, x: number, y: number) {
  const p = (u: number, v: number): XY => [x + u, y + v];
  oval(c, '#39474a', x, y, 19, 5);
  poly(c, '#38464b', ...p(-16, 0), ...p(-15, -13), ...p(-11, -21), ...p(-6, -24), ...p(0, -15), ...p(5, -14), ...p(10, -22), ...p(15, -16), ...p(17, 0));
  poly(c, '#73868a', ...p(-15, -1), ...p(-14, -13), ...p(-10, -20), ...p(-6, -22), ...p(-1, -13), ...p(5, -11), ...p(10, -20), ...p(13, -14), ...p(14, -1));
  poly(c, '#a7b5b0', ...p(-14, -3), ...p(-13, -14), ...p(-7, -22), ...p(-5, -12), ...p(-1, -8), ...p(-3, -2));
  poly(c, '#303e44', ...p(-7, -23), ...p(-1, -16), ...p(4, -15), ...p(10, -22), ...p(7, -10), ...p(1, -7), ...p(-4, -12));
  poly(c, '#58696d', ...p(-7, -23), ...p(0, -15), ...p(4, -15), ...p(1, -9), ...p(-4, -13));
  line(c, '#c3ccc0', 1.6, ...p(-11, -19), ...p(-7, -23), ...p(-1, -15), ...p(4, -14));
  line(c, '#49595c', 4.8, ...p(-18, -1), ...p(-9, 1), ...p(5, 2), ...p(18, -1));
  line(c, '#9facaa', 1.8, ...p(-18, -2), ...p(-9, 0), ...p(5, 1), ...p(18, -2));
  for (const i of [-11, 10]) oval(c, '#b8aa80', ...p(i, -3), 1.5, 1.4);
}

function ivyLeaf(c: Ctx, x: number, y: number, a: number) {
  const u = Math.cos(a), v = Math.sin(a);
  const p = (h: number, k: number): XY => [x + h * u - k * v, y + h * v + k * u];
  poly(c, '#365739', ...p(0, -3), ...p(-5, -5), ...p(-6, 0), ...p(-3, 1), ...p(0, 7), ...p(3, 1), ...p(6, 0), ...p(5, -5));
  poly(c, '#638747', ...p(0, -3), ...p(-5, -5), ...p(-5, 0), ...p(-2, 1), ...p(0, 6));
  line(c, '#89a15d', 0.85, ...p(0, -2), ...p(0, 3));
}

function lilyLeaf(c: Ctx, x: number, y: number, w: number, d: number) {
  oval(c, '#345b42', x, y + 1.3, w, w * 0.46); oval(c, '#7c9f51', x, y, w, w * 0.45);
  oval(c, '#99b968', x - w * 0.17, y - w * 0.12, w * 0.7, w * 0.24);
  poly(c, '#659a97', x, y, x + d * w, y - w * 0.15, x + d * w, y + w * 0.25);
}

function frogSeat(c: Ctx, x: number, y: number) {
  oval(c, '#cfac77', x, y, 12, 5.3); oval(c, '#735638', x, y - 0.6, 10.7, 4.5);
  oval(c, '#9a7449', x, y, 8.6, 3.1);
  for (const d of [-1, 1]) {
    const p = (u: number, v: number): XY => [x + u * d, y + v];
    oval(c, '#785a3a', ...p(8.5, 0), 4.8, 2.9, -d * 0.3);
    poly(c, '#654a32', ...p(9, 0), ...p(13, -2), ...p(14, -6), ...p(16, -3), ...p(20, -5), ...p(18, -1), ...p(22, 0), ...p(17, 2), ...p(12, 2));
    line(c, '#bc9561', 1, ...p(11, 2.4), ...p(17, 2.8), ...p(21, 1));
  }
}

function dustPaw(c: Ctx, x: number, y: number, s: number) {
  oval(c, '#c2bfb1', x, y + 0.8 * s, 3.7 * s, 2.5 * s, -0.3);
  oval(c, '#595957', x, y, 3.2 * s, 2.15 * s, -0.3);
  for (const [u, v] of [[-2, -2.6], [0.8, -3.6], [3.3, -2.9], [4.2, -1]] as const)
    oval(c, '#64625e', x + u * s, y + v * s, 1.1 * s, 0.95 * s, -0.5);
}

function bronzeQuill(c: Ctx, x: number, y: number, u: number, v: number) {
  const n = Math.hypot(u - x, v - y), a = (y - v) / n, b = (u - x) / n;
  poly(c, '#533c27', x - a * 2.7, y - b * 2.7, u, v, x + a * 2.7, y + b * 2.7);
  poly(c, '#b47e3d', x - a * 2, y - b * 2, u, v, x + a * 0.8, y + b * 0.8);
  line(c, '#e1b76d', 0.85, x - a, y - b, mix(x, u, 0.78), mix(y, v, 0.78));
}

function cliffDent(c: Ctx, x: number, y: number, r: number, stuck: boolean) {
  const p = (u: number, v: number): XY => [x + u * r, y + v * r];
  for (const [a, b, h, k, u, v] of [[-5, -4, -9, -8, -8, -14], [3, -6, 6, -11, 5, -16], [5, 1, 10, 4, 12, 9], [-3, 5, -6, 10, -5, 15]] as const) {
    line(c, '#465354', 1.6 * r, ...p(a, b), ...p(h, k), ...p(u, v));
    line(c, '#596667', 0.9 * r, ...p(h, k), ...p(h + (h < 0 ? -4 : 4), k - 1));
  }
  poly(c, '#c1c6b9', ...p(-9, -2), ...p(-6, -8), ...p(2, -9), ...p(8, -5), ...p(9, 3), ...p(4, 8), ...p(-4, 9), ...p(-9, 5));
  poly(c, '#425053', ...p(-9, -3), ...p(-6, -8), ...p(2, -9), ...p(8, -5), ...p(7, 2), ...p(3, 6), ...p(-4, 6), ...p(-8, 3));
  poly(c, '#29383d', ...p(-6, -3), ...p(-3, -6), ...p(3, -6), ...p(6, -2), ...p(2, 3), ...p(-4, 3));
  if (stuck) stone(c, x + 1, y + 4 * r, 7.2 * r, 10 * r);
}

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
  // A86
  /** A bed of grass trodden flat, and in it the same two forepaws three times over in three places. */
  paws(c) {
    shade(c, 49, 10);
    oval(c, '#708849', 0, -5, 52, 19.5);

    // Standing blades survive only along the far edge.
    for (let i = 0; i <= 25; i++) {
      const a = Math.PI + i / 25 * Math.PI;
      const u = Math.cos(a), v = Math.sin(a);
      const x = u * 48, y = -6 + v * 17;
      const h = 5 + (i * 7 % 8), lean = u * 4 + Math.sin(i * 2.3) * 3;
      poly(c, i % 3 ? '#698747' : '#819b51',
        x - 2.5, y + 2, x + lean, y - h, x + 1, y - 1,
        x + lean + 4, y - h * 0.65, x + 3.5, y + 2);
    }

    oval(c, '#aeb765', 0, -6, 50, 18.5);
    oval(c, '#d6ce87', -1, -6.5, 47, 16.8);
    oval(c, '#e0d691', -3, -7, 39, 13.5);

    // Flat, tapering blades follow the bed's elliptical whorl.
    for (let ring = 0; ring < 3; ring++) {
      const n = 27 - ring * 6;
      const rx = 45 - ring * 10, ry = 15.5 - ring * 3.8;
      for (let i = 0; i < n; i++) {
        const a = tau * i / n + ring * 0.37;
        const u = Math.cos(a), v = Math.sin(a);
        const x = -1 + u * rx, y = -6.5 + v * ry;
        const l = 6 + (i * 5 % 7);
        const dx = -v * l - u * 2.5, dy = u * l * 0.36 - v * 1.2;
        const color = (i + ring) % 3 === 0 ? '#bbb66c' :
          i % 2 ? '#ece09e' : '#cbc57c';
        poly(c, color,
          x - u * 1.6, y - v * 0.8,
          x + dx * 0.45 + u * 1.2, y + dy * 0.45 + v * 0.65,
          x + dx, y + dy,
          x + dx * 0.4 - u * 1.5, y + dy * 0.4 - v * 0.75);
      }
    }

    const print = (x: number, y: number, a: number, color: string) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      oval(c, '#e6d991', 0, 0.65, 5.6, 2.8);
      oval(c, color, 0, 0, 5, 2.4);
      oval(c, '#715435', 0, -0.45, 4.2, 1.55);
      for (const s of [-1, 1]) {
        oval(c, '#e6d991', s * 2.35, -2.95, 2.2, 1.45);
        oval(c, color, s * 2.35, -3.35, 1.9, 1.15, s * 0.09);
      }
      c.restore();
    };

    for (const [x, y, a] of [[-24, -10, -0.08], [0, 1.5, 0.05], [24, -11, 0.1]] as const) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      print(-6.1, -0.7, -0.21, '#907044');
      print(6.1, -0.7, 0.21, '#86643b');
      print(0, 1.8, 0, '#674b30');
      c.restore();
    }
  },

  /** A scratched iron lid with a bite missing from its rim beside a pool. */
  lid(c) {
    c.save(); c.translate(-3, -5); c.scale(0.86, 0.83); water(c); c.restore();
    curve(c, '#acd1c4', 1.8, -48, -5, -36, -1, -22, -5); curve(c, '#bcded1', 1.6, -42, 1, -30, 5, -16, 1);
    poly(c, '#69543a', -13, -8, 21, -15, 47, -10, 55, -2, 42, 7, 11, 10, -16, 3);
    oval(c, '#a58c5d', 22, -2, 32, 9); stone(c, 44, -4, 8, 8); stone(c, 35, 3, 5, 5);
    poly(c, '#222a2c', -24, -5, -21, -14, -15, -21, -5, -26, 7, -28, 19, -26, 29, -20, 35, -13, 38, -5);
    poly(c, '#414c4f', -22, -7, -19, -15, -12, -21, -4, -25, 7, -27, 18, -24, 26, -18, 29, -10, 17, -7);
    poly(c, '#647276', -19, -12, -13, -20, -3, -25, 8, -26, 0, -22, -8, -17);
    line(c, '#202729', 6, 7, -26, 7, -31); oval(c, '#242b2e', 7, -32, 7, 5); oval(c, '#566164', 6, -33, 5, 3); oval(c, '#87908b', 4, -34, 2.7, 1.2);
    for (const [x, y, w] of [[-15, -12, 10], [-8, -11, 7], [3, -14, 11], [14, -11, 6]] as const) {
      line(c, '#293235', 2.4, x, y + 1, x + w, y - 5);
      line(c, '#a5b0ac', 1.3, x, y, x + w, y - 6);
    }
    poly(c, '#202628', -27, -9, -20, -9, -16, -4, -12, -9, 39, -9, 42, -5, 38, -2, -12, -2, -16, 1, -20, -2, -27, -3);
    poly(c, '#111a1b', -22, -9, -18, -14, -14, -11, -12, -8, -16, 0, -20, -3);
    line(c, '#727e7e', 2, -26, -8, -22, -8, -20, -5); line(c, '#727e7e', 2, -13, -7, 37, -7);
    line(c, '#151c1e', 2.5, -11, -3, 37, -3); stone(c, -34, 2, 4, 4);
  },

  /** Three heaps of dug-out earth, each with a hole at its foot; two feet have worn the top of the biggest. */
  mounds(c) {
    const tuft = (x: number, y: number, s: number) => {
      poly(c, '#587b42',
        x - 4 * s, y, x - 6 * s, y - 7 * s,
        x - s, y - 3 * s, x, y - 11 * s,
        x + 2 * s, y - 3 * s, x + 6 * s, y - 8 * s,
        x + 4 * s, y + s);
      poly(c, '#83a452',
        x - 2 * s, y, x - 3 * s, y - 6 * s,
        x + s, y - 2 * s, x + 4 * s, y - 5 * s,
        x + 2 * s, y + s);
    };

    const clod = (x: number, y: number, r: number) => {
      oval(c, '#6e5036', x + r * 0.18, y + r * 0.35, r, r * 0.56);
      poly(c, '#94663f',
        x - r, y, x - r * 0.65, y - r * 0.72,
        x + r * 0.22, y - r * 0.85, x + r, y - r * 0.18,
        x + r * 0.65, y + r * 0.45, x - r * 0.55, y + r * 0.4);
      poly(c, '#c0915c',
        x - r, y, x - r * 0.65, y - r * 0.72,
        x + r * 0.22, y - r * 0.85, x + r * 0.48, y - r * 0.36,
        x - r * 0.35, y - r * 0.12);
    };

    const heap = (x: number, y: number, s: number, worn: boolean) => {
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      oval(c, '#153d443b', 3, 0, 27, 5.5);

      // Broken slopes rise behind the entrance.
      poly(c, '#805737',
        -25, -2, -23, -7, -20, -9, -19, -13,
        -16, -16, -14, -21, -10, -25,
        -6, worn ? -27 : -29, 0, worn ? -28 : -31,
        6, -28, 11, -25, 14, -22, 16, -18,
        19, -16, 20, -11, 23, -9, 25, -4,
        24, -1, 16, 1, 5, 1.5, -9, 1, -19, 0);
      poly(c, '#a97648',
        -25, -2, -23, -7, -20, -9, -19, -13,
        -16, -16, -14, -21, -10, -25,
        -6, worn ? -27 : -29, 0, worn ? -28 : -31,
        6, -28, 11, -25, 12, -20, 15, -16,
        14, -12, 18, -8, 17, -4, 10, -1,
        -8, 0, -18, -1);
      poly(c, '#c08b54',
        -23, -5, -20, -9, -19, -13, -16, -16,
        -14, -21, -10, -25, -6, worn ? -27 : -29,
        0, worn ? -28 : -31, 6, -28, 8, -24,
        3, -21, 1, -17, -5, -15, -7, -11,
        -13, -10, -17, -6);
      poly(c, '#d3a36a',
        -16, -17, -14, -21, -10, -25,
        -6, worn ? -27 : -29, 0, worn ? -28 : -31,
        3, -28, -2, -24, -8, -22, -11, -18);
      poly(c, '#94643e',
        6, -20, 11, -18, 12, -14, 16, -11,
        14, -7, 8, -9, 5, -13, 2, -14);

      for (const [dx, dy, r] of [
        [-21, -7, 2.7], [-15, -12, 2.1], [-12, -17, 1.5],
        [-7, -10, 1.4], [4, -15, 1.8], [12, -18, 2.2],
        [17, -10, 2.6], [21, -6, 2], [23, -2, 3],
        [-24, -1, 2.2], [-17, 0, 2.8], [16, 0.6, 2],
      ] as const) clod(dx, dy, r);

      if (worn) {
        oval(c, '#d2a36b', -1, -24.5, 13.8, 5.6);
        oval(c, '#e4c48d', -1.5, -25.2, 12.7, 4.8);
        for (const side of [-1, 1]) {
          c.save();
          c.translate(-1.5 + side * 5.3, -24.5);
          c.rotate(side * 0.1);
          oval(c, '#966b43', 0, 0.4, 3.5, 1.85);
          oval(c, '#67482f', 0, 0, 3.3, 1.65);
          oval(c, '#67482f', -1.65, -2.15, 1.45, 0.95);
          oval(c, '#67482f', 1.65, -2.15, 1.45, 0.95);
          c.restore();
        }
      } else {
        clod(-7, -25, 2.5);
        clod(4, -27, 2);
        clod(10, -21, 1.6);
      }

      // A shallow opening cut directly into the foot of the slope.
      c.beginPath();
      c.ellipse(-1, 0.8, 11.8, 6.2, 0, Math.PI, tau);
      c.closePath();
      c.fillStyle = '#30271f';
      c.fill();

      c.restore();
    };

    tuft(-49, -12, 0.85);
    tuft(-10, -20, 0.75);
    tuft(10, -22, 0.9);
    tuft(48, -15, 0.8);
    heap(-30, -13, 0.73, false);
    heap(30, -16, 0.76, false);
    tuft(-22, -7, 0.9);
    tuft(23, -8, 0.8);
    heap(0, 6, 1, true);
    tuft(-32, 2, 0.7);
    tuft(31, 1, 0.85);
    clod(-29, 5, 2);
    clod(27, 7, 1.7);
  },

  /** A broom-swept patch with a ring of gravel and two footprints in the middle. */
  swept(c) {
    mud(c, 48, 19); oval(c, '#be9a69', 0, -5, 45, 17); oval(c, '#d2b17e', -3, -6, 39, 14);
    for (const [x, y, w, h] of [[-39, -8, 28, -14], [-36, -5, 26, -12], [-32, -2, 22, -10], [-29, 3, 23, 8], [7, -17, 31, 8], [13, -14, 27, 9], [17, -10, 22, 9]] as const) {
      curve(c, '#a58053', 1.6, x, y, x + w * 0.45, y + h, x + w, y + h * 0.45);
      curve(c, '#e1c292', 1.2, x, y + 1.8, x + w * 0.45, y + h + 1.8, x + w, y + h * 0.45 + 1.8);
    }
    curve(c, '#b38d5a', 1.7, -25, 3, 1, 15, 28, 1); curve(c, '#e2c292', 1.8, -19, 2, 2, 11, 23, 0);
    for (let i = 0; i < 35; i++) {
      const a = i / 35 * tau, r = 46 + i * 7 % 5, x = Math.cos(a) * r, y = -5 + Math.sin(a) * (17 + i % 3);
      const w = 2.2 + i * 5 % 4;
      if (i % 3 === 0) stone(c, x, y, w, w * 0.95);
      else { oval(c, i % 2 ? '#766958' : '#8a806b', x, y, w, w * 0.64, a * 0.2); oval(c, '#b9ad91', x - 0.7, y - 0.8, w * 0.7, w * 0.32); }
    }
    track(c, -5.5, -4, -0.22, 1.25); track(c, 5.5, -6, 0.16, 1.25);
  },

  /** A coat torn at the nape above two broad wing marks in the dust. */
  coat(c) {
    shade(c, 50, 11); mud(c, 49, 13);
    stone(c, 1, -13, 36, 38);
    poly(c, '#42555e', -21, -43, -10, -51, 10, -51, 23, -43, 32, -18, 23, -14, 16, -29, 19, -10, 6, -7, -17, -10, -15, -29, -24, -15, -33, -19);
    poly(c, '#657e8b', -20, -43, -10, -50, 8, -50, 18, -44, 15, -28, 17, -13, 5, -10, -15, -12, -13, -30, -22, -18, -30, -20);
    poly(c, '#879da5', -20, -43, -10, -49, 7, -49, 15, -45, 8, -40, -9, -40, -16, -34, -23, -21, -29, -21);
    poly(c, '#506875', 17, -43, 22, -41, 30, -20, 24, -17, 18, -29);
    poly(c, '#354b57', -11, -49, -7, -55, 8, -55, 12, -49, 6, -44, -5, -44);
    poly(c, '#99acb1', -11, -49, -7, -54, 7, -54, 10, -49, 4, -47, -5, -47);
    line(c, '#4c626d', 1.7, 1, -31, 1, -13); line(c, '#9baeb1', 1.5, -13, -14, 3, -12, 15, -15);
    for (const x of [-9, -2, 5]) {
      poly(c, '#c0c5b8', x - 1, -45, x + 3, -44, x + 6, -32, x + 1, -35);
      poly(c, '#26383e', x - 1, -45, x + 2, -44, x + 5, -33, x + 2, -36, x + 1, -34);
    }
    for (const i of [-1, 1]) {
      poly(c, '#8b6743', i * 6, -5, i * 32, -14, i * 47, -11, i * 52, -4, i * 46, 5, i * 28, 10, i * 12, 8);
      for (let j = 0; j < 7; j++) {
        const a = -0.95 + j * 0.31, x = i * (13 + Math.cos(a) * 38), y = -2 + Math.sin(a) * 13;
        curve(c, '#c9a876', 4.2, i * 8, -4, i * 25, y * 0.7 + 1, x, y);
        curve(c, '#e0c18c', 1.5, i * 12, -4, i * 28, y * 0.7, x, y - 1);
      }
    }
  },

  /** A sapling with three evenly spaced spiral grooves, deeper towards the crown. */
  coils(c) {
    shade(c, 35, 8); oval(c, '#627a44', 0, 0, 32, 7); oval(c, '#8a9652', -4, -1, 24, 5);
    for (const [x, tx, ty] of [[-12, -28, 3], [10, 27, 3], [-3, -9, 7], [5, 13, 6]] as const) {
      curve(c, '#51402d', 5.5, 0, -12, x, -2, tx, ty); curve(c, '#96734b', 2.5, -1, -12, x, -4, tx, ty - 1);
    }
    post(c, 0, 0, 10, 49, '#725438');
    poly(c, '#694e35', -10, 0, -8, -32, -12, -52, -6, -58, 3, -52, 7, -59, 12, -57, 8, -41, 11, -1, 1, 3);
    poly(c, '#a57e50', -10, -1, -8, -32, -12, -52, -6, -57, -3, -45, -1, -16, -3, 2);
    curve(c, '#684e33', 5, -4, -43, -12, -51, -24, -54); curve(c, '#76583a', 4.5, 5, -46, 12, -51, 23, -57);
    for (const [x, y, w, h] of [[-19, -56, 13, 9], [15, -58, 15, 9], [-3, -63, 17, 10], [4, -55, 12, 7]] as const) oval(c, '#426c43', x, y, w, h);
    for (const [x, y, w, h] of [[-21, -60, 10, 6], [-7, -67, 13, 7], [12, -63, 12, 6], [2, -60, 10, 5]] as const) oval(c, '#7e9c50', x, y, w, h);
    oval(c, '#a7b964', -10, -69, 8, 3.8); oval(c, '#98af59', 11, -65, 6, 3);
    for (const [y, color, w, lip] of [[-10, '#795a3c', 1.8, '#b08a5d'], [-24, '#543c2b', 3.4, '#c6a06a'], [-38, '#30271f', 5, '#d5b47d']] as const) {
      curve(c, lip, w + 1.2, -9, y + 5, -2, y + 5, 9, y - 3);
      curve(c, color, w, -9, y + 3, -2, y + 3, 9, y - 5);
      curve(c, color, w * 0.65, 9, y - 5, 11, y - 6, 8, y - 8);
    }
    for (const x of [-31, -23, 20, 29]) poly(c, '#547940', x - 4, 2, x - 5, -6, x, -1, x + 4, -9, x + 3, 3);
  },

  /** A slanting swathe of cut grass where a line of footprints steps aside and stops. */
  mown(c) {
    shade(c, 50, 10); oval(c, '#687b43', 0, -5, 53, 16); oval(c, '#a29357', -3, -5, 49, 13);
    const tuft = (x: number, y: number, h: number, light: boolean) => {
      const dark = light ? '#6e8b46' : '#476b3d', coat = light ? '#a1b15a' : '#78964b';
      poly(c, dark, x - 5, y, x - 9, y - h * 0.76, x - 3, y - h * 0.5, x - 2, y - h, x + 1, y - h * 0.52, x + 7, y - h * 0.88, x + 4, y - h * 0.34, x + 8, y - h * 0.48, x + 5, y);
      poly(c, coat, x - 3, y, x - 6, y - h * 0.62, x, y - h * 0.25, x + 2, y - h * 0.9, x + 3, y - h * 0.24, x + 6, y - h * 0.45, x + 4, y);
      line(c, '#bdc570', 1.2, x, y - 2, x + 2, y - h * 0.73);
    };
    for (let i = 0; i < 12; i++) {
      const x = -44 + i * 8, y = -12 - (1 - Math.abs(x) / 48) * 5;
      if (x < -7 || x > 19) tuft(x, y, 22 + i * 7 % 14, false);
    }
    for (const [x, y, h] of [[-43, -5, 23], [-33, -7, 31], [-23, -9, 29], [-14, -12, 27], [27, -8, 32], [37, -6, 27], [46, -3, 23], [21, 2, 26], [32, 4, 25], [43, 4, 21]] as const) tuft(x, y, h, true);
    poly(c, '#9b914f', -27, 5, -8, -20, 15, -23, 24, -18, 5, 7, -10, 10);
    poly(c, '#c2b66b', -24, 4, -6, -19, 15, -22, 21, -18, 3, 5, -10, 8);
    for (let i = 0; i < 15; i++) {
      const x = -23 + i * 1.8, y = 4 - i * 0.2, h = 17 + i * 5 % 8;
      poly(c, i % 2 ? '#d4c47a' : '#a6a65b', x, y, x + 11, y - h * 0.62, x + 17, y - h, x + 14, y - h * 0.45, x + 3, y + 2);
      line(c, '#e1d28c', 1.3, x + 2, y, x + 15, y - h * 0.85);
    }
    for (let i = 0; i < 9; i++) {
      const x = -24 + i * 2.4, y = 5 - i * 2.8;
      poly(c, '#819149', x - 2, y + 2, x - 3, y - 4, x, y - 5, x + 2, y + 1);
      line(c, '#efe0a0', 1.9, x - 3, y - 4, x, y - 5);
    }
    poly(c, '#b29a61', -51, 1, -38, -3, -26, -1, -18, -8, -9, -8, -14, 1, -25, 7, -44, 7);
    for (const [x, y, a] of [[-45, 3, 1.42], [-36, 1, 1.28], [-27, 4, 1.08], [-21, -2, 0.48], [-14, -6, 0.68]] as const) track(c, x, y, a, 0.75);
    tuft(12, 7, 20, true); tuft(23, 8, 18, true);
  },
  // A89
  hops(c) {
    oval(c, '#a88648', 0, -10, 55, 20);
    for (let i = 0; i < 14; i++) {
      const x = -48 + i * 7.3, y = -16 - 8 * Math.sin(i * 0.24);
      meadowGrass(c, x, y, 7 + i * 5 % 8, true);
    }
    poly(c, '#b79862', -55, -7, -41, -18, -15, -19, 9, -23, 31, -30, 46, -29, 55, -20, 36, -11, 19, -4, -8, 9, -39, 9);
    poly(c, '#caa36e', -51, -7, -37, -15, -11, -15, 17, -22, 41, -28, 51, -22, 22, -10, -7, 6, -38, 7);
    oval(c, '#d4b07d', -25, -4, 23, 9);
    hopCluster(c, 42, -24, 0.42); hopCluster(c, 16, -15, 0.66); hopCluster(c, -24, -4, 1.12, 3);
    for (const [x, y, h] of [[-49, 3, 10], [-40, 8, 7], [-10, 10, 6], [1, 5, 7], [24, -4, 8], [47, -10, 9]] as const) meadowGrass(c, x, y, h, true);
  },
  groove(c) {
    oval(c, '#537441', 0, -9, 56, 19); oval(c, '#77954b', -2, -11, 53, 17);
    oval(c, '#96ab59', -8, -15, 43, 10, -0.08);
    for (const [x, y, h] of [[-46, -18, 8], [-30, -21, 10], [-17, -22, 8], [4, -22, 9], [23, -18, 11], [42, -13, 9], [-45, -3, 7], [-23, 3, 7]] as const) meadowGrass(c, x, y, h, false);
    // from the right: a line, a furrow, a rut; what made it lies there in two halves; and then a line again
    poly(c, '#d0aa65', 52, -21, 38, -24, 18, -21, 4, -13, -4, -2, 16, 6, 21, -3, 32, -13, 52, -18.5);
    poly(c, '#705035', 51, -20.4, 38, -22.6, 20, -18.6, 7, -11, 1, -2, 14, 3.4, 18, -4, 31, -14.4, 51, -19);
    poly(c, '#49392b', 42, -20.8, 24, -17, 11, -9.6, 5, -2, 12, 1, 16, -5, 29, -14.6, 42, -19.2);
    curve(c, '#d2b16d', 3.6, -17, 2, -34, 7, -52, -2); curve(c, '#674b32', 1.7, -17, 2, -34, 7, -52, -2);
    brokenClod(c, -9, 3, -1); brokenClod(c, 1, 4, 1);
    for (const [x, y] of [[-17, 8], [-6, 11], [9, 10], [-12, -6]] as const) oval(c, '#704a2c', x, y, 1.9, 1.3);
    meadowGrass(c, 30, 4, 8, false); meadowGrass(c, 49, -8, 9, false);
  },
  bones(c) {
    shade(c, 51, 10);
    poly(c, '#526464', -47, -15, -39, -26, -17, -30, 25, -28, 45, -19, 48, -5, 32, 2, -28, 3, -46, -3);
    poly(c, '#788b88', -47, -15, -26, -10, 18, -9, 45, -19, 48, -5, 31, 0, -28, 1, -45, -4);
    poly(c, '#a2afa4', -47, -15, -40, -25, -17, -30, 24, -29, 45, -20, 36, -13, 12, -9, -26, -10);
    poly(c, '#bdc6b4', -45, -16, -39, -24, -16, -29, 18, -28, 4, -24, -27, -18);
    for (const [x, y, a, n] of [[-34, -22, 0.3, 7], [24, -23, -0.6, 8], [32, -18, 0.35, 6], [-30, -16, -0.5, 5], [-42, 2, 0.3, 8], [35, 3, -0.35, 7], [46, -3, 1, 6], [-21, 5, -0.15, 5]] as const) boneChip(c, x, y, a, n);
    dentedHelm(c, -3, -18);
    crackedBone(c, -6, -8, -1); crackedBone(c, -1, -7, 1);
    boneChip(c, 22, -6, 0.55, 5); boneChip(c, -3, -2, -0.7, 3.4);
  },
  mask(c) {
    shade(c, 30, 6); post(c, 0, 0, 7.6, 69);
    line(c, '#382b23', 4.6, -19, -46, -5, -65, 4, -65, 19, -46);
    line(c, '#a0794d', 2.1, -19, -47, -5, -66, 4, -66, 19, -47);
    oval(c, '#3c342a', 0, -64, 2.6, 2.5); oval(c, '#9c9681', -0.6, -64.7, 1.5, 1.4);
    poly(c, '#573a28', -23, -49, -13, -57, 10, -57, 24, -49, 23, -30, 14, -18, 2, -13, -12, -17, -22, -29);
    poly(c, '#ba8755', -23, -50, -13, -57, 10, -57, 21, -49, 20, -31, 12, -20, 0, -15, -12, -19, -21, -30);
    poly(c, '#d1a46c', -21, -49, -12, -55, 4, -55, -3, -43, -5, -22, -13, -23, -20, -33);
    line(c, '#a23d2e', 2.9, -19, -48, -11, -53, 10, -53, 18, -47, 17, -32, 10, -23, 0, -19, -10, -23, -18, -32, -19, -48);
    for (const i of [-1, 1]) {
      oval(c, '#533525', i * 9, -39, 8.8, 10, i * 0.12);
      oval(c, '#fffbee', i * 9, -39.4, 7.8, 8.9, i * 0.12);
      oval(c, '#191c1b', i * 9, -39, 4.5, 5.8); oval(c, '#fffdf0', i * 9 - 1.3, -41, 1.3, 1.6);
    }
    poly(c, '#98603e', -2, -36, 2, -36, 4, -28, -3, -28);
    line(c, '#71452e', 1.6, -5, -25, 0, -24, 5, -25);
    curve(c, '#365637', 2.3, -24, 1, -3, 4, 3, -14); curve(c, '#365637', 2.5, 0, -6, 12, 3, 25, 0);
    for (const [x, y, a] of [[-22, -2, 1], [-13, -4, 0.4], [-6, -1, -0.5], [3, -9, 0.4], [7, -2, -0.5], [16, -4, -0.7], [24, 0, -1.1]] as const) ivyLeaf(c, x, y, a);
  },
  pool(c) {
    oval(c, '#886b47', 0, -11, 56, 24); oval(c, '#b69564', 0, -12, 54, 23);
    oval(c, '#c6a575', -3, -11, 49, 20);
    oval(c, '#715d3d', 0, -18, 32.5, 12.5); oval(c, '#385f58', 0, -18, 30.5, 11.5);
    oval(c, '#659a97', 0, -17.2, 29.5, 10.2); oval(c, '#88b3aa', -6, -20, 21, 5.5);
    curve(c, '#bad6c4', 1.2, -22, -17, -16, -15, -8, -16); curve(c, '#bad6c4', 1.1, 6, -23, 13, -24, 19, -21);
    lilyLeaf(c, -12, -21, 7.7, 1); lilyLeaf(c, 13, -15, 8.8, -1);
    for (const d of [-1, 1]) {
      for (const [u, v, a] of [[50, -17, -1.65], [42, -19, -1.42], [35, -17, -1.18], [34, -11, -0.2], [41, -8, 1.24], [49, -6, 1.52]] as const)
        splitHoof(c, d * u, v, d * a, 0.73);
    }
    for (const [x, y, a] of [[-11, 9, 0.25], [-8, 3, 0.2], [-4, 0, 0.65], [4, 0.5, 2.4], [8, 4, 2.85], [12, 10, 2.9]] as const) splitHoof(c, x, y, a, 0.78);
    frogSeat(c, 0, -5);
  },
  hollow(c) {
    poly(c, '#6c6b68', -55, -13, -46, -26, -23, -30, 6, -28, 35, -36, 53, -30, 56, -20, 41, -10, 17, 0, -15, 8, -43, 4);
    poly(c, '#93918a', -54, -14, -44, -25, -21, -29, 7, -27, 35, -35, 52, -30, 55, -22, 39, -12, 13, -2, -15, 6, -42, 2);
    poly(c, '#a9a69c', -50, -13, -37, -23, -14, -25, 8, -23, 36, -32, 50, -28, 43, -21, 16, -9, 2, -3, -28, 3, -44, -2);
    oval(c, '#ccc7b8', -14, -10, 23.5, 12, -0.16); oval(c, '#c3bfb2', -38, -8, 11.6, 8.3, -0.1);
    oval(c, '#62625f', -14, -11.5, 22, 11, -0.16); oval(c, '#62625f', -37.5, -9.3, 10.5, 7.5, -0.1);
    oval(c, '#7c7b75', -13, -10, 19.5, 8.6, -0.16); oval(c, '#7c7b75', -37, -8, 8.8, 5.8, -0.1);
    oval(c, '#87867f', -12, -8.5, 15, 5.7, -0.16);
    curve(c, '#bcb8aa', 1.3, -44, -2, -39, 1, -32, -2);
    curve(c, '#c6c2b3', 1.8, -26, 0, -10, 4, 5, -5);
    for (const [x, y, s] of [[8, -12, 0.95], [12, -8, 0.95], [20, -17, 0.86], [24, -13, 0.86], [38, -26, 0.76], [43, -22, 0.76]] as const) dustPaw(c, x, y, s);
  },
  nest(c) {
    shade(c, 45, 9); stone(c, 0, -3, 40, 25);
    poly(c, '#7e8d84', -39, -5, -27, -16, 8, -19, 35, -14, 40, -4, 15, 1, -20, 0);
    oval(c, '#4e3b29', 0, -21, 41, 13);
    for (let i = 0; i < 13; i++) {
      const a = Math.PI + i * Math.PI / 12, x = Math.cos(a), y = Math.sin(a);
      bronzeQuill(c, 37 * x, -23 + 9 * y, 54 * x, -32 + 23 * y - i % 3 * 2);
    }
    oval(c, '#6b482b', 0, -24, 40, 12); oval(c, '#9c7041', 0, -25, 37.5, 11);
    oval(c, '#483523', 0, -24, 34, 8.8); oval(c, '#604329', 0, -23, 31, 7);
    for (let i = 0; i < 22; i++) {
      const a = i * Math.PI / 11, x = Math.cos(a), y = Math.sin(a);
      line(c, i % 2 ? '#bf9056' : '#8c5b33', 2.1, x * 38 + y * 8, -24 + y * 10 - x * 3, x * 39 - y * 8, -24 + y * 10 + x * 3);
    }
    for (let i = 0; i < 5; i++) {
      const x = -25 + i * 9.3;
      oval(c, '#775126', x, -23, 4.2, 3.7); oval(c, '#c39443', x, -24.3, 4.1, 3.5);
      oval(c, '#e3b95f', x - 0.6, -25, 3.2, 2.4);
      for (const d of [-1, 1]) oval(c, '#72502e', x + d * 1.15, -24.5, 0.7, 0.8);
    }
    oval(c, '#8d642e', 23, -23.5, 6.6, 5.3); oval(c, '#e2b458', 23, -24.4, 6.5, 5.1);
    oval(c, '#4b3523', 23, -24.4, 4.2, 3.1); curve(c, '#f3d58a', 1.3, 18, -26, 21, -30, 26, -28);
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) / 4, y = Math.sqrt(1 - x * x);
      bronzeQuill(c, x * 37, -19 + y * 8, x * 53, -27 + y * 12 - i % 2 * 3);
    }
    for (let i = 0; i < 10; i++) {
      const x = -36 + i * 7.3, y = -11 - x * x * 0.006;
      line(c, i % 2 ? '#79512e' : '#aa7843', 2.5, x - 4, y - 3, x + 3, y, x + 9, y - 2);
    }
  },
  dents(c) {
    wall(c);
    cliffDent(c, -28, -36, 0.94, false); cliffDent(c, -2, -34, 1.07, false); cliffDent(c, 26, -36, 1, true);
    poly(c, '#847456', -53, 1, -32, -5, -6, -4, 20, -6, 44, -3, 54, 4, 34, 10, 2, 13, -30, 11);
    poly(c, '#b19a70', -45, 2, -30, -3, -5, -2, 23, -4, 44, 0, 47, 5, 15, 10, -25, 9);
    splitHoof(c, -11, 3, Math.PI + 0.16, 1.25, true); splitHoof(c, 7, 4, Math.PI - 0.14, 1.25, true);
    for (const [x, y, w, h] of [[-41, 2, 6, 7], [-31, 5, 4, 4], [-23, -2, 3, 5], [22, 3, 5, 6], [34, -1, 7, 9], [43, 5, 4, 5], [28, 8, 3, 3]] as const) stone(c, x, y, w, h);
    poly(c, '#d1d4be', -35, 0, -29, -7, -30, 1, -32, 2); poly(c, '#677976', 13, -2, 18, -9, 21, -3, 17, 0);
    poly(c, '#b7c4b7', 13, -2, 18, -9, 17, -2);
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

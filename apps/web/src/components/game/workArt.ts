import type { WorkLook } from '@aincrad/shared';
import { line, oval, poly } from './fieldScene.ts';
import { curve, post, shade, stone, water } from './sightArt.ts';

type Ctx = CanvasRenderingContext2D;

/** a roof, a wall and a gable end, its foot at 0, 0: half its width, the height of its walls */
const house = (c: Ctx, w: number, h: number, wall: readonly [string, string], roof: readonly [string, string]) => {
  poly(c, wall[1], -w, 2, -w, -h, w * 0.2, -h - 3, w * 0.2, 9); poly(c, wall[0], w * 0.2, 9, w * 0.2, -h - 3, w, -h + 2, w, 1);
  poly(c, wall[0], w * 0.16, -h + 2, w * 0.64, -h - 35.5, w + 1, -h + 4);
  poly(c, roof[0], -w - 7, -h + 4, -w * 0.5, -h - 34, w * 0.64, -h - 36, w * 0.18, -h + 3); poly(c, roof[1], -w - 7, -h + 4, -w * 0.5, -h - 34, -w * 0.1, -h - 34.5, -w * 0.45, -h + 4);
  poly(c, roof[0], w * 0.64, -h - 36, w * 0.7, -h - 33, w + 7, -h + 5, w + 1, -h + 6);
};
const lamp = (c: Ctx, x: number, y: number, s: number) => {
  oval(c, '#153d443b', x + 3 * s, y + 1, 9 * s, 3 * s); line(c, '#4b3b30', 3 * s, x, y, x, y - 44 * s); line(c, '#4b3b30', 2.4 * s, x, y - 43 * s, x + 12 * s, y - 46 * s);
  oval(c, '#ffd36e3d', x + 12 * s, y - 34 * s, 19 * s, 17 * s); oval(c, '#ffe08c66', x + 12 * s, y - 34 * s, 11 * s, 10 * s);
  poly(c, '#2f3b46', x + 6 * s, y - 39 * s, x + 12 * s, y - 45 * s, x + 18 * s, y - 39 * s); poly(c, '#ffcf5c', x + 7.5 * s, y - 39 * s, x + 16.5 * s, y - 39 * s, x + 15.5 * s, y - 28 * s, x + 8.5 * s, y - 28 * s); poly(c, '#2f3b46', x + 7 * s, y - 28 * s, x + 17 * s, y - 28 * s, x + 15 * s, y - 25 * s, x + 9 * s, y - 25 * s);
};
/** two banks and what lies between them */
const cleft = (c: Ctx) => {
  poly(c, '#33454d', -46, -10, 46, -10, 34, 20, -34, 20); poly(c, '#6fa7a8', -26, 12, 24, 10, 32, 20, -32, 20); line(c, '#c6e6dc', 1.8, -16, 15, 6, 14);
  poly(c, '#57636c', -72, -6, -44, -12, -34, 4, -38, 21, -72, 16); poly(c, '#93a0a0', -72, -6, -44, -12, -40, -2, -70, 5); poly(c, '#86b35c', -74, -9, -44, -14, -41, -8, -72, -2);
  poly(c, '#57636c', 72, -6, 44, -12, 34, 4, 38, 21, 72, 16); poly(c, '#7d8a8c', 72, -6, 44, -12, 34, 4, 50, 8); poly(c, '#86b35c', 74, -9, 44, -14, 41, -8, 72, -2);
};
const barrel = (c: Ctx, x: number, y: number) => { poly(c, '#6c4f35', x - 7, y, x - 8, y - 9, x - 6, y - 17, x + 6, y - 17, x + 8, y - 9, x + 7, y); poly(c, '#a17a52', x - 7, y, x - 8, y - 9, x - 6, y - 17, x, y - 17, x - 1, y); oval(c, '#c9ab7c', x, y - 17, 6, 2.4); line(c, '#3a3f48', 1.6, x - 7.6, y - 5, x + 7.6, y - 5); line(c, '#3a3f48', 1.6, x - 7.4, y - 12, x + 7.4, y - 12); };
const crate = (c: Ctx, x: number, y: number, s: number) => { poly(c, '#7a5b3c', x + s * 0.4, y + 2, x + s * 0.4, y - s, x + s, y - s - 2, x + s, y - 1); poly(c, '#b98f5e', x - s, y, x - s, y - s - 1, x + s * 0.4, y - s, x + s * 0.4, y + 2); poly(c, '#dcb988', x - s, y - s - 1, x - s * 0.4, y - s - 4, x + s, y - s - 2, x + s * 0.4, y - s); line(c, '#7a5b3c', 1.5, x - s * 0.8, y - 2, x + s * 0.25, y - s + 1); };

const DRAW: Record<WorkLook, (c: Ctx) => void> = {
  path(c) {
    poly(c, '#7a6a48', -70, 14, -30, 2, 4, -8, 10, -20, -6, -30, 6, -40, 14, -40, 6, -30, 26, -20, 30, -6, 8, 8, -22, 22);
    poly(c, '#d9bf8b', -64, 14, -28, 4, 7, -7, 13, -20, -2, -30, 8, -40, 13, -40, 4, -30, 23, -20, 26, -7, 6, 6, -24, 19);
    poly(c, '#efdcae', -44, 13, -16, 3, 12, -8, 16, -19, 19, -18, 21, -8, 2, 4, -26, 16);
    for (const [x, y, s] of [[-52, 6, 5], [-30, -1, 5], [-8, -7, 4.4], [2, -20, 3.4], [-10, 20, 5.6], [18, 9, 5], [34, -4, 4.6], [30, -19, 3.4], [16, -33, 2.6], [-8, -34, 2.6]] as const) stone(c, x, y, s, s * 1.1);
    // the way it points, for whoever has never been out
    line(c, '#4b3b30', 3.4, 44, 8, 44, -42); poly(c, '#d7b681', 30, -44, 58, -46, 66, -40, 58, -34, 30, -33); line(c, '#6c4f35', 1.6, 36, -39, 54, -40); poly(c, '#a18a69', 57, -29, 34, -30, 27, -25, 34, -20, 57, -20);
  },
  lamps(c) {
    poly(c, '#c9b07c88', -60, 14, -10, -6, 20, -26, 26, -26, 8, -4, -30, 20);
    lamp(c, 25, -30, 0.5); lamp(c, 4, -20, 0.72); lamp(c, -22, -6, 1.05); lamp(c, -56, 13, 1.5);
  },
  hut(c) {
    shade(c, 56, 13); house(c, 38, 26, ['#6c5441', '#9b7a58'], ['#8f7444', '#d6bd7c']);
    for (let i = 0; i < 7; i++) line(c, '#a98c54', 1.4, -37 + i * 7, -23, -14 + i * 7, -58);
    poly(c, '#3f342c', -26, 5, -26, -18, -11, -19, -11, 7); poly(c, '#d8a93f', -5, -8, -5, -17, 3, -17.5, 3, -8.5); line(c, '#5c4a3b', 1.4, -1, -17, -1, -8);
    // a bench, and herbs hung up to dry
    line(c, '#c9ab7c', 3.4, -52, 2, -34, 5); line(c, '#6c5441', 2.4, -49, 3, -49, 9); line(c, '#6c5441', 2.4, -38, 5, -38, 11); for (const x of [14, 21, 28]) { line(c, '#4b3b30', 1, x, -24, x, -20); oval(c, x === 21 ? '#9276c2' : '#6c9c4d', x, -16, 2.6, 5); }
  },
  bells(c) {
    for (const [x, y, h] of [[-50, 6, 66], [2, -8, 60], [50, 8, 68]] as const) { oval(c, '#153d443b', x + 3, y + 1, 11, 3.4); poly(c, '#4b3b30', x - 5, y, x - 3.6, y - h, x + 4, y - h - 1, x + 6, y); poly(c, '#80664d', x - 5, y, x - 3.6, y - h, x, y - h, x, y + 1); }
    for (const [x, y, w, h] of [[-52, -66, 21, 12], [4, -74, 20, 11], [52, -66, 21, 12]] as const) { oval(c, '#3c7050', x, y, w, h); oval(c, '#7fb04f', x - 4, y - 4, w * 0.62, h * 0.55); }
    for (const [x, y, bx, by, tx, ty] of [[-48, -40, -24, -20, 2, -44], [2, -44, 28, -22, 50, -40]] as const) {
      curve(c, '#e2cf9a', 2, x, y, bx, by, tx, ty);
      for (const t of [0.24, 0.5, 0.76]) {
        const u = 1 - t, px = u * u * x + 2 * u * t * bx + t * t * tx, py = u * u * y + 2 * u * t * by + t * t * ty;
        poly(c, '#8a6420', px - 5.5, py + 11, px - 3, py + 3, px + 3, py + 3, px + 5.5, py + 11); poly(c, '#f0c95a', px - 5.5, py + 11, px - 3, py + 3, px + 0.5, py + 3, px - 0.5, py + 11); oval(c, '#5a4216', px, py + 12, 1.8, 2);
      }
    }
  },
  bridge(c) {
    cleft(c);
    poly(c, '#5f7472', -52, -8, -40, -20, 0, -31, 40, -20, 52, -8, 40, 6, 29, 9, 22, -5, 0, -14, -22, -5, -29, 9, -40, 6);
    poly(c, '#a5b4ac', -52, -8, -40, -20, 0, -31, 40, -20, 52, -8, 30, -8, 0, -19, -30, -8); poly(c, '#d9dfcb', -52, -12, -40, -24, 0, -35, 40, -24, 52, -12, 40, -19, 0, -30, -40, -19);
    for (const [x, y, tx, ty] of [[-31, 1, -38, -8], [-22, -5, -28, -15], [-11, -11, -14, -21], [0, -14, 0, -24], [11, -11, 14, -21], [22, -5, 28, -15], [31, 1, 38, -8]] as const) line(c, '#5f7472', 1.5, x, y, tx, ty);
    for (const x of [-49, 49]) { stone(c, x, -9, 6, 17); oval(c, '#d9dfcb', x, -27, 4.6, 3); }
  },
  cart(c) {
    cleft(c);
    poly(c, '#4b3b30', -58, -8, -50, -17, 50, -17, 58, -8, 54, -3, -54, -3); poly(c, '#b98f5e', -58, -8, -50, -17, 50, -17, 58, -8); for (let i = -5; i <= 5; i++) line(c, '#7a5b3c', 1.4, i * 10, -17, i * 11, -8);
    line(c, '#6c5441', 4, -30, -3, -40, 12); line(c, '#6c5441', 4, 30, -3, 40, 12);
    poly(c, '#7a5b3c', -28, -19, -31, -32, 24, -32, 21, -19); poly(c, '#b98f5e', -28, -19, -31, -32, -2, -32, -2, -19);
    poly(c, '#c9b48c', -29, -32, -29, -52, -18, -62, 12, -62, 22, -52, 22, -32); poly(c, '#f0e4c4', -29, -32, -29, -52, -18, -62, -4, -62, -10, -50, -10, -32); line(c, '#a08a60', 1.5, 4, -62, 9, -50); line(c, '#a08a60', 1.5, 9, -50, 9, -32);
    for (const x of [-18, 12]) { oval(c, '#3f342c', x, -17, 10, 10); oval(c, '#c9ab7c', x, -17, 7, 7); line(c, '#3f342c', 1.6, x - 7, -17, x + 7, -17); line(c, '#3f342c', 1.6, x, -24, x, -10); oval(c, '#3f342c', x, -17, 2, 2); }
    line(c, '#4b3b30', 2.6, 23, -23, 48, -15); line(c, '#8a6c50', 2.6, -56, -9, -56, -26); line(c, '#8a6c50', 2.6, 56, -9, 56, -26);
  },
  tower(c) {
    shade(c, 40, 11);
    line(c, '#4b3b30', 5, -26, 4, -15, -66); line(c, '#4b3b30', 5, 28, 4, 17, -66); line(c, '#6c5441', 5, 3, 10, 2, -66);
    for (const [x, y, tx, ty] of [[-24, -10, 3, -34], [26, -10, 2, -34], [-20, -36, 2, -60], [22, -36, 2, -60]] as const) line(c, '#8a6c50', 2.6, x, y, tx, ty);
    line(c, '#e2cf9a', 1.8, -6, 8, -2, -64); line(c, '#e2cf9a', 1.8, 3, 9, 6, -64); for (let i = 0; i < 9; i++) line(c, '#e2cf9a', 1.6, -5.6 + i * 0.4, 1 - i * 8, 3.4 + i * 0.3, 2 - i * 8);
    poly(c, '#6c5441', -28, -68, 0, -61, 30, -68, 30, -62, 0, -55, -28, -62); poly(c, '#c9ab7c', -28, -68, 0, -75, 30, -68, 0, -61);
    line(c, '#6c5441', 3, -26, -68, -24, -92); line(c, '#6c5441', 3, 28, -68, 26, -92); line(c, '#8a6c50', 3, 1, -62, 1, -88); line(c, '#8a6c50', 2.4, -26, -78, 1, -71); line(c, '#8a6c50', 2.4, 28, -78, 1, -71);
    poly(c, '#7a4436', -34, -90, 0, -114, 34, -90, 1, -83); poly(c, '#b8634a', -34, -90, 0, -114, 1, -83); line(c, '#4b3b30', 2, 0, -113, 0, -128); poly(c, '#d8a93f', 0, -128, 17, -123, 0, -118);
  },
  store(c) {
    shade(c, 60, 14); house(c, 42, 32, ['#7d725d', '#cdbd97'], ['#6d3f36', '#b06a50']);
    poly(c, '#3f342c', -32, 5, -32, -22, -20, -27, -7, -23, -7, 7); poly(c, '#6c4f35', -32, 5, -32, -22, -26, -25, -26, 6); poly(c, '#6c4f35', -13, 6.6, -13, -25, -7, -23, -7, 7); poly(c, '#d8a93f', 16, -13, 16, -24, 26, -22, 26, -12); line(c, '#5c4a3b', 1.6, 21, -23, 21, -12);
    crate(c, 48, 13, 11); crate(c, 44, 1, 8); barrel(c, -52, 9); barrel(c, -40, 14);
  },
  tent(c) {
    shade(c, 60, 14);
    poly(c, '#8c7a55', 8, 12, 6, -58, 54, 2); poly(c, '#efe2bf', -54, 4, 6, -58, 8, 12); poly(c, '#d3c194', -20, 7.4, 6, -58, 8, 12); poly(c, '#3f342c', -8, 9.4, 5, -40, 7, 11); poly(c, '#fbf3d8', -12, 8.8, 5, -44, -3, 9.8);
    line(c, '#b5492f', 3, -40, -10, 7, -24); line(c, '#8c3826', 3, 7, -24, 41, -12); line(c, '#4b3b30', 2.6, 6, -56, 6, -80); poly(c, '#b5492f', 6, -80, 28, -74, 6, -67);
    line(c, '#e2cf9a', 1.5, -54, 4, -66, 12); line(c, '#e2cf9a', 1.5, 54, 2, 66, 10); crate(c, 40, 16, 8); barrel(c, -46, 18);
  },
  wall(c) {
    shade(c, 70, 11);
    for (const [y, off] of [[4, 0], [-9, 8], [-22, 0]] as const) for (let x = -66 + off; x <= 60; x += 17) if (Math.abs(x) > 15) stone(c, x, y, 10, 14);
    for (let x = -64; x <= 64; x += 9) if (Math.abs(x) > 18) { line(c, '#4b3b30', 3.4, x, -32, x + 1, -48); poly(c, '#c9ab7c', x - 1.6, -47, x + 1, -53, x + 3, -47); }
    line(c, '#8a6c50', 2.6, -66, -41, -19, -42); line(c, '#8a6c50', 2.6, 19, -42, 66, -41);
    for (const x of [-17, 17]) post(c, x, 6, 4.6, 62); poly(c, '#6c4f35', -13, 5, -13, -36, 13, -38, 13, 6); poly(c, '#a17a52', -13, 5, -13, -36, 0, -37, 0, 5.5); line(c, '#4b3b30', 2.6, -13, -8, 13, -30); line(c, '#3a3f48', 2, -13, -33, 13, -35); line(c, '#3a3f48', 2, -13, 0, 13, 1);
  },
  door(c) {
    shade(c, 58, 13);
    poly(c, '#46535b', -58, 6, -52, -44, -30, -70, 8, -78, 40, -62, 56, -34, 58, 4, 10, 12); poly(c, '#7f8c8e', -58, 6, -52, -44, -30, -70, 8, -78, 0, -58, -28, -46, -32, 9); poly(c, '#b6c2bb', -52, -44, -30, -70, 8, -78, 40, -62, 10, -62, -22, -54);
    poly(c, '#20272c', -25, 10, -25, -34, -14, -48, 14, -50, 26, -36, 26, 9); poly(c, '#5c4431', -21, 10, -21, -33, -11, -44, 12, -46, 22, -34, 22, 9); poly(c, '#8f6c49', -21, 10, -21, -33, -11, -44, 0, -45, 0, 10.4);
    for (const x of [-12, 11]) line(c, '#4b3726', 1.4, x, -43, x, 9); for (const y of [-30, -12, 3]) { line(c, '#2f3b46', 3.6, -21, y, 22, y - 1); for (const x of [-16, -5, 6, 17]) oval(c, '#9fb0b8', x, y - 0.4, 1.3, 1.3); }
    oval(c, '#d8a93f', 14, -20, 3.4, 4); oval(c, '#5c4431', 14, -20, 1.8, 2.2); oval(c, '#ffd36e40', -39, -26, 13, 14); poly(c, '#ffcf5c', -42, -21, -40, -33, -36, -21);
  },
};
/** how high each stands, so that every picture is filled alike */
const TALL: Record<WorkLook, number> = { path: 62, lamps: 66, hut: 72, bells: 92, bridge: 60, cart: 74, tower: 128, store: 78, tent: 82, wall: 66, door: 84 };
/** what one walks along grows from one end; everything else from the foot up */
const LONG: ReadonlySet<WorkLook> = new Set(['path', 'lamps', 'bridge', 'wall']);

/** timber and stones, brought there before anything stands */
const heap = (c: Ctx, x: number, y: number) => {
  oval(c, '#153d443b', x + 2, y + 2, 24, 6); for (const [dx, dy] of [[-10, 0], [0, 1], [10, 0], [-5, -7], [5, -7], [0, -14]] as const) { poly(c, '#80664d', x + dx - 5, y + dy, x + dx + 10, y + dy - 7, x + dx + 13, y + dy - 3, x + dx, y + dy + 4); oval(c, '#dcb988', x + dx - 2, y + dy + 1, 4.6, 4.4); oval(c, '#a17a52', x + dx - 2, y + dy + 1, 2, 1.8); }
};

/** One of them as it is on the hunting ground, its foot at x, y. */
export function drawBuilt(c: Ctx, look: WorkLook, x: number, y: number, size: number) {
  c.save(); c.translate(x, y); c.scale(size, size); DRAW[look](c); c.restore();
}

/**
 * What a town builds (A85), its foot at x, y in a picture H high. `share`: how much of it stands; the rest is there as a plan, seen
 * through, with what it is made of lying ready beside it.
 */
export function drawWork(c: Ctx, look: WorkLook, x: number, y: number, H: number, share: number) {
  const size = H * 0.72 / TALL[look];
  if (share < 1) {
    // drawn elsewhere first: what lies one over the other must not show through one by one
    const dpr = c.getTransform().a || 1, w = Math.ceil(180 * size * dpr), h = Math.ceil((TALL[look] + 34) * size * dpr), plan = document.createElement('canvas');
    plan.width = w; plan.height = h;
    const p = plan.getContext('2d')!;
    p.scale(dpr * size, dpr * size); p.translate(90, TALL[look] + 8);
    DRAW[look](p);
    // only its shape: paper-pale, so that what stands already stands out
    p.globalCompositeOperation = 'source-atop'; p.fillStyle = '#eef4ea80'; p.fillRect(-90, -TALL[look] - 8, 180, TALL[look] + 34);
    c.save(); c.globalAlpha = 0.6; c.drawImage(plan, x - 90 * size, y - (TALL[look] + 8) * size, w / dpr, h / dpr); c.restore();
  }
  c.save(); c.translate(x, y); c.scale(size, size);
  if (share < 1) { c.beginPath(); if (LONG.has(look)) c.rect(-90, -TALL[look] - 8, 14 + 152 * share, TALL[look] + 34); else c.rect(-90, 24 - (TALL[look] + 24) * share, 180, TALL[look] + 60); }
  c.save(); if (share < 1) c.clip(); if (share > 0) DRAW[look](c); c.restore();
  if (share < 1) heap(c, 62, 20);
  c.restore();
}

import type { fieldLayout } from './fieldScene.ts';

type Ctx = CanvasRenderingContext2D;
type Layout = ReturnType<typeof fieldLayout>;

/** how far from the middle of the field the wall stands, and how far its towers stand out from it */
const WALL = 0.93, TOWER = 0.74;

function box(c: Ctx, fill: string, x: number, y: number, w: number, h: number) { c.fillStyle = fill; c.fillRect(x, y, w, h); }

/** Draws on an upright face of the field: `x` runs along it as the field's own measure does, `y` is height in figures' units. */
function face(c: Ctx, l: Layout, u: number, v: number, along: 'u' | 'v', draw: () => void) {
  const at = l.point(u, v), dx = l.rx / 2, dy = (l.ry / 2) * (along === 'v' ? 1 : -1);
  c.save(); c.transform(dx, dy, 0, -l.scale, at.x, at.y); draw(); c.restore();
}
/** Courses of stone, every other one set off by half a block. */
function courses(c: Ctx, x: number, w: number, h: number, dark: string) {
  c.globalAlpha = 0.3;
  for (let y = 0, i = 0; y < h; y += 9, i++) {
    box(c, dark, x, y, w, 1);
    for (let k = x + (i % 2 ? 0.055 : 0.11); k < x + w; k += 0.11) box(c, dark, k, y, 0.006, 9);
  }
  c.globalAlpha = 1;
}
function merlons(c: Ctx, fill: string, x: number, w: number, y: number, step: number) {
  for (let k = x; k < x + w - step * 0.3; k += step) box(c, fill, k, y, step * 0.6, 8);
}

/** The town's gate at the far end of the field: the wall, two towers standing out of it, and the passage between them, lit from within. */
export function drawGate(c: Ctx, l: Layout, clock: number) {
  face(c, l, WALL, 0, 'v', () => {
    box(c, '#b7ad95', -1.02, 0, 2.04, 62);
    courses(c, -1.02, 2.04, 62, '#5d5a55');
    box(c, '#8f8873', -1.02, 0, 2.04, 7);
    box(c, '#d8cfb4', -1.02, 60, 2.04, 3);
    merlons(c, '#c6bca2', -1.02, 2.04, 62, 0.13);
    // the passage: the town's light behind a raised grate
    c.beginPath(); c.moveTo(-0.17, 0); c.lineTo(-0.17, 32); c.quadraticCurveTo(-0.16, 53, 0, 55); c.quadraticCurveTo(0.16, 53, 0.17, 32); c.lineTo(0.17, 0); c.closePath();
    c.fillStyle = '#6f6a5e'; c.fill();
    c.save(); c.clip();
    box(c, '#4a4650', -0.145, 0, 0.29, 48);
    box(c, '#e5b66c', -0.1, 0, 0.2, 34);
    box(c, '#f6dc9c', -0.05, 0, 0.1, 24);
    for (let i = -2; i <= 2; i++) box(c, '#33313a', i * 0.05 - 0.006, 33, 0.012, 20);
    box(c, '#33313a', -0.15, 38, 0.3, 2.4);
    c.restore();
  });
  for (const v of [-0.4, 0.22]) {
    // the side that looks away from the sun, then the front
    face(c, l, TOWER, v + 0.2, 'u', () => { box(c, '#8d8571', 0, 0, WALL - TOWER, 88); merlons(c, '#978f7a', 0, WALL - TOWER, 88, 0.1); });
    face(c, l, TOWER, v, 'v', () => {
      box(c, '#c9bfa6', 0, 0, 0.2, 88);
      courses(c, 0, 0.2, 88, '#5d5a55');
      box(c, '#9a927d', 0, 0, 0.2, 7);
      box(c, '#e4dbc1', 0, 85, 0.2, 3);
      merlons(c, '#d8cfb6', 0, 0.2, 88, 0.075);
      box(c, '#2f6f78', 0.055, 40, 0.09, 34); box(c, '#d9b866', 0.055, 71, 0.09, 3);
      box(c, '#e9dcae', 0.09, 50, 0.02, 14);
    });
    // a torch beside the passage, moving as fire does
    const foot = l.point(TOWER, v < 0 ? v + 0.185 : v + 0.015), k = l.scale, up = 34, lick = Math.sin(clock / 140 + v * 9);
    c.save(); c.translate(foot.x, foot.y - up * k); c.scale(k, k);
    box(c, '#4a3526', -1.3, 0, 2.6, 9);
    c.beginPath(); c.ellipse(0, -3, 3.4, 5.4 + lick, 0, 0, Math.PI * 2); c.fillStyle = '#ef7d2e'; c.fill();
    c.beginPath(); c.ellipse(0, -1.8, 1.8, 3.2 + lick * 0.6, 0, 0, Math.PI * 2); c.fillStyle = '#ffe39a'; c.fill();
    c.restore();
  }
}

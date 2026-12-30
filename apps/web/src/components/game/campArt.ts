import type { StageView } from '@aincrad/shared';
import { prop, type fieldLayout } from './fieldScene.ts';

/**
 * The place where hunters rest (A48): cover to hide behind, or a fire where a camp is made, with what is done there.
 * Presentation only, from what the server says about the round. A known camp spot has a tent, water is there to fish in.
 */
type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
type Layout = ReturnType<typeof fieldLayout>;
export interface CampScene { known: boolean; settling: boolean; stress: boolean; fishing: boolean; cooking: boolean }

function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath(); c.fill();
}
function oval(c: Ctx, fill: string, x: number, y: number, w: number, h: number) {
  c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI); c.fillStyle = fill; c.fill();
}
function line(c: Ctx, color: string, width: number, x: number, y: number, u: number, v: number) {
  c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.lineCap = 'round'; c.moveTo(x, y); c.lineTo(u, v); c.stroke();
}

/** There is a fire wherever it need not be hidden: at a camp spot, and for a break that is more than catching one's breath. */
const hasFire = (camp: CampScene) => camp.known || camp.stress;
const HEARTH: [number, number] = [0.04, 0], WATER: [number, number] = [-0.42, -0.34];
/** Around the hearth, the character first, on its far side: its face to the viewer. */
const around = (i: number, n: number, ring: number): [number, number] => {
  const a = -Math.PI / 2 + i * (n === 2 ? Math.PI / 2 : (2 * Math.PI) / n);
  return [HEARTH[0] + ring * Math.cos(a), HEARTH[1] + ring * Math.sin(a)];
};

/** Where hunter `i` of `n` sits. */
export const campSeat = (layout: Layout, i: number, n: number): Point => layout.point(...around(i, n, n > 3 ? 0.38 : 0.31));
/** What it looks at: the fire, the water it is fishing in, or, out of sight without a fire, the way somebody could come. */
export function campFocus(layout: Layout, i: number, n: number, camp: CampScene): Point {
  if (camp.fishing && i === 0) return layout.point(...WATER);
  return hasFire(camp) ? layout.point(...HEARTH) : n === 1 ? layout.point(-0.5, -0.1) : layout.point(...around(i, n, 1));
}

export function hearth(c: Ctx, at: Point, k: number, lit: boolean, clock: number) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  oval(c, '#22303a55', 0, 1, 17, 7);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 2 * Math.PI;
    oval(c, i % 2 ? '#8d9a99' : '#6d7b7d', Math.cos(a) * 14, Math.sin(a) * 5.6, 3.1, 2.3);
  }
  line(c, '#3f2a22', 4.6, -9, 1.5, 8, -2.5); line(c, '#6d4632', 3, -9, 1, 8, -3);
  line(c, '#3f2a22', 4.6, -8, -2.5, 9, 1.5); line(c, '#7d5238', 3, -8, -3, 9, 1);
  if (lit) {
    const lick = (n: number) => Math.sin(clock / 130 + n * 2.1);
    poly(c, '#e8622a', -7.5, -1, -6 + lick(0), -11, -2, -9, lick(1) * 1.6, -22 - lick(2) * 2, 3, -10, 6.4 + lick(3), -13, 7.5, -1);
    poly(c, '#ffb42c', -4.6, -1, -3 + lick(4), -9, 0.4 + lick(5), -15.5 - lick(1) * 1.6, 3.4, -7.5, 4.8, -1);
    poly(c, '#fff0b8', -2.2, -1, 0.2, -8.5 - lick(3), 2.4, -1);
  }
  c.restore();
}
/** Food on sticks, leaning over the fire. */
function skewers(c: Ctx, at: Point, k: number) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  for (const side of [-1, 1]) {
    line(c, '#7a5736', 1.8, side * 20, 2, side * 9, -22);
    for (let i = 0; i < 3; i++) { oval(c, '#4a2a20', side * (14.4 - i * 2.2), -10.2 - i * 4.4, 3.9, 3.2); oval(c, i % 2 ? '#b4643a' : '#d98d4c', side * (14.4 - i * 2.2), -10.6 - i * 4.4, 3.2, 2.5); }
  }
  c.restore();
}
function tent(c: Ctx, at: Point, k: number) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  oval(c, '#153d443b', 2, 3, 31, 9);
  poly(c, '#8a7750', -27, 1, -6, -33, 25, -24, 30, -5, 4, 9);
  poly(c, '#d8c48f', -27, 1, -6, -33, 4, 9);
  poly(c, '#5b4b34', -13, 4.4, -6, -25, -1, 7);
  line(c, '#f3e6bd', 1.4, -6, -33, 25, -24); line(c, '#6b5637', 1.2, -6, -33, -34, 4);
  c.restore();
}
function water(c: Ctx, at: Point, k: number, clock: number) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  oval(c, '#4c7a63', 0, 0, 45, 18); oval(c, '#3f7f95', 0, 0, 41, 15.5); oval(c, '#6db4c6', -3, -2, 33, 10.5);
  const ring = (clock / 1400) % 1;
  c.beginPath(); c.ellipse(4, 1, 3 + ring * 11, 1.4 + ring * 4.4, 0, 0, 2 * Math.PI);
  c.strokeStyle = '#ffffff'; c.globalAlpha = 0.7 * (1 - ring); c.lineWidth = 1; c.stroke();
  c.restore();
}
/** The rod of the angler at `at`, with its line and float on the water. */
function rod(c: Ctx, at: Point, float: Point, k: number, clock: number) {
  const dir = Math.sign(float.x - at.x) || 1;
  const hand = { x: at.x + dir * 9 * k, y: at.y - 12 * k }, tip = { x: at.x + (float.x - at.x) * 0.7, y: at.y - 34 * k };
  const bob = Math.sin(clock / 360) * 1.2 * k;
  line(c, '#4a3526', 2.6 * k, hand.x, hand.y, tip.x, tip.y); line(c, '#b98a55', 1.4 * k, hand.x, hand.y, tip.x, tip.y);
  line(c, '#ffffffb0', 0.8 * k, tip.x, tip.y, float.x + 4 * k, float.y - 2 * k + bob);
  oval(c, '#ffffff', float.x + 4 * k, float.y - 1 * k + bob, 2.4 * k, 1.8 * k); oval(c, '#d8402e', float.x + 4 * k, float.y - 3 * k + bob, 2.1 * k, 2 * k);
}

/**
 * The camp as things to draw, each at its depth, so that figures sit in front of and behind them. `angler`: where the
 * character sits; the light of the fire is painted by `campLight` first.
 */
export function campJobs(c: Ctx, layout: Layout, scene: StageView['scene'], camp: CampScene, angler: Point, scale: number, clock: number): { y: number; draw: () => void }[] {
  const fire = layout.point(...HEARTH), jobs: { y: number; draw: () => void }[] = [];
  const put = (u: number, v: number, draw: (at: Point) => void) => { const at = layout.point(u, v); jobs.push({ y: at.y, draw: () => draw(at) }); };
  if (hasFire(camp)) {
    jobs.push({ y: fire.y, draw: () => hearth(c, fire, scale, !camp.settling, clock) });
    if (camp.cooking && !camp.settling) jobs.push({ y: fire.y + 0.5, draw: () => skewers(c, fire, scale) });
  }
  if (camp.known) put(0.58, -0.32, (at) => tent(c, at, scale));
  else {
    // no place of its own: rocks and growth to keep out of sight behind
    put(0.22, -0.46, (at) => prop(c, scene, at.x, at.y, scale * 1.35, 0));
    put(0.5, -0.3, (at) => prop(c, scene, at.x, at.y, scale * 0.9, 1));
    put(0.5, 0.18, (at) => prop(c, scene, at.x, at.y, scale * 1.05, 0));
  }
  if (camp.fishing) {
    const at = layout.point(...WATER);
    jobs.push({ y: -Infinity, draw: () => water(c, at, scale, clock) }, { y: angler.y + 1, draw: () => rod(c, angler, at, scale, clock) });
  }
  return jobs;
}

/** The scene goes quiet while somebody rests: dimmer than the hunt, with the light of the fire if there is one. */
export function campLight(c: Ctx, layout: Layout, camp: CampScene, amount: number, w: number, h: number) {
  if (amount <= 0) return;
  c.save();
  c.globalAlpha = 0.3 * amount; c.fillStyle = '#15304a'; c.fillRect(-10, -10, w + 20, h + 20);
  if (hasFire(camp) && !camp.settling) {
    const at = layout.point(...HEARTH);
    c.translate(at.x, at.y); c.scale(1, layout.ry / layout.rx);
    const light = c.createRadialGradient(0, 0, 0, 0, 0, layout.rx * 0.6);
    light.addColorStop(0, '#ffc271b0'); light.addColorStop(0.45, '#ffae5650'); light.addColorStop(1, '#ffae5600');
    c.globalAlpha = amount; c.fillStyle = light;
    c.beginPath(); c.arc(0, 0, layout.rx * 0.6, 0, 2 * Math.PI); c.fill();
  }
  c.restore();
}

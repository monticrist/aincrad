import type { MonsterSprite } from '@aincrad/shared';
import { arm, rope } from './foeArt.ts';
import { horn, line, oval, poly } from './fieldScene.ts';
import type { Bearing } from './foeMotion.ts';

type Ctx = CanvasRenderingContext2D;
export type XY = [number, number];

/**
 * The foes that live on one ground of the first floor each (A86). They are drawn twice over: `tell` 0 is how one stands there, 1 how it
 * looks when it is wound up for the move it teaches, and everything in between lies between the two, so that whoever watches learns to
 * see the move coming. Like every foe they face left, stand at the origin and are ours.
 */
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** from where a point is at rest to where it is when wound up */
export const pose = (k: number) => (x: number, y: number, tx: number, ty: number): XY => [mix(x, tx, k), mix(y, ty, k)];
/** the measures of a part of its own, placed at x, y and turned by a */
export const frame = (x: number, y: number, a: number) => {
  const u = Math.cos(a), v = Math.sin(a);
  return (dx: number, dy: number): XY => [x + dx * u - dy * v, y + dx * v + dy * u];
};

function hareEar(c: Ctx, x: number, y: number, a: number, far: boolean) {
  const p = frame(x, y, a);
  poly(c, '#49352e', ...p(-2, 1), ...p(-3.3, -10), ...p(-2, -16), ...p(0, -18), ...p(2.6, -15), ...p(3.4, -9), ...p(2, 1));
  poly(c, far ? '#986044' : '#c18555', ...p(-2, 1), ...p(-3, -10), ...p(-1, -14), ...p(2.5, -12), ...p(3, -8), ...p(2, 1));
  poly(c, far ? '#b57b61' : '#e0a280', ...p(-1, 0), ...p(-1.8, -10), ...p(0, -13), ...p(1.2, -7), ...p(1, 0));
}

/** A russet field hare that rears to drum with both forepaws. */
function drawHare(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 370) * 0.6, [x, y] = p(-21, -23 + b, -7, -38 + b), s = step * 3;
  line(c, '#754831', 7, 12, -15, 18 + s, -5, 12 + s, -3); oval(c, '#754831', 9 + s, -2.5, 9, 2.5);
  arm(c, '#885237', 4.8, ...p(-13, -17, -7, -29), ...p(-17, -10, -16, -22), ...p(-21 - s, -3, -23, -32));
  oval(c, '#ede3c8', ...p(23, -15 + b, 16, -10 + b), 5.5, 5); oval(c, '#fff4dc', ...p(24, -17 + b, 17, -12 + b), 4, 3);
  oval(c, '#855137', ...p(0, -16, 1, -22), 20, 12, mix(-0.12, 1.24, tell)); oval(c, '#b97846', ...p(-1, -18 + b, 0, -23 + b), 19, 11.5, mix(-0.12, 1.24, tell));
  oval(c, '#ead4a7', ...p(-5, -12, -5, -23), 13, 6.6, mix(0.05, 1.23, tell)); oval(c, '#d89c61', ...p(-6, -24 + b, -5, -31 + b), 11, 4.5, mix(-0.15, 1.12, tell));
  oval(c, '#a4663e', ...p(11, -14, 6, -13), 12, 13, 0.4); oval(c, '#c88950', ...p(9, -17, 5, -15), 9, 10, 0.4);
  line(c, '#a4663e', 6, ...p(14, -12, 9, -12), 14 - s, -4, 6 - s, -3); oval(c, '#d39a63', 5 - s, -2.6, 10, 2.6);
  hareEar(c, x - 3, y - 4, mix(0.38 + b * 0.08, -0.06, tell), true); hareEar(c, x + 3, y - 4, mix(0.94 + b * 0.05, 0.1, tell), false);
  oval(c, '#bc7c4c', x, y, 10, 8.4, -0.25); oval(c, '#dca568', x - 2, y - 3, 7.8, 4.5, -0.2); oval(c, '#efdbb4', x - 6, y + 3, 6.5, 4);
  oval(c, '#49312b', x - 11, y + 1.5, 2, 1.5); oval(c, '#302521', x - 4, y - 2, 2.3, 2.5); oval(c, '#f4dfac', x - 4.7, y - 2.8, 0.8, 0.8);
  arm(c, '#c78a53', 5, ...p(-9, -17, -2, -29), ...p(-9, -8, -8, -19), ...p(-13 + s, -3, -15, -28)); oval(c, '#ead0a0', ...p(-14 + s, -2.8, -15.6, -28.8), 3.4, 2.5, tell);
}

function ironLid(c: Ctx, x: number, y: number, a: number) {
  const p = frame(x, y, a);
  poly(c, '#292e30', ...p(-25, 0), ...p(-22, -7), ...p(-17, -12), ...p(-9, -15.5), ...p(0, -17), ...p(10, -15.5), ...p(18, -12), ...p(23, -6), ...p(25, 0));
  poly(c, '#475052', ...p(-24, -1), ...p(-21, -7), ...p(-16, -12), ...p(-8, -15), ...p(1, -16), ...p(11, -13.5), ...p(17, -8), ...p(18, -3), ...p(5, -1));
  poly(c, '#687172', ...p(-21, -6), ...p(-15, -11.7), ...p(-6, -14.5), ...p(3, -15), ...p(-5, -12), ...p(-13, -7));
  line(c, '#252b2c', 5, ...p(0, -15), ...p(0, -19)); oval(c, '#303638', ...p(0, -20), 5.4, 3.8, a); oval(c, '#707878', ...p(-1.3, -21.2), 3.2, 1.5, a);
  for (const [u, v, n] of [[-15, -5, 7], [-9, -5, 5], [6, -6, 7]] as const) line(c, '#a5aca4', 1.2, ...p(u, v), ...p(u + n, v - 5));
  line(c, '#252b2c', 5.8, ...p(-26, 0), ...p(26, 0)); line(c, '#707978', 1.8, ...p(-26, -1.5), ...p(25, -1.5));
  for (const [u, w] of [[-18, 5], [-11, 3.5], [8, 4], [15, 6], [21, 3]] as const) oval(c, '#647448', ...p(u, -1.5), w, 2.2, a);
  for (const u of [-19, -13, 7, 14, 19]) oval(c, '#8e995a', ...p(u, -2.6), 2.6, 1.3, a);
}

/** A turtle that raises its iron lid and snaps out a long olive neck. */
function drawPotTurtle(c: Ctx, step: number, now: number, tell: number) {
  const b = Math.sin(now / 510) * 0.5, x = mix(-24.5, -40, tell), y = mix(-6.5, -20, tell) + b, g = tell * 9;
  for (const i of [-1, 1]) line(c, '#454c32', 6, i * 12, -11, i * 16 - i * step * 3, -3, i * 19 - i * step * 3, -3);
  poly(c, '#57603c', 16, -12, 32, -7, 17, -6); oval(c, '#373d31', 2, -10, 23, 7);
  for (const i of [-1, 1]) { const f = i * 15 + i * step * 3; line(c, '#737b49', 7, i * 11, -11, f, -5, f - 2, -3.5); oval(c, '#92975c', f - 2, -3, 5, 2.7); }
  line(c, '#505b38', 11, -6, -10, x + 10, y + 2, x, y); line(c, '#889153', 8, -7, -12, x + 10, y, x, y - 1);
  for (const d of [7, 11, 15]) { const u = x + d, v = y + d * tell * 0.24; line(c, '#515d37', 1.5, u, v - 3, u - 1.5, v, u - 1, v + 3); }
  oval(c, '#788249', x, y, 7.8, 5.8); oval(c, '#9ba363', x - 1, y - 2.2, 6, 3.4);
  poly(c, '#372922', x - 3, y, x - 10, y + 1, x - 9, y + 2 + g, x + 1, y + 3);
  poly(c, '#a9a36b', x, y + 2, x - 9, y + 1 + g, x - 8, y + 3 + g, x - 1, y + 5);
  poly(c, '#c4bb82', x - 3, y - 3, x - 9, y - 2, x - 11, y + 2, x - 8, y + 1, x - 2, y + 1);
  oval(c, '#e5c56c', x - 4, y - 1.8, 2.2, 2); oval(c, '#252a20', x - 4.5, y - 1.8, 1, 1.5);
  ironLid(c, 1, -13 + b * 0.4, mix(-0.23, 0.24, tell));
}

/** A barrel-shaped marmot that stands up and fills its cheeks to whistle. */
function drawMarmot(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 340) * 0.7, [x, y] = p(-18, -19 + b, -4, -45 + b), s = step * 3;
  rope(c, '#473a31', 8, ...p(15, -15, 10, -13), ...p(29, -13, 23, -8), ...p(29, -6 + b, 22, -4 + b));
  for (const i of [-1, 1]) { const f = mix(13 + i * 5, 3 + i * 8, tell) + i * s; line(c, '#64503c', 8, ...p(12 + i * 4, -13, 3 + i * 6, -14), f + 2, -5, f, -4); oval(c, '#493b30', f - 2, -2.5, 6.5, 2.5); }
  arm(c, '#63503c', 5.6, ...p(-12, -16, -7, -32), ...p(-16, -9, -14, -21), ...p(-19 - s, -3.3, -14, -30));
  oval(c, '#62513f', 2, mix(-15, -23, tell), mix(22, 15, tell), mix(14, 22, tell)); oval(c, '#947e5e', 1, mix(-17, -25, tell) + b, mix(21, 14, tell), mix(13, 20, tell));
  oval(c, '#b49b74', ...p(-3, -23 + b, -4, -27 + b), mix(15, 9, tell), mix(6, 16, tell)); oval(c, '#cbb68e', ...p(-9, -13, -7, -24), 8, mix(5, 13, tell));
  for (const i of [-1, 1]) { oval(c, '#5c4938', x + i * 7, y - 8, 4.6, 4.5); oval(c, '#a78a66', x + i * 7 - 0.5, y - 8, 2.8, 2.7); }
  oval(c, '#a18a67', x, y, 12.4, 11); oval(c, '#bfa47b', x - 2, y - 5, 9, 5);
  poly(c, '#4a3b31', x - 12, y - 3, x - 6, y - 7, x + 6, y - 5, x + 4, y + 2, x - 5, y + 4, x - 12, y + 2);
  oval(c, '#e3cfa5', x - 7, y + 4, 8, 5.5); oval(c, '#34221f', x - 10, y + 6 + tell * 2, 5.5, 1.5 + tell * 4.5);
  for (const d of [-13, -9.5]) poly(c, '#d98c3f', x + d, y + 4, x + d + 3, y + 4, x + d + 2.8, y + 8.5, x + d, y + 8);
  oval(c, '#392d26', x - 13, y + 1, 2.8, 2); oval(c, '#e6bf6b', x - 5, y - 2, 2, 1.8); oval(c, '#28211e', x - 5.5, y - 2, 0.9, 1.2);
  oval(c, '#c4a87c', x + 3, y + 4, 5.5 + tell * 5, 5 + tell * 4); oval(c, '#ddc49b', x + 1, y + 2, 3.8 + tell * 3, 3.2 + tell * 2);
  arm(c, '#82694c', 6, ...p(-8, -17, 4, -31), ...p(-8, -9, 3, -20), ...p(-12 + s, -3.5, -6, -29)); oval(c, '#514032', ...p(-13 + s, -3, -6, -30), 4, 3);
}

function besom(c: Ctx, x: number, y: number, a: number, k: number) {
  const p = frame(x, y, a), w = mix(5.5, 13, k);
  poly(c, '#866239', ...p(-3, -3), ...p(15, -w), ...p(19, -w * 0.6), ...p(18, w), ...p(-3, 3));
  for (let i = -4; i <= 4; i++) {
    const d = i * w / 4, n = 18 + (i % 2 === 0 ? 2 : 0) - Math.abs(i) * 0.45;
    poly(c, i < 0 ? '#e0c383' : i % 2 ? '#b68d50' : '#cda966', ...p(-2, i * 0.7), ...p(n - 3, d - 1.8), ...p(n, d), ...p(n - 2, d + 1.6), ...p(1, i * 0.7 + 1));
  }
  line(c, '#695034', 3.8, ...p(0, -3.6), ...p(0, 3.6)); line(c, '#a58351', 1.4, ...p(2, -3.8), ...p(2, 3.8));
}

/** A striped, long-snouted beast that swings a stiff straw broom over its rump. */
function drawBroomTail(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 410) * 0.7, [x, y] = p(-23, -13 + b, -24, -8 + b), [u, v] = p(27, -8 + b, 21, -37 + b);
  for (const i of [-1, 1]) { const f = i * 12 - 3 + i * step * 3; line(c, '#393532', 6, i * 10 - 3, -13, f, -6, f - 2, -3); }
  oval(c, '#393632', -4, -12, 21, 10); oval(c, '#62594b', ...p(-4, -15, -3, -16), 21, 10, mix(-0.05, -0.32, tell));
  oval(c, '#504a41', ...p(7, -14, 9, -20), 11 + tell * 3, 11 + tell * 2); oval(c, '#796b55', ...p(5, -18, 7, -24), 10, 6 + tell * 2);
  for (const i of [-1, 1]) { const f = i * 12 - 1 - i * step * 3; line(c, '#51483c', 7, i * 11 - 2, -13 - (i > 0 ? tell * 4 : 0), f + 2, -6, f, -3.5); oval(c, '#352f2a', f - 2, -2.3, 5, 2.3); }
  oval(c, '#423e37', x + 3, y, 10, 8, -0.2); poly(c, '#62594b', x + 2, y - 6, x - 13, y + 3, x - 12, y + 6, x + 5, y + 4);
  oval(c, '#332e29', x + 6, y - 6, 3.8, 4); oval(c, '#9e8565', x + 5.5, y - 6, 2.1, 2.3);
  line(c, '#d6c69f', 4.4, x - 11, y + 2.5, x - 3, y - 4, x + 5, y - 6, ...p(-5, -23, -5, -23), ...p(7, -23, 9, -30));
  oval(c, '#282725', x - 12.5, y + 4, 2.5, 2); oval(c, '#dbc078', x - 2, y - 1.2, 1.7, 1.6);
  line(c, '#403930', 8, ...p(10, -14, 13, -20), ...p(19, -9, 26, -29), u, v); line(c, '#807052', 4, ...p(11, -16, 14, -22), ...p(19, -11, 25, -30), u, v - 1);
  besom(c, u, v, mix(0.08, -2.16, tell), tell);
}

function throwingStone(c: Ctx, x: number, y: number) {
  oval(c, '#494c49', x, y, 7.8, 7.5);
  poly(c, '#818783', x - 7, y + 1, x - 6, y - 4, x - 2, y - 7, x + 4, y - 6, x + 7, y - 1, x + 4, y + 4, x - 3, y + 5);
  poly(c, '#b6b9a9', x - 7, y, x - 5, y - 4, x - 1, y - 6, x + 4, y - 5, x, y - 2);
}

/** A red-faced monkey that points with one hand and cocks a round stone in the other. */
function drawStoneMonkey(c: Ctx, step: number, now: number, tell: number, bare: boolean) {
  const p = pose(tell), b = Math.sin(now / 380) * 0.7, [x, y] = p(-13, -27 + b, -8, -43 + b), [u, v] = p(-27, -8, 25, -54), s = step * 3;
  rope(c, '#594d40', 4.5, ...p(12, -14, 7, -18), 30, -1, 30, -16 + b * 2); rope(c, '#594d40', 4.5, 30, -16 + b * 2, 28, -24 + b, 24, -19 + b);
  for (const i of [-1, 1]) { const f = mix(9 + i * 7, 2 + i * 9, tell) + i * s; line(c, i > 0 ? '#51463c' : '#786957', 7, ...p(9, -14, 3, -20), ...p(2 + i * 7, -10, 1 + i * 11, -12), f, -4); oval(c, '#493b34', f - 2, -2.5, 6.5, 2.5); }
  arm(c, '#51463c', 6.5, ...p(-5, -21, 0, -37), ...p(-18, -17, 12, -49), u - 1, v + 4);
  if (!bare) { throwingStone(c, u, v); line(c, '#73564a', 3, u - 5, v + 5, u, v + 7, u + 5, v + 4); }
  oval(c, '#594e43', ...p(3, -18, 2, -26), 12, 15, mix(-0.9, -0.15, tell)); oval(c, '#81715f', ...p(1, -21, 0, -29), 11, 15, mix(-0.9, -0.15, tell));
  oval(c, '#a29177', ...p(-3, -23, -4, -30), 8, 10, -0.3);
  for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9; oval(c, i < 4 ? '#b8a88e' : '#d8c9ac', x + Math.cos(a) * 9, y + Math.sin(a) * 9, 4.5, 4.5); }
  oval(c, '#746454', x, y - 1, 10, 10); oval(c, '#a84f3d', x - 3, y + 1, 8.5, 8); oval(c, '#ce7558', x - 5, y + 4, 7, 4.8);
  oval(c, '#d78968', x - 6, y - 2, 4.2, 3); oval(c, '#382820', x - 6, y - 2, 1.7, 1.6); oval(c, '#743c30', x - 10, y + 3, 2, 1.3);
  line(c, '#6e352c', 1.4, x - 10, y + 6, x - 4, y + 6);
  arm(c, '#887662', 7, ...p(-5, -20, -3, -35), ...p(-1, -11, -16, -32), ...p(-11 - s, -4, -29, -35));
  line(c, '#58433a', 3.5, ...p(-12 - s, -3, -29, -35), ...p(-16 - s, -2, -36, -36));
}

function kiteWing(c: Ctx, far: boolean, k: number, beat: number) {
  const a = far ? mix(0.04, -2.42, k) : mix(-0.34, -0.7, k);
  const p = frame(mix(far ? -8 : -9, far ? -4 : 1, k), mix(far ? -26 : -21, -29, k) + beat, a);
  const n = mix(far ? 40 : 44, 51, k) - (far ? 5 * Math.sin(k * Math.PI) : 0), h = mix(6, 10, k);
  poly(c, '#292a28', ...p(9, -7), ...p(23, -12), ...p(n - 3, -7), ...p(n - 11, -3), ...p(n, -1), ...p(n - 11, 1), ...p(n - 2, 5), ...p(n - 13, 4), ...p(n - 6, h), ...p(17, h), ...p(0, 4));
  poly(c, far ? '#633b2a' : '#915033', ...p(-2, 1), ...p(7, -7), ...p(20, -13), ...p(32, -9), ...p(27, -4), ...p(34, 0), ...p(25, 2), ...p(29, h - 1), ...p(14, h), ...p(2, 5));
  poly(c, far ? '#865036' : '#b56a40', ...p(0, 0), ...p(9, -8), ...p(20, -13), ...p(30, -9), ...p(21, -6), ...p(14, 0), ...p(5, 3));
  poly(c, far ? '#a76b4a' : '#d39763', ...p(6, -5), ...p(20, -12), ...p(26, -10), ...p(15, -6));
  for (const i of [0, 1, 2]) line(c, far ? '#48352c' : '#69412f', 1.5, ...p(14 + i * 4, -3 + i * 2), ...p(24 + i * 3, 1 + i * 2));
}

/** A rust-brown kite that opens its angled wings and reaches forward with its talons. */
function drawKite(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 280) * 0.65, [x, y] = p(-16, -30 + b, -13, -33 + b);
  poly(c, '#392d28', ...p(5, -24, 4, -28), ...p(34, -15, 36, -27), ...p(20, -13, 17, -19), ...p(27, -3, 25, -2), ...p(6, -14, 4, -16));
  poly(c, '#a25a38', ...p(7, -23, 6, -27), ...p(30, -16, 31, -26), ...p(18, -14, 15, -21), ...p(24, -6, 22, -6), ...p(7, -15, 5, -17));
  kiteWing(c, true, tell, b);
  for (const i of [1, -1]) {
    const [u, v] = p(i * 5 + i * step * 3, -3, -15 + i * 6, -6 + i * 2);
    line(c, i > 0 ? '#9a692e' : '#d5a03e', 3.6, i * 5, mix(-17, -23, tell), ...p(i * 5 + 2, -9, -4 + i * 5, -11), u, v, u - 5, v + 1);
    horn(c, '#3a3027', 2.6, u - 5, v, u - 9, v - 1, u - 8, v + 3); horn(c, '#473828', 2, u, v, u + 4, v, u + 4, v + 3);
  }
  oval(c, '#683c2d', ...p(-2, -20, -1, -25), 17, 11, mix(0.15, 0.48, tell)); oval(c, '#a95f3a', ...p(-5, -22, -4, -27), 15, 10, 0.25);
  oval(c, '#c88755', ...p(-10, -21, -9, -26), 8, 9, -0.3); kiteWing(c, false, tell, -b);
  oval(c, '#a4a6a0', x, y, 9, 8); oval(c, '#d3d2c3', x - 2, y - 2, 7, 5.5);
  poly(c, '#e0ac40', x - 6, y - 2, x - 13, y, x - 15, y + 4, x - 13, y + 7, x - 12, y + 4, x - 5, y + 3);
  poly(c, '#51473b', x - 8, y - 3, x + 2, y - 4, x - 3, y + 1); oval(c, '#e2ac47', x - 5, y - 1.5, 1.9, 1.7); oval(c, '#292722', x - 5.5, y - 1.5, 0.9, 1.1);
}

function ivy(c: Ctx, x: number, y: number, a: number, size: number, real: boolean) {
  const f = frame(x, y, a), p = (u: number, v: number) => f(u * size, v * size);
  poly(c, real ? '#365539' : '#35432b', ...p(0, 1), ...p(-5, -1), ...p(-4, -4), ...p(-7, -7), ...p(-2, -6), ...p(0, -11), ...p(2, -6), ...p(7, -7), ...p(4, -3), ...p(5, -1));
  if (real) {
    poly(c, '#608048', ...p(0, 0), ...p(-5, -1), ...p(-4, -4), ...p(-7, -7), ...p(-2, -6), ...p(0, -11));
    line(c, '#93a65d', 1, ...p(0, 1), ...p(0, -8));
  }
}

/** A vine snake that gathers its long S into three stacked loops of ivy. */
function drawVineSnake(c: Ctx, step: number, now: number, tell: number) {
  const b = Math.sin(now / 420) * 0.7, sway = step * 1.5 + b;
  const at = (q: number): XY => {
    const a = q * Math.PI, u = q / 2, x = q < 2 ? 31 - 11 * u * u : 20 * Math.cos(a), y = q < 2 ? -15 + 9 * (2 * u - u * u) : -6 - 7.4 * (q - 2) + 0.7 * Math.sin(a);
    return [mix(x + sway * Math.sin(a), (20 - q * 1.45) * Math.cos(a), tell), mix(y, -8.8 - q * 6.65 + 6.6 * Math.sin(a), tell)];
  };
  for (const i of [1, 3, 0, 2, 4]) {
    const pts = Array.from({ length: 17 }, (_, j) => at(i + j / 16)), w = mix(i === 0 ? 5 : 9.6, 10, tell);
    line(c, '#343b28', w + 1.3, ...pts.flat()); line(c, i % 2 ? '#596039' : '#747843', w, ...pts.flat()); line(c, '#959454', 2.5, ...pts.map(([x, y]) => [x - 0.5, y - w * 0.28]).flat());
    for (const d of [0.29, 0.53, 0.76]) { const [x, y] = at(i + d); ivy(c, x, y + 2.5, (d - 0.5) * 2, i === 0 ? 0.37 : 0.55, false); }
  }
  const [x, y] = pose(tell)(-24 + sway, -17 + b, -9 + b, -48 + b);
  line(c, '#4b5130', 10, ...at(5), x + 5, y + 2, x, y); line(c, '#81854a', 6, ...at(5), x + 4, y, x, y - 1);
  for (const [q, a, n] of [[2.16, 1.1, 1.1], [3.82, 0.65, 1], [4.67, -0.65, 1.05]] as const) { const [u, v] = at(q); ivy(c, u, v - 2, a + b * 0.08, n, true); }
  oval(c, '#424b2e', x, y, 10.5, 6.4, -0.08); poly(c, '#85894d', x - 11, y, x - 6, y - 5, x + 5, y - 6, x + 10, y, x + 4, y + 4, x - 8, y + 4);
  poly(c, '#b0a969', x - 10, y + 1, x + 4, y + 2, x + 4, y + 5, x - 7, y + 4); oval(c, '#e0b951', x - 4, y - 2, 2.2, 2.2); oval(c, '#252a1e', x - 4.5, y - 2, 0.8, 1.8);
}

function scythe(c: Ctx, far: boolean, k: number) {
  const side = far ? 1 : -1, p = pose(k), [x, y] = far ? p(-26, -26, -26, -45) : p(-18, -24, 9, -45);
  const f = frame(x, y, far ? mix(1.04, 4.26, k) : mix(1.04, -1.03, k)), q = (u: number, v: number) => f(u, v * side);
  const dark = far ? '#4d5c32' : '#697a3e', coat = far ? '#7c8a48' : '#a2ad5f';
  line(c, dark, 5.5, ...p(-9, -30, -6, -35), x, y); line(c, coat, 2.8, ...p(-10, -31, -7, -36), x - 1, y - 1);
  poly(c, dark, ...q(-2, -2), ...q(5, -5), ...q(13, -5), ...q(18, -2), ...q(21, 3), ...q(13, 0), ...q(5, 2), ...q(0, 3));
  poly(c, coat, ...q(-1, -2), ...q(6, -4.5), ...q(13, -4), ...q(19, 0), ...q(13, -1.5), ...q(4, 0));
  poly(c, '#e0d9a1', ...q(0, 1), ...q(5, -1), ...q(13, -2), ...q(21, 3), ...q(14, 0.5), ...q(13, 3), ...q(10, 1), ...q(9, 4), ...q(6, 1.5), ...q(4, 4.5), ...q(2, 2));
  oval(c, dark, x, y, 3.6, 3.6); oval(c, coat, x - 0.6, y - 0.7, 2.4, 2.4);
}

/** A straw-green mantis that lifts its two serrated scythes above its tilted head. */
function drawMantis(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 390) * 0.65, [x, y] = p(-10, -39 + b, -6, -44 + b), a = mix(-0.1, -0.43, tell), h = frame(x, y, a);
  for (const i of [-1, 1]) for (const j of [1, -1]) {
    const u = 5 + i * 8, f = 5 + i * 20 + j * 5 + i * j * step * 3;
    line(c, j > 0 ? '#4f5d33' : '#84904b', 2.8, u, -17, u + i * 8 + j * 3, -24 + j * 2, f, -3, f - 3, -1);
  }
  scythe(c, true, tell);
  poly(c, '#505d32', -4, -19, 6, -24, 21, -22, 34, -12, 28, -8, 13, -10, 2, -14);
  poly(c, '#89954b', -2, -19, 7, -25, 22, -22, 34, -12, 21, -14, 7, -16); poly(c, '#b3bb71', 1, -21, 9, -24, 22, -21, 29, -16, 12, -20);
  line(c, '#505e32', 8, 2, -17, ...p(-6, -26, -4, -29), x, y + 3); line(c, '#9ba65a', 5.5, 1, -18, ...p(-7, -26, -5, -29), x - 1, y + 3);
  line(c, '#c5c784', 1.7, -1, -19, ...p(-8, -26, -6, -29), x - 2, y + 4);
  for (const i of [-1, 1]) rope(c, '#535d33', 1.4, ...h(i * 4, -3), ...h(i * 7, -12), ...h(i * 13 + b, -15));
  poly(c, '#596633', ...h(-10, -5), ...h(9, -6), ...h(6, 1), ...h(-2, 8)); poly(c, '#aeb765', ...h(-9, -5), ...h(8, -5), ...h(2, 2), ...h(-2, 7));
  for (const i of [-1, 1]) { oval(c, '#4b5830', ...h(i * 7, -3), 4.3, 4.6, a); oval(c, '#bcca77', ...h(i * 7 - 0.5, -4), 3.4, 3.2, a); oval(c, '#344125', ...h(i * 7 - 1.5, -4), 1.3, 1.5); }
  scythe(c, false, tell);
}

/** A low burr of quills that turns its back and bristles into a great spiky half-disc. */
function drawPorcupine(c: Ctx, step: number, now: number, tell: number) {
  const k = Math.max(0, Math.min(1, (tell - 0.2) / 0.8));
  const b = Math.sin(now / 440) * 0.45;
  c.save();
  c.scale(tell < 0.2 ? 1 : -1, 1);

  for (const j of [1, -1]) for (const i of [-1, 1]) {
    const x = i * 10 + j * 3, f = x + i * j * step * 2.8;
    const color = j > 0 ? '#292426' : '#433632';
    line(c, color, 4.5, x, -10, f + 1, -5, f - 1, -2.8);
    oval(c, color, f - 1.5, -2.5, 3.6, 2.2);
  }

  c.translate(0, b);
  oval(c, '#302929', 0, -12, 19, 9);
  oval(c, '#282629', mix(0, 3, k), mix(-15, -20, k), mix(20, 25, k), mix(13, 17, k));
  oval(c, '#393234', 0, mix(-16, -19, k), 17, mix(11, 15, k));

  // Each resting quill has its own root and swept-back point.
  const rows = [
    [
      [-20, -16, -11, -29], [-18, -19, -6, -33],
      [-16, -21, 0, -36], [-13, -22, 6, -34],
      [-10, -23, 12, -35], [-6, -24, 18, -32],
      [-3, -23, 23, -31], [0, -22, 27, -27],
      [3, -20, 30, -24], [5, -18, 31, -19],
      [7, -15, 32, -14], [8, -12, 29, -8],
    ],
    [
      [-19, -13, -10, -25], [-17, -15, -5, -28],
      [-15, -16, 1, -30], [-12, -17, 7, -28],
      [-9, -17, 13, -29], [-6, -16, 18, -25],
      [-3, -15, 22, -23], [-1, -13, 25, -19],
      [0, -11, 27, -14], [2, -9, 26, -9],
      [3, -7, 23, -5],
    ],
    [
      [-17, -10, -10, -21], [-15, -9, -6, -24],
      [-13, -8, -1, -22], [-11, -7, 3, -23],
      [-9, -6, 7, -19], [-7, -5, 10, -20],
      [-5, -5, 13, -17], [-3, -5, 16, -15],
      [-1, -5, 18, -12], [1, -5, 19, -9],
      [3, -5, 21, -6], [4, -5, 17, -3],
    ],
  ] as const;

  for (const [r, row] of rows.entries()) {
    for (const [i, [rx, ry, px, py]] of row.entries()) {
      const seed = i * 17 + r * 31;
      const a = (r === 2 ? -2.96 : -2.84) +
        (i + (r === 1 ? 0.5 : 0)) * (r === 2 ? 0.282 : 0.264) +
        Math.sin(seed * 1.7) * 0.035;
      const u = Math.cos(a), v = Math.sin(a);
      const reach = (r === 0 ? 1 : r === 1 ? 0.79 : 0.56) *
        (0.965 + 0.035 * Math.cos(seed * 2.3));
      const root = r === 0 ? 0.39 : r === 1 ? 0.23 : 0.065;
      const cx = 1 - r, cy = -9 + r * 2;
      const dx = u * (u < 0 ? 33 : 44), dy = v * 49;
      const x = mix(rx, cx + dx * root, k);
      const y = mix(ry, cy + dy * root, k);
      const tx = mix(px, cx + dx * reach, k);
      const ty = mix(py, cy + dy * reach, k);
      const length = Math.hypot(tx - x, ty - y);
      const q = frame(x, y, Math.atan2(ty - y, tx - x));
      const w = 1.8 + 0.18 * Math.sin(seed * 3.1);
      const lo = 0.32 + 0.085 * Math.sin(seed * 1.9);
      const hi = lo + 0.285 + 0.035 * Math.cos(seed * 2.7);
      const edge = (t: number, side: number): XY =>
        q(length * t, side * w * (1 - t * 0.72));

      poly(c, i % 3 === 0 ? '#211f22' : '#2b2729',
        ...q(0, -w), ...q(0, w), ...edge(hi, 1),
        ...q(length, 0), ...edge(hi, -1));
      poly(c, '#514542',
        ...q(0, -w), ...q(0, -w * 0.38),
        ...edge(lo, -0.65), ...edge(lo, -1));
      poly(c, (i + r) % 3 === 0 ? '#d9cbaa' : '#eee2c3',
        ...edge(lo, -1), ...edge(lo + 0.035, 1),
        ...edge(hi, 1), ...edge(hi - 0.025, -1));
    }
  }

  const x = mix(-22, -21.5, k), y = mix(-12.5, -8.5, k);
  oval(c, '#504039', x, y, 7.5, 6.4, -0.18);
  oval(c, '#927359', x - 3.5, y + 1.8, 5.4, 3.7, -0.12);
  oval(c, '#bc9970', x - 5, y + 1.1, 3.5, 2.4);
  oval(c, '#2d2525', x - 8, y + 1.5, 2.5, 2.2);
  oval(c, '#302727', x + 3.2, y - 4.7, 3.1, 3.2);
  oval(c, '#695044', x + 3.1, y - 4.5, 1.8, 1.9);
  oval(c, '#292222', x - 2, y - 1.9, 1.9, 1.8);
  oval(c, '#e0ad57', x - 2.3, y - 2.1, 1.3, 1.3);
  c.restore();
}

function plankShield(c: Ctx, x: number, y: number, a: number) {
  const p = frame(x, y, a);
  poly(c, '#353b3c', ...p(-11, -12), ...p(-7, -16), ...p(7, -16), ...p(11, -12), ...p(11, 10), ...p(6, 15), ...p(-6, 15), ...p(-11, 10));
  poly(c, '#8c9691', ...p(-11, -12), ...p(-7, -16), ...p(7, -16), ...p(11, -12), ...p(8, -10), ...p(-8, 10), ...p(-11, 10));
  poly(c, '#795239', ...p(-9, -11), ...p(-6, -13.5), ...p(6, -13.5), ...p(9, -11), ...p(9, 9), ...p(5, 12.5), ...p(-5, 12.5), ...p(-9, 9));
  poly(c, '#aa7850', ...p(-9, -11), ...p(-6, -13.5), ...p(2, -13.5), ...p(2, 12.5), ...p(-5, 12.5), ...p(-9, 9));
  for (const u of [-3, 3]) line(c, '#50392b', 1.5, ...p(u, -13), ...p(u, 12));
  for (const u of [-8, 8]) for (const v of [-10, 9]) oval(c, '#c1c5b7', ...p(u, v), 1.3, 1.3);
  oval(c, '#353b3d', ...p(0, -1), 7, 7.5, a); oval(c, '#707c7d', ...p(-0.8, -2), 5.7, 6, a); oval(c, '#b6c0ba', ...p(-2, -4), 3.5, 2.5, a);
}

/** A dog-eared kobold that crouches against a plank shield and braces a leg for the push. */
function drawShieldKobold(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 400) * 0.55, [x, y] = p(-5, -39 + b, -10, -30 + b), s = step * 3;
  line(c, '#65412e', 6, ...p(8, -17, 8, -14), ...p(12, -10, 17, -9), ...p(11 + s, -3, 26 + s, -3)); oval(c, '#423127', ...p(9 + s, -2.5, 24 + s, -2.5), 5, 2.5);
  line(c, '#966044', 6, ...p(-3, -17, 0, -15), ...p(-6, -10, -7, -9), -5 - s, -3); oval(c, '#493329', -7 - s, -2.5, 5, 2.5);
  arm(c, '#69432f', 5, ...p(5, -30, 4, -23), ...p(13, -24, 12, -15), ...p(16, -29, 18, -19));
  line(c, '#593e2d', 4, ...p(14, -24, 14, -16), ...p(23, -42, 31, -28)); line(c, '#805b3b', 8, ...p(20, -36, 25, -24), ...p(23, -42, 31, -28));
  poly(c, '#394b52', ...p(-10, -33, -12, -26), ...p(8, -33, 7, -25), ...p(13, -13, 14, -12), ...p(2, -15, 4, -11), ...p(-7, -12, -6, -12));
  poly(c, '#617985', ...p(-10, -33, -12, -26), ...p(3, -33, 1, -26), ...p(6, -15, 6, -13), ...p(-7, -12, -6, -12)); line(c, '#8da1a4', 2, ...p(-8, -30, -9, -23), ...p(3, -30, 2, -23));
  poly(c, '#65412f', x + 3, y - 5, x + 15, y - 14, x + 10, y + 1); poly(c, '#9d6846', x - 7, y - 5, x - 10, y - 14, x + 1, y - 7);
  oval(c, '#a36a48', x, y, 10.5, 9.5); poly(c, '#ce9162', x - 7, y - 3, x - 20, y + 2, x - 18, y + 6, x - 5, y + 7);
  oval(c, '#352720', x - 19, y + 2, 2.4, 1.9); oval(c, '#eac16b', x - 6, y - 1, 2, 1.7); oval(c, '#372921', x - 6.5, y - 1, 0.8, 1.1);
  poly(c, '#513829', x - 12, y - 4, x - 10, y - 9, x - 4, y - 13, x + 5, y - 12, x + 10, y - 7, x + 11, y - 3); poly(c, '#80563b', x - 11, y - 6, x - 5, y - 12, x + 3, y - 11, x + 5, y - 6);
  line(c, '#b18456', 2, x - 12, y - 4, x + 9, y - 4); arm(c, '#a36a48', 5.5, ...p(-3, -29, -2, -24), ...p(0, -19, 2, -17), ...p(-13, -19, -7, -15));
  plankShield(c, mix(-19, -10, tell), mix(-18, -14.5, tell), mix(-0.05, -0.25, tell));
}

/** Draws one of these; false for those drawn by the caller. */
export function drawTellingLook(c: Ctx, look: MonsterSprite, step: number, now: number, { tell, bare }: Bearing): boolean {
  switch (look) {
    case 'hare': drawHare(c, step, now, tell); return true;
    case 'potTurtle': drawPotTurtle(c, step, now, tell); return true;
    case 'marmot': drawMarmot(c, step, now, tell); return true;
    case 'broomTail': drawBroomTail(c, step, now, tell); return true;
    case 'stoneMonkey': drawStoneMonkey(c, step, now, tell, bare); return true;
    case 'kite': drawKite(c, step, now, tell); return true;
    case 'vineSnake': drawVineSnake(c, step, now, tell); return true;
    case 'mantis': drawMantis(c, step, now, tell); return true;
    case 'porcupine': drawPorcupine(c, step, now, tell); return true;
    case 'shieldKobold': drawShieldKobold(c, step, now, tell); return true;
    default: return false;
  }
}

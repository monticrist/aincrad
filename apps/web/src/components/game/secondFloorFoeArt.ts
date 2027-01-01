import type { MonsterSprite } from '@aincrad/shared';
import { rope } from './foeArt.ts';
import { horn, line, oval, poly } from './fieldScene.ts';
import type { Bearing } from './foeMotion.ts';
import { frame, mix, pose, type XY } from './tellingFoeArt.ts';

type Ctx = CanvasRenderingContext2D;

/** The foes that live on one ground of the second floor each (A89), drawn like those of the first: `tell` 0 is how one stands there, 1 how it looks when it is at its own move. */

function antelopeLeg(c: Ctx, i: number, d: number, s: number, k: number) {
  const p = pose(k), x = i * (12 + d * 2), f = i * (14 + d * 4) + i * d * s, u = i * (4 + d * 2), a = i * (7 + d * 2);
  const coat = d < 0 ? '#89603e' : '#c18c51', [h, v] = p(f, -3, u, -3);
  line(c, coat, 3.1, ...p(x, -26, a, -25), ...p(x - (i > 0 ? 5 : -1), -17, mix(a, u, 0.36), -17));
  line(c, coat, 2.1, ...p(x - (i > 0 ? 5 : -1), -17, mix(a, u, 0.36), -17), ...p(f + (i > 0 ? 4 : 0), -10, mix(a, u, 0.68), -10), h, v);
  poly(c, '#3c3028', h - 1.2, v - 1, h + 1.1, v - 1, h + 1.4, 0, h - 3 + k * 2, 0);
}

function lyreHorn(c: Ctx, x: number, y: number, d: number) {
  const p = (u: number, v: number): XY => [x + u * d, y + v];
  poly(c, '#292724', ...p(-1.6, 1), ...p(1.7, 1), ...p(5.6, -7), ...p(6, -12), ...p(4.7, -16), ...p(1.5, -19), ...p(3.5, -14), ...p(3.8, -10), ...p(2, -6));
  for (const [u, v] of [[1, -2], [2.3, -5], [3.7, -8], [4.4, -11]] as const) line(c, '#746b58', 0.85, ...p(u - 1, v - 0.4), ...p(u + 1.1, v + 0.3));
}

/** A banded antelope that arches its back and raises a white crest in a stiff-legged leap. */
function drawAntelope(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 390) * 0.45, [x, y] = p(-23, -44 + b, -31, -27 + b), s = step * 3;
  for (const i of [-1, 1]) antelopeLeg(c, i, -1, s, tell);
  line(c, '#704a33', 2.8, 19, -29, 25, -33 - tell * 3, 27, -30 - tell * 5 + b);
  // the white hair along its back lies flat until it means to be seen
  for (let i = 0; i < 9; i++) {
    const u = -11 + i * 3.4, t = (i - 4) / 4, v = -33 + 3 * t * t - tell * (8 - 7 * t * t);
    line(c, i % 2 ? '#fbf6e2' : '#e3dfca', 5.4, u, v + 4, u + (2 + t * 4) * tell, v + 4 - tell * (11 - 3 * t * t - i % 2 * 1.6));
  }
  poly(c, '#a16a3e', -17, -27, -13, -33, -5, -35 - tell * 6, 4, -35 - tell * 7, 14, -34 - tell * 3, 22, -30, 22, -23, 15, -19, -7, -18, -15, -21);
  poly(c, '#d3a160', -16, -27, -12, -33, -4, -35 - tell * 6, 4, -35 - tell * 7, 14, -34 - tell * 3, 20, -30, 16, -24, -12, -23);
  poly(c, '#e6bb7a', -13, -31, -4, -35 - tell * 6, 4, -35 - tell * 7, 14, -34 - tell * 3, 5, -31 - tell * 6, -6, -30 - tell * 3);
  oval(c, '#f4edd6', 17, -25, 5.8, 7.5, 0.25); poly(c, '#f4edd6', -14, -25, 16, -26, 16, -20, 7, -18, -8, -18, -14, -21);
  poly(c, '#593629', -15, -26, -3, -27 - tell * 3, 9, -27 - tell * 3, 18, -29, 15, -23, 6, -22 - tell * 2, -6, -22, -14, -23);
  poly(c, '#bc854b', -17, -22, x - 2, y + 2, x + 2, y - 5, -9, -32, -7, -25);
  line(c, '#e3b674', 3.4, -15, -27, x - 1, y + 1); for (const i of [-1, 1]) antelopeLeg(c, i, 1, s, tell);
  for (const d of [-1, 1]) { lyreHorn(c, x + d * 2, y - 3, d); oval(c, '#bd8b56', x + d * 5, y - 3, 2.1, 5.1, d * (1.1 + b * 0.1)); }
  oval(c, '#f6efd9', x, y, 6.3, 5.7, -0.22); poly(c, '#f6efd9', x - 5, y - 2, x - 10, y + 4, x - 8, y + 7, x + 2, y + 4, x + 4, y - 3);
  poly(c, '#73462e', x + 3, y - 5, x - 3, y - 3, x - 9, y + 4, x - 6, y + 4, x + 2, y);
  oval(c, '#292520', x - 2.8, y - 0.9, 1.6, 1.5); oval(c, '#39302a', x - 9, y + 5, 2.1, 1.6);
}

function dungBall(c: Ctx, x: number, y: number, r: number, turn: number) {
  const p = frame(x, y, turn);
  oval(c, '#60432d', x, y, r, r); oval(c, '#916437', x - r * 0.07, y - r * 0.09, r * 0.92, r * 0.9);
  oval(c, '#ae8050', x - r * 0.23, y - r * 0.3, r * 0.63, r * 0.5, -0.4);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, q = r * (0.22 + (i * 7 % 11) * 0.058), u = Math.cos(a) * q, v = Math.sin(a) * q;
    oval(c, i % 3 ? '#78502e' : '#bc9058', ...p(u, v), r * 0.15, r * 0.105, a + turn);
    if (i % 2 === 0) line(c, '#ddbc73', r * 0.065, ...p(u - r * 0.12, v + r * 0.07), ...p(u + r * 0.1, v - r * 0.1), ...p(u + r * 0.17, v - r * 0.08));
  }
}

function beetleLeg(c: Ctx, root: XY, knee: XY, foot: XY, near: boolean) {
  const [x, y] = knee, [u, v] = foot, a = Math.atan2(v - y, u - x), p = frame(x, y, a), n = Math.hypot(u - x, v - y);
  const ink = near ? '#24232d' : '#17191f';
  line(c, ink, 3.1, ...root, x, y); line(c, ink, 2.3, x, y, u, v);
  for (const t of [0.2, 0.45, 0.7]) poly(c, ink, ...p(n * t - 1, 0), ...p(n * t + 1.8, -3.2), ...p(n * t + 1.2, 0.5));
  line(c, near ? '#55516b' : '#363545', 0.8, ...p(0.4, -0.6), ...p(n * 0.78, -0.6));
  oval(c, ink, u, v, 1.9, 1.1, a * 0.25);
}

function beetleSpade(c: Ctx, x: number, y: number, d: number) {
  const p = (u: number, v: number): XY => [x + d * u, y + v];
  oval(c, '#181b24', x, y, 6.3, 5.3);
  poly(c, '#282936', ...p(-2, -4), ...p(3, -5), ...p(6, -4), ...p(8, 3), ...p(4, 5), ...p(-2, 4));
  for (let i = 0; i < 4; i++) {
    const v = -4 + i * 2.3, u = 6.5 + Math.sin(i * 1.05) * 1.8;
    poly(c, '#191b22', ...p(3, v), ...p(u, v - 0.3), ...p(u + 0.5, v + 1.3), ...p(3, v + 2));
  }
  line(c, '#65627b', 1.1, ...p(-1, -3), ...p(3, -3.5), ...p(5, -2)); oval(c, '#aaa087', ...p(1, -1.6), 1, 0.85);
}

/** A black dung beetle that turns head down and sets its hind feet against its ball. */
function drawDungBeetle(c: Ctx, step: number, now: number, tell: number, grown: number) {
  const r = 11 + 2.4 * Math.min(4, grown), bx = -(9 + r), rev = tell >= 0.25, d = rev ? 1 : -1, k = rev ? (tell - 0.25) / 0.75 : tell * 4;
  const b = Math.sin(now / 320) * 0.35, a = rev ? 0.65 + k * 0.14 : -0.04 - k * 0.12, p = frame(rev ? 12 : 11 + k, (rev ? -17 - k * 2 : -12 - k * 2) + b, a);
  const legs = (side: number) => {
    const near = side > 0, s = side * step * 2.5 * (1 - tell), q = near ? 0.78 : 0.49, u = bx + r * q, v = -r - r * Math.sqrt(1 - q * q);
    if (rev) {
      beetleLeg(c, p(-9, 3), [u + 5 + side * 2, v - 5 - k * 2], [u, v], near);
      beetleLeg(c, p(1, 4), [7 + side * 6, -11], [8 + side * 6 + s, -1], near);
      beetleLeg(c, p(9, 2), [27 + side * 4, -10], [29 + side * 5 - s, -1], near);
    } else {
      beetleLeg(c, p(9, 3), [24 + side * 4, -10], [24 + side * 5 + s, -1], near);
      beetleLeg(c, p(-1, 4), [7 + side * 5, -8], [7 + side * 5 - s, -1], near);
      beetleLeg(c, p(-9, 1), [u + 7, v - 3 + k * 2], [u, v], near);
    }
  };
  legs(-1); dungBall(c, bx, -r, r, -step * 0.5 + tell * 0.6);
  oval(c, '#171a22', ...p(0, 1), 16, 9.8, a); oval(c, '#292b3a', ...p(7 * d, -1), 7.8, 8.8, a);
  oval(c, '#171923', ...p(-4 * d, -1), 12.6, 10.5, a); oval(c, '#38394f', ...p(-4 * d, -2.2), 11.7, 8.7, a);
  for (const v of [-6, -3, 0, 3]) rope(c, v < 0 ? '#686583' : '#242637', 1.35, ...p(5 * d, v - 1), ...p(-5 * d, v - 4), ...p(-14 * d, v * 0.55));
  line(c, '#8b879a', 1.2, ...p(4 * d, -7), ...p(-2 * d, -9), ...p(-7 * d, -8));
  beetleSpade(c, ...p(15 * d, 0), d); legs(1);
}

function vultureWing(c: Ctx, far: boolean, k: number, b: number, now: number) {
  // in the air it beats them, slowly, like all that are heavy
  const beat = k * 0.24 * Math.sin(now / 130), a = far ? mix(0.43, -Math.PI, k) + beat : mix(0.56, 0, k) - beat, n = mix(37, 49, k) - (far ? 10 * Math.sin(k * Math.PI) : 0);
  const f = frame(mix(-6, far ? -5 : 5, k), mix(far ? -36 : -34, -39, k) + b, a);
  const p = (u: number, v: number): XY => f(u * n / 49, v * mix(1 - u * 0.013, 1, k));
  poly(c, '#252b32', ...p(-2, -4), ...p(14, -10), ...p(31, -11), ...p(47, -9), ...p(38, -5), ...p(49, -4), ...p(39, -1), ...p(49, 2), ...p(38, 3), ...p(46, 8), ...p(34, 7), ...p(39, 12), ...p(21, 11), ...p(9, 9), ...p(-2, 5));
  poly(c, far ? '#39414a' : '#485360', ...p(-3, -3), ...p(8, -9), ...p(23, -11), ...p(37, -8), ...p(31, -4), ...p(36, 0), ...p(30, 2), ...p(33, 7), ...p(17, 9), ...p(4, 6));
  poly(c, far ? '#57616a' : '#75808a', ...p(-2, -4), ...p(10, -10), ...p(24, -10), ...p(30, -7), ...p(21, -5), ...p(11, -2), ...p(3, 2));
  for (let i = 0; i < 5; i++) line(c, far ? '#81888a' : '#a5aaa4', 1.1, ...p(8 + i * 4, -4 + i * 0.7), ...p(18 + i * 5.1, 7 - i * 2.7));
}

function paleFemur(c: Ctx, x: number, y: number) {
  line(c, '#ae9d7e', 4, x - 12, y + 0.6, x + 12, y + 0.6); line(c, '#eee3c6', 3.1, x - 12, y - 0.5, x + 12, y - 0.5);
  for (const d of [-1, 1]) for (const i of [-1, 1]) {
    oval(c, '#c8b99a', x + d * 12, y + i * 1.65, 3.1, 2.3);
    oval(c, '#f2e9cf', x + d * 12 - 0.5, y + i * 1.65 - 0.6, 2.5, 1.7);
  }
}

function vultureFace(c: Ctx, x: number, y: number, k: number) {
  const p = frame(x, y, mix(-0.08, -0.78, k)), [u, v] = p(-7, 4);
  oval(c, '#d1b482', x, y, 10, 8.8, -k * 0.78); oval(c, '#eee2bf', ...p(-1, -1), 9.5, 8, -k * 0.78);
  poly(c, '#f6edd2', ...p(-7, -4), ...p(-3, -9), ...p(6, -8), ...p(11, -3), ...p(5, -2), ...p(-4, -1));
  poly(c, '#252827', ...p(-9, -3), ...p(0, -4), ...p(8, -1), ...p(3, 2), ...p(-6, 2), ...p(-9, 5));
  poly(c, '#242727', u - 3, v - 2, u + 4, v - 1, u + 5, v + 8, u + 2, v + 6, u + 1, v + 12, u - 1, v + 8, u - 4, v + 10);
  poly(c, '#4c5659', ...p(-7, -1), ...p(-14, -1), ...p(-18, 3), ...p(-17, 8), ...p(-14, 5), ...p(-8, 5));
  poly(c, '#a5aeab', ...p(-8, -2), ...p(-15, -1), ...p(-18, 3), ...p(-16, 5), ...p(-14, 2), ...p(-9, 2));
  oval(c, '#df9b46', ...p(-4.6, -1.6), 2, 1.9); oval(c, '#272728', ...p(-5, -1.3), 1.1, 1.2);
}

/** A bearded vulture that spreads its broad wings and takes a bone in both feet. */
function drawVulture(c: Ctx, step: number, now: number, tell: number, bare: boolean) {
  const p = pose(tell), b = Math.sin(now / 410) * 0.5, [x, y] = p(-16, -45 + b, -8, -31 + b), [u, v] = p(-15, -4, 0, -8);
  poly(c, '#292e36', ...p(1, -28, -8, -34), ...p(21, -20, -17, -19), ...p(36, -4, -11, -14), ...p(29, -2, 0, -11), ...p(15, -8, 11, -14), ...p(2, -18, 17, -19), ...p(0, -25, 8, -34));
  for (const i of [-1, 0, 1]) line(c, '#59636c', 2, ...p(6, -23, i * 4, -29), ...p(28 + i * 3, -6 - i * 2, i * 11, -15 - Math.abs(i) * 2));
  vultureWing(c, true, tell, b, now);
  oval(c, '#813f28', ...p(-2, -26, 0, -32), 14, 17, mix(-0.53, -0.08, tell));
  oval(c, '#b85b30', ...p(-5, -27, -1, -33), 13, 16, mix(-0.46, -0.1, tell));
  oval(c, '#d47b3e', ...p(-10, -28, -5, -32), 7.8, 12.5, -0.3);
  line(c, '#bf6533', 14, ...p(-7, -31, 0, -37), x + 3, y + 3); line(c, '#e18b4a', 6, ...p(-13, -30, -5, -35), x - 1, y + 4);
  vultureWing(c, false, tell, -b, now);
  for (const i of [-1, 1]) {
    const [f, g] = p(i < 0 ? -10 : 6 + step * 3, i < 0 && !bare ? -6 : -2, i * 7, bare ? -8 : -10);
    line(c, '#9e572f', 6.8, ...p(i * 5, -18, i * 5, -25), ...p(i * 5 + 1, -11, i * 8, -17));
    line(c, '#b69256', 3.3, ...p(i * 5 + 1, -12, i * 8, -18), f, g);
  }
  if (!bare) paleFemur(c, u, v);
  for (const i of [-1, 1]) {
    const [f, g] = p(i < 0 ? -10 : 6 + step * 3, i < 0 && !bare ? -6 : -2, i * 7, bare ? -8 : -10);
    line(c, '#c5a164', 2.5, f + 2, g, f - 3, g, f - 5, g + 1); horn(c, '#3b3530', 2, f - 4, g, f - 7, g, f - 6, g + 3);
    horn(c, '#3b3530', 1.8, f + 1, g, f + 4, g, f + 3, g + 3);
  }
  vultureFace(c, x, y, tell);
}

function lynxEar(c: Ctx, x: number, y: number, a: number, far: boolean) {
  const p = frame(x, y, a);
  poly(c, '#39332f', ...p(-4, 2), ...p(-3, -7), ...p(0, -12), ...p(3.8, -5), ...p(4, 2));
  poly(c, far ? '#8e7961' : '#b39a79', ...p(-3, 1), ...p(-2, -6), ...p(0, -9), ...p(3, 0));
  poly(c, '#292827', ...p(-1.8, -8), ...p(-1.3, -15), ...p(0, -12), ...p(1, -17), ...p(1.5, -9), ...p(0, -7));
}

function lynxLeg(c: Ctx, d: number, s: number, k: number) {
  const p = pose(k), coat = d < 0 ? '#776a56' : '#ad9675', paw = d < 0 ? '#89775d' : '#c5ae8a';
  const [x, y] = p(-14 - d * 3 + d * s, -3, -30 - d * 3, -2.6), [u, v] = p(14 + d * 4 - d * s, -3, 13 + d * 4, -2.6);
  line(c, coat, 6.4, ...p(-10, -24, -12, -10), ...p(-9 - d * 2, -14, -17, -4), x + 2, y);
  oval(c, paw, x - 1, y, 5.4, -y);
  line(c, coat, 8.1, ...p(14, -26, 16, -11), ...p(10 + d * 2, -16, 8, -6), ...p(19 + d * 3 - d * s, -10, 23 + d * 2, -5));
  line(c, coat, 4.8, ...p(19 + d * 3 - d * s, -10, 23 + d * 2, -5), u + 2, v); oval(c, paw, u - 1, v, 5.6, -v);
}

/** A high-rumped spotted lynx that flattens its ears and stretches out to spring. */
function drawLynx(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 380) * 0.45, [x, y] = p(-21, -37 + b, -27, -10 + b * 0.4), s = step * 3;
  const [u, v] = p(30, -21 + b, 29 + Math.sin(now / 90) * 3, -21);
  lynxLeg(c, -1, s, tell);
  line(c, '#9b8365', 6.6, ...p(20, -28, 21, -10), ...p(27, -26, 27, -14), u, v);
  line(c, '#39332e', 6.5, ...p(28, -24, 28 + Math.sin(now / 90) * 2, -17), u, v);
  oval(c, '#8b785f', ...p(2, -23, 1, -7.6), 21, mix(10.5, 7.6, tell), mix(-0.16, 0, tell));
  oval(c, '#d6c6a4', ...p(-1, -19, 0, -5), 15, mix(6.5, 5, tell));
  oval(c, '#b29b7a', ...p(3, -26 + b, 3, -10), 21, mix(9.5, 6.8, tell), -0.1);
  oval(c, '#ac9474', ...p(15, -27, 16, -10), 10.5, mix(12, 10, tell), 0.15);
  oval(c, '#c3ac88', ...p(-10, -25, -11, -10), 9.6, mix(11.5, 9, tell), -0.3);
  line(c, '#b29a78', 12, ...p(-10, -26, -13, -10), x + 3, y + 2); lynxLeg(c, 1, s, tell);
  for (const [a, h, r] of [[-11, -30, 1.6], [-6, -26, 1.3], [-1, -31, 1.8], [4, -25, 1.4], [9, -32, 1.5], [14, -28, 1.9], [19, -32, 1.6], [19, -23, 1.4], [11, -20, 1.3]] as const)
    oval(c, '#5b4c3c', a, mix(h, -11 + (h + 27) * 0.65, tell), r, r * 0.76, -0.4);
  lynxEar(c, x - 4, y - 4, mix(-0.13, 1.17, tell), true); lynxEar(c, x + 4, y - 4, mix(0.23 + b * 0.08, 1.38, tell), false);
  oval(c, '#bda581', x, y, 9.6, 8.4); oval(c, '#cfb993', x - 1, y - 3, 8.4, 5.4);
  poly(c, '#ede1c5', x - 8, y - 1, x - 11, y + 6, x - 6, y + 5, x - 4, y + 9, x + 1, y + 6, x + 7, y + 9, x + 6, y + 5, x + 12, y + 4, x + 7, y - 3);
  poly(c, '#635143', x + 1, y - 1, x + 10, y + 1, x + 6, y + 3, x + 8, y + 6, x + 2, y + 3);
  oval(c, '#e9dac0', x - 6, y + 3, 5.5, 3.5); oval(c, '#473a32', x - 10, y + 2, 2, 1.4);
  for (const i of [-1, 1]) { oval(c, '#4a3c30', x - 3 + i * 3.6, y - 1.6, 2.5, 2); oval(c, '#dba64c', x - 3 + i * 3.6, y - 1.5, 1.8, 1.4); oval(c, '#252521', x - 3.5 + i * 3.6, y - 1.5, 0.65, 1.3); }
}

function frogFoot(c: Ctx, x: number, y: number, dark: boolean) {
  const ink = dark ? '#464f30' : '#747b42';
  poly(c, ink, x - 4, y - 3, x + 4, y - 4, x + 11, y - 1, x + 7, y - 0.9, x + 4, y, x, y - 0.8, x - 6, y);
  for (const i of [-1, 0, 1]) line(c, dark ? '#596038' : '#9da35b', 1.2, x, y - 3, x + 2 + i * 7, y - 0.6);
}

function frogSac(c: Ctx, k: number) {
  const x = mix(-22, -30, k), y = mix(-15, -16.5, k), r = 4 + 12 * k;
  oval(c, '#92984e', x, y, r, r); oval(c, '#c3ca75', x - r * 0.05, y - r * 0.07, r * 0.94, r * 0.93);
  oval(c, '#dce39b', x - r * 0.19, y - r * 0.2, r * 0.71, r * 0.67);
  for (const i of [-1, 0, 1]) rope(c, '#a2ad5b', 0.85, x + i * r * 0.23, y - r * 0.83, x + i * r * 0.93, y, x + i * r * 0.24, y + r * 0.83);
  oval(c, '#eff0bb', x - r * 0.45, y - r * 0.31, r * 0.22, r * 0.13, -0.65);
}

/** A bullfrog that straightens its forelegs and blows up one great yellow throat sac. */
function drawBullfrog(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 440) * 0.4, [x, y] = p(-18, -21 + b, -20, -29 + b), s = step * 2.5;
  line(c, '#434e30', 7, 13, -14, 23, -8, 14 - s, -3.5); frogFoot(c, 16 - s, 0, true);
  line(c, '#535d33', 5.6, ...p(-11, -16, -13, -25), ...p(-17, -9, -18, -14), -20 - s, -3); oval(c, '#69733b', -22 - s, -1.6, 5, 1.6);
  oval(c, '#535e32', ...p(2, -15, 1, -19), 23, 13, mix(0.06, 0.29, tell));
  oval(c, '#d9d2a0', ...p(-3, -10, -5, -15), 18, 8, mix(0, 0.35, tell));
  oval(c, '#7a8342', ...p(1, -18, 0, -22), 22, 10.5, mix(0.06, 0.33, tell));
  for (const [u, v, r] of [[-3, -23, 3], [6, -21, 4], [13, -18, 2.8], [0, -16, 2.4]] as const) oval(c, '#49572d', u, v - tell * (5 - u * 0.2), r, r * 0.65, 0.3);
  for (const i of [0, 1]) rope(c, i ? '#a5a75b' : '#535f32', 2, x + 8, y - 4 + i * 4, 4, -31 - tell * 5 + i * 4, 20, -18 + i * 3);
  oval(c, '#535f32', 16, -13, 13.6, 10.5, -0.32); oval(c, '#899048', 15, -15, 12.6, 8, -0.35);
  oval(c, '#526031', 21, -17, 3, 2); oval(c, '#5b6734', 12, -13, 3.7, 2.2);
  line(c, '#626e39', 6, 8, -10, 24, -6, 14 + s, -3.4); line(c, '#a1a454', 2.2, 9, -11, 23, -7, 15 + s, -4); frogFoot(c, 17 + s, 0, false);
  line(c, '#69763d', 6, ...p(-7, -16, -8, -24), ...p(-3, -8, -6, -13), -9 + s, -3); oval(c, '#8e9851', -10 + s, -1.8, 6, 1.8);
  frogSac(c, tell);
  oval(c, '#cfc997', x, y + 3, 15, 6.8); oval(c, '#778141', x, y - 1, 15.5, 8);
  oval(c, '#99a354', x - 2, y - 3, 12.8, 5.6); oval(c, '#46532f', x + 9, y, 5.1, 5.3); oval(c, '#a59b56', x + 9, y, 3.8, 4);
  for (const i of [-1, 1]) {
    const u = x - 5 + i * 5, v = y - 8;
    oval(c, '#65713b', u, v, 5.1, 5.2); oval(c, '#dbb756', u - 0.5, v, 3.7, 3.6 - tell * 1.8);
    oval(c, '#242b21', u - 1, v, 2.7, 1.55 - tell * 0.8); line(c, '#8c994e', 1.7, u - 3, v - 3.7 + tell * 2.6, u + 2.5, v - 3.4 + tell * 2.5);
  }
  rope(c, '#3d4329', 1.8, x - 15, y + 1, x - 6, y + 6, x + 7, y + 3); oval(c, '#47532e', x - 13, y - 2, 1.2, 0.9);
}

function tanukiLegs(c: Ctx, d: number, s: number, k: number) {
  const a = Math.PI * k, q = Math.cos(a), z = Math.sin(a), y = mix(-20, -13.5, k);
  for (const i of [-1, 1]) {
    const x = i * (11 + d * 3), f = x + i * d * s * (1 - k) + i * z * (d > 0 ? 10 : 5), v = -2 - 15.5 * (1 - q);
    const ink = d < 0 ? '#282726' : '#3a332e';
    line(c, ink, 6.3, x, y + 7 * q, mix(x, f, 0.6) + i * z * 3, mix(y + 7 * q, v, 0.6), f, v + q);
    oval(c, '#262625', f - 2.1, v, 4.7, 2.1, -0.25 * z);
  }
}

function tanukiFace(c: Ctx, x: number, y: number, k: number, b: number) {
  const a = 1.04 * k, p = frame(x, y, a);
  for (const i of [-1, 1]) {
    oval(c, '#3c3731', ...p(i * 6, -8 + i * b), 4.4, 4.8, a); oval(c, '#a39177', ...p(i * 6, -8 + i * b), 2.5, 2.8, a);
  }
  oval(c, '#8d7d67', x, y, 11.5, 9.8, a); oval(c, '#d9ccb0', ...p(-1, 0.5), 10.7, 8.7, a);
  for (const i of [-1, 1]) {
    const u = -1 + i * 4.8;
    oval(c, '#393530', ...p(u, -1), 4.4, 3.8, a + i * 0.34);
    oval(c, '#191c1b', ...p(u - 0.3, -1.4), 2.1, mix(2.2, i < 0 ? 0.22 : 0.65, k), a);
    oval(c, '#eee2be', ...p(u - 0.9, -2), 0.7 * (1 - k), 0.75 * (1 - k));
  }
  oval(c, '#e8d9b9', ...p(-5, 3), 6.4, 3.8, a); oval(c, '#252523', ...p(-10, 2), 2.5, 1.9, a);
  const [u, v] = p(-5, 5);
  line(c, '#514036', 1.2, ...p(-9, 4), u, v, ...p(-2, 4));
  if (k > 0) {
    line(c, '#a45e59', 3.9, u, v, u - 5 * k, v + 4 * k, u - 8 * k, v + 7 * k);
    line(c, '#da8c84', 2.8, u, v, u - 5 * k, v + 4 * k, u - 8 * k, v + 7 * k);
  }
}

/** A masked raccoon dog that rolls onto its back and plays dead with its tongue out. */
function drawRaccoonDog(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 410) * 0.5, q = Math.cos(Math.PI * tell), s = step * 2.5;
  const y = mix(-20, -13.5, tell), [x, v] = p(-22, -27 + b, -24, -9.5), [u, w] = p(30, -13 + b, 33, -4);
  tanukiLegs(c, -1, s, tell);
  line(c, '#51483d', 9, 16, y, ...p(25, -20, 24, -6), u, w); line(c, '#37332e', 7, ...p(28, -16, 29, -4), u, w);
  oval(c, '#51483e', 1, y, 21.8, 13.5); oval(c, '#80715e', 0, y - q * 1.5, 21, 12.5);
  oval(c, '#a08e75', -2, y - q * 2, 18.5, 10.6);
  poly(c, '#62584b', -19, y - 3 * q, -15, y - 10 * q, -10, y - 9 * q, -7, y - 14 * q, 0, y - 12 * q, 5, y - 14 * q, 10, y - 10 * q, 15, y - 11 * q, 21, y - 4 * q, 13, y - 5 * q, 5, y - 7 * q, -8, y - 6 * q);
  oval(c, '#c4b498', -1, y + 5 * q, 16.5, 7.5 + tell * 0.7); oval(c, '#e0d1b2', -3, y + 5.5 * q, 13, 5 + tell * 1.8);
  for (const i of [-1, 1]) poly(c, '#8d7c65', i * 15, y - 6, i * 22, y - 5, i * 20, y - 1, i * 24, y + 2, i * 17, y + 6, i * 18, y + 9, i * 12, y + 5);
  tanukiFace(c, x, v, tell, b); tanukiLegs(c, 1, s, tell);
}

function magpieTail(c: Ctx, k: number, b: number) {
  const p = pose(k), [x, y] = p(4, -21, 11, -18), [u, v] = p(41, -27 + b, 23 + b, -70);
  const f = frame(x, y, Math.atan2(v - y, u - x)), n = Math.hypot(u - x, v - y);
  poly(c, '#1c2428', ...f(-3, -5), ...f(n - 9, -4.7), ...f(n, -1), ...f(n - 2, 1.5), ...f(n - 11, 4.4), ...f(-3, 5));
  poly(c, '#365b54', ...f(1, -4), ...f(n - 10, -3.8), ...f(n - 2, -1), ...f(n - 15, 0), ...f(4, 1));
  poly(c, '#4d465f', ...f(4, 1), ...f(n - 3, 0), ...f(n - 12, 3), ...f(3, 4));
  line(c, '#66867a', 0.9, ...f(7, -2.8), ...f(n - 10, -2.2));
}

function magpieWing(c: Ctx, far: boolean, k: number) {
  const p = frame(mix(-8, 1, k), mix(far ? -32 : -29, far ? -32 : -30, k), mix(0.33, far ? -0.96 : -0.47, k));
  poly(c, '#1e252a', ...p(-2, -4), ...p(9, -8), ...p(18, -6), ...p(30, 1), ...p(25, 3), ...p(28, 5), ...p(11, 7), ...p(0, 4));
  poly(c, far ? '#293d3c' : '#345850', ...p(8, -5), ...p(17, -5), ...p(27, 1), ...p(12, 1));
  poly(c, '#48435f', ...p(8, 2), ...p(24, 2), ...p(19, 5), ...p(8, 6));
  poly(c, far ? '#c3cac3' : '#faf9ee', ...p(-3, -3), ...p(3, -7), ...p(11, -7), ...p(14, -2), ...p(9, 4), ...p(1, 5), ...p(-3, 2));
}

/** A black and white magpie that raises its long tail and draws back its beak to jab. */
function drawMagpie(c: Ctx, step: number, now: number, tell: number) {
  const p = pose(tell), b = Math.sin(now / 360) * 0.55, [x, y] = p(-17, -41 + b, -4, -33 + b), a = mix(-0.27, 0, tell), h = frame(x, y, a);
  magpieTail(c, tell, b); magpieWing(c, true, tell);
  for (const i of [-1, 1]) {
    const f = mix(i * 5, 3 + i * 8, tell) + i * step * 3;
    line(c, '#272a29', 2.6, ...p(i * 4, -19, 5 + i * 4, -15), ...p(i * 5 + 3, -10, 11 + i * 5, -8), f, -2);
    line(c, '#222625', 1.9, f + 3, -1, f, -2, f - 6, -1); line(c, '#222625', 1.3, f, -2, f - 3, -0.4);
  }
  oval(c, '#1e2528', ...p(-3, -25, 5, -20), 16.7, 11.6, mix(0.48, 0.1, tell));
  oval(c, '#f0f1e7', ...p(0, -21, 5, -17), 11.5, 7.7, mix(0.4, 0.04, tell));
  oval(c, '#fffef4', ...p(-2, -23, 3, -19), 9, 6, mix(0.4, 0.02, tell));
  line(c, '#1c2226', 13.5, ...p(-9, -28, -1, -23), x + 2, y + 2);
  magpieWing(c, false, tell);
  oval(c, '#1a2024', x, y, 9.1, 8.7, a); oval(c, '#303a3d', ...h(0, -3.3), 7.3, 4.8, a);
  poly(c, '#171c20', ...h(-5, -2), ...h(-10, -2.7), ...h(-20, 0), ...h(-11, 2.5), ...h(-6, 3.3));
  poly(c, '#505958', ...h(-7, -2), ...h(-11, -2.3), ...h(-20, 0), ...h(-8, -0.2));
  oval(c, '#a6aea4', ...h(-4.5, -1.7 - tell), 2, 1.85); oval(c, '#191c1a', ...h(-4.9, -1.7 - tell), 1.45, 1.4);
  oval(c, '#f5f4dc', ...h(-5.4, -2.3 - tell), 0.55, 0.55);
}

function assEar(c: Ctx, x: number, y: number, a: number, far: boolean) {
  const p = frame(x, y, a);
  poly(c, '#41382f', ...p(-2, 1), ...p(-3.2, -9), ...p(-2.2, -15), ...p(0, -18), ...p(2.5, -15), ...p(3.3, -8), ...p(2, 1));
  poly(c, far ? '#957452' : '#c19b6b', ...p(-2, 0), ...p(-2.7, -8), ...p(-1.7, -13), ...p(2, -12), ...p(2.6, -7), ...p(2, 1));
  poly(c, '#d8b48c', ...p(-0.9, 0), ...p(-1.7, -10), ...p(0, -13), ...p(1.3, -8), ...p(1, 0));
}

function assLeg(c: Ctx, hind: boolean, side: number, rev: boolean, s: number, tuck: number, kick: number) {
  const d = rev ? -1 : 1, i = hind ? 1 : -1, x = d * i * (12 + side * 2), y = hind ? -25 - 8 * kick : -24;
  const coat = side < 0 ? '#886b50' : '#ba9365', f = d * i * (14 + side * 4) + s * i * side;
  let knee: XY = [x + d * (hind ? -5 : 2), -16], hock: XY = [f + d * (hind ? 4 : 1), -9], hoof: XY = [f, -3];
  if (rev && hind) {
    const p = pose(kick), z = side * 2;
    knee = p(x + 6 + tuck * 3, -16 - tuck * 3 + z, -25, -31 + z);
    hock = p(mix(f - 4, -19 + z, tuck), -9 - tuck * 2 + z, -38, -29 + z);
    hoof = p(mix(f, -13 + z, tuck), -3 - tuck * 10 + z * tuck, -48, -27 + z);
  } else if (rev) {
    knee = [13 + side * 3, -16]; hock = [f + 2, -9]; hoof = [f + 4, -3];
  }
  line(c, coat, hind ? 7.2 : 5.3, x, y, ...knee); line(c, coat, 3.7, ...knee, ...hock, ...hoof);
  const [u, v] = hoof, a = rev && hind ? mix(-tuck * 0.75, Math.PI / 2, kick) : 0, p = frame(u, v, a);
  poly(c, '#3d3731', ...p(-1.9, -1.4), ...p(1.9, -1.4), ...p(2.3, 3), ...p(-3.1, 3), ...p(-3, 1));
}

/** A sandy wild ass that turns its rump and lashes out with both hind hooves. */
function drawWildAss(c: Ctx, step: number, now: number, tell: number) {
  const kick = Math.max(0, Math.min(1, (tell - 0.6) / 0.4));
  const rev = tell >= 0.25, d = rev ? -1 : 1, tuck = Math.max(0, Math.min(1, (tell - 0.25) / 0.35)), b = Math.sin(now / 420) * 0.45;
  const s = step * 3 * (rev ? 1 - tuck : 1), x = rev ? 27 : -25 + tell * 5, y = (rev ? -32 + tuck * 2 : -38 + tell * 8) + b;
  const p = (u: number, v: number): XY => [u * d, v - kick * Math.max(0, (u + 10) / 30) * 8];
  const leg = (hind: boolean, side: number) => assLeg(c, hind, side, rev, s, tuck, kick);
  leg(false, -1); leg(true, -1);
  const [u, v] = rev ? [-30 - tuck * 3, -25 - tuck * 15 - kick * 5 + b] : [28 + b, -11 + b];
  rope(c, '#6f5039', 2.3, ...p(19, -30), 29 * d, rev ? -34 - 10 * tuck : -24, u, v);
  oval(c, '#41372e', u, v + (rev ? -1 : 2), 2.9, 5.6, rev ? -0.8 : 0.24);
  poly(c, '#a77e55', ...p(-18, -23), ...p(-14, -33), ...p(-5, -35), ...p(13, -35), ...p(21, -31), ...p(23, -25), ...p(17, -18), ...p(-8, -17));
  poly(c, '#c9a372', ...p(-17, -25), ...p(-13, -33), ...p(0, -35), ...p(14, -34), ...p(21, -30), ...p(17, -23), ...p(3, -21), ...p(-12, -21));
  poly(c, '#eee3c9', ...p(-15, -24), ...p(0, -22), ...p(17, -25), ...p(15, -19), ...p(5, -16), ...p(-8, -17));
  line(c, '#504034', 2.6, ...p(-14, -33), ...p(-3, -35), ...p(13, -35), ...p(20, -31));
  poly(c, '#544133', ...p(-8, -31), ...p(-9, -38), ...p(-12, -36), ...p(-13, -41), x + d * 7, y - 8, x + d * 5, y - 2, ...p(-13, -29));
  poly(c, '#bc9465', ...p(-16, -21), x - d * 3, y + 3, x + d * 2, y - 5, ...p(-10, -33), ...p(-6, -25));
  line(c, '#d7b581', 4.5, ...p(-15, -26), x - d * 1.5, y + 1); leg(false, 1); leg(true, 1);
  assEar(c, x - 3, y - 4, rev ? 1.18 : -0.12 + b * 0.08, true); assEar(c, x + 3, y - 4, rev ? 1.55 : 0.36 + b * 0.07, false);
  oval(c, '#c5a072', x, y, 7.6, 7.2, -0.2); poly(c, '#ccaa7d', x - 6, y - 4, x - 13, y + 4, x - 9, y + 9, x + 3, y + 5, x + 5, y - 4);
  oval(c, '#eee4cd', x - 9, y + 6, 6.2, 4.1, -0.2); oval(c, '#625143', x - 12.5, y + 5, 1.5, 1);
  oval(c, '#4c3b30', x - 3.3, y - 1.6, 2.1, 1.9); oval(c, '#f0e2be', x - 3.9, y - 2.3, 0.7, 0.7);
}

/** Draws one of these; false for those drawn by the caller. */
export function drawSecondFloorLook(c: Ctx, look: MonsterSprite, step: number, now: number, { tell, bare, grown = 0 }: Bearing): boolean {
  switch (look) {
    case 'antelope': drawAntelope(c, step, now, tell); return true;
    case 'dungBeetle': drawDungBeetle(c, step, now, tell, grown); return true;
    case 'vulture': drawVulture(c, step, now, tell, bare); return true;
    case 'lynx': drawLynx(c, step, now, tell); return true;
    case 'bullfrog': drawBullfrog(c, step, now, tell); return true;
    case 'raccoonDog': drawRaccoonDog(c, step, now, tell); return true;
    case 'magpie': drawMagpie(c, step, now, tell); return true;
    case 'wildAss': drawWildAss(c, step, now, tell); return true;
    default: return false;
  }
}

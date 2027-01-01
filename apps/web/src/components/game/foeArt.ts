import type { MonsterSprite } from '@aincrad/shared';
import { cattleHead, drawQuadruped, drawWasp, horn, line, oval, poly } from './fieldScene.ts';
import { drawTellingLook } from './tellingFoeArt.ts';
import { drawSecondFloorLook } from './secondFloorFoeArt.ts';
import type { Bearing } from './foeMotion.ts';

type Ctx = CanvasRenderingContext2D;
type Coat = { coat: string; dark: string; lit: string };
const tau = 2 * Math.PI;

/**
 * Foes of the first two floors as they look, not as their kind looks (A78): who walks upright has a build, a head and gear of its own,
 * and some beasts and insects a coat of their own. Like every foe they face left, stand at the origin and are ours.
 */

/* ---------------------------------------------------------------- what the upright ones are made of */

/** Two legs, the far one in shade; `foot` is a hoof, a boot or a bare foot by its colour and width. */
function legs(c: Ctx, near: string, far: string, foot: string, step: number, hip = -22, width = 7) {
  for (const side of [1, -1]) {
    const x = 3 + side * 6, to = x + side * step * 5 + side * 1.5, color = side > 0 ? far : near;
    line(c, color, width, x, hip, x + 2.5, hip * 0.52, to, -4);
    line(c, foot, width * 0.8, to + 0.5, -2.5, to - 3, -2);
  }
}
/** An arm from the shoulder over the elbow to the hand. */
export const arm = (c: Ctx, color: string, width: number, ...xy: [number, number, number, number, number, number]) => { line(c, color, width, ...xy); oval(c, color, xy[4], xy[5], width * 0.62, width * 0.62); };
export function rope(c: Ctx, color: string, width: number, x: number, y: number, bx: number, by: number, tx: number, ty: number) {
  c.beginPath(); c.lineWidth = width; c.lineCap = 'round'; c.strokeStyle = color; c.moveTo(x, y); c.quadraticCurveTo(bx, by, tx, ty); c.stroke();
}
function ring(c: Ctx, color: string, width: number, x: number, y: number, w: number, h: number, tilt = 0) {
  c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.ellipse(x, y, w, h, tilt, 0, tau); c.stroke();
}

/* ---------------------------------------------------------------- the bull folk of the second floor */

/** A chest as broad as a door on two hoofed legs, with the head of a bull. */
function bullBody(c: Ctx, { coat, dark, lit }: Coat, step: number, cloth: string) {
  rope(c, dark, 2.4, 11, -28, 24, -26, 21 + step * 2, -11); oval(c, '#241713', 21 + step * 2, -9, 2.6, 4.6, 0.2);
  legs(c, coat, dark, '#1d1412', step, -24, 9);
  poly(c, dark, -14, -53, 13, -53, 19, -43, 11, -23, -9, -23, -18, -42);
  poly(c, coat, -14, -53, 6, -53, 12, -42, 5, -23, -9, -23, -18, -42);
  poly(c, lit, -14, -50, 0, -50, -1, -41, -9, -39, -15, -42);
  poly(c, cloth, -10, -27, 12, -27, 14, -13, 6, -17, 1, -11, -5, -16, -11, -14);
  line(c, '#3b2a1f', 2.6, -10, -27, 12, -27);
  // the mane over the shoulders
  poly(c, dark, -9, -58, 6, -62, 17, -52, 14, -43, 7, -48, 1, -43, -6, -48);
}
function bullHead(c: Ctx, { coat, dark }: Coat, muzzle: string, size = 0.92) {
  c.save(); c.translate(8, -30); c.scale(size, size);
  horn(c, '#8f8468', 4, -20, -37, -13, -47, -22, -54);
  cattleHead(c, coat, dark, muzzle);
  horn(c, '#e9dfc2', 5, -15, -37, -5, -48, -14, -58);
  c.restore();
}
const STRIKER: Coat = { coat: '#6f4634', dark: '#472d26', lit: '#97674a' };
const HURLER: Coat = { coat: '#8d6a48', dark: '#5d4531', lit: '#b8935f' };
const GUARD: Coat = { coat: '#4c4146', dark: '#30292f', lit: '#6d6065' };

/** Both hands on a hammer as long as itself. */
function drawStriker(c: Ctx, step: number) {
  arm(c, STRIKER.dark, 7, 12, -47, 6, -38, -9, -36);
  bullBody(c, STRIKER, step, '#7d3f34');
  line(c, '#5b4634', 4.4, 6, -22, -33, -62);
  poly(c, '#5d6470', -48, -62, -34, -76, -24, -66, -38, -52); poly(c, '#8c95a2', -48, -62, -34, -76, -31, -73, -45, -59);
  arm(c, STRIKER.coat, 8, -10, -46, -5, -31, -19, -44);
  bullHead(c, STRIKER, '#b48a6c');
}
/** Lean for its kind; one ring turns over its head, the next hangs ready at the hip. */
function drawHurler(c: Ctx, step: number, now: number, tell: number, bare: boolean) {
  c.save(); c.scale(0.94, 0.96);
  bullBody(c, HURLER, step, '#3f5872');
  ring(c, '#8f7a45', 3, 13, -20, 6.5, 8, 0.2);
  line(c, '#30445a', 3, -13, -48, 12, -28);
  bullHead(c, HURLER, '#cda67c', 0.86);
  // wound up, the arm goes back and the ring stands on its edge; then the hand is empty
  const u = 9 + 12 * tell, v = -74 + 6 * tell, tilt = Math.sin(now / 170) * 0.35 * (1 - tell) + 0.55 * tell;
  arm(c, HURLER.coat, 6.6, 10, -49, 19 + 4 * tell, -61, u, v);
  if (!bare) for (const [tone, width, y] of [['#7b6632', 4.6, 0], ['#d9bd6e', 2.2, -1]] as const) ring(c, tone, width, u - 9 + 11 * tell, v - 9 + y, 17, 6.5 + 8 * tell, tilt);
  c.restore();
}
/** Behind a plate of iron nobody has oiled in years. */
function drawIronGuard(c: Ctx, step: number) {
  line(c, '#59606b', 5, 17, -40, 26, -58, 24, -66); poly(c, '#a9b1ba', 21, -58, 28, -58, 27, -80, 23, -84);
  bullBody(c, GUARD, step, '#514a45');
  poly(c, '#5a626c', -13, -52, 9, -52, 14, -40, 7, -27, -9, -27, -17, -41); poly(c, '#7d8791', -13, -52, 0, -52, -2, -40, -9, -29, -17, -41);
  for (const [x, y] of [[2, -47], [6, -39], [2, -31]] as const) oval(c, '#a4694a', x, y, 1.5, 1.5);
  bullHead(c, GUARD, '#85747a');
  poly(c, '#69727c', -14, -66, -2, -66, -7, -57, -17, -56);
  arm(c, '#5a626c', 8, 12, -48, 21, -42, 18, -36);
  // the plate: rusted along the lower edge, dented where somebody has tried
  c.save(); c.translate(-2, 6);
  poly(c, '#444b55', -36, -54, -14, -58, -11, -14, -22, -5, -35, -12); poly(c, '#6f7883', -36, -54, -17, -57, -15, -16, -23, -8, -35, -12);
  poly(c, '#8f5b40', -35, -20, -15, -23, -15, -16, -23, -8, -35, -12); line(c, '#9aa3ad', 2, -34, -51, -19, -54);
  ring(c, '#4d555f', 2, -26, -36, 5, 6); oval(c, '#8b949e', -27, -37, 2.4, 3);
  c.restore();
}
/** Neither man nor bull: it wears what it drives, and drives what it wears. */
function drawDrover(c: Ctx, step: number, now: number) {
  const hide: Coat = { coat: '#8a7257', dark: '#5a4938', lit: '#b39a74' };
  legs(c, hide.coat, hide.dark, '#2a211b', step, -21, 7);
  poly(c, '#5b3a30', -9, -47, 9, -48, 18, -14, 9, -18, 4, -11, -3, -17, -11, -13); poly(c, '#7c4e3b', -9, -47, 3, -48, 5, -17, -3, -17, -11, -13);
  line(c, '#d2b478', 2.4, -10, -29, 12, -30);
  oval(c, hide.coat, -7, -52, 9.5, 9); poly(c, hide.lit, -15, -54, -22, -47, -17, -43, -9, -46); oval(c, '#2a211b', -20.5, -47.5, 1.6, 1.3);
  oval(c, '#ffd58a', -12, -54, 1.9, 1.6);
  horn(c, '#8f8468', 4.4, -4, -57, 6, -68, -9, -73); horn(c, '#efe4c6', 5, -9, -58, -3, -73, -21, -73);
  poly(c, '#5b3a30', 0, -61, 9, -55, 9, -43, 0, -44);
  // the goad with its thong
  line(c, '#6a5138', 3.4, -21, -4, -27, -70); const sway = Math.sin(now / 300) * 3;
  rope(c, '#d2b478', 1.6, -27, -69, -41, -64 + sway, -37 + sway, -43);
  arm(c, hide.coat, 6, 1, -43, -10, -33, -24, -37);
}

/* ---------------------------------------------------------------- the arena */

const SKIN = { coat: '#a8765a', dark: '#7a5243', lit: '#c99a77' };
function fighter(c: Ctx, step: number, kilt: string, trim: string) {
  legs(c, SKIN.coat, SKIN.dark, '#4b3529', step, -21, 6.6);
  for (const side of [1, -1]) line(c, trim, 2, 3 + side * 8 + side * step * 3 - 2.6, -10, 3 + side * 8 + side * step * 3 + 3, -10);
  poly(c, SKIN.dark, -11, -48, 11, -48, 13, -38, 9, -24, -7, -24, -13, -38);
  poly(c, SKIN.coat, -11, -48, 5, -48, 8, -38, 4, -24, -7, -24, -13, -38); poly(c, SKIN.lit, -11, -46, -1, -46, -3, -38, -11, -37);
  poly(c, kilt, -9, -28, 10, -28, 13, -14, 7, -16, 2, -13, -4, -16, -10, -13); line(c, trim, 3, -9, -28, 10, -28);
}
/** The mask of a bull over a human face: two horns, two holes, and leather straps at the back. */
function bullMask(c: Ctx, color: string, lit: string, hornColor: string, stump = false) {
  oval(c, SKIN.dark, 1, -55, 8.5, 9);
  line(c, '#3a2a22', 2, -4, -57, 9, -57); 
  horn(c, '#80765c', 4, -4, -62, 5, -70, -3, -78);
  poly(c, color, 0, -65, -13, -64, -17, -55, -19, -47, -12, -44, -3, -48, 1, -55); poly(c, lit, -4, -64, -13, -64, -17, -55, -19, -47, -15, -46, -10, -56);
  oval(c, '#1b1413', -11, -57, 2.4, 1.9); oval(c, '#ffe08a', -11.4, -57, 1.1, 0.9); oval(c, '#2b1d1a', -17, -48, 1.3, 1.2);
  if (stump) { horn(c, hornColor, 5, -10, -63, -13, -67, -18, -69); poly(c, '#c9b892', -17, -71, -20, -69, -17, -67); }
  else horn(c, hornColor, 5, -10, -63, -8, -75, -21, -79);
}
/** It turns a net over its head, and carries three points for whoever is caught in it. */
function drawNetFighter(c: Ctx, step: number, now: number) {
  line(c, '#6b563d', 3, 19, -4, 15, -66); for (const x of [-4.5, 0, 4.5]) line(c, '#b9c2c8', 2, 15 + x, -66, 15 + x * 1.1, -78); line(c, '#b9c2c8', 2, 10.5, -66, 19.5, -66);
  fighter(c, step, '#41606a', '#c1a25c');
  arm(c, SKIN.dark, 5.6, 9, -45, 17, -39, 17, -32);
  arm(c, SKIN.coat, 6, -9, -44, -22, -48, -21, -64); poly(c, '#c1a25c', -16, -49, -7, -50, -5, -41, -13, -39);
  // a plain bronze face without a mouth
  oval(c, '#7c5c33', -1, -56, 9, 10); oval(c, '#c69a52', -4, -56, 7.6, 9.4); oval(c, '#e6c47c', -6, -60, 3.4, 3.4); line(c, '#2a2019', 1.8, -11, -57, -5, -57.5); poly(c, '#7c5c33', 0, -66, 7, -70, 10, -56, 5, -48);
  const swing = Math.sin(now / 210);
  c.save(); c.translate(-21, -67); c.rotate(swing * 0.22);
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-23, -8, -27, 12); c.quadraticCurveTo(-13, 18, 2, 13); c.closePath(); c.fillStyle = '#d9cfae3d'; c.fill();
  for (const [x, y] of [[-27, 12], [-20, 15.5], [-12, 16.5], [-5, 15.5], [2, 13]] as const) { rope(c, '#d9cfae', 1.1, 0, 0, (x - 6) * 0.55, y * 0.3, x, y); oval(c, '#77705d', x, y + 1.2, 1.7, 1.7); }
  for (const k of [0.42, 0.72]) rope(c, '#d9cfae', 1, -27 * k - 1, 10 * k, -13 * k, 19 * k, 2 * k, 13 * k);
  c.restore();
}
/** Horns that are not its own, over a blade held up for rows that are empty. */
function drawGladiator(c: Ctx, step: number, tell: number) {
  // both hands on it, and it stays up there longer than anybody thinks
  arm(c, SKIN.dark, 5.8, 9, -45, 17 - 2 * tell, -36 - 20 * tell, 9 - 10 * tell, -32 - 46 * tell);
  fighter(c, step, '#6d3b33', '#a9834a');
  poly(c, '#7b573a', -13, -51, 1, -52, 2, -43, -9, -40); line(c, '#a9834a', 1.8, -12, -46, 1, -47);
  bullMask(c, '#6c4a37', '#8f6748', '#e4d8b8');
  c.save(); c.translate(-25 + 22 * tell, -48 - 33 * tell); c.rotate(1.35 * tell); c.translate(25, 48);
  line(c, '#4b3a2c', 4, -24, -46, -28, -57); poly(c, '#7f8894', -33, -56, -23, -59, -27, -85, -40, -82); poly(c, '#b7bec6', -33, -56, -30, -57, -35, -83, -40, -82);
  c.restore();
  arm(c, SKIN.coat, 6.4, -9, -45, -17 - 2 * tell, -36 - 24 * tell, -25 + 22 * tell, -48 - 33 * tell);
}
/** Whoever has won thirty-nine times: the mask worn bright, one horn left of two, and a tally cut into the shield. */
function drawChampion(c: Ctx, step: number, now: number) {
  const wave = Math.sin(now / 420) * 2;
  c.save(); c.scale(1.1, 1.12);
  poly(c, '#6b2a31', 2, -50, 13, -48, 27 + wave, -16, 21, -19, 18 + wave, -10, 11, -17, 5, -12);
  fighter(c, step, '#3d3540', '#d6b45f');
  poly(c, '#8b3640', -11, -51, 11, -51, 12, -43, 0, -46, -10, -42);
  bullMask(c, '#a37c35', '#dcb963', '#f2e8cd', true);
  // the round shield on the far side, with its strokes in fives
  arm(c, SKIN.dark, 5.4, 10, -43, 18, -36, 14, -31); oval(c, '#5c4431', 15, -31, 10, 13); ring(c, '#d6b45f', 2, 15, -31, 10, 13);
  for (const [i, y] of [-38, -32, -26].entries()) { for (let j = 0; j < 4; j++) line(c, '#e8d9ae', 1, 10.5 + j * 2.3, y - 2, 10.5 + j * 2.3, y + 2); if (i < 2) line(c, '#e8d9ae', 1, 9.5, y + 2, 18.5, y - 2); }
  line(c, '#4b3a2c', 3.8, -21, -34, -24, -41); line(c, '#d6b45f', 3, -29, -40, -19, -43); poly(c, '#8d97a4', -27, -42, -21, -44, -29, -83, -34, -76); poly(c, '#d3dae0', -27, -42, -25, -43, -32, -79, -34, -76);
  arm(c, SKIN.coat, 6, -9, -44, -13, -32, -21, -35);
  c.restore();
}

/* ---------------------------------------------------------------- thieves, and the kobolds that are no guards */

/** Seen from behind though it comes nearer: a hood without a face, soles the wrong way round and one long arm. */
function drawBackStepper(c: Ctx, step: number) {
  for (const side of [1, -1]) { const x = 3 + side * 5 - side * step * 5; line(c, side > 0 ? '#2b2d38' : '#383b48', 5.6, 3 + side * 4, -16, x, -4); line(c, '#8a6a48', 4.4, x, -2.4, x + 5, -2); }
  poly(c, '#33394a', -11, -44, 11, -44, 17, -9, 9, -12, 4, -7, -3, -11, -10, -6, -14, -11); poly(c, '#454d63', -11, -44, 3, -44, 4, -7, -3, -11, -10, -6, -14, -11);
  line(c, '#262b38', 1.6, 3, -40, 4, -12);
  // the hood from the back, pointed and stitched down the middle
  poly(c, '#3c4358', -11, -44, -11, -57, -2, -67, 9, -64, 13, -52, 11, -43, 0, -40); poly(c, '#566079', -11, -45, -11, -57, -2, -67, 1, -64, -4, -54, -4, -43); line(c, '#262b38', 1.6, 1, -63, 2, -43);
  arm(c, '#454d63', 5.4, -10, -39, -22, -34, -32, -41); for (const y of [-45, -41.5, -38]) line(c, '#c7a98b', 1.7, -33, -41, -39, y);
  oval(c, '#9c7a45', 12, -21, 5, 6); poly(c, '#7c5f35', 9, -28, 15, -28, 13, -25, 11, -25); oval(c, '#e6c469', 11, -21, 1.8, 1.8);
}
/** Green, bent under a sack of other people's things; one of them has their names around its neck. */
function drawLooter(c: Ctx, step: number, now: number, names: boolean) {
  const skin = names ? { coat: '#66804c', dark: '#42563a', lit: '#8ba267' } : { coat: '#7c9a55', dark: '#516b3f', lit: '#a5be74' };
  oval(c, '#6a5338', 15, -36, 14, 15, 0.35); oval(c, '#8a6e4a', 12, -39, 10, 11, 0.35); poly(c, '#6a5338', 3, -46, 9, -53, 13, -48); line(c, '#c7b07a', 1.8, 5, -46, 11, -48);
  line(c, '#b9c1c8', 2.4, 25, -44, 31, -54); oval(c, '#d3aa4d', 22, -47, 3.4, 3.4);
  legs(c, skin.coat, skin.dark, skin.dark, step, -15, 5.4);
  poly(c, names ? '#3f3a4a' : '#6e4a34', -10, -36, 5, -39, 9, -13, 2, -16, -4, -12, -10, -15); line(c, '#c7b07a', 2, -9, -23, 7, -24);
  oval(c, skin.coat, -11, -42, 10, 9); poly(c, skin.dark, -5, -45, 14, -54, 4, -39); poly(c, skin.lit, -4, -44, 10, -51, 2, -40); poly(c, skin.coat, -14, -49, -21, -57, -9, -51);
  poly(c, skin.lit, -19, -43, -28, -38, -17, -37); oval(c, '#ffd84f', -15, -44, 2.4, 1.7); oval(c, '#28301e', -15.6, -44, 0.9, 1.3); line(c, '#28301e', 1.3, -20, -36.5, -10, -35.5); poly(c, '#f2edd4', -17, -36.5, -15.6, -33.5, -14.4, -36.2);
  poly(c, '#cfd6da', -28, -27, -39, -33, -41, -30, -28, -24); line(c, '#4b3a2c', 3, -28, -25.5, -24, -23.5); arm(c, skin.coat, 4.8, -5, -33, -14, -25, -23, -24);
  if (!names) return;
  rope(c, '#2c2430', 1.4, -13, -34, -6, -22, 5, -36);
  for (let i = 0; i < 5; i++) { const x = -11 + i * 3.7, y = -30.5 + [0, 2.6, 3.4, 2, -1.5][i]! + Math.sin(now / 260 + i) * 0.6; poly(c, i % 2 ? '#e2cf98' : '#c9d1d6', x - 1.7, y, x + 1.7, y, x + 1.5, y + 6, x - 1.5, y + 6); }
}
/** The small dog-eared folk of the first floor; the caller gives it something for its hands. */
function kobold(c: Ctx, step: number, { coat, dark, lit }: Coat, vest: string, hood?: string) {
  legs(c, coat, dark, dark, step, -18, 5.6);
  poly(c, vest, -12, -38, 9, -37, 12, -13, 3, -16, -3, -12, -9, -15); poly(c, dark, 3, -37, 9, -37, 12, -13, 5, -15);
  oval(c, coat, -5, -44, 10.5, 10); poly(c, lit, -12, -46, -25, -41, -23, -37, -9, -36); oval(c, '#2a1d1b', -24, -41, 1.8, 1.5); oval(c, '#ffd07f', -11, -47, 2, 1.6);
  if (hood) { poly(c, hood, -10, -53, -2, -60, 9, -54, 11, -40, 4, -35, 0, -47); poly(c, coat, -4, -55, -3, -66, 3, -56); poly(c, coat, 4, -56, 11, -65, 9, -52); }
  else { poly(c, dark, 0, -50, 12, -63, 7, -45); poly(c, coat, -9, -51, -12, -64, 0, -53); }
}
function drawSlinger(c: Ctx, step: number, now: number, bare: boolean) {
  kobold(c, step, { coat: '#a8674a', dark: '#6d4034', lit: '#c98d66' }, '#7a7f55');
  // the bag of stones, and the sling at its turn
  oval(c, '#5e4a34', 10, -20, 6.5, 6); for (const [x, y] of [[7, -24], [11, -25], [14, -23]] as const) oval(c, '#9aa0a2', x, y, 2.4, 2);
  arm(c, '#a8674a', 5, 4, -35, 13, -45, 9, -58);
  // the stone has left it
  if (bare) { rope(c, '#d8c79c', 1.6, 9, -59, 2, -55, 1, -41); return; }
  const turn = now / 150, x = 9 + Math.cos(turn) * 23, y = -68 + Math.sin(turn) * 6;
  ring(c, '#e9dfc230', 2.4, 9, -68, 23, 6); line(c, '#d8c79c', 1.6, 9, -59, x, y); oval(c, '#7a6a52', x, y, 4.4, 3.2); oval(c, '#a9afb0', x, y - 1.4, 2.8, 2.4);
}
function drawTrapper(c: Ctx, step: number, now: number, old: boolean) {
  const coat: Coat = old ? { coat: '#7e8676', dark: '#4e564b', lit: '#a9ae9b' } : { coat: '#6f8a5f', dark: '#465a43', lit: '#93aa7a' };
  // a coil over the far shoulder and the noose held out on the ground side
  for (const k of [0, 1, 2]) ring(c, k % 2 ? '#a08a5c' : '#c2ab77', 2.2, 11, -31 + k * 2, 7, 9.5, 0.3);
  kobold(c, step, coat, '#54513c', old ? '#474a3c' : '#5d7046');
  if (!old) for (const [x, tx] of [[-1, -5], [3, 3], [7, 11]] as const) line(c, '#93a55e', 1.8, x, -57, tx, -68);
  else { poly(c, '#d6d6c6', -21, -37, -9, -36, -11, -29, -15, -23, -17, -29); line(c, '#d6d6c6', 1.8, -14, -50.5, -8, -51.5); }
  arm(c, coat.coat, 5, -5, -34, -15, -28, -24, -31);
  const sway = Math.sin(now / 280) * 2;
  rope(c, '#c2ab77', 2.2, -24, -31, -33, -30, -34 + sway * 0.5, -20); ring(c, '#c2ab77', 2.2, -35 + sway * 0.5, -11, 6.5, 8.5, 0.15);
  if (old) for (const [x, y] of [[-27, -30], [-32, -27], [-34, -21]] as const) { oval(c, '#b98f3a', x, y + 2.6, 2.4, 2.6); oval(c, '#f0d078', x - 0.7, y + 2, 1, 1); }
}

/* ---------------------------------------------------------------- beasts and insects with a coat of their own */

/** A low round shell, red with dark spots, whose head goes under its rim. */
function drawSpotted(c: Ctx, step: number, tell: number) {
  const back = 13 * tell, fold = 1 - 0.75 * tell;
  for (const [i, x] of [-13, 0, 13].entries()) for (const side of [-1, 1]) { const swing = side * (i % 2 ? -1 : 1) * step * 3; line(c, '#2b1f22', 3.4, x, -10, x + side * 5 + swing, -6, x + side * 7 + swing, -1); }
  // its head goes in under the shell before it runs, and there is nothing but shell to hit
  oval(c, '#2b1f22', -21 + back, -13, 9, 7.5); oval(c, '#ffce6b', -25 + back, -14, 1.9, 1.9);
  for (const [x, y, ax, ay, bx, by] of [[-25, -18, -8, -6, -12, -4], [-22, -19, -5, -9, -10, -10]] as const) line(c, '#2b1f22', 1.8, x + back, y, x + back + ax * fold, y + ay * fold, x + back + bx * fold, y + by * fold);
  oval(c, '#6d1f22', 4, -18, 24, 18); oval(c, '#b8352f', 3, -21, 21.5, 14.5, -0.06); poly(c, '#efe4cc', -19 - 2 * tell, -21 + 4 * tell, -12, -30, -10 + 2 * tell, -22 + 8 * tell, -17, -13 + 8 * tell);
  line(c, '#5a181b', 1.8, 4, -35, 13, -5); for (const [x, y, r] of [[-3, -28, 4], [-1, -14, 4.4], [13, -30, 3.6], [17, -18, 4.4], [6, -20, 3]] as const) oval(c, '#2f1618', x, y, r, r * 0.86, -0.2);
  oval(c, '#eb8a72', -5, -32, 5, 1.8, -0.35);
}
/** A longhorn beetle of the high meadow: feelers in joints, longer than all the rest of it. */
function drawLonghorn(c: Ctx, step: number, now: number) {
  for (const [i, x] of [-13, 0, 13].entries()) for (const side of [-1, 1]) { const swing = side * (i % 2 ? -1 : 1) * step * 3; line(c, '#20262b', 3, x, -13, x + side * 7 + swing, -12, x + side * 9 + swing, -1); }
  const sway = Math.sin(now / 340) * 2.5;
  for (const [far, dx, dy] of [[true, 7, -6], [false, 0, 0]] as const) {
    const joints = [[-22, -23], [-32, -39], [-31, -56], [-18, -69], [2, -74], [21, -70 + sway], [35, -60 + sway]].map(([x, y]) => [x! + dx, y! + dy] as const);
    line(c, far ? '#55606a' : '#2b3339', far ? 2.2 : 2.8, ...joints.flat()); for (const [x, y] of joints.slice(1)) oval(c, far ? '#8b98a2' : '#c5d2d9', x, y, 2.1, 2.1);
  }
  oval(c, '#1f3136', 8, -19, 25, 13); oval(c, '#35535a', 7, -22, 22, 10, -0.05); line(c, '#16262a', 1.8, 4, -32, 27, -13);
  for (const [x, y] of [[-3, -26], [3, -18], [11, -27], [17, -20], [22, -24]] as const) oval(c, '#dfe8e3', x, y, 2.6, 1.9);
  oval(c, '#223338', -13, -19, 8, 8); oval(c, '#2d454b', -21, -18, 7, 6.5); oval(c, '#ffce6b', -24, -20, 2, 2); line(c, '#e5dcc0', 2.4, -26, -15, -32, -12); line(c, '#e5dcc0', 2.4, -25, -12.5, -31, -9);
}
/** A horsefly the size of a dog: grey, bristled, with eyes that take up its whole head. */
function drawGadfly(c: Ctx, now: number) {
  const beat = Math.sin(now / 24) * 4;
  oval(c, '#dfe6e499', -1, -47 + beat * 0.4, 9, 17, 0.55); oval(c, '#c9d3d599', 13, -46 - beat * 0.4, 8, 18, 1);
  for (const x of [-6, 1, 8]) line(c, '#2c2b33', 2, x, -24, x - 5, -14, x - 2, -8);
  oval(c, '#3c3a42', 11, -28, 15, 8.5, 0.18); for (const x of [4, 12, 19]) oval(c, '#8d8a80', x, -27.5 + (x - 4) * 0.14, 1.9, 7.4, 0.1);
  oval(c, '#55525a', -4, -33, 10, 9); for (const [x, y] of [[-8, -41], [-3, -43], [2, -42]] as const) line(c, '#2c2b33', 1.2, x, y + 3, x - 1.5, y);
  oval(c, '#2c2b33', -14, -32, 7.5, 7.5); oval(c, '#4f8f74', -15.5, -33.5, 5.8, 6.4, 0.2); for (const y of [-36, -33, -30]) line(c, '#9ad0a8', 1, -20, y, -12, y + 1); poly(c, '#1f1e25', -20, -28, -16, -26, -23, -17);
}
/** Mud to the knees and up the flanks, and horns as wide as it is long. */
function drawBuffalo(c: Ctx, step: number, body: (coat: Coat, legs: string) => void) {
  body({ coat: '#4d4b50', dark: '#312f36', lit: '#6b696c' }, '#312f36');
  for (const i of [-1, 1]) for (const side of [-1, 1]) { const x = 3 + i * 13 + side * 3; line(c, '#8a6c49', 6, x + side * step * 2, -10, x + side * step * 5, -4); }
  poly(c, '#8a6c49', -13, -16, 2, -19, 24, -17, 25, -12, 8, -9, -9, -11); for (const [x, y] of [[10, -27], [17, -31], [3, -24]] as const) oval(c, '#a1835c', x, y, 2.6, 1.6);
  horn(c, '#6f695c', 5.6, -13, -37, 12, -45, 24, -58);
  cattleHead(c, '#4d4b50', '#312f36', '#77716f');
  horn(c, '#c9c0a8', 6.4, -20, -38, -43, -42, -48, -60);
}
/** A fighting bull: black-red, with a rag of somebody's cape still on the horn and darts of ribbon in the hump. */
function drawArenaBull(c: Ctx, step: number, now: number, body: (coat: Coat, legs: string) => void) {
  body({ coat: '#5a2a26', dark: '#351a1b', lit: '#86453a' }, '#351a1b');
  for (const [x, y, tx, ty, color] of [[2, -40, 9, -56, '#d9b24a'], [8, -38, 18, -52, '#c94f46'], [-3, -42, -1, -59, '#7fa3b8']] as const) { line(c, '#e7dcc0', 1.6, x, y, tx, ty); poly(c, color, tx, ty, tx + 7, ty - 2, tx + 5, ty + 4); }
  horn(c, '#8f8468', 4.4, -21, -37, -22, -48, -33, -52);
  cattleHead(c, '#5a2a26', '#351a1b', '#a07763');
  horn(c, '#f1e7cc', 5, -16, -37, -13, -48, -26, -55);
  const wave = Math.sin(now / 230) * 2 + step * 2; poly(c, '#b23a37', -27, -56, -17, -54, -4, -61 + wave, 4, -54 + wave, -5, -53 + wave, -14, -48, -23, -51); line(c, '#7d2528', 1.2, -19, -52, -5, -57 + wave);
}
/** Feathers of beaten metal: edges that shine, and a beak like a nail. */
function drawBronzeBird(c: Ctx, step: number, now: number) {
  const beat = Math.sin(now / 150) * 5 + step * 8;
  line(c, '#5e4a2b', 2.4, -3, -17, -7, -6, -12, -5); line(c, '#5e4a2b', 2.4, 5, -17, 4, -6, -1, -4);
  for (const [i, y] of [-31, -27, -23].entries()) poly(c, i % 2 ? '#8a6330' : '#6d4c26', 13, y + 1, 36, y + 5 - i * 2, 37, y + 7 - i * 2, 13, y + 5);
  const wing = (dx: number, dark: string, lit: string, k: number) => { for (let i = 0; i < 6; i++) { const x = 4 + i * 5 + dx, top = -61 + i * 3.6 - beat * k; poly(c, i % 2 ? dark : lit, x - 8 + i * 0.4, -31 + i * 0.5, x, top, x + 5, top + 5, x + 1, -28 + i * 0.4); line(c, '#f0dda0', 1, x, top, x + 5, top + 5); } };
  wing(5, '#5f4525', '#74562c', 0.6);
  oval(c, '#7a5a2d', 2, -27, 18, 10.5, -0.16); oval(c, '#a87f3e', -2, -30, 13, 6.4, -0.2);
  for (const [x, y] of [[-6, -26], [1, -24], [8, -24], [-2, -21], [5, -20]] as const) { c.beginPath(); c.lineWidth = 1.2; c.strokeStyle = '#e1bf73'; c.arc(x, y, 3, 0.2, 2.6); c.stroke(); }
  wing(-6, '#a27a3b', '#c89d50', 1);
  oval(c, '#8d6731', -14, -37, 8.6, 8); poly(c, '#b98f48', -12, -45, 2, -51, -6, -41); poly(c, '#c9ced0', -20, -41, -40, -35, -20, -34); oval(c, '#ff8a4c', -16, -39, 2, 2);
}
/** A rind that swells white and is soft underneath, with the caves' dark in its cracks. */
function drawMould(c: Ctx, step: number, now: number, tell: number) {
  const sag = Math.sin(now / 360) * 2 + step * 3;
  // it fills itself up with what it means to let go of
  c.save(); c.scale(1 + 0.12 * tell, 1 + 0.34 * tell);
  c.beginPath(); c.moveTo(-28, 0); c.bezierCurveTo(-34, -20 + sag, -18, -40 + sag, 1, -39 + sag); c.bezierCurveTo(22, -38 + sag, 33, -18 + sag, 27, 0); c.quadraticCurveTo(22, 7, 0, 7); c.quadraticCurveTo(-24, 7, -28, 0); c.closePath(); c.fillStyle = '#a9a48f'; c.fill();
  for (const [x, y, w, h] of [[-13, -20, 12, 13], [7, -24, 14, 13], [17, -10, 10, 10], [-3, -7, 13, 9], [-20, -5, 8, 8]] as const) { oval(c, '#ded9c6', x, y + sag * 0.6, w, h); oval(c, '#f6f3e6', x - 2, y - 3 + sag * 0.6, w * 0.66, h * 0.55); }
  line(c, '#6c6a58', 1.8, 1, -33 + sag, 3, -22, -2, -14, 1, -4); line(c, '#6c6a58', 1.6, 15, -31 + sag, 14, -19, 19, -13);
  for (const [x, y, r] of [[-17, -31, 2.4], [2, -40, 3], [21, -28, 2.4]] as const) { const k = r * (1 + 1.5 * tell); line(c, '#c9c3ab', 1.6, x, y + 7 + sag, x, y + sag); oval(c, '#7f9a78', x, y + sag, k, k * (1 - 0.2 * tell)); oval(c, '#b6cba6', x - k * 0.3, y + sag - k * 0.3, k * 0.45 * tell, k * 0.4 * tell); }
  oval(c, '#2d2c24', -17, -13, 2.6, 3.4 - 1.7 * tell); oval(c, '#2d2c24', -8, -14, 2.6, 3.4 - 1.7 * tell);
  c.restore();
}

/** Blind, with a stone grown into its forehead and hands like spades. */
function drawMole(c: Ctx, step: number) {
  oval(c, '#8a7a5e', 8, -3, 30, 6); line(c, '#b58a78', 3, 27, -13, 34, -19);
  oval(c, '#372f35', 5, -18, 25, 17); oval(c, '#51474d', 4, -22, 22, 13, -0.05); oval(c, '#6d6166', 3, -30, 13, 4, -0.1);
  oval(c, '#51474d', -17, -17, 13, 12, 0.2); poly(c, '#c79a8c', -25, -20, -38, -13, -36, -8, -24, -9); oval(c, '#e3b7a8', -36, -11, 4, 3.6);
  for (const [y, ty] of [[-13, -16], [-11, -9]] as const) line(c, '#d8cfc9', 0.9, -27, y, -20, ty - 3);
  poly(c, '#6f777c', -28, -25, -25, -37, -14, -40, -7, -33, -9, -24, -19, -21); poly(c, '#a5adb0', -28, -25, -25, -37, -14, -40, -17, -31); line(c, '#e6a95a', 1.6, -20, -36, -17, -30, -20, -25);
  for (const [x, k] of [[-8, 1], [14, -1]] as const) { const sx = x + k * step * 5; poly(c, '#c79a8c', x + 6, -12, sx + 5, -2, sx - 8, -1, x - 4, -11); for (const d of [0, 4, 8]) poly(c, '#f3ead2', sx - 7 + d, -4, sx - 13 + d, 1, sx - 4 + d, -1); }
}
/** Smooth and wet, low to the ground, with a throat it can blow up like a bladder. */
function drawNewt(c: Ctx, step: number, now: number) {
  const breath = 1 + Math.sin(now / 420) * 0.12, sway = Math.sin(now / 380) * 3 + step * 3;
  c.beginPath(); c.moveTo(14, -20); c.quadraticCurveTo(34, -21, 41, -8 + sway); c.quadraticCurveTo(43, -21 + sway, 47, -25 + sway); c.quadraticCurveTo(50, -3 + sway * 0.5, 29, -4); c.quadraticCurveTo(19, -4, 11, -7); c.closePath(); c.fillStyle = '#3d6672'; c.fill();
  for (const [x, k] of [[15, -1], [-8, 1]] as const) { line(c, '#2b4c57', 5, x + 3, -9, x + 8 + k * step * 4, -5, x + 4 + k * step * 5, -1); line(c, '#4e808c', 5, x, -9, x - 6 - k * step * 4, -5, x - 10 - k * step * 5, -1); }
  oval(c, '#3d6672', 3, -14, 21, 9.5); oval(c, '#5a919c', 1, -17, 19, 7); oval(c, '#e6b873', 0, -7, 17, 4);
  poly(c, '#7db4b6', -10, -23, -4, -29, 2, -23, 8, -27, 13, -21, 18, -23, 20, -17, -8, -20);
  oval(c, '#f0c583', -22, -11, 9 * breath, 8.5 * breath); oval(c, '#5a919c', -23, -18, 13, 8, -0.1); oval(c, '#8cc0c4', -25, -22, 7, 2.6, -0.15);
  for (const [x, y] of [[-3, -18], [6, -17], [12, -14], [-15, -19]] as const) oval(c, '#274651', x, y, 1.9, 1.5);
  line(c, '#274651', 1.4, -35, -15, -18, -13.5); oval(c, '#ffe08a', -27, -22, 2.8, 2.8); oval(c, '#1b2a2e', -27.6, -22, 1, 1.9);
}
/** All ears and skin, hanging in the air without a sound. */
function drawBat(c: Ctx, now: number) {
  const beat = Math.sin(now / 95) * 9;
  const wing = (side: number, skin: string, bone: string) => {
    const at = (x: number, y: number): [number, number] => [side * x + (side > 0 ? 6 : -4), y];
    poly(c, skin, ...at(2, -40), ...at(15, -58 - beat), ...at(38, -56 - beat * 0.7), ...at(34, -40 - beat * 0.2), ...at(26, -44), ...at(21, -32), ...at(13, -37), ...at(3, -28));
    for (const [x, y] of [[34, -40 - beat * 0.2], [21, -32]] as const) line(c, bone, 1.3, ...at(15, -58 - beat), ...at(x, y)); line(c, bone, 2, ...at(2, -40), ...at(15, -58 - beat), ...at(38, -56 - beat * 0.7));
  };
  wing(1, '#4a3a46', '#2c2330'); oval(c, '#3b303b', 1, -33, 9, 11, -0.15); oval(c, '#5f4c58', -2, -33, 5.5, 8, -0.15); wing(-1, '#6b5361', '#3b303b');
  poly(c, '#3b303b', -3, -47, 1, -64, 7, -46); poly(c, '#3b303b', -12, -46, -15, -62, -5, -50); poly(c, '#b0838a', -11, -48, -14, -58, -7, -50); oval(c, '#4d3f4b', -5, -44, 8, 7.4);
  poly(c, '#8a6a72', -12, -44, -16, -41, -11, -39); for (const x of [-10, -5]) oval(c, '#ffb35c', x, -45.5, 1.5, 1.5); poly(c, '#f5efe0', -12, -39.5, -11, -36, -10, -39.5); poly(c, '#f5efe0', -8.5, -39, -7.5, -35.5, -6.5, -39);
  line(c, '#3b303b', 1.8, 0, -23, -2, -17); line(c, '#3b303b', 1.8, 5, -23, 5, -17);
}
/** On one leg, quite still, behind a beak as long as a spear. */
function drawHeron(c: Ctx, step: number) {
  line(c, '#a9894f', 2.6, 4, -24, 5, -13, 3 + step * 3, -1, -3 + step * 3, -0.5); line(c, '#8b6f40', 2.4, 8, -25, 14 - step * 4, -17, 6 - step * 5, -13 + Math.abs(step) * 9);
  poly(c, '#4c5d70', 12, -36, 36, -23, 33, -18, 10, -24); oval(c, '#7f93a6', 6, -32, 16, 9.5, 0.18); poly(c, '#5d7186', -3, -39, 14, -40, 33, -26, 22, -25, 6, -27); poly(c, '#b7c5d0', -2, -39, 11, -40, 20, -34, 5, -33);
  for (const [i, y] of [-23, -20].entries()) line(c, '#dfe6ea', 1.4, -5 + i * 3, -30, -8 + i * 3, y);
  c.beginPath(); c.lineWidth = 6.4; c.lineCap = 'round'; c.strokeStyle = '#dfe6ea'; c.moveTo(-4, -34); c.bezierCurveTo(-19, -41, 2, -53, -10, -65); c.stroke(); line(c, '#38465a', 1.6, -9, -47, -7, -42, -9, -38);
  oval(c, '#eef2f4', -13, -67, 7, 5.6); poly(c, '#2d394b', -17, -70, -8, -73, 8, -66, -6, -67); poly(c, '#d99a3a', -18, -70, -50, -61, -18, -64); line(c, '#8b5d1e', 1, -48, -61.3, -19, -66.5); oval(c, '#ffd84f', -15, -68, 1.7, 1.7); oval(c, '#1d2430', -15.4, -68, 0.8, 0.8);
}
/** A vine as thick as a leg in bark that has split into plates, hanging from nothing and rooted in a crack. */
function drawCork(c: Ctx, now: number) {
  const sway = Math.sin(now / 520) * 2;
  for (const side of [-1, 1]) rope(c, '#5a4431', 5, side * 4, -4, side * 17, -10, side * 25, 0);
  rope(c, '#6d5540', 15, 4, -2, 17, -26, 0, -42); rope(c, '#8d7255', 12, 0, -42, -17 + sway, -56, -21 + sway, -37); rope(c, '#6d5540', 9, 2, -40, 20, -60, 27 - sway, -44); rope(c, '#6d5540', 6, 27 - sway, -44, 30 - sway, -35, 23 - sway, -32);
  for (const [x, y, r] of [[8, -10, 0.2], [11, -21, -0.2], [6, -32, -0.6], [-6, -47, 0.5]] as const) { c.save(); c.translate(x, y); c.rotate(r); poly(c, '#b0946f', -7, -4, 6, -5, 7, 3, -6, 4); line(c, '#4c3a2a', 1.4, -6, 5, 7, 4); c.restore(); }
  oval(c, '#4c3a2a', -21 + sway, -34, 7.5, 8.5); oval(c, '#1f1712', -23 + sway, -33, 5, 6); for (const [x, y] of [[-26, -38], [-19, -39], [-27, -30]] as const) poly(c, '#e7d6af', x + sway, y, x + 3 + sway, y, x + 2 + sway, y + 4);
  for (const [x, y, r] of [[-31, -24, 1.8], [-36, -31, 1.4], [-28, -17, 1.2]] as const) oval(c, '#d8c094', x + sway * 2, y, r, r);
  for (const [x, y, t] of [[15, -53, -0.6], [-9, -56, 0.4], [27, -41, 0.9]] as const) oval(c, '#6f8f4e', x, y, 6, 2.8, t);
}
/** An old pitcher plant: a stem like a trunk, two full jugs beside the mouth and a crown of leaves gone brown at the rim. */
function drawGreatPlant(c: Ctx, now: number) {
  const sway = Math.sin(now / 480) * 1.6;
  for (const [x, w, t] of [[-20, 20, 0.5], [21, 21, -0.5], [-8, 18, 0.15], [12, 19, -0.2]] as const) { oval(c, '#1f5140', x, -6, w, 6.5, t); line(c, '#a68a4a', 1.4, x * 0.4, -7, x * 1.6, -6 - Math.abs(t) * 4); }
  rope(c, '#2f6e4a', 12, 1, -3, 10, -24, -2, -42); rope(c, '#5a9a63', 3, -2, -5, 5, -24, -5, -40);
  for (const [x, y, k] of [[-25, -27, 1], [24, -31, -1]] as const) { rope(c, '#377f56', 2.6, 2, -30, x * 0.6, -46, x, y - 11 + sway * k); oval(c, '#7a2b45', x, y + sway * k, 8, 11); oval(c, '#a8425a', x - 2, y - 1 + sway * k, 5, 8.5); oval(c, '#d9e27a', x, y - 9 + sway * k, 6.4, 2.6); oval(c, '#4d7a3c', x + 3 * k, y - 13 + sway * k, 7, 2.6, -0.4 * k); }
  oval(c, '#8d2944', -4 + sway, -56, 20, 21, 0.3); oval(c, '#b8485e', 3 + sway, -62, 10, 9, 0.4); oval(c, '#3f1b33', -10 + sway, -61, 16, 9.5, 0.44);
  for (const [x, y] of [[-25, -68], [-18, -64], [-10, -60], [-2, -57]] as const) poly(c, '#ffe0a8', x + sway, y, x + 5 + sway, y + 2, x + 1 + sway, y + 7); line(c, '#ffcb83', 3, -27 + sway, -69, -11 + sway, -60, 2 + sway, -57); oval(c, '#f1866a', -1 + sway, -47, 4.6, 3.4);
}
/** Boulders that remember how to stand up. */
function drawBoulders(c: Ctx, step: number, now: number) {
  const lift = Math.sin(now / 500) * 1.4;
  const rock = (dark: string, coat: string, lit: string, x: number, y: number, r: number, k = 1) => { poly(c, dark, x - r, y + r * 0.5, x - r * 0.9, y - r * 0.5, x - r * 0.1, y - r * k, x + r * 0.9, y - r * 0.5, x + r, y + r * 0.5, x + r * 0.2, y + r * 0.9); poly(c, coat, x - r, y + r * 0.5, x - r * 0.9, y - r * 0.5, x - r * 0.1, y - r * k, x + r * 0.35, y - r * 0.2, x + r * 0.1, y + r * 0.85); poly(c, lit, x - r * 0.9, y - r * 0.5, x - r * 0.1, y - r * k, x + r * 0.35, y - r * 0.2, x - r * 0.4, y - r * 0.1); };
  const A = ['#575a63', '#7a7f89', '#a4aab3'] as const, B = ['#494b54', '#666a74', '#8b909a'] as const;
  rock(...B, 24, -34 + lift, 9); rock(...B, 27, -16 - lift + step * 3, 10); rock(...B, 11, -8 - step * 2, 9.5); rock(...A, -7, -8 + step * 2, 10); rock(...A, 4, -31 + lift, 18, 1.05); rock(...A, -7, -56 + lift, 10); rock(...A, -20, -34 - lift, 9.5); rock(...A, -27, -16 + lift - step * 3, 12);
  line(c, '#e6a95a', 1.8, 2, -44 + lift, 6, -34 + lift, 1, -26 + lift); line(c, '#e6a95a', 1.4, 6, -34 + lift, 13, -31 + lift); for (const x of [-13, -7]) oval(c, '#ffd58a', x, -56 + lift, 2, 1.5); oval(c, '#6f8f57', 9, -47 + lift, 7, 2.4, 0.3);
}
/** The bigger of the trembling cattle, its horns carried low; `one`: the other was left in a wall somewhere. */
function drawOx(c: Ctx, body: (coat: Coat, legs: string) => void, one: boolean) {
  const coat = one ? { coat: '#8f8a80', dark: '#5f5a54', lit: '#bdb7aa' } : { coat: '#5b3b2e', dark: '#38251f', lit: '#855a42' };
  c.save(); c.scale(1.1, 1.1);
  if (!one) horn(c, '#8f8468', 6, -22, -36, -38, -48, -46, -34);
  body(coat, coat.dark);
  poly(c, coat.dark, -12, -43, -4, -48, 7, -40, 1, -34, -8, -33);
  if (one) { line(c, '#e2ddd0', 1.6, 6, -34, 15, -28); line(c, '#e2ddd0', 1.6, 11, -35, 19, -29); oval(c, '#756e62', -21, -38, 3.2, 2.6); }
  cattleHead(c, coat.coat, coat.dark, one ? '#cfc6b6' : '#a47f68');
  horn(c, '#efe5c9', one ? 6.6 : 6, -16, -36, one ? -24 : -34, one ? -62 : -52, one ? -45 : -46, one ? -57 : -31);
  c.restore();
}
const WOLVES = {
  woodWolf: { coat: '#6f6353', dark: '#40392f', lit: '#a39378', muzzle: '#d8ccb4' },
  jackal: { coat: '#c08a4e', dark: '#6e4a2c', lit: '#e2b777', muzzle: '#f0e0c0' },
  greyMuzzle: { coat: '#6f7782', dark: '#454b55', lit: '#a9b0b8', muzzle: '#f1f1ec' },
} as const;
function drawWolf(c: Ctx, look: keyof typeof WOLVES, step: number) {
  c.save(); if (look === 'jackal') c.scale(0.88, 0.96); else if (look === 'greyMuzzle') c.scale(1.12, 1.12);
  drawQuadruped(c, 'canine', step, WOLVES[look]);
  if (look === 'jackal') { poly(c, '#4d3827', -12, -36, -6, -41, 14, -36, 21, -30, 4, -31); oval(c, '#4d3827', 30, -31, 3.4, 4); }
  if (look === 'greyMuzzle') { poly(c, '#f1f1ec', -28, -19, -20, -23, -11, -20, -17, -14); oval(c, '#454b55', -27, -16, 4.3, 3); for (const x of [-16, -12.5, -9]) line(c, '#d99a8c', 1.3, x, -31, x + 4, -24); line(c, '#f1f1ec', 1.4, -20, -26, -15, -28); }
  c.restore();
}

/** Where the head of the taller ones ends, over the ground: a name is written above it, not across it. Everybody else's is at 53. */
const HEADS: Partial<Record<MonsterSprite, number>> = {
  bullman: 76, bullguard: 76, ringer: 74, drover: 68, netter: 66, gladiator: 72, champion: 82, sneak: 64, bat: 62, heron: 70, greatPlant: 74, boulders: 63, slinger: 60, oneHorn: 58,
  antelope: 67, vulture: 57, lynx: 59, wildAss: 62,
};
/** How much higher it stands when it is wound up for its own move. */
const RISES: Partial<Record<MonsterSprite, number>> = { hare: 9, marmot: 15, broomTail: 6, stoneMonkey: 11, kite: 16, vineSnake: 3, mantis: 15, porcupine: 7,
  antelope: -11, lynx: -24, wildAss: -11, magpie: 18, mould: 10, gladiator: 16 };
export const headOf = (look: MonsterSprite, tell = 0) => (HEADS[look] ?? 53) + (RISES[look] ?? 0) * tell;

/** Draws one of these; false for those drawn by the caller. `body` is the trunk and legs of the four-legged cattle. */
export function drawOwnLook(c: Ctx, look: MonsterSprite, step: number, now: number, bearing: Bearing, body: (coat: Coat, legs: string) => void): boolean {
  switch (look) {
    case 'bullman': drawStriker(c, step); return true;
    case 'bullguard': drawIronGuard(c, step); return true;
    case 'ringer': drawHurler(c, step, now, bearing.tell, bearing.bare); return true;
    case 'drover': drawDrover(c, step, now); return true;
    case 'netter': drawNetFighter(c, step, now); return true;
    case 'gladiator': drawGladiator(c, step, bearing.tell); return true;
    case 'champion': drawChampion(c, step, now); return true;
    case 'sneak': drawBackStepper(c, step); return true;
    case 'looter': case 'tagger': drawLooter(c, step, now, look === 'tagger'); return true;
    case 'slinger': drawSlinger(c, step, now, bearing.bare); return true;
    case 'snarer': case 'greybeard': drawTrapper(c, step, now, look === 'greybeard'); return true;
    case 'spotted': drawSpotted(c, step, bearing.tell); return true;
    case 'longhorn': drawLonghorn(c, step, now); return true;
    case 'gadfly': drawGadfly(c, now); return true;
    case 'buffalo': drawBuffalo(c, step, body); return true;
    case 'fightingBull': drawArenaBull(c, step, now, body); return true;
    case 'bronzeBird': drawBronzeBird(c, step, now); return true;
    case 'mould': drawMould(c, step, now, bearing.tell); return true;
    case 'mole': drawMole(c, step); return true;
    case 'newt': drawNewt(c, step, now); return true;
    case 'bat': drawBat(c, now); return true;
    case 'heron': drawHeron(c, step); return true;
    case 'cork': drawCork(c, now); return true;
    case 'greatPlant': drawGreatPlant(c, now); return true;
    case 'boulders': drawBoulders(c, step, now); return true;
    case 'ox': case 'oneHorn': drawOx(c, body, look === 'oneHorn'); return true;
    case 'woodWolf': case 'jackal': case 'greyMuzzle': drawWolf(c, look, step); return true;
    case 'greenWasp': drawWasp(c, { body: '#26382c', band: '#7fae3f', near: '#d8ecc8', far: '#b4d6a4' }); return true;
    case 'paleWasp': drawWasp(c, { body: '#3a4660', band: '#dfeaf2', near: '#f3f8fb', far: '#c2dbe8' }); return true;
    default: return drawTellingLook(c, look, step, now, bearing) || drawSecondFloorLook(c, look, step, now, bearing);
  }
}

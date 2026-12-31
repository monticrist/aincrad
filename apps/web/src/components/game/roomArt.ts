import type { RoomThing, RoomView, WeaponType } from '@aincrad/shared';
import { WEAPON_PATHS } from './WeaponGlyph.tsx';

type Ctx = CanvasRenderingContext2D;
type Kind = RoomThing['kind'];
export interface Point { x: number; y: number }

/**
 * The room one stays in (A74): the bed, the window, a table, and whatever one has brought home. The towns differ in walls, window and
 * the one thing that only a room there has. Lengths are in units of `k`, from the middle of the line where the wall meets the floor;
 * about 66 are to be seen above it and 70 below on every screen.
 */
export interface Room { w: number; h: number; k: number; x: number; y: number }
export function roomLayout(w: number, h: number): Room {
  const k = Math.max(w / 470, h / 235), tall = h / k;
  // what a taller picture has to spare goes to the floor rather than to the ceiling
  return { w, h, k, x: w / 2, y: k * (66 + Math.max(0, tall - 138) * 0.25) };
}
const at = (s: Room, x: number, y: number): Point => ({ x: s.x + x * s.k, y: s.y + y * s.k });
const TABLE = { x: 36, y: 42, w: 128, d: 20 } as const;
/** the lamp on it */
const LAMP = { x: 90, y: 34 } as const;
export const tableAt = (s: Room) => at(s, TABLE.x, TABLE.y);
export const seatAt = (s: Room) => at(s, -34, 56);

/** Where each thing stands, and how much room it takes. */
const PLACE: Readonly<Record<Kind, readonly [x: number, y: number, r: number]>> = {
  banner: [-166, -40, 21], poster: [-120, -41, 19], notes: [14, -41, 31], map: [82, -41, 25],
  tip: [16, 1, 12],
  stone: [124, -30, 11], plate: [146, -31, 11], horn: [170, -32, 14], bough: [-69, -55, 13],
  chest: [-92, 26, 17], plan: [4, 40, 12], cup: [26, 38, 12], ribbon: [52, 37, 11], candle: [72, 35, 10],
};
export const thingAt = (s: Room, kind: Kind): Point & { r: number } => { const [x, y, r] = PLACE[kind]; return { ...at(s, x, y), r: r * s.k }; };

type Hour = 'day' | 'dusk' | 'night';
export const hourOf = (d: Date): Hour => { const h = d.getHours() + d.getMinutes() / 60; return h >= 6.5 && h < 17 ? 'day' : h >= 5 && h < 19.5 ? 'dusk' : 'night'; };

/** wall, its lower part, the beams, the floor and the lines in it */
const LOOKS: Readonly<Record<RoomView['look'], readonly [string, string, string, string, string]>> = {
  attic: ['#c9b48e', '#8a6847', '#5d3f2a', '#8a6242', '#6d4a33'],
  loft: ['#b79a6c', '#7d5e3d', '#54391f', '#80603d', '#64492d'],
  stone: ['#9a9790', '#7c7a75', '#4d4a48', '#7d7a74', '#64615c'],
  farm: ['#dccfae', '#93724c', '#6a4a2e', '#96704a', '#77563a'],
  water: ['#b9c3b4', '#6f7f76', '#4a5650', '#87745a', '#6a5a45'],
  tree: ['#b98f5e', '#94683d', '#64431f', '#8f683f', '#74522f'],
  inn: ['#c7b492', '#85634a', '#5a3d2b', '#815d41', '#664833'],
};
const SKY: Readonly<Record<Hour, readonly [string, string]>> = { day: ['#7fb7dc', '#dceee6'], dusk: ['#50568c', '#f0a765'], night: ['#16274a', '#3d5b86'] };
const FAR: Readonly<Record<Hour, string>> = { day: '#6f9a72', dusk: '#54505f', night: '#1b2b3f' };
const NEAR: Readonly<Record<Hour, string>> = { day: '#a5735a', dusk: '#443a4d', night: '#142132' };

function box(c: Ctx, fill: string, x: number, y: number, w: number, h: number) { c.fillStyle = fill; c.fillRect(x, y, w, h); }
function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath(); c.fill();
}
function oval(c: Ctx, fill: string, x: number, y: number, rx: number, ry: number) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); c.fill(); }
function line(c: Ctx, stroke: string, width: number, ...xy: number[]) {
  c.strokeStyle = stroke; c.lineWidth = width; c.lineCap = 'round'; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.stroke();
}

const W = { x: -84, y: -61, w: 62, h: 44 } as const;
/** What is seen of the town and the hour. */
function drawWindow(c: Ctx, look: RoomView['look'], hour: Hour, beam: string, clock: number) {
  c.save(); c.beginPath(); c.rect(W.x, W.y, W.w, W.h); c.clip();
  c.translate(W.x, W.y);
  const sky = c.createLinearGradient(0, 0, 0, W.h);
  sky.addColorStop(0, SKY[hour][0]); sky.addColorStop(1, SKY[hour][1]);
  c.fillStyle = sky; c.fillRect(0, 0, W.w, W.h);
  const far = FAR[hour], near = NEAR[hour], lit = hour === 'day' ? '#d9e4e0' : '#ffd27a';
  if (hour === 'night') {
    oval(c, '#f3ecd2', 47, 10, 4.2, 4.2);
    for (let i = 0; i < 12; i++) { c.globalAlpha = 0.45 + 0.4 * Math.sin(clock / 900 + i * 1.9); box(c, '#f3ecd2', (i * 23) % 60, 2 + ((i * 11) % 24), 1.1, 1.1); }
    c.globalAlpha = 1;
  } else for (const [x, y, r] of [[12, 11, 7], [40, 7, 6]] as const) { const d = (x + clock / 2600) % 78 - 8; c.globalAlpha = 0.75; oval(c, hour === 'day' ? '#ffffff' : '#f6c9a0', d, y, r, 2.6); oval(c, hour === 'day' ? '#ffffff' : '#f6c9a0', d + 5, y - 1.6, r * 0.6, 2.4); c.globalAlpha = 1; }
  if (look === 'attic' || look === 'inn') {
    for (let i = 0; i < 6; i++) {
      const x = i * 12 - 4, y = 30 - ((i * 7) % 9);
      box(c, i % 2 ? far : near, x, y, 12, 20); poly(c, near, x - 1, y, x + 6, y - 6, x + 13, y);
      if (hour !== 'day' && i % 2) box(c, lit, x + 4, y + 4, 3, 4);
    }
  } else if (look === 'farm') {
    oval(c, far, 14, 46, 34, 17); oval(c, hour === 'day' ? '#8bb36d' : near, 50, 48, 30, 14);
    c.save(); c.translate(43, 34);
    poly(c, hour === 'day' ? '#e3d8bd' : near, -4, 0, -2.6, -14, 2.6, -14, 4, 0); poly(c, near, -3.4, -14, 0, -19, 3.4, -14);
    c.translate(0, -14); c.rotate(clock / 5200);
    for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); box(c, hour === 'day' ? '#f7efda' : '#8d879a', 0, 2, 2.6, 11); }
    c.restore();
  } else if (look === 'water') {
    box(c, far, 0, 25, W.w, 5);
    box(c, hour === 'day' ? '#6fa9bd' : hour === 'dusk' ? '#8c6f86' : '#22384f', 0, 29, W.w, 20);
    for (let i = 0; i < 6; i++) box(c, hour === 'day' ? '#cfe7ea' : '#e8b98a66', (i * 19 + Math.sin(clock / 1300 + i) * 3) % 62, 31 + i * 2.4, 9, 0.8);
    for (let i = 0; i < 7; i++) line(c, near, 1.1, 3 + i * 3.4, 46, 3 + i * 3.4 + Math.sin(clock / 1100 + i) * 1.2, 28 - ((i * 5) % 7));
  } else if (look === 'stone') {
    poly(c, far, 0, 44, 0, 20, 14, 25, 22, 38, 30, 44); poly(c, near, 62, 44, 62, 12, 50, 18, 44, 31, 34, 44);
  } else {
    for (let i = 0; i < 8; i++) { const x = i * 9 - 2; poly(c, i % 2 ? far : hour === 'day' ? '#568060' : near, x, 46, x + 5, 14 + ((i * 7) % 11), x + 10, 46); }
    if (look === 'tree') for (let i = 0; i < 9; i++) oval(c, i % 2 ? '#7fa865' : far, (i * 17) % 62, 2 + ((i * 5) % 9) + Math.sin(clock / 1500 + i), 8, 4.4);
  }
  c.restore();
  c.strokeStyle = beam; c.lineWidth = 3.4; c.strokeRect(W.x, W.y, W.w, W.h);
  box(c, beam, W.x + W.w / 2 - 1.2, W.y, 2.4, W.h); box(c, beam, W.x, W.y + 20, W.w, 2.4);
  box(c, '#a47a52', W.x - 4, W.y + W.h, W.w + 8, 4);
}

/** The room without its owner and without anything of theirs. */
export function drawRoom(c: Ctx, s: Room, look: RoomView['look'], hour: Hour, clock: number) {
  const { w, h, k } = s, wide = w / k / 2 + 8, up = s.y / k + 8, down = (h - s.y) / k + 8;
  const [wall, lower, beam, floor, seam] = LOOKS[look];
  c.save(); c.translate(s.x, s.y); c.scale(k, k);
  box(c, wall, -wide, -up, wide * 2, up); box(c, floor, -wide, 0, wide * 2, down);
  if (look === 'stone') {
    c.fillStyle = '#00000014';
    for (let r = 0; r < 14; r++) for (let i = -8; i < 9; i++) if ((r * 7 + i * 5 + 90) % 6 < 2) c.fillRect(i * 31 + (r % 2) * 13, -up + r * 9, 22, 6.4);
    for (let i = -4; i < 5; i++) line(c, seam, 0.9, i * 60 + 12, 0, i * 92 + 8, down);
    for (let y = 9, i = 1; y < down; y += 9 + i * 3, i++) box(c, seam, -wide, y, wide * 2, 0.9);
  } else {
    if (look === 'tree') for (let i = 1; i < 9; i++) { c.strokeStyle = '#8a603255'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(-250, -30, i * 58, i * 34, 0, -1.2, 1.2); c.stroke(); }
    else if (look !== 'farm') { box(c, lower, -wide, -14, wide * 2, 14); box(c, beam, -wide, -15.5, wide * 2, 2); }
    for (let i = 0, y = 0; y < down; i++, y += 7 + i * 1.6) {
      box(c, seam, -wide, y, wide * 2, 0.9);
      for (let j = -7; j < 8; j++) box(c, seam, j * 62 + ((i * 37) % 55) - 20, y, 1, 7 + i * 1.6);
    }
  }
  box(c, beam, -wide, -2, wide * 2, 3);
  box(c, beam, -wide, -up, wide * 2, up - 66);
  if (look !== 'stone' && look !== 'tree') for (const x of [-198, 106, 194]) box(c, beam, x, -up, 5, up);

  drawWindow(c, look, hour, beam, clock);

  // the shelf, which is part of the room
  box(c, beam, 112, -20, 74, 3.4); for (const x of [118, 178]) poly(c, beam, x, -17, x + 5, -17, x, -10);

  // the bed along the left wall
  poly(c, '#00000026', -214, 48, -106, 48, -98, 40, -112, 10, -220, 10);
  box(c, beam, -222, -18, 8, 60); box(c, beam, -112, 0, 7, 42);
  poly(c, '#efe6d2', -214, 4, -112, 4, -112, 30, -214, 30); poly(c, '#d9ccb0', -214, 30, -112, 30, -112, 37, -214, 37);
  poly(c, look === 'water' || look === 'stone' ? '#5f8296' : look === 'farm' ? '#b7703f' : '#7b8f5c', -180, 2, -112, 2, -112, 34, -180, 34);
  poly(c, '#ffffff22', -180, 2, -172, 2, -172, 34, -180, 34);
  poly(c, '#fffaf0', -210, 5, -188, 5, -186, 22, -210, 24);
  for (const x of [-212, -118]) box(c, beam, x, 37, 5, 8);
  // the rug under the table
  oval(c, '#00000018', TABLE.x - 8, 62, 92, 17); oval(c, look === 'stone' ? '#8a5f4d' : '#9c5b45', TABLE.x - 8, 60, 90, 16); oval(c, '#c98f63', TABLE.x - 8, 60, 78, 12.6); oval(c, look === 'stone' ? '#8a5f4d' : '#9c5b45', TABLE.x - 8, 60, 73, 11);

  // what only a room there has
  if (look === 'farm') {
    poly(c, '#00000026', 146, 44, 226, 44, 220, 52, 150, 52);
    poly(c, '#9a7148', 146, 20, 226, 20, 220, 46, 152, 46); oval(c, '#7d5838', 186, 20, 40, 7); oval(c, '#a9d3dc', 186, 21, 35, 5.2);
    for (const y of [27, 38]) box(c, '#5f4630', 148 + (y - 20) * 0.22, y, 76 - (y - 20) * 0.44, 2);
    for (let i = 0; i < 3; i++) { const t = (clock / 2600 + i / 3) % 1; c.globalAlpha = 0.3 * (1 - t); oval(c, '#ffffff', 172 + i * 13 + Math.sin(t * 5) * 3, 14 - t * 26, 5 + t * 5, 3 + t * 3); }
    c.globalAlpha = 1;
  } else if (look === 'loft') {
    for (let i = 0; i < 11; i++) {
      const x = -190 + i * 38, sway = Math.sin(clock / 1700 + i) * 1.4;
      if (x > W.x - 12 && x < W.x + W.w + 6) continue;
      line(c, '#54391f', 0.9, x, -64, x + sway, -58);
      for (let j = -2; j < 3; j++) line(c, ['#6f8a4a', '#8f9a56', '#a7864c'][i % 3]!, 1.8, x + sway, -58, x + sway * 1.6 + j * 2.6, -49 + Math.abs(j));
    }
    poly(c, '#7d5838', 176, 18, 214, 18, 210, 50, 180, 50); box(c, '#4d3522', 177, 26, 36, 2.4); box(c, '#4d3522', 179, 41, 32, 2.4); oval(c, '#a47a52', 195, 18, 19, 5);
  } else if (look === 'water') {
    line(c, '#8a6a48', 3, 214, 40, 200, -58); poly(c, '#a5825a', 203, -34, 196, -62, 203, -64, 208, -36);
    for (let i = 0; i < 4; i++) { c.strokeStyle = i % 2 ? '#a08a62' : '#bba67a'; c.lineWidth = 2.6; c.beginPath(); c.ellipse(180, 44 - i * 2.4, 15 - i, 5, 0, 0, 2 * Math.PI); c.stroke(); }
  } else if (look === 'stone') {
    for (const x of [-146, 206]) { line(c, '#3f3a36', 1.2, x, -66, x, -48); poly(c, '#4d4440', x - 5, -48, x + 5, -48, x + 4, -36, x - 4, -36); box(c, '#ffcf6a', x - 2.6, -46, 5.2, 8); }
  } else if (look === 'attic') {
    poly(c, beam, -wide, -up, -wide + 74, -up, -wide, -8); poly(c, beam, wide, -up, wide - 74, -up, wide, -8);
    poly(c, '#7b5a3c', 176, 22, 218, 22, 218, 50, 176, 50); box(c, '#5d3f2a', 176, 34, 42, 2); for (const y of [28, 42]) box(c, '#cba76a', 194, y, 6, 2);
  } else {
    poly(c, '#7b5a3c', 178, 18, 216, 18, 214, 50, 180, 50); oval(c, '#e8dfcc', 197, 17, 15, 4.6); oval(c, '#9cc3cd', 197, 16.6, 12, 3);
    poly(c, '#e8dfcc', 200, 14, 210, 14, 211, 2, 199, 2);
  }
  c.restore();
}

/** The table by itself; what lies on it comes with the things. */
export function drawTable(c: Ctx, s: Room) {
  const { x, y, w, d } = TABLE, l = x - w / 2;
  c.save(); c.translate(s.x, s.y); c.scale(s.k, s.k);
  oval(c, '#2a1d1555', x, y + 24, w * 0.5, 7);
  for (const leg of [l + 6, l + w - 12]) box(c, '#4f3524', leg, y + d / 2, 6, 15);
  poly(c, '#c89a66', l + 6, y - d / 2, l + w - 6, y - d / 2, l + w, y + d / 2, l, y + d / 2); box(c, '#7d5838', l, y + d / 2, w, 5);
  oval(c, '#4d4440', LAMP.x, LAMP.y + 4, 5, 2); box(c, '#4d4440', LAMP.x - 3.4, LAMP.y - 1, 6.8, 5); poly(c, '#ffe2a0cc', LAMP.x - 3, LAMP.y - 1, LAMP.x + 3, LAMP.y - 1, LAMP.x + 2, LAMP.y - 11, LAMP.x - 2, LAMP.y - 11); box(c, '#4d4440', LAMP.x - 2.6, LAMP.y - 13, 5.2, 2.2);
  c.restore();
}

type Draw = (c: Ctx, n: number, clock: number) => void;
/** Every thing around its own place, so many of it as there are. */
const THINGS: Readonly<Record<Kind, Draw>> = {
  banner: (c, n) => {
    line(c, '#4f3524', 2.4, -18, -19, 18, -19);
    for (let i = Math.min(n, 2) - 1; i >= 0; i--) poly(c, i ? '#5c6f86' : '#8f3f3a', -14 + i * 7, -18, 11 + i * 7, -18, 11 + i * 7, 12, 5 + i * 7, 8, 1 + i * 7, 17, -4 + i * 7, 9, -9 + i * 7, 14, -14 + i * 7, 6);
    poly(c, '#d9b25c', -5, -10, -1, -14, 3, -10, -1, -1); line(c, '#6d2c2a', 0.9, -12, 2, -5, -3);
  },
  poster: (c, n) => { for (let i = Math.min(n, 3) - 1; i >= 0; i--) { c.save(); c.translate(i * 5 - 4, i * -3); c.rotate((i - 1) * 0.09); box(c, '#00000022', -9, -13, 20, 28); box(c, i ? '#d8c69c' : '#ecdcb4', -10, -14, 20, 28); box(c, '#8a4a3a', -6, -10, 12, 3); for (let r = 0; r < 4; r++) box(c, '#8c7a5a', -7, -3 + r * 4, 14 - (r % 2) * 4, 1); oval(c, '#a83f34', 5, 10, 2.4, 2.4); c.restore(); } },
  notes: (c, n) => {
    box(c, '#5d3f2a', -32, -20, 64, 40); box(c, '#b98f5e', -29.5, -17.5, 59, 35);
    for (let i = 0; i < Math.min(n, 10); i++) {
      c.save(); c.translate(-22 + (i % 5) * 11, i < 5 ? -8.5 : 7.5); c.rotate((((i * 37) % 9) - 4) * 0.035);
      box(c, '#00000022', -4, -5.4, 9.6, 12.6); box(c, ['#f4ead0', '#e9d9b4', '#dfe3d2'][i % 3]!, -4.8, -6.2, 9.6, 12.6);
      for (let r = 0; r < 3; r++) box(c, '#8c7a5a', -3.2, -2.4 + r * 2.8, 6.4 - (r % 2) * 2, 0.7);
      oval(c, ['#a83f34', '#3f6b86', '#5f7a3c'][i % 3]!, 0, -5.2, 1.2, 1.2); c.restore();
    }
  },
  map: (c, n) => {
    poly(c, '#00000022', -24, -16, 26, -15, 25, 18, -23, 17); poly(c, '#ead9ae', -25, -17, 25, -16, 24, 16, -24, 16);
    c.strokeStyle = '#9b8455'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 0, 19, 12.5, 0, 0, 2 * Math.PI); c.stroke();
    poly(c, '#b8c493', -12, 2, -5, -6, 3, -3, 2, 5, -6, 8); poly(c, '#c7b58a', 5, -7, 13, -5, 12, 2, 6, 1);
    line(c, '#8a5a34', 0.9, -13, 6, -4, 2, 3, 4, 10, -3);
    for (let i = 0; i < Math.min(n, 9); i++) oval(c, '#a83f34', -13 + ((i * 11) % 27), 7 - ((i * 7) % 15), 1.7, 1.7);
  },
  stone: (c) => { poly(c, '#6b6862', -8, 10, -9, 3, -3, -6, 5, -4, 9, 4, 8, 10); poly(c, '#918d84', -8, 3, -3, -6, 5, -4, 1, 3); line(c, '#4a4743', 0.9, -1, 3, 2, 9); },
  plate: (c, n) => { for (let i = Math.min(n, 3) - 1; i >= 0; i--) { box(c, i ? '#7b5a3c' : '#8a6242', -8 + i * 2.6, -9 + i * -2, 16, 20 + i * 2); } for (let r = 0; r < 3; r++) box(c, '#4f3524', -5, -4 + r * 4.4, 10, 1.1); },
  horn: (c) => { c.lineCap = 'round'; c.strokeStyle = '#6d5a43'; c.lineWidth = 7; c.beginPath(); c.moveTo(-9, 9); c.quadraticCurveTo(9, 10, 9, -9); c.stroke(); c.strokeStyle = '#d8c8a4'; c.lineWidth = 4.2; c.beginPath(); c.moveTo(-8, 8.5); c.quadraticCurveTo(8, 9, 9, -9); c.stroke(); box(c, '#a47a52', -14, 4, 6, 9); },
  // hung in the window, and stood against the wall
  bough: (c, _n, clock) => {
    line(c, '#5c4a3b', 2, -14, -4, -4, -6, 13, -3);
    for (const [x, y] of [[-10, -6], [2, -7], [10, -5]] as const) oval(c, '#6d8f55', x, y, 4.4, 2);
    for (const [i, x] of [-11, -4, 3, 10].entries()) for (let j = 0; j < 4; j++) oval(c, j % 2 ? '#b59bdc' : '#8a6cb8', x + Math.sin(clock / 1300 + i) * j * 0.3, -3 + j * 2.7, 2.5 - j * 0.4, 1.8 - j * 0.2);
  },
  tip: (c) => { oval(c, '#00000030', 1, 9, 10, 2.6); poly(c, '#a89a78', -6, 9, -3, -9, 2, -13, 7, 8); poly(c, '#efe5c9', -6, 9, -3, -9, 2, -13, 1, 9); line(c, '#7d725d', 0.9, -4, 2, 3, 0); },
  chest: (c) => { oval(c, '#00000030', 0, 14, 20, 4); poly(c, '#8a5a34', -16, 0, 16, 0, 15, 14, -15, 14); poly(c, '#6d4429', -16, -2, 16, -2, 18, -12, -14, -13); poly(c, '#2a1d15', -14, -1, 14, -1, 13, 3, -13, 3); for (const x of [-10, 8]) box(c, '#c79a4c', x, 0, 3, 14); box(c, '#e0b95e', -2.4, 1, 5, 5); },
  plan: (c) => { poly(c, '#00000022', -10, 4, 12, 4, 10, -3, -8, -3); poly(c, '#eee2c2', -11, 3, 11, 3, 9, -4, -9, -4); line(c, '#8f3f3a', 1, -6, 0, 0, -2, 5, 1); line(c, '#8c7a5a', 0.7, 0, -4, 0, 3); },
  cup: (c, n) => { for (let i = 0; i < Math.min(n, 4); i++) { const x = (i - (Math.min(n, 4) - 1) / 2) * 6.4, y = (i % 2) * 2.4; poly(c, ['#c9d6d8', '#c98f63', '#8aa07a', '#d9c07c'][i]!, x - 2.8, y - 4, x + 2.8, y - 4, x + 2.1, y + 2.6, x - 2.1, y + 2.6); oval(c, '#5a3a26', x, y - 4, 2.8, 1); } },
  ribbon: (c) => { poly(c, '#e9d2c6', -8, 4, 8, 4, 8, -5, -8, -5); poly(c, '#f6e7de', -8, -5, 8, -5, 6, -8.4, -6, -8.4); box(c, '#b8465a', -1.3, -8.4, 2.6, 12.4); poly(c, '#b8465a', 0, -8, -6, -12, -5, -7); poly(c, '#b8465a', 0, -8, 6, -12, 5, -7); },
  candle: (c, _n, clock) => { oval(c, '#7d6a4a', 0, 4, 5, 1.8); box(c, '#efe6cf', -1.8, -4, 3.6, 8); const l = Math.sin(clock / 150) * 0.6; poly(c, '#ffb42c', -1.6, -4, l, -10, 1.6, -4); },
};
const LAST_ON_TABLE = 4;
/** On the wall, on the shelf and on the floor (`table` false), or on the table. */
export function drawThings(c: Ctx, s: Room, things: readonly RoomThing[], table: boolean, clock: number) {
  const kinds = Object.keys(PLACE) as Kind[], on = (k: Kind) => kinds.indexOf(k) >= kinds.length - LAST_ON_TABLE;
  for (const t of things) if (on(t.kind) === table) {
    const p = thingAt(s, t.kind);
    c.save(); c.translate(p.x, p.y); c.scale(s.k, s.k); THINGS[t.kind](c, t.n, clock); c.restore();
  }
}
/** One's own weapon, leaning against the wall by the bed: a blade stands on its point, whatever has a shaft on its foot. */
const SHAFTS: readonly WeaponType[] = ['mace', 'spear', 'scythe', 'battleAxe'];
export function drawWeapon(c: Ctx, s: Room, weapon: WeaponType) {
  const p = at(s, -97, -11), k = s.k * 0.98;
  c.save(); c.translate(p.x, p.y); c.scale(k, k);
  c.rotate((SHAFTS.includes(weapon) ? 0 : Math.PI) - 0.66); c.translate(-19, -19);
  const path = new Path2D(WEAPON_PATHS[weapon]);
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = '#2d2a30'; c.lineWidth = 3.6; c.stroke(path); c.fillStyle = '#9fabb6'; c.fill(path); c.strokeStyle = '#dfe6ea'; c.lineWidth = 1.5; c.stroke(path);
  c.restore();
}

/** The hour in the room, and the light of the lamp once it is dark. */
export function drawLight(c: Ctx, s: Room, hour: Hour, look: RoomView['look'], clock: number) {
  const { w, h, k } = s, breath = 1 + Math.sin(clock / 210) * 0.03;
  c.save();
  if (hour === 'day' && look !== 'stone') {
    c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.16;
    const a = at(s, W.x, 0), b = at(s, W.x + W.w, 0), d = at(s, W.x + W.w + 74, 74), e = at(s, W.x + 34, 74);
    poly(c, '#fff3cf', a.x, a.y, b.x, b.y, d.x, d.y, e.x, e.y);
  } else {
    c.globalCompositeOperation = 'multiply'; c.fillStyle = hour === 'night' ? '#aaa2bf' : hour === 'dusk' ? '#e6cbb6' : '#d6d0d2'; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'screen';
    for (const [x, y, r] of look === 'stone' ? [[-146, -42, 130], [206, -42, 130], [LAMP.x, LAMP.y - 6, 190]] as const : [[LAMP.x, LAMP.y - 6, 250]] as const) {
      const p = at(s, x, y), g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * k * breath);
      g.addColorStop(0, '#c08a48a0'); g.addColorStop(0.35, '#a8703a5c'); g.addColorStop(1, '#a8703a00'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
  }
  c.restore();
}
/** A mark around the thing that is looked at. */
export function drawPicked(c: Ctx, s: Room, kind: Kind, clock: number) {
  const p = thingAt(s, kind), r = p.r + Math.sin(clock / 260) * 0.8 * s.k;
  c.save(); c.strokeStyle = '#1b2b3f99'; c.lineWidth = 4.4; c.beginPath(); c.arc(p.x, p.y, r, 0, 2 * Math.PI); c.stroke();
  c.strokeStyle = '#ffb42c'; c.lineWidth = 2.2; c.beginPath(); c.arc(p.x, p.y, r, 0, 2 * Math.PI); c.stroke(); c.restore();
}

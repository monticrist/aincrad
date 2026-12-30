type Ctx = CanvasRenderingContext2D;
export interface Point { x: number; y: number }

/**
 * The square before the labyrinth on the day of the meeting (A72), seen from the top of its steps: the map and the board below,
 * the steps coming up towards the viewer, the town and its windmills behind. Lengths are in units of `k`; `flat` is how much a
 * circle on the ground is pressed together.
 */
const ROWS = [118, 172, 230] as const, TREAD = 30, FLAT = 0.44, RISE = [0, 7, 15] as const;
const SEATS = [9, 11, 14] as const, FROM = 22, TO = 158;
export interface Square { w: number; h: number; k: number; x: number; y: number }

export function squareLayout(w: number, h: number): Square {
  const k = Math.min(w / 500, h / 232);
  return { w, h, k, x: w / 2, y: h * 0.47 };
}
/** Where one stands who speaks: by the map, or by the board next to it. */
export const speakerAt = (s: Square, board: number): Point => ({ x: s.x + (8 - 34 * board) * s.k, y: s.y + 10 * s.k });

export interface Seat extends Point { row: number }
/** The places on the steps in the order they fill: the middle of the lowest row first. */
export function seats(s: Square): Seat[] {
  return ROWS.flatMap((r, row) => Array.from({ length: SEATS[row]! }, (_, i) => i)
    .sort((a, b) => Math.abs(a - (SEATS[row]! - 1) / 2) - Math.abs(b - (SEATS[row]! - 1) / 2))
    .map((i) => {
      const a = ((FROM + (i * (TO - FROM)) / (SEATS[row]! - 1)) * Math.PI) / 180;
      return { row, x: s.x + Math.cos(a) * r * s.k, y: s.y + (Math.sin(a) * r * FLAT + RISE[row]!) * s.k };
    }));
}
export const seatScale = (s: Square, row: number) => s.k * (0.74 + row * 0.13);

function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath(); c.fill();
}
function box(c: Ctx, fill: string, x: number, y: number, w: number, h: number) { c.fillStyle = fill; c.fillRect(x, y, w, h); }

function house(c: Ctx, x: number, y: number, w: number, h: number, wall: string, roof: string) {
  box(c, wall, x, y - h, w, h);
  poly(c, roof, x - w * 0.1, y - h, x + w * 0.2, y - h - w * 0.36, x + w * 0.8, y - h - w * 0.36, x + w * 1.1, y - h);
  for (let i = 0; i < 2; i++) box(c, '#5f5a63', x + w * (0.22 + i * 0.38), y - h * 0.68, w * 0.16, h * 0.3);
}
/** A mill of the vale; its sails go round as slowly as the wind of a late afternoon. */
function mill(c: Ctx, x: number, y: number, size: number, turn: number) {
  c.save(); c.translate(x, y); c.scale(size, size);
  poly(c, '#d8cbb0', -11, 0, -7, -44, 7, -44, 11, 0); poly(c, '#b9a98b', 2, 0, 2, -44, 7, -44, 11, 0);
  poly(c, '#8c5545', -9, -43, 0, -57, 9, -43);
  box(c, '#5f5a63', -2.4, -26, 4.8, 7);
  c.translate(0, -46); c.rotate(turn);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    box(c, '#6a5240', -0.8, 0, 1.6, 36); box(c, '#f0e6cf', 0.8, 8, 7, 27);
    c.globalAlpha = 0.35; for (let j = 0; j < 4; j++) box(c, '#6a5240', 0.8, 14 + j * 6, 7, 0.9); c.globalAlpha = 1;
  }
  c.beginPath(); c.arc(0, 0, 2.6, 0, 2 * Math.PI); c.fillStyle = '#6a5240'; c.fill();
  c.restore();
}

/** The town behind the square, from its sky down to the foot of its houses. */
export function drawTown(c: Ctx, s: Square, clock: number) {
  const { w, k } = s, foot = s.y - 30 * k;
  mill(c, w * 0.13, foot - 8 * k, k * 1.25, clock / 4200);
  mill(c, w * 0.84, foot - 12 * k, k * 1.05, clock / 3700 + 0.6);
  const walls = ['#d9cdb4', '#cfc0a4', '#e0d5be', '#c9bb9f'], roofs = ['#9a5f4a', '#7f6a6f', '#a86f50', '#8a5a4c'];
  const step = 46 * k;
  for (let i = -1, x = (w / 2) % step - step * 1.5; x < w + step; x += step, i++) {
    const n = Math.abs(i * 7 + 3) % 4;
    house(c, x, foot + 4 * k, step * 0.86, (19 + ((i * i * 5 + 9) % 13)) * k, walls[n]!, roofs[(n + i * i) % 4]!);
  }
  // a low wall closes the square
  box(c, '#a79a80', 0, foot + 2 * k, w, 11 * k); box(c, '#c8bc9f', 0, foot + 1 * k, w, 3 * k);
}

/** The paving and the steps around whoever speaks, from the top one down. */
export function drawSteps(c: Ctx, s: Square) {
  const { w, h, k, x, y } = s;
  const back = y - 19 * k;
  box(c, '#b8ab90', 0, back, w, h);
  // the steps go half way round and end at the wall behind whoever speaks
  c.save(); c.beginPath(); c.rect(0, back, w, h); c.clip();
  const ring = (r: number, dy: number, fill: string) => { c.beginPath(); c.ellipse(x, y + dy * k, r * k, r * FLAT * k, 0, 0, 2 * Math.PI); c.fillStyle = fill; c.fill(); };
  for (let row = 2; row >= 0; row--) {
    const r = ROWS[row]! + TREAD * 0.62, dy = RISE[row]! + 6;
    ring(r + 2.5, dy + 1.5, '#d9ceb4');
    ring(r, dy, ['#a89a7e', '#afa186', '#b4a78c'][row]!);
    ring(r - TREAD + 3, dy - 2.4, '#8a7d65');
  }
  c.restore();
  const r0 = ROWS[0]! - TREAD * 0.38;
  ring(r0, 1, '#c6baa0');
  c.save(); c.beginPath(); c.ellipse(x, y + k, r0 * k, r0 * FLAT * k, 0, 0, 2 * Math.PI); c.clip();
  c.globalAlpha = 0.2; c.strokeStyle = '#6e634e'; c.lineWidth = k;
  for (const q of [0.34, 0.68]) { c.beginPath(); c.ellipse(x, y + k, r0 * q * k, r0 * q * FLAT * k, 0, 0, 2 * Math.PI); c.stroke(); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; c.beginPath(); c.moveTo(x, y + k); c.lineTo(x + Math.cos(a) * r0 * k, y + k + Math.sin(a) * r0 * FLAT * k); c.stroke(); }
  c.restore();
}

function panel(c: Ctx, at: Point, k: number, w: number, h: number, face: string, draw: () => void) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  c.beginPath(); c.ellipse(0, 1, w * 0.56, 4, 0, 0, 2 * Math.PI); c.fillStyle = '#2a2f3a40'; c.fill();
  for (const side of [-1, 1]) box(c, '#6a4c35', side * w * 0.42 - 1.6, -h - 12, 3.2, h + 13);
  box(c, '#7d5a3e', -w / 2 - 2, -h - 14, w + 4, h + 4); box(c, face, -w / 2, -h - 12, w, h);
  c.translate(-w / 2, -h - 12); draw();
  c.restore();
}
/** The map with the way up to the door, and the board with a line for everything one knows; it fills as it is read out (`shown` 0…1). */
export function drawPanels(c: Ctx, s: Square, lines: number, shown: number) {
  panel(c, { x: s.x + 42 * s.k, y: s.y - 6 * s.k }, s.k, 46, 33, '#eadfc0', () => {
    c.strokeStyle = '#9b8a66'; c.lineWidth = 0.9; c.beginPath(); c.ellipse(23, 17, 18, 12.5, 0, 0, 2 * Math.PI); c.stroke();
    c.strokeStyle = '#a4473a'; c.lineWidth = 1.5; c.setLineDash([3, 2]); c.beginPath(); c.moveTo(9, 24); c.quadraticCurveTo(17, 11, 23, 18); c.quadraticCurveTo(28, 24, 33, 11); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(30.5, 8.5); c.lineTo(35.5, 13.5); c.moveTo(35.5, 8.5); c.lineTo(30.5, 13.5); c.stroke();
  });
  panel(c, { x: s.x - 52 * s.k, y: s.y - 6 * s.k }, s.k, 42, 33, '#3d4a4a', () => {
    const n = Math.min(6, lines), at = shown * n;
    for (let i = 0; i < n; i++) {
      const part = Math.max(0, Math.min(1, at - i));
      if (part > 0) box(c, '#e9ecdf', 5, 5 + i * 4.6, (19 + ((i * 11) % 13)) * part, 1.7);
    }
  });
}

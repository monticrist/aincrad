import { hearth } from './campArt.ts';

type Ctx = CanvasRenderingContext2D;
export interface Point { x: number; y: number }

/**
 * The common room of an inn after dark (A73): a long table, the stairs up to the rooms, a window with the night in it, and the
 * hearth, before which two can go on sitting when the others have gone to bed. Lengths are in units of `k`, from the middle of the
 * line where the wall meets the floor.
 */
export interface Inn { w: number; h: number; k: number; x: number; y: number }
export function innLayout(w: number, h: number): Inn {
  const k = Math.max(w / 470, h / 235);
  return { w, h, k, x: w / 2, y: h * 0.44 };
}
const at = (s: Inn, x: number, y: number): Point => ({ x: s.x + x * s.k, y: s.y + y * s.k });
const TABLE = { x: -34, y: 58, w: 186, d: 26 } as const;
const HEARTH = { x: 146, y: 14 } as const;
export const hearthAt = (s: Inn) => at(s, HEARTH.x, HEARTH.y);
export const tableAt = (s: Inn) => at(s, TABLE.x, TABLE.y);

/** The places at the table in the order they fill, the player's own first: on the near bench, seen from behind. */
const PLACES: readonly (readonly [number, number])[] = [[-34, 97], [-34, 41], [-86, 42], [18, 42], [-84, 98], [16, 98], [72, 62], [-140, 62]];
export const placeAt = (s: Inn, i: number): Point => at(s, ...PLACES[i % PLACES.length]!);
/** Before the hearth: the player on the left, whoever tells something on the right. */
export const byHearth = (s: Inn, me: boolean): Point => at(s, HEARTH.x + (me ? -34 : 30), HEARTH.y + (me ? 34 : 27));

function box(c: Ctx, fill: string, x: number, y: number, w: number, h: number) { c.fillStyle = fill; c.fillRect(x, y, w, h); }
function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath(); c.fill();
}
function oval(c: Ctx, fill: string, x: number, y: number, rx: number, ry: number) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); c.fill(); }

/** The room without anybody in it. */
export function drawRoom(c: Ctx, s: Inn, clock: number) {
  // wider than the canvas: before the hearth, which stands at the side, the view goes past its edge
  const { w, h, k } = s, wide = w / k / 2 + HEARTH.x, up = s.y / k + 10, down = (h - s.y) / k + 10;
  c.save(); c.translate(s.x, s.y); c.scale(k, k);
  box(c, '#b99f78', -wide, -up, wide * 2, up);
  box(c, '#7c573a', -wide, 0, wide * 2, down);
  // boards of the floor, wider towards the viewer
  for (let i = 0, y = 0; y < down; i++, y += 7 + i * 1.6) {
    box(c, '#634330', -wide, y, wide * 2, 0.9);
    for (let j = -7; j < 8; j++) box(c, '#634330', j * 62 + ((i * 37) % 55) - 20, y, 1, 7 + i * 1.6);
  }
  box(c, '#7a5638', -wide, -26, wide * 2, 26); box(c, '#5d3f2a', -wide, -28, wide * 2, 3); box(c, '#4f3524', -wide, -2, wide * 2, 3);
  for (let x = -wide + 6; x < wide; x += 17) box(c, '#6a4830', x, -25, 1, 23);
  for (const x of [-206, -122, -34, 62, 220, 318]) box(c, '#5d3f2a', x, -up, 7, up - 28);
  box(c, '#5d3f2a', -wide, -84, wide * 2, 7);

  // the stairs up to the rooms
  for (let i = 0; i < 9; i++) { const x = -166 - i * 10, y = -i * 9.5; box(c, '#7a5638', x - 10, y - 9.5, 14, 11 + i * 9.5); box(c, '#a47a52', x - 11, y - 10.5, 15, 2.4); }
  poly(c, '#4f3524', -160, -26, -156, -26, -246, -112, -250, -112);

  // a window with the night in it
  c.save(); c.beginPath(); c.rect(-104, -76, 58, 42); c.clip();
  const night = c.createLinearGradient(0, -76, 0, -34);
  night.addColorStop(0, '#16274a'); night.addColorStop(1, '#3d5b86');
  c.fillStyle = night; c.fillRect(-104, -76, 58, 42);
  oval(c, '#f3ecd2', -62, -65, 4.6, 4.6);
  for (let i = 0; i < 13; i++) { c.globalAlpha = 0.45 + 0.4 * Math.sin(clock / 900 + i * 1.9); box(c, '#f3ecd2', -101 + ((i * 23) % 53), -74 + ((i * 11) % 27), 1.1, 1.1); }
  c.globalAlpha = 1;
  poly(c, '#1b2b3f', -104, -34, -104, -42, -92, -48, -80, -41, -68, -46, -56, -40, -46, -44, -46, -34);
  c.restore();
  c.strokeStyle = '#5d3f2a'; c.lineWidth = 3.4; c.strokeRect(-104, -76, 58, 42);
  box(c, '#5d3f2a', -76.4, -76, 2.4, 42); box(c, '#5d3f2a', -104, -56, 58, 2.4); box(c, '#a47a52', -107, -34, 64, 4);

  // shelves of the house
  for (const y of [-62, -44]) {
    box(c, '#5d3f2a', -16, y, 66, 3);
    for (let i = 0; i < 7; i++) box(c, ['#a65f43', '#6d8a78', '#cbb173', '#8296a8'][(i * 3 + (y === -44 ? 1 : 0)) % 4]!, -12 + i * 9, y - 8 - ((i * 5) % 4), 5.4, 8 + ((i * 5) % 4));
  }

  // the hearth and its chimney
  c.translate(HEARTH.x, HEARTH.y);
  poly(c, '#8d8a83', -38, -4, -38, -58, -24, -70, -24, -up, 24, -up, 24, -70, 38, -58, 38, -4);
  c.fillStyle = '#77746d';
  for (let r = 0; r < 10; r++) for (let i = 0; i < 6; i++) if ((r * 7 + i * 3) % 5 < 2) c.fillRect(-36 + i * 13 + (r % 2) * 6, -54 + r * 5.2, 9, 3.6);
  box(c, '#5d3f2a', -42, -52, 84, 5);
  c.fillStyle = '#2a211f'; c.beginPath(); c.moveTo(-23, 0); c.lineTo(-23, -28); c.quadraticCurveTo(0, -46, 23, -28); c.lineTo(23, 0); c.closePath(); c.fill();
  oval(c, '#6d6a64', 0, 1, 33, 6);
  c.restore();
  hearth(c, at(s, HEARTH.x, HEARTH.y - 3), k * 0.92, true, clock);
}

/** The table with what stands on it, a bowl for everybody who eats, and a candle. */
export function drawTable(c: Ctx, s: Inn, people: number, clock: number) {
  const { x, y, w, d } = TABLE, l = x - w / 2;
  c.save(); c.translate(s.x, s.y); c.scale(s.k, s.k);
  oval(c, '#2a1d1577', x, y + 25, w * 0.54, 11);
  for (const leg of [l + 8, l + w - 15]) box(c, '#4f3524', leg, y + d / 2, 7, 15);
  poly(c, '#d3a873', l + 7, y - d / 2, l + w - 7, y - d / 2, l + w, y + d / 2, l, y + d / 2);
  box(c, '#85603f', l, y + d / 2, w, 7);
  c.strokeStyle = '#b88c5a'; c.lineWidth = 0.9;
  for (const q of [0.34, 0.68]) { c.beginPath(); c.moveTo(l + 7 - 7 * q, y - d / 2 + d * q); c.lineTo(l + w - 7 + 7 * q, y - d / 2 + d * q); c.stroke(); }
  for (let i = 0; i < Math.min(people, 6); i++) {
    const [px, py] = PLACES[i]!, bx = px + 9, by = y + (py > y ? 7 : -7);
    oval(c, '#efe3c8', bx, by, 6, 2.8); oval(c, '#9a5a34', bx, by - 0.5, 4.5, 1.8);
  }
  for (const [bx, by] of [[-70, 1], [6, 0]] as const) { oval(c, '#7a5638', x + bx + 28, y + by, 9, 3.4); oval(c, '#c98f4e', x + bx + 26, y + by - 2, 4.6, 2.6); oval(c, '#b67d40', x + bx + 31, y + by - 1.6, 4.2, 2.4); }
  box(c, '#efe6cf', x + 46, y - 11, 3, 9);
  const lick = Math.sin(clock / 150) * 0.7;
  poly(c, '#ffb42c', x + 45.8, y - 11, x + 47.5 + lick, y - 18, x + 49.2, y - 11);
  c.restore();
}

/** The bench or stool under somebody, drawn before them. */
export function drawSeat(c: Ctx, p: Point, k: number) {
  c.save(); c.translate(p.x, p.y); c.scale(k, k);
  oval(c, '#2a1d1550', 0, 3, 13, 4.4); box(c, '#5d3f2a', -9, -3, 3, 7); box(c, '#5d3f2a', 6, -3, 3, 7); oval(c, '#8a6242', 0, -3, 12, 4.4);
  c.restore();
}

/** The dark of the room and the light of the fire and the candle in it. */
export function drawLight(c: Ctx, s: Inn, clock: number, near: number) {
  const { w, h, k } = s, breath = 1 + Math.sin(clock / 210) * 0.03 + Math.sin(clock / 97) * 0.02;
  c.save();
  c.globalCompositeOperation = 'multiply'; c.fillStyle = near > 0.5 ? '#7d7290' : '#a694a0'; c.fillRect(-w, -h, w * 3, h * 3);
  c.globalCompositeOperation = 'screen';
  const glow = (p: Point, r: number, inner: string) => {
    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * k * breath);
    g.addColorStop(0, inner); g.addColorStop(1, '#00000000');
    c.fillStyle = g; c.fillRect(-w, -h, w * 3, h * 3);
  };
  glow(at(s, HEARTH.x, HEARTH.y - 2), 150, '#c8702aa8');
  if (near < 0.99) glow(at(s, TABLE.x + 47, TABLE.y - 14), 96, '#b8803a80');
  c.restore();
}

/** Ground geometry shared by the combat engine and its boss rules. Pure. */
import type { AbilityShape } from '@aincrad/game-data';

export interface Vec { x: number; y: number }
export interface Area {
  shape: AbilityShape['shape'];
  x: number;
  y: number;
  /** facing, radians */
  dir: number;
  radius: number;
  angle?: number;
  width?: number;
}


export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleTo = (a: Vec, b: Vec) => Math.atan2(b.y - a.y, b.x - a.x);
export const angDiff = (a: number, b: number) => {
  let x = a - b;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x < -Math.PI) x += 2 * Math.PI;
  return Math.abs(x);
};

export function inArea(area: Area, p: Vec): boolean {
  const r = dist(area, p);
  if (area.shape === 'circle') return r <= area.radius;
  if (area.shape === 'cone') return r <= area.radius && (r < 0.3 || angDiff(angleTo(area, p), area.dir) <= ((area.angle ?? 60) * Math.PI) / 360);
  // line from the source along dir
  const dx = p.x - area.x;
  const dy = p.y - area.y;
  const along = dx * Math.cos(area.dir) + dy * Math.sin(area.dir);
  const across = Math.abs(-dx * Math.sin(area.dir) + dy * Math.cos(area.dir));
  return along >= -0.3 && along <= area.radius && across <= (area.width ?? 1.5) / 2;
}

/** Nearest point just outside the area, for a dodge. */
export function escapePoint(area: Area, p: Vec): Vec {
  if (area.shape === 'line') {
    const side = (-(p.x - area.x) * Math.sin(area.dir) + (p.y - area.y) * Math.cos(area.dir)) >= 0 ? 1 : -1;
    const off = (area.width ?? 1.5) / 2 + 0.8;
    const dx = p.x - area.x;
    const dy = p.y - area.y;
    const along = dx * Math.cos(area.dir) + dy * Math.sin(area.dir);
    return { x: area.x + along * Math.cos(area.dir) - side * off * Math.sin(area.dir), y: area.y + along * Math.sin(area.dir) + side * off * Math.cos(area.dir) };
  }
  const a = dist(area, p) < 0.2 ? area.dir + Math.PI : angleTo(area, p);
  const r = area.radius + 0.8;
  return { x: area.x + r * Math.cos(a), y: area.y + r * Math.sin(a) };
}

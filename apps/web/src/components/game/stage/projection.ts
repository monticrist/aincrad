/**
 * World (metres, the engine's field) ↔ screen projection for the animated combat stage.
 *
 * The same oblique 2.5D look as the hunting stage (`fieldLayout`): the approach axis (world x, toward the enemy)
 * rises to the upper right, depth (world y) falls to the lower right. Pure: no DOM, no clock.
 */

export interface Vec { x: number; y: number }

/** Screen offset of one metre along each world axis, before zoom. */
export const AXIS_X: Vec = { x: 0.94, y: -0.34 };
export const AXIS_Y: Vec = { x: 0.45, y: 0.55 };

/** Presentation-only camera: centre (world metres) and zoom (screen px per metre). */
export interface Camera { cx: number; cy: number; s: number }
export interface Viewport { w: number; h: number }

/** Character height of the shared renderer at scale 1 is ~60 px; a person is ~1.8 m. */
export const ACTOR_PX_PER_SCALE = 34;

export function project(cam: Camera, vp: Viewport, x: number, y: number): Vec {
  const dx = x - cam.cx;
  const dy = y - cam.cy;
  return { x: vp.w / 2 + (dx * AXIS_X.x + dy * AXIS_Y.x) * cam.s, y: vp.h / 2 + (dx * AXIS_X.y + dy * AXIS_Y.y) * cam.s };
}

const DET = AXIS_X.x * AXIS_Y.y - AXIS_Y.x * AXIS_X.y;

/** World direction that moves one screen pixel straight up per unit of zoom (camera framing). */
export const SCREEN_UP: Vec = { x: AXIS_Y.x / (AXIS_X.x * AXIS_Y.y - AXIS_Y.x * AXIS_X.y), y: -AXIS_X.x / (AXIS_X.x * AXIS_Y.y - AXIS_Y.x * AXIS_X.y) };

/** Inverse of `project` on the ground plane (used for picking destinations on the animated view). */
export function unproject(cam: Camera, vp: Viewport, sx: number, sy: number): Vec {
  const px = (sx - vp.w / 2) / cam.s;
  const py = (sy - vp.h / 2) / cam.s;
  return { x: cam.cx + (px * AXIS_Y.y - py * AXIS_Y.x) / DET, y: cam.cy + (py * AXIS_X.x - px * AXIS_X.y) / DET };
}

/** Screen-space size (in metres × zoom) of a world box, used to fit the camera. */
function extent(w: number, h: number): Vec {
  const xs = [0, w * AXIS_X.x, h * AXIS_Y.x, w * AXIS_X.x + h * AXIS_Y.x];
  const ys = [0, w * AXIS_X.y, h * AXIS_Y.y, w * AXIS_X.y + h * AXIS_Y.y];
  return { x: Math.max(...xs) - Math.min(...xs), y: Math.max(...ys) - Math.min(...ys) };
}

/** Camera that shows a world rectangle, leaving headroom above for standing characters. */
export function fitCamera(vp: Viewport, box: { x0: number; y0: number; x1: number; y1: number }, pad = 1.5, minS = 4, maxS = 140): Camera {
  const w = Math.max(2, box.x1 - box.x0 + pad * 2);
  const h = Math.max(2, box.y1 - box.y0 + pad * 2);
  const e = extent(w, h);
  // ~2 m of headroom (a standing character) above the top corner
  const s = Math.max(minS, Math.min(maxS, vp.w / e.x, (vp.h * 0.9) / (e.y + 2.2)));
  return { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2 - 0.6, s };
}

/** Shared renderer scale for a given zoom. */
export const actorScale = (s: number) => s / ACTOR_PX_PER_SCALE;

export type Lod = 'primary' | 'nearby' | 'distant';

/** Zoom-dependent level of detail (presentation only). */
export function lodFor(s: number, crowd: number): Lod {
  const k = actorScale(s);
  // a crowded overview drops to the next tier earlier to keep frames inside budget
  const shift = crowd > 24 ? 0.08 : 0;
  if (k >= 0.62 + shift) return 'primary';
  if (k >= 0.3 + shift) return 'nearby';
  return 'distant';
}

/** Screen-space cull: is a standing figure at `p` (ground point) possibly visible? */
export function visible(p: Vec, vp: Viewport, s: number, margin = 1): boolean {
  const k = actorScale(s);
  const half = 40 * k * margin + 8;
  // feet at p; the figure (and its HP bar) rises ~80 px × scale above them
  return p.x > -half && p.x < vp.w + half && p.y > -8 && p.y - 80 * k * margin < vp.h;
}

/**
 * Boss attack trajectories (combat-1.7): one definition of where a weapon is at each moment of an attack, shared by
 * the authoritative simulation (sequential contacts, sweep.ts) and every renderer (directional telegraph, the axe
 * itself). Pure and deterministic; nothing here is hidden: a trajectory is what the warning shows.
 *
 * Coordinates are world metres with y pointing south, so a positive angle turns clockwise seen from above. A unit
 * facing `dir` has its right hand at `dir + π/2`. Every attack is authored in the attacker's local frame (relative to
 * its committed facing) and converted here; nothing depends on the screen.
 *
 *   sweepRL   a horizontal swing from the attacker's right side to its left (a right-handed forehand)
 *   sweepLR   the reverse swing, left to right (a backhand, only after a swing that left the weapon on the left)
 *   spin      a full turn, starting where a right-handed weapon is drawn back (its right side) and sweeping forehand
 *   radial    a front expanding outward from the origin (ground shock, overhead impact on a circle or a cone)
 *   thrust    a front travelling along a line (a thrust, a charge, an overhead chop along its length)
 *
 * The weapon's progress follows an authored motion curve (acceleration and deceleration); the same curve drives the
 * warning line and the strike, so what is shown and what resolves never disagree.
 */

export type TrajectoryKind = 'sweepRL' | 'sweepLR' | 'spin' | 'radial' | 'thrust';
export type MotionCurve = 'smoothstep' | 'linear' | 'easeOut' | 'easeIn';

/** An attack's path in world space with its timeline in ticks (what the telegraph event carries). */
export interface TrajectoryView {
  kind: TrajectoryKind;
  /** origin of the weapon (the attacker's centre, or the landing point of a leap) */
  x: number;
  y: number;
  /** committed facing (rad); locked for the whole attack */
  dir: number;
  /** sweep: world angle where the weapon starts, and the signed angle it travels (negative: right to left) */
  a0: number;
  sweep: number;
  /** half-angle of a cone (rad) or half-width of a line (m) the front covers; 0 for a full circle */
  half: number;
  /** the weapon's reach: from r0 (its inner end) to r1 (its tip), m */
  r0: number;
  r1: number;
  curve: MotionCurve;
  /** timeline (ticks, absolute): telegraph start, area fully unfolded, warning complete (the strike starts), strike end */
  start: number;
  unfolded: number;
  warned: number;
  end: number;
}

const TAU = Math.PI * 2;

/** Progress of the weapon along its path at time fraction `t` (0..1). */
export function curveAt(curve: MotionCurve, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (curve) {
    case 'linear': return x;
    case 'easeOut': return 1 - (1 - x) * (1 - x);
    case 'easeIn': return x * x;
    default: return x * x * (3 - 2 * x);
  }
}

/** Inverse of `curveAt` (time fraction at which progress reaches `p`), by bisection: monotone curves only, deterministic. */
export function curveInverse(curve: MotionCurve, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (curve === 'linear') return p;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (curveAt(curve, mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Rate of progress (d progress / d time fraction) at time fraction t: for angular velocity readouts. */
export function curveRate(curve: MotionCurve, t: number): number {
  const h = 1e-3;
  return (curveAt(curve, Math.min(1, t + h)) - curveAt(curve, Math.max(0, t - h))) / (Math.min(1, t + h) - Math.max(0, t - h));
}

const wrap = (a: number) => { let x = a % TAU; if (x > Math.PI) x -= TAU; if (x <= -Math.PI) x += TAU; return x; };
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** A sweep's world start angle and signed travel for a kind, a committed facing and a cone half-angle. */
export function sweepAngles(kind: TrajectoryKind, dir: number, half: number): { a0: number; sweep: number } {
  if (kind === 'sweepRL') return { a0: dir + half, sweep: -2 * half };
  if (kind === 'sweepLR') return { a0: dir - half, sweep: 2 * half };
  if (kind === 'spin') return { a0: dir + Math.PI / 2, sweep: -TAU };
  return { a0: dir, sweep: 0 };
}

export const isSweep = (k: TrajectoryKind) => k === 'sweepRL' || k === 'sweepLR' || k === 'spin';

/** The weapon at path progress p (0..1): a sweep's blade angle, or a front's distance from the origin. */
export function weaponAt(tr: Pick<TrajectoryView, 'kind' | 'a0' | 'sweep' | 'r0' | 'r1'>, p: number): { angle: number; front: number } {
  if (isSweep(tr.kind)) return { angle: tr.a0 + tr.sweep * p, front: tr.r1 };
  return { angle: tr.a0, front: tr.r0 + (tr.r1 - tr.r0) * p };
}

/** Path progress at a (fractional) tick: 0 until the strike starts, 1 once it has ended. */
export function strikeProgress(tr: TrajectoryView, tick: number): number {
  if (tick <= tr.warned) return 0;
  if (tick >= tr.end) return 1;
  return curveAt(tr.curve, (tick - tr.warned) / (tr.end - tr.warned));
}

/** The warning's progress at a tick: the same path previewed between `unfolded` and `warned` with the same curve. */
export function warningProgress(tr: TrajectoryView, tick: number): number {
  if (tick <= tr.unfolded) return 0;
  if (tick >= tr.warned) return 1;
  return curveAt(tr.curve, (tick - tr.unfolded) / (tr.warned - tr.unfolded));
}

/**
 * Path progress (0..1) at which the weapon first touches a body of radius `rb` at `p`, or null if the path misses it.
 * Sweeps: the blade (a segment from r0 to r1 at the current angle) reaches the body's leading edge. Fronts: the front
 * reaches the near side of the body within the covered sector or lane.
 */
export function contactProgress(tr: Pick<TrajectoryView, 'kind' | 'x' | 'y' | 'dir' | 'a0' | 'sweep' | 'half' | 'r0' | 'r1'>, p: { x: number; y: number }, rb: number): number | null {
  const dx = p.x - tr.x, dy = p.y - tr.y;
  const d = Math.hypot(dx, dy);
  if (tr.kind === 'thrust') {
    const along = dx * Math.cos(tr.dir) + dy * Math.sin(tr.dir);
    const lateral = Math.abs(-dx * Math.sin(tr.dir) + dy * Math.cos(tr.dir));
    if (lateral > tr.half + rb || along + rb < tr.r0 || along - rb > tr.r1) return null;
    return Math.min(1, Math.max(0, (along - rb - tr.r0) / Math.max(1e-6, tr.r1 - tr.r0)));
  }
  if (d - rb > tr.r1 || d + rb < tr.r0) return null;
  const phi = Math.atan2(dy, dx);
  const alpha = d <= rb ? Math.PI : Math.asin(Math.min(1, rb / d));
  if (tr.kind === 'radial') {
    if (tr.half > 0 && Math.abs(wrap(phi - tr.dir)) > tr.half + alpha) return null;
    return Math.min(1, Math.max(0, (d - rb - tr.r0) / Math.max(1e-6, tr.r1 - tr.r0)));
  }
  // a sweep: angular travel from the start to the body's leading edge
  const total = Math.abs(tr.sweep);
  if (alpha >= Math.PI) return 0;
  const rel = tr.sweep < 0 ? wrap(tr.a0 - phi) : wrap(phi - tr.a0);
  // the body already straddles the starting blade
  if (Math.abs(rel) <= alpha) return 0;
  const travel = mod(rel - alpha, TAU);
  return travel <= total ? travel / total : null;
}

/** Ticks (fractional, absolute) at which the weapon reaches path progress p. */
export function contactTick(tr: TrajectoryView, p: number): number {
  return tr.warned + curveInverse(tr.curve, p) * (tr.end - tr.warned);
}

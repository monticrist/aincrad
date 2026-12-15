import { BALANCE } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';
import { angDiff, angleTo, dist, type Vec } from './geometry.ts';

/**
 * R1.6b Phase A: physical occupancy, shared by every engine. Pure geometry over bodies (position + radius); the
 * spatial tick engine uses it directly (rules combat-1.2), the hunting bout timeline through its engagement-space
 * adapter (`ringPlaces`). No forces: movement chooses a free heading or waits; a residual overlap (a boss landing on
 * a fighter) is settled by a small bounded correction.
 */

const O = BALANCE.combat.occupancy;
const BASE = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const over = (a: Attributes | undefined, k: keyof Attributes) => (a ? a[k] - BASE : 0);

export interface Body {
  id: string;
  side: 'ally' | 'enemy';
  pos: Vec;
  monsterId: string | null;
  weaponType?: string;
  reach: number;
}

export function bodyRadius(b: Pick<Body, 'side' | 'monsterId'>): number {
  if (b.side === 'ally') return O.allyBody;
  return O.monsterBody[b.monsterId ?? ''] ?? O.monsterBodyDefault;
}

/** Centre distance from which `a` strikes `b`: authored reach, plus what bodies larger than the reference add. */
export function reachTo(a: Body, b: Body): number {
  return a.reach + Math.max(0, bodyRadius(a) - O.refBody) + Math.max(0, bodyRadius(b) - O.refBody);
}

/** Lateral room on the engagement ring the weapon needs. */
export function swingRoom(b: Body, formation?: string): number {
  const w = O.swing[b.side === 'enemy' ? 'monster' : b.weaponType ?? ''] ?? O.swing.oneHandedSword!;
  return w * (O.formationRoom[formation ?? 'line'] ?? 1);
}

export function clearanceOf(b: Body): number {
  return O.clearance[b.side === 'enemy' ? 'monster' : b.weaponType ?? ''] ?? 1;
}

/** Bodies `a` overlaps when standing at `p` (closer than the two radii, less a hair). */
export function overlaps<T extends Body>(a: Body, p: Vec, others: readonly T[]): T | null {
  const ra = bodyRadius(a);
  for (const o of others) {
    if (o.id === a.id) continue;
    const d = dist(p, o.pos);
    // standing inside a body is allowed only while moving out of it (never deeper)
    if (d < ra + bodyRadius(o) - 0.02 && d < dist(a.pos, o.pos) + 1e-9) return o;
  }
  return null;
}

/**
 * The first body standing on the strike line from `a` to `t`, if any. A line clears a body when it passes beyond
 * `clearance` × its radius (a sword's swing needs the full width, a spear thrust slips past a shoulder).
 */
export function strikeBlocker<T extends Body>(a: Body, t: Body, others: readonly T[]): T | null {
  const len = dist(a.pos, t.pos);
  if (len < 1e-6) return null;
  const ux = (t.pos.x - a.pos.x) / len, uy = (t.pos.y - a.pos.y) / len;
  const end = len - bodyRadius(t);
  const c = clearanceOf(a);
  for (const o of others) {
    if (o.id === a.id || o.id === t.id) continue;
    const ox = o.pos.x - a.pos.x, oy = o.pos.y - a.pos.y;
    const along = ox * ux + oy * uy;
    if (along <= bodyRadius(a) * 0.5 || along >= end) continue;
    const across = Math.abs(ox * uy - oy * ux);
    if (across < bodyRadius(o) * c) return o;
  }
  return null;
}

/**
 * One movement step toward `goal` that keeps clear of other bodies: straight if free, else the smallest detour
 * that still gains ground, trying the side it used last first (no left-right oscillation). Returns the new position,
 * or null when every heading is blocked (the caller waits; it never pushes).
 */
/**
 * combat-1.5: rules identical to combat-1.4, plus a way out for a withdrawal blocked by bodies. Before, a withdrawing
 * fighter only took steps that gained ground toward the exit, so enemies standing between it and the exit held it in
 * place until the battle timed out (R1.6b Phase E finding).
 */
export const WITHDRAW_RULES_VERSION = 'combat-1.5';

/**
 * A waypoint around the bodies in the way of a withdrawal: a straight run that no body crosses, chosen for the
 * shortest way to the exit line (x = 0) through it. Null when every run is closed.
 */
export function withdrawWaypoint(a: Body, others: readonly Body[], field: { w: number; h: number }): Vec | null {
  let best: { p: Vec; cost: number } | null = null;
  for (let k = 0; k < 16; k++) {
    const th = (k * Math.PI) / 8;
    const c = Math.cos(th), s = Math.sin(th);
    for (const m of [1.2, 2.4, 3.6, 4.8]) {
      const q = { x: a.pos.x + c * m, y: a.pos.y + s * m };
      if (q.x < 0 || q.y < 0.4 || q.x > field.w - 0.4 || q.y > field.h - 0.4) break;
      // a body ahead whose edge comes within this fighter's width of the run (end point included)
      const crossed = others.some((b) => {
        const along = (b.pos.x - a.pos.x) * c + (b.pos.y - a.pos.y) * s;
        if (along <= 0) return false;
        const k2 = Math.min(along, m);
        return dist(b.pos, { x: a.pos.x + c * k2, y: a.pos.y + s * k2 }) < bodyRadius(a) + bodyRadius(b);
      });
      if (crossed) break;
      const cost = m + q.x;
      if (!best || cost < best.cost - 1e-9) best = { p: q, cost };
    }
  }
  return best?.p ?? null;
}

export function freeStep(a: Body, goal: Vec, step: number, others: readonly Body[], field: { w: number; h: number }, side: 1 | -1, maxDetour = Infinity): { p: Vec; side: 1 | -1 } | null {
  const base = angleTo(a.pos, goal);
  const d0 = dist(a.pos, goal);
  const at = (th: number): Vec => ({
    x: clamp(a.pos.x + step * Math.cos(th), 0, field.w), y: clamp(a.pos.y + step * Math.sin(th), 0, field.h),
  });
  if (!overlaps(a, at(base), others)) return { p: at(base), side };
  for (const k of O.detours) {
    if (k > maxDetour) break;
    for (const sgn of [side, (-side) as 1 | -1]) {
      const p = at(base + sgn * k);
      // a detour must still gain ground, except the widest which may only sidestep
      const gain = d0 - dist(p, goal);
      if (gain < (k < 1.3 ? step * 0.15 : -step * 0.1)) continue;
      if (!overlaps(a, p, others)) return { p, side: sgn };
    }
  }
  return null;
}

/** Settle a residual overlap by moving `a` out by at most `settle` metres (the other body stays). */
export function settleStep(a: Body, o: Body, field: { w: number; h: number }): Vec | null {
  const d = dist(a.pos, o.pos);
  const need = bodyRadius(a) + bodyRadius(o) - d;
  if (need <= 0.005) return null;
  const th = d > 1e-6 ? angleTo(o.pos, a.pos) : (a.id < o.id ? 0 : Math.PI);
  const m = Math.min(O.settle, need);
  return { x: clamp(a.pos.x + m * Math.cos(th), 0, field.w), y: clamp(a.pos.y + m * Math.sin(th), 0, field.h) };
}

/** Ticks blocked before a fighter looks for another place (spatial awareness). */
export function rethinkTicks(a: Attributes | undefined): number {
  return Math.round(clamp(O.rethinkTicks + O.rethinkPerPoint * over(a, 'spatialAwareness'), O.rethinkMin, O.rethinkMax));
}

/** How close to the ideal ring a fighter stands (distance sense = parrying): 1 = exact, below 1 a little short. */
export function ringJudgement(a: Attributes | undefined): number {
  return clamp(1 + O.ringErrPerPoint * Math.min(0, over(a, 'parrying')), 0.85, 1);
}

/** Chance a fighter gives its place to an ally with a better attack (cooperation, composure as restraint). */
export function giveWayChance(a: Attributes | undefined): number {
  return clamp(O.giveWay + O.giveWayPerPoint * (over(a, 'cooperation') + over(a, 'composure')) / 2, 0.05, 0.95);
}

/**
 * How many fighters of a weapon fit around a body on the first ring (engagement space), and how many more a long
 * weapon may add from behind. The abstract engagement-space model for engines without positions.
 */
export function ringPlaces(targetBody: number, weaponReach: number, room: number): number {
  const r = targetBody + Math.max(0.3, weaponReach * 0.85 - O.refBody);
  return Math.max(1, Math.floor((2 * Math.PI * r) / room));
}

export interface Place { at: Vec; theta: number; ring: 1 | 2; wait: boolean }

/** A neighbour on the engagement ring: where it is (or has claimed to be) and the room its weapon takes. */
export interface Holder { theta: number; r: number; room: number }

/**
 * A place to strike `t` from: the nearest free angle on the first ring; for a long weapon with the first ring full,
 * a place on a second ring with a clear strike line; else a place to wait just outside. Free means: the arc the
 * weapon needs does not overlap a neighbour's, the spot is in the field, and no other body stands on it.
 */
export function choosePlace(o: {
  a: Body; t: Body; room: number; holders: readonly Holder[]; bodies: readonly Body[]; field: { w: number; h: number };
  bias?: number; judge?: number; prefer?: number; waiting?: readonly Vec[];
}): Place {
  const { a, t } = o;
  const reach = reachTo(a, t);
  const r1 = Math.max(bodyRadius(a) + bodyRadius(t) + 0.05, reach * 0.85 * (o.judge ?? 1));
  const theta0 = o.prefer ?? angleTo(t.pos, a.pos);
  const inField = (p: Vec) => p.x >= 0.3 && p.y >= 0.3 && p.x <= o.field.w - 0.3 && p.y <= o.field.h - 0.3;
  const spot = (th: number, r: number): Vec => ({ x: t.pos.x + Math.cos(th) * r, y: t.pos.y + Math.sin(th) * r });
  const standing = o.bodies.filter((b) => b.id !== a.id && b.id !== t.id);
  const freeAt = (th: number, r: number) => {
    const p = spot(th, r);
    if (!inField(p)) return false;
    for (const h of o.holders) {
      const sameRing = Math.abs(h.r - r) < bodyRadius(a) * 2;
      if (sameRing && angDiff(h.theta, th) * Math.min(r, h.r) < (o.room + h.room) / 2) return false;
    }
    return standing.every((b) => dist(b.pos, p) >= bodyRadius(a) + bodyRadius(b) - 0.02);
  };
  const sweep = (r: number, ok: (th: number) => boolean): number | null => {
    const stepA = Math.max(0.08, (o.room / 2) / r);
    for (let k = 0; k <= 40; k++) {
      const th = theta0 + stepA * Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (o.bias ?? 1);
      if (ok(th)) return th;
    }
    return null;
  };
  const th1 = sweep(r1, (th) => freeAt(th, r1));
  if (th1 !== null) return { at: spot(th1, r1), theta: th1, ring: 1, wait: false };
  if (a.reach >= O.secondRingReach) {
    const r2 = r1 + bodyRadius(a) * 2 + 0.15;
    if (r2 <= reach - 0.05) {
      const th2 = sweep(r2, (th) => freeAt(th, r2) && !strikeBlocker({ ...a, pos: spot(th, r2) }, t, o.bodies));
      if (th2 !== null) return { at: spot(th2, r2), theta: th2, ring: 2, wait: false };
    }
  }
  const rw = r1 + O.waitStandoff;
  const w = freeSpotNear({ a, center: t.pos, r: rw, theta: theta0, bodies: o.bodies, taken: o.waiting ?? [], field: o.field, ignore: t.id });
  return { at: w.at, theta: w.theta, ring: 1, wait: true };
}

/**
 * A free spot to stand near (`r`, `theta`) around `center`: no body on it and no other waiter's spot, trying the
 * nearest angles first and then a little further out. Waiting fighters spread out instead of piling up on one spot.
 */
export function freeSpotNear(o: {
  a: Body; center: Vec; r: number; theta: number; bodies: readonly Body[]; taken: readonly Vec[]; field: { w: number; h: number }; ignore?: string;
}): { at: Vec; theta: number } {
  const ra = bodyRadius(o.a);
  const inField = (p: Vec) => p.x >= 0.3 && p.y >= 0.3 && p.x <= o.field.w - 0.3 && p.y <= o.field.h - 0.3;
  for (let ring = 0; ring < 4; ring++) {
    const r = o.r + ring * ra * 2.4;
    const stepA = (ra * 2.2) / r;
    for (let k = 0; k <= 30; k++) {
      const th = o.theta + stepA * Math.ceil(k / 2) * (k % 2 ? 1 : -1);
      const p = { x: o.center.x + Math.cos(th) * r, y: o.center.y + Math.sin(th) * r };
      if (!inField(p)) continue;
      if (o.taken.some((q) => dist(q, p) < ra * 2.1)) continue;
      if (o.bodies.some((b) => b.id !== o.a.id && b.id !== o.ignore && dist(b.pos, p) < ra + bodyRadius(b) - 0.02)) continue;
      return { at: p, theta: th };
    }
  }
  return { at: { x: o.center.x + Math.cos(o.theta) * o.r, y: o.center.y + Math.sin(o.theta) * o.r }, theta: o.theta };
}

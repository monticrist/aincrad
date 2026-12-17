import { BALANCE } from '@aincrad/game-data';
import type { CombatEvent, CombatInit, CombatState, Unit } from './combat.ts';
import { isDefender } from './front.ts';
import { dist, type Vec } from './geometry.ts';
import { bodyRadius } from './occupancy.ts';
import type { Rng } from './rng.ts';

/**
 * combat-1.9: a raid boss does not walk, it bounds.
 *
 * It closes in hop by hop (a random length, never past its reach), each bound fast in the air and followed by a short
 * landing. A standing defender in front, on its path, stops the bound short: the line holds and meets it. With no line
 * in front, it lands among the fighters behind, knocking them aside and shaking their parties: the formation breaks.
 *
 * It dislikes being pressed against a wall: each landing point is pulled off the walls near it, and a boss standing
 * close to a wall between its patterns bounds back towards the room.
 *
 * Deterministic: hop lengths come from the combat stream (the boss's own action), positions from fixed arithmetic.
 */

const TICK = BALANCE.combat.tickMs;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const J = () => BALANCE.combat.calibration.leap;

export interface BoundState {
  from: Vec;
  to: Vec;
  /** take-off and touch-down ticks; the landing pause ends at `until` */
  start: number;
  land: number;
  until: number;
  /** the defender whose line stopped it short */
  held?: string;
  landed?: boolean;
}

export interface LeapSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly t: number;
  readonly rng: Rng;
  allies(): Unit[];
  ev(e: CombatEvent): void;
}

/** How far the nearest wall is (m). */
function wallGap(sim: LeapSim, p: Vec): number {
  const { w, h } = sim.init.field;
  return Math.min(p.x, p.y, w - p.x, h - p.y);
}

/** A landing point pulled off the walls within `wallM` (by `wallWeight` × how deep it would be), kept on the field. */
function offWalls(sim: LeapSim, e: Unit, p: Vec): Vec {
  const L = J();
  const { w, h } = sim.init.field;
  const push = (gap: number) => (gap < L.wallM ? L.wallWeight * (L.wallM - gap) : 0);
  const r = bodyRadius(e) + 0.2;
  return {
    x: clamp(p.x + push(p.x) - push(w - p.x), r, w - r),
    y: clamp(p.y + push(p.y) - push(h - p.y), r, h - r),
  };
}

/**
 * The first standing defender on the path in front, or standing where it would come down (within the boss's reach of the
 * landing: the one it bounds at, squared up to it): where the bound stops short of it (null: the way is open).
 */
function lineOn(sim: LeapSim, e: Unit, from: Vec, to: Vec): { at: Vec; by: Unit } | null {
  const len = dist(from, to);
  if (len < 0.01) return null;
  const ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
  let best: { s: number; by: Unit } | null = null;
  for (const d of sim.allies()) {
    if (!isDefender(d) || d.state !== 'active') continue;
    const rx = d.pos.x - from.x, ry = d.pos.y - from.y;
    const along = rx * ux + ry * uy;
    const side = Math.abs(rx * uy - ry * ux);
    const room = bodyRadius(e) + bodyRadius(d) + 0.05;
    if (along <= 0 || along > len + Math.max(room, e.reach) || side > J().lineM + room) continue;
    const stop = Math.min(len, along - room);
    if (!best || stop < best.s) best = { s: stop, by: d };
  }
  if (!best) return null;
  const s = Math.max(0, best.s);
  return { at: { x: from.x + ux * s, y: from.y + uy * s }, by: best.by };
}

/** Takes off towards `aim`, at most `maxM`; false when there is too little room to bound (it walks instead). */
function takeOff(sim: LeapSim, e: Unit, aim: Vec, maxM: number): boolean {
  const L = J();
  const d = dist(e.pos, aim);
  const len = Math.min(maxM, L.hopM[0] + sim.rng.next() * (L.hopM[1] - L.hopM[0]), d);
  if (len < 0.6) return false;
  const from = { ...e.pos };
  let to = offWalls(sim, e, { x: from.x + ((aim.x - from.x) / d) * len, y: from.y + ((aim.y - from.y) / d) * len });
  // the wall pull can take most of a bound back (a target standing against the wall): too little left to leap, it steps
  if (dist(from, to) < L.minHopM) return false;
  const line = lineOn(sim, e, from, to);
  if (line) {
    // the line holds: it comes down in front of the defender (no bound at all when it is already there)
    if (dist(from, line.at) < 0.3) return false;
    to = line.at;
  }
  const start = sim.t;
  const land = start + ticks(L.airMs);
  (e.flow ??= {}).bound = { from, to, start, land, until: land + ticks(L.landMs), ...(line ? { held: line.by.id } : {}) };
  e.facing = Math.atan2(to.y - from.y, to.x - from.x);
  sim.ev({
    t: sim.t, k: 'bound', u: e.id, x: Math.round(from.x * 10) / 10, y: Math.round(from.y * 10) / 10,
    tx: Math.round(to.x * 10) / 10, ty: Math.round(to.y * 10) / 10, ms: L.airMs, ...(line ? { held: line.by.id } : {}),
  });
  return true;
}

/** Touch-down with no line in front: those it lands among are thrown aside and rocked; their parties are shaken. */
function crash(sim: LeapSim, e: Unit, b: BoundState) {
  if (b.held) return;
  const L = J();
  const { w, h } = sim.init.field;
  const hit = sim.allies().filter((u) => dist(u.pos, b.to) <= L.crashRadius + bodyRadius(u));
  const parties = new Set<string>();
  for (const u of hit) {
    const d = Math.max(0.01, dist(u.pos, b.to));
    const ax = (u.pos.x - b.to.x) / d, ay = (u.pos.y - b.to.y) / d;
    const m = L.crashKnockM * (1 - 0.4 * Math.min(1, d / L.crashRadius));
    u.pos = { x: clamp(u.pos.x + ax * m, 0.3, w - 0.3), y: clamp(u.pos.y + ay * m, 0.3, h - 0.3) };
    // an action still being prepared is lost (a committed technique carries on)
    if (u.act && u.act.phase === 'prep' && !(u.act.assault?.stage === 'committed')) u.act = null;
    u.holdUntil = Math.max(u.holdUntil, sim.t + ticks(L.crashStunMs));
    u.dodgeTo = null;
    u.stats.crashed = (u.stats.crashed ?? 0) + 1;
    u.stats.knocked = (u.stats.knocked ?? 0) + 1;
    sim.ev({ t: sim.t, k: 'knock', u: u.id, by: e.id, m: Math.round(m * 100) / 100, ms: L.crashStunMs });
    if (u.partyId) parties.add(u.partyId);
  }
  const morale = sim.s.cohesion?.morale;
  if (morale) for (const p of parties) morale[p] = clamp((morale[p] ?? 0.5) - L.crashMorale, 0, 1);
  if (hit.length) sim.ev({ t: sim.t, k: 'bound', u: e.id, x: Math.round(b.to.x * 10) / 10, y: Math.round(b.to.y * 10) / 10,
    tx: Math.round(b.to.x * 10) / 10, ty: Math.round(b.to.y * 10) / 10, ms: 0, crash: hit.length });
}

/**
 * One tick of a bound under way: in the air it moves along its arc's ground track, then it lands and pauses. True while
 * the bound (or its landing) takes the boss's turn.
 */
export function boundTick(sim: LeapSim, e: Unit): boolean {
  const b = e.flow?.bound;
  if (!b) return false;
  if (sim.t < b.land) {
    const k = (sim.t - b.start) / Math.max(1, b.land - b.start);
    e.pos = { x: b.from.x + (b.to.x - b.from.x) * k, y: b.from.y + (b.to.y - b.from.y) * k };
    return true;
  }
  if (!b.landed) {
    b.landed = true;
    e.pos = { ...b.to };
    crash(sim, e, b);
  }
  if (sim.t < b.until) return true;
  e.flow!.bound = undefined;
  return false;
}

/** Closes on its target by a bound (never past `stopAt` from it). False: too close to bound (it steps instead). */
export function boundToward(sim: LeapSim, e: Unit, target: Unit, stopAt: number): boolean {
  return takeOff(sim, e, target.pos, Math.max(0, dist(e.pos, target.pos) - stopAt));
}

/** How much a fighter draws a raid boss as prey: one running away (withdrawing) or badly wounded (loss = (1 − HP)²). */
export function preyBonus(sim: LeapSim, u: Unit): number {
  const C = J().chase;
  const hp = u.maxHp > 0 ? u.hp / u.maxHp : 1;
  const loss = (1 - hp) ** 2;
  if (u.state === 'withdrawing') return C.prey * (1 + loss);
  return hp < C.below ? C.wounded * loss : 0;
}

/** Pressed near a wall between its patterns: it bounds back towards the middle of the room (not too often). */
export function wallEscape(sim: LeapSim, e: Unit): boolean {
  const L = J();
  if (wallGap(sim, e.pos) >= L.wallM * L.cornered) return false;
  const f = (e.flow ??= {});
  if (sim.t < (f.escapeAt ?? 0)) return false;
  f.escapeAt = sim.t + ticks(L.escapeEveryMs);
  const { w, h } = sim.init.field;
  return takeOff(sim, e, { x: w / 2, y: h / 2 }, L.hopM[1]);
}

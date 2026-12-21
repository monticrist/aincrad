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
 * landing. Bodies do not stop it: it bounds straight through fighters. Only one meeting it properly (a technique or a
 * parry aimed at it: braced) stops the bound short; any other on its path, or under it where it comes down, is
 * trampled (damage, thrown like any blow) and the fighters around its landing are knocked aside and shaken: the
 * formation breaks. Running prey it leads by its run and lands on.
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
  damage(target: Unit, dmg: number, by: Unit, opts?: { noReact?: boolean }): void;
}

/** A thrown fighter in the air (ground track from → to, landing at `land`). */
export interface FlightState {
  from: Vec; to: Vec; start: number; land: number;
  /** thrown far: its uncommitted technique is lost */
  drops?: boolean;
  /** who threw it and what crashing down costs it (HP, 0: a soft landing) */
  by: string; fall: number;
}

/**
 * Throws a fighter `m` metres along angle `a` (away from `by`): a flight over ticks when it is more than a push. The
 * walls stop it short (a slam rocks it longer). Thrown far, it loses a technique not yet committed and is held, whatever
 * it was doing; `hold` holds it after a short push too. Emits `knock` (where it flew, how long in the air, rocked ms).
 */
export function fling(sim: LeapSim, u: Unit, by: Unit, a: number, m: number, stunMs: number, hold = true) {
  const F = BALANCE.combat.calibration.fling;
  const { w, h } = sim.init.field;
  const from = { ...u.pos };
  const to = { x: clamp(from.x + Math.cos(a) * m, 0.3, w - 0.3), y: clamp(from.y + Math.sin(a) * m, 0.3, h - 0.3) };
  const flown = dist(from, to);
  const wall = m - flown > F.wallSlackM;
  const air = flown < F.groundM ? 0 : Math.round(F.airMs + F.airPerM * flown);
  const stun = stunMs + (wall ? F.wallStunMs : 0);
  const f = (u.flow ??= {});
  const far = flown >= F.interruptM;
  // (the technique is dropped at the end of the tick, never in the middle of a strike that is resolving)
  const fall = Math.round(u.maxHp * F.fallPerM * Math.max(0, flown - F.fallFromM) * (wall ? F.wallMult : 1));
  if (air > 0) f.flung = { from, to, start: sim.t, land: sim.t + ticks(air), by: by.id, fall, ...(far ? { drops: true } : {}) };
  else { u.pos = to; f.flung = undefined; }
  if (hold || far) u.holdUntil = Math.max(u.holdUntil, sim.t + ticks(air + stun));
  u.dodgeTo = null;
  u.stats.knocked = (u.stats.knocked ?? 0) + 1;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  sim.ev({
    t: sim.t, k: 'knock', u: u.id, by: by.id, m: Math.round(flown * 100) / 100, ms: Math.round(stun),
    x: r1(from.x), y: r1(from.y), tx: r1(to.x), ty: r1(to.y), air, ...(wall ? { wall: true } : {}), ...(m - flown > 0.01 ? { cut: true } : {}),
  });
}

/** Thrown fighters move along their flight (after everyone acted this tick: the throw wins) and land. */
export function flightTick(sim: LeapSim) {
  for (const u of sim.s.units) {
    const fl = u.flow?.flung;
    if (!fl) continue;
    if (fl.drops) {
      fl.drops = false;
      if (u.act && u.act.phase === 'prep' && u.act.assault?.stage !== 'committed') u.act = null;
    }
    if (sim.t < fl.land) {
      const k = (sim.t - fl.start) / Math.max(1, fl.land - fl.start);
      u.pos = { x: fl.from.x + (fl.to.x - fl.from.x) * k, y: fl.from.y + (fl.to.y - fl.from.y) * k };
    } else {
      u.pos = { ...fl.to };
      u.flow!.flung = undefined;
      // thrown far, it crashes down (the blow's own damage was taken in the air; this does not throw it again)
      const by = sim.s.units.find((x) => x.id === fl.by);
      if (fl.fall > 0 && by && (u.state === 'active' || u.state === 'withdrawing')) {
        sim.ev({ t: sim.t, k: 'fall', u: u.id, by: by.id, dmg: fl.fall });
        sim.damage(u, fl.fall, by, { noReact: true });
      }
    }
  }
}

/**
 * Meets the boss properly: on its feet, not thrown or rocked, with a technique (prepared, held or let go) or a parry
 * aimed at it. Only such a fighter stops its bound; standing in the way is not enough.
 */
export function braced(sim: LeapSim, d: Unit, e: Unit): boolean {
  return d.state === 'active' && d.holdUntil <= sim.t && !d.flow?.flung && !!d.act && d.act.phase === 'prep'
    && d.act.target === e.id && (d.act.kind === 'skill' || d.act.kind === 'parry');
}

/** Someone close in front of it is braced against it (a clash is coming). */
function engaged(sim: LeapSim, e: Unit): boolean {
  const reach = J().chase.engagedM;
  return sim.allies().some((d) => braced(sim, d, e) && dist(d.pos, e.pos) <= reach);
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
 * The first braced fighter on the path in front, or where it would come down (within the boss's reach of the landing:
 * the one it bounds at, squared up to it): where the bound stops short of it (null: the way is open).
 */
function lineOn(sim: LeapSim, e: Unit, from: Vec, to: Vec): { at: Vec; by: Unit } | null {
  const len = dist(from, to);
  if (len < 0.01) return null;
  const ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
  let best: { s: number; by: Unit } | null = null;
  for (const d of sim.allies()) {
    if (!braced(sim, d, e)) continue;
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

/**
 * Takes off towards `aim`, at most `maxM`; false when there is too little room to bound (it walks instead). Chasing
 * prey it goes where the prey is, wall or not (its dislike of walls would pull it off a runner hugging one).
 */
function takeOff(sim: LeapSim, e: Unit, aim: Vec, maxM: number, chase = false): boolean {
  const L = J();
  const d = dist(e.pos, aim);
  const len = Math.min(maxM, L.hopM[0] + sim.rng.next() * (L.hopM[1] - L.hopM[0]), d);
  if (len < 0.6) return false;
  const from = { ...e.pos };
  const raw = { x: from.x + ((aim.x - from.x) / d) * len, y: from.y + ((aim.y - from.y) / d) * len };
  const r = bodyRadius(e) + 0.2;
  const { w, h } = sim.init.field;
  let to = chase ? { x: clamp(raw.x, r, w - r), y: clamp(raw.y, r, h - r) } : offWalls(sim, e, raw);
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

/** Distance of `p` from the segment a → b, and how far along it (0..1). */
function offPath(a: Vec, b: Vec, p: Vec): { side: number; along: number } {
  const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const k = len2 > 0 ? clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2, 0, 1) : 0;
  return { side: dist(p, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }), along: k };
}

/**
 * Touch-down. Every fighter on its path or under it that did not meet it properly is trampled (damage, thrown by the
 * blow like any other: hitReact); with no braced line in front, the others around the landing are knocked aside and
 * rocked, and their parties are shaken.
 */
function crash(sim: LeapSim, e: Unit, b: BoundState) {
  const L = J();
  const T = L.trample;
  const trampled = new Set<string>();
  // the running too (withdrawing): its path is where they run
  for (const u of sim.s.units) {
    if (u.side !== 'ally' || (u.state !== 'active' && u.state !== 'withdrawing')) continue;
    if (u.id === b.held || braced(sim, u, e)) continue;
    const reach = bodyRadius(e) + bodyRadius(u);
    const under = dist(u.pos, b.to) <= reach + 0.2;
    if (!under && offPath(b.from, b.to, u.pos).side > reach + T.corridorM) continue;
    trampled.add(u.id);
    const n = Math.max(1, Math.round(e.atk * T.atkMult * (under ? T.landMult : 1) * (0.9 + 0.2 * sim.rng.next())));
    u.stats.crashed = (u.stats.crashed ?? 0) + 1;
    sim.ev({ t: sim.t, k: 'trample', u: e.id, target: u.id, dmg: n });
    preyCaught(sim, e, u);
    sim.damage(u, n, e);
  }
  if (b.held) return;
  const shock=sim.init.floorOneRevision===2;
  const hit = sim.s.units.filter((u) => u.side==='ally' && (u.state==='active'||(shock && u.state==='withdrawing'))
    && !trampled.has(u.id) && dist(u.pos, b.to) <= L.crashRadius + bodyRadius(u));
  const parties = new Set<string>();
  for (const u of hit) {
    const d = Math.max(0.01, dist(u.pos, b.to));
    const m = L.crashKnockM * (1 - 0.4 * Math.min(1, d / L.crashRadius));
    u.stats.crashed = (u.stats.crashed ?? 0) + 1;
    // Use the exposed distance outside the boss footprint. No second hit reaction:
    // the radial fling below already supplies the knockback and stagger.
    if (u.partyId) parties.add(u.partyId);
    if (shock) {
      const gap = Math.max(0, d - bodyRadius(u) - bodyRadius(e));
      const falloff = Math.min(1, gap / Math.max(.01, L.crashRadius - bodyRadius(e)));
      const n = Math.max(1, Math.round(e.atk * (L.shockAttack + (L.shockEdge - L.shockAttack) * falloff)));
      sim.ev({t:sim.t,k:'shockwave',u:e.id,target:u.id,dmg:n});
      sim.damage(u, n, e, {noReact:true});
      if (u.hp <= 0) continue;
    }
    fling(sim, u, e, Math.atan2(u.pos.y - b.to.y, u.pos.x - b.to.x), m, L.crashStunMs);
    // an action still being prepared is lost (a committed technique carries on)
    if (u.act && u.act.phase === 'prep' && !(u.act.assault?.stage === 'committed')) {
      if(shock && u.act.skill) sim.ev({t:sim.t,k:'cut',u:u.id,skill:u.act.skill.id});
      u.act = null;
    }
  }
  for (const id of trampled) { const p = sim.s.units.find((x) => x.id === id)?.partyId; if (p) parties.add(p); }
  const morale = sim.s.cohesion?.morale;
  if (morale) for (const p of parties) morale[p] = clamp((morale[p] ?? 0.5) - L.crashMorale, 0, 1);
  if (shock || hit.length + trampled.size) sim.ev({ t: sim.t, k: 'bound', u: e.id, ...(shock ? {radius:L.crashRadius} : {}), x: Math.round(b.to.x * 10) / 10, y: Math.round(b.to.y * 10) / 10,
    tx: Math.round(b.to.x * 10) / 10, ty: Math.round(b.to.y * 10) / 10, ms: 0, crash: hit.length + trampled.size });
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

/**
 * Closes on its target by a bound (never past `stopAt` from it). Prey that runs (withdrawing, or falling back wounded)
 * it comes down on (stopAt 0), leading it by the way it has seen it run: where it was at the boss's last look and where
 * it is now give its pace, carried over the bound's time in the air. No one outruns it. False: too close to bound.
 */
export function boundToward(sim: LeapSim, e: Unit, target: Unit, stopAt: number): boolean {
  const f = (e.flow ??= {});
  const seen = f.prey;
  f.prey = { id: target.id, pos: { ...target.pos }, t: sim.t };
  if (hunting(e, target)) {
    braceAgainst(sim, e, target);
    let aim = target.pos;
    if (seen && seen.id === target.id && sim.t > seen.t) {
      const k = (J().airMs / TICK) / (sim.t - seen.t);
      aim = { x: target.pos.x + (target.pos.x - seen.pos.x) * k, y: target.pos.y + (target.pos.y - seen.pos.y) * k };
    }
    const went = takeOff(sim, e, aim, dist(e.pos, aim), true);
    // a defender's line stopped it: the hunt is cut off
    if (went && e.flow?.bound?.held) { const h = e.flow.hunt!; h.id = null; h.restUntil = sim.t + ticks(J().chase.restMs); }
    return went;
  }
  return takeOff(sim, e, target.pos, Math.max(0, dist(e.pos, target.pos) - stopAt));
}

/**
 * Keeps the hunt's count once the boss has chosen its target: a new runner starts a hunt; one chased past giveUpMs
 * without a catch is given up (a rest follows). Any other target ends the hunt.
 */
export function huntTick(sim: LeapSim, e: Unit, target: Unit) {
  const C = J().chase;
  const h = ((e.flow ??= {}).hunt ??= { id: null, since: 0, restUntil: 0 });
  if (!running(target) || sim.t < h.restUntil) { h.id = null; return; }
  if (h.id !== target.id) { h.id = target.id; h.since = sim.t; return; }
  if (sim.t - h.since > ticks(C.giveUpMs)) { h.id = null; h.restUntil = sim.t + ticks(C.restMs); }
}

/** It caught the one it hunted (its blow or its trample): the hunt ends, and it rests from hunting. */
export function preyCaught(sim: LeapSim, e: Unit, u: Unit) {
  const h = e.flow?.hunt;
  if (!h || h.id !== u.id) return;
  h.id = null;
  h.restUntil = sim.t + ticks(J().chase.restMs);
}

/**
 * Defenders cut the hunt off: each free defender (on its feet, not running, doing nothing it cannot drop) standing
 * near the boss's way to its prey, ahead of it, braces against the boss (a parry stance aimed at it): a bound that
 * meets it is stopped there (braced).
 */
export function braceAgainst(sim: LeapSim, e: Unit, prey: Unit) {
  const B = J().brace;
  for (const d of sim.allies()) {
    if (!isDefender(d) || d.id === prey.id || running(d) || d.holdUntil > sim.t || d.flow?.flung) continue;
    if (d.act && !(d.act.kind === 'attack' && d.act.phase === 'prep')) continue;
    const off = offPath(e.pos, prey.pos, d.pos);
    if (off.along <= 0 || off.along >= 1 || off.side > B.reachM) continue;
    d.act = { kind: 'parry', phase: 'prep', until: sim.t + ticks(B.ms), target: e.id };
    d.facing = Math.atan2(e.pos.y - d.pos.y, e.pos.x - d.pos.x);
    sim.ev({ t: sim.t, k: 'prep', u: d.id, act: 'parry', target: e.id, until: sim.t + ticks(B.ms) });
    sim.ev({ t: sim.t, k: 'brace', u: d.id, target: e.id, prey: prey.id });
  }
}

/** It is hunting this runner now (a hunt under way: not resting, not given up). */
export function hunting(e: Unit, u: Unit): boolean {
  return running(u) && e.flow?.hunt?.id === u.id;
}

/** Running away from the fight: withdrawing, or falling back below its safety line. */
export function running(u: Unit): boolean {
  return u.state === 'withdrawing' || Boolean(u.flow?.fallback);
}

/** How much a fighter draws a raid boss as prey: one running away (withdrawing, falling back) or badly wounded (loss = (1 − HP)²). */
export function preyBonus(sim: LeapSim, u: Unit): number {
  const C = J().chase;
  const hp = u.maxHp > 0 ? u.hp / u.maxHp : 1;
  const loss = (1 - hp) ** 2;
  if (running(u)) return C.prey * (1 + loss);
  return hp < C.below ? C.wounded * loss : 0;
}

/**
 * A fighter's pull on a raid boss's attention on top of the usual score: its prey bonus and, for one running, most of
 * the distance cost refunded (it pays only distKeep of it): a predator does not lose interest because its prey ran.
 */
export function preyScore(sim: LeapSim, e: Unit, u: Unit, reach: number, perMetre: number): number {
  const C = J().chase;
  // resting after a hunt: runners do not draw it (the wounded still fighting do, a little)
  if (running(u) && sim.t < (e.flow?.hunt?.restUntil ?? 0)) return 0;
  // a fighter squaring up to it (a Sword Skill or a parry readied at it, close by) holds it: it does not turn to hunt
  if (running(u) && e.flow?.hunt?.id !== u.id && engaged(sim, e)) return 0;
  const refund = running(u) ? (1 - C.distKeep) * perMetre * Math.max(0, dist(e.pos, u.pos) - reach) : 0;
  return preyBonus(sim, u) + refund;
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

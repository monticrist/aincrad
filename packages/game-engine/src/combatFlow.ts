import { BALANCE, SWORD_SKILLS } from '@aincrad/game-data';
import type { Act, CombatInit, CombatState, Tactics, Unit } from './combat.ts';
import { allyAttention, asTimingPolicy, chainGapMs, impactDelay, impactReadErrMs, shouldYield, skillMotion, type SeenImpact } from './coordination.ts';
import { angleTo, dist, type Vec } from './geometry.ts';
import { freeStep, reachTo } from './occupancy.ts';
import type { Rng } from './rng.ts';

/**
 * R1.6b combat flow (rules combat-1.1): the spatial engine's adapter over the shared coordination primitives.
 *  - A Sword Skill may start from as far as its authored reach; during startup the body really closes to contact
 *    (bounded by that reach, never through the target); during post-motion it steps back by its weapon's recoil.
 *  - Before starting a ready technique a member reads the allies' visible preparation on the same target (if it is
 *    paying attention) and times its own impact by the party's timing policy (chain / sync / independent /
 *    opportunistic). It never reads the enemy's hidden next-attack time.
 *  - Coming out of a technique while places are short and its next technique is far off, a member steps out and
 *    lets a ready ally take the place; it comes back when a technique is ready again.
 */
export const FLOW_RULES_VERSION = 'combat-1.1';
/** R1.6b Phase A: physical occupancy on top of the combat flow */
export const OCCUPANCY_RULES_VERSION = 'combat-1.2';
export { asTimingPolicy as asTimingPolicyFlow } from './coordination.ts';

const F = BALANCE.combat.flow;
const TICK = 100;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface FlowState {
  /** lastAttack.ts: the strongest Sword Skill it has landed on the boss (kept only by one going for the Last Attack) */
  bestBlow?: number;
  /** combat-1.8: the wind-up whose visible defensive clash this fighter already weighed (assault anticipation) */
  assaultSeen?: number;
  /** combat-1.8: whether it noticed the defender squaring up to that wind-up (decided once) */
  assaultNoticed?: boolean;
  /** combat-1.9: running mean of what its heavy blows cost it (fraction of max HP), and how many it has met */
  heavyLoss?: number;
  heavyBlows?: number;
  /** combat-1.9: running mean loss per boss attack it took (pattern id or `basic`) */
  blowLoss?: Record<string, number>;
  /** combat-1.9: the worst undefended heavy blow it took (fraction of max HP) */
  heavyFail?: number;
  /** combat-1.9: below its safety line, out of reach and recovering (combat.ts fallBack) */
  fallback?: boolean;
  /** combat-1.9: a raid boss's last look at the one it closes on (bossLeap.ts boundToward: the prey's pace) */
  prey?: { id: string; pos: { x: number; y: number }; t: number };
  /** combat-1.9: a raid boss's hunt of a runner (bossLeap.ts): whom and since when, and its rest after one */
  hunt?: { id: string | null; since: number; restUntil: number };
  /** combat-1.9: thrown by a blow, in the air (bossLeap.ts fling) */
  flung?: import('./bossLeap.ts').FlightState;
  /** combat-1.9: its own picture of the boss's position, pending reactions, pace and order uptake (cohesion.ts) */
  coh?: import('./cohesion.ts').MemberCohesion;
  /** combat-1.9: a raid boss's bound under way, and when it may next bound off a wall (bossLeap.ts) */
  bound?: import('./bossLeap.ts').BoundState;
  escapeAt?: number;
  /** combat-1.7: since when it has been out of the fight recovering (front.ts sweepRole) */
  resting?: number;
  /** combat-1.6: movement intent at a boss (front.ts) */
  intent?: import('./front.ts').FrontIntent;
  /** combat-1.6: walking to the intended place (deadband: started once it drifted, stops on arrival) */
  moving?: boolean;
  /** combat-1.6: ticks in a row a body has stood on the intended place */
  placeBlocked?: number;
  /** combat-1.6: when it last stepped off an ally's way */
  madeWayAt?: number;
  /** combat-1.6 (on a boss): attack places released so far */
  frontReleases?: number;
  /** combat-1.6: the target it is fighting and since when (target hysteresis) */
  aim?: { target: string; since: number };
  /** combat-1.5: a waypoint around bodies blocking a withdrawal */
  withdrawVia?: Vec;
  /** combat-1.4: the technique meets this enemy's wind-up (key = its contact tick) in a defensive clash */
  guard?: { e: string; key: number; errMs?: number };
  /** combat-1.4: the wind-up (enemy@contact tick) this member already weighed joining */
  guardSeen?: string;
  /** combat-1.4: when this member expects the enemy's next contact (ms), from its visible rhythm */
  guardAt?: number;
  /** combat-1.4: the expected swing whose call this member already weighed */
  guardHeard?: string;
  /** metres of authored lunge still to cover in the current technique */
  lungeLeft?: number;
  /** metres still to step back in the current post-motion */
  recoilLeft?: number;
  /** stepped out of the engagement until this tick (or until a technique is ready again) */
  outUntil?: number;
  /** holding a ready technique to fit a chain until this tick */
  holdUntil?: number;
  /** combat-1.2: the side it detours to (kept, so it never swings left-right) */
  side?: 1 | -1;
  /** combat-1.2: ticks in a row it could not move */
  blocked?: number;
  /** combat-1.2: the engagement place it holds or walks to */
  claim?: { target: string; theta: number; r: number; t: number; wait: boolean };
  /** combat-1.2: a support's free spot near its formation spot */
  standAt?: Vec;
  /** combat-1.2: the free spot it waits on while every place is taken */
  waitAt?: Vec;
  /** combat-1.2: the target it holds a place at (set on arrival: engagement turnover) */
  engagedOn?: string;
  /** combat-1.2: a passing ally asked it to step aside (heading of the passer, until this tick; combat-1.6: its way) */
  makeWay?: { dir: number; until: number; lane?: { from: Vec; to: Vec } };
}

export interface FlowSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly rng: Rng;
  readonly t: number;
  unit(id: string | null): Unit | null;
  allies(): Unit[];
  tac(u: Unit): Tactics;
  moveToward(u: Unit, p: Vec, stopAt?: number): boolean;
  hpFrac(u: Unit): number;
  /** combat-1.2: bodies take room */
  readonly v12?: boolean;
  /** combat-1.6: the combat front decides when to leave a boss (no automatic yield) */
  readonly v16?: boolean;
  solid?(): Unit[];
}

const flow = (u: Unit): FlowState => (u.flow ??= {});

/** Authored reach of a Sword Skill (game data), looked up by id so combat inits stay as they were. */
const SKILL_REACH = new Map(SWORD_SKILLS.map((s) => [s.id, s.reach]));
export const skillReach = (skill: { id: string } | undefined) => (skill ? SKILL_REACH.get(skill.id) : undefined);

/** Contact distance for a technique: where the weapon meets the target. */
export const contactDistance = (u: Unit, target?: Unit | null, occupancy = false) =>
  (occupancy && target ? reachTo(u, target) : u.reach) * F.contact;

/** How far a member may stand from a target and still start this technique (its authored reach). */
export function skillStartRange(u: Unit, skill: { id: string } | undefined): number {
  return Math.max(u.reach, skillReach(skill) ?? u.reach);
}

/** Set up the authoritative movement of a technique (or basic swing) at its start. */
export function startMotion(u: Unit, act: Act, target: Unit | null, occupancy = false) {
  const f = flow(u);
  const m = skillMotion(u.weaponType, u.reach, skillReach(act.skill), act.kind === 'skill');
  const gap = target ? Math.max(0, dist(u.pos, target.pos) - contactDistance(u, target, occupancy)) : 0;
  // combat-1.9: a technique committed from where it stood planted dashes the rest of the way too (assault.ts `dash`)
  f.lungeLeft = act.kind === 'skill' ? Math.min(m.lunge + (act.assault?.dash ?? 0), gap) : 0;
  f.recoilLeft = undefined;
}

/**
 * One tick of an action's body movement. Startup: close toward the target at the speed the technique needs to arrive
 * at its impact (at least walking speed), stopping at contact. Post-motion: step back by the weapon's recoil.
 * Returns nothing: the action itself carries on in the engine.
 */
export function motionTick(sim: FlowSim, u: Unit) {
  const act = u.act;
  const f = u.flow;
  if (!act || !f) return;
  const target = sim.unit(act.target);
  // combat-1.9: a technique's pre-motion and armed stance are planted: a lunge left over from an earlier technique does
  // not carry it forward; it dashes only once committed (assault.ts sets the lunge at commitment)
  const planted = (sim as { v19?: boolean }).v19 && (act.assault?.stage === 'preMotion' || act.assault?.stage === 'armed');
  if (planted) return;
  if (act.phase === 'prep' && (f.lungeLeft ?? 0) > 0.01 && target && target.state === 'active') {
    const left = Math.max(1, act.until - sim.t);
    const need = Math.max(0, dist(u.pos, target.pos) - contactDistance(u, target, sim.v12));
    const step = Math.min(f.lungeLeft!, need, Math.max((u.speed * TICK) / 1000, need / left));
    if (sim.v12 && step > 0.001) {
      // the lunge takes a free line only (a slight angle at most); a body in the way ends it where it stands
      const r = freeStep(u, target.pos, step, sim.solid!(), sim.init.field, f.side ?? 1, 0.45);
      if (!r) { f.lungeLeft = 0; u.stats.lungesBlocked = (u.stats.lungesBlocked ?? 0) + 1; return; }
      u.pos = r.p;
      u.facing = angleTo(u.pos, target.pos);
      f.lungeLeft = f.lungeLeft! - step;
      return;
    }
    if (step > 0.001) {
      const a = angleTo(u.pos, target.pos);
      u.pos = { x: clamp(u.pos.x + step * Math.cos(a), 0, sim.init.field.w), y: clamp(u.pos.y + step * Math.sin(a), 0, sim.init.field.h) };
      u.facing = a;
      f.lungeLeft = f.lungeLeft! - step;
    } else f.lungeLeft = 0;
    return;
  }
  if (act.phase === 'recover' && (f.recoilLeft ?? 0) > 0.01 && target) {
    const step = Math.min(f.recoilLeft!, (u.speed * TICK) / 1000);
    const a = angleTo(target.pos, u.pos);
    if (sim.v12) {
      const away = { x: u.pos.x + Math.cos(a) * 3, y: u.pos.y + Math.sin(a) * 3 };
      const r = freeStep(u, away, step, sim.solid!(), sim.init.field, f.side ?? 1, 0.9);
      f.recoilLeft = r ? f.recoilLeft! - step : 0;
      if (r) u.pos = r.p;
      return;
    }
    u.pos = { x: clamp(u.pos.x + step * Math.cos(a), 0, sim.init.field.w), y: clamp(u.pos.y + step * Math.sin(a), 0, sim.init.field.h) };
    f.recoilLeft = f.recoilLeft! - step;
  }
}

/** At impact: the post-motion's step back, and whether to give the place up for a while. */
export function afterImpact(sim: FlowSim, u: Unit, act: Act, target: Unit | null) {
  const f = flow(u);
  f.lungeLeft = 0;
  f.recoilLeft = skillMotion(u.weaponType, u.reach, skillReach(act.skill), act.kind === 'skill').recoil;
  if (!act.skill || !target) return;
  // combat-1.6: at a boss the combat front decides whether it stays or gives its place up (front.ts)
  if (sim.v16 && target.patterns?.length) return;
  const next = Math.min(...u.skills.map((s) => (u.skillReady[s.id] ?? 0)));
  const nextReadyMs = Math.max(0, next - sim.t) * TICK;
  // places are short when more fighters than fit are within reach, or ready allies stand waiting just outside
  const rch = (a: Unit) => (sim.v12 ? reachTo(a, target) : a.reach);
  const close = sim.allies().filter((a) => a.id !== u.id && a.role !== 'support' && dist(a.pos, target.pos) <= rch(a) + 0.3);
  if (sim.v12) {
    // combat-1.2: places are short when an ally with a ready technique is waiting for one on this target
    const waitingReady = waitingFor(sim, target).filter((a) => a.id !== u.id && a.skills.some((s) => (a.skillReady[s.id] ?? 0) <= sim.t + 3));
    if (shouldYield({ tank: u.role === 'tank', crowded: waitingReady.length > 0, nextReadyMs, hpFrac: sim.hpFrac(u) })) {
      f.outUntil = act.until + ticks(Math.min(F.yieldMaxOutMs, Math.max(nextReadyMs, 600)));
      f.claim = undefined;
      u.stats.yields = (u.stats.yields ?? 0) + 1;
    }
    return;
  }
  const waiting = sim.allies().filter((a) => a.id !== u.id && a.role !== 'support' && !a.act && dist(a.pos, target.pos) > a.reach + 0.3
    && dist(a.pos, target.pos) <= a.reach + 3 && a.skills.some((s) => (a.skillReady[s.id] ?? 0) <= sim.t));
  const ring = Math.max(3, Math.floor((2 * Math.PI * (u.reach * 0.85)) / 0.8));
  const crowded = close.length + 1 > ring || waiting.length > 0;
  if (shouldYield({ tank: u.role === 'tank', crowded, nextReadyMs, hpFrac: sim.hpFrac(u) })) {
    f.outUntil = act.until + ticks(Math.min(F.yieldMaxOutMs, nextReadyMs));
    u.stats.yields = (u.stats.yields ?? 0) + 1;
  }
}

/** A member out of the engagement: keep a step beyond reach until it may come back. True when the tick is spent. */
export function outTick(sim: FlowSim, u: Unit, target: Unit): boolean {
  const f = u.flow;
  if (!f?.outUntil) return false;
  const ready = u.skills.some((s) => (u.skillReady[s.id] ?? 0) <= sim.t);
  if (sim.t >= f.outUntil || (ready && sim.hpFrac(u) >= 0.35)) { f.outUntil = undefined; return false; }
  const r = (sim.v12 ? reachTo(u, target) : u.reach) + F.yieldStandoff;
  if (dist(u.pos, target.pos) < r - 0.1) {
    const a = angleTo(target.pos, u.pos);
    sim.moveToward(u, { x: target.pos.x + Math.cos(a) * r, y: target.pos.y + Math.sin(a) * r });
  }
  return true;
}

/** True while the member is deliberately holding a ready technique to fit its allies' timing. */
export function holding(sim: FlowSim, u: Unit) {
  return (u.flow?.holdUntil ?? -1) > sim.t;
}

/**
 * The impacts on this target a member believes are coming, read from allies' visible Sword Skill preparation with its
 * own reading error. A member not paying attention this time sees none (deterministic draws on the battle RNG).
 */
export function seenImpacts(sim: FlowSim, u: Unit, target: Unit): SeenImpact[] {
  if (sim.rng.next() >= allyAttention(u.attributes)) return [];
  const err = impactReadErrMs(u.attributes);
  const out: SeenImpact[] = [];
  for (const a of sim.allies()) {
    if (a.id === u.id || a.act?.kind !== 'skill' || a.act.phase !== 'prep' || a.act.target !== target.id) continue;
    if (dist(a.pos, u.pos) > 12) continue;
    const noise = (sim.rng.next() * 2 - 1) * err;
    out.push({ at: a.act.until * TICK + noise });
  }
  return out;
}

/**
 * Decide when to start a ready technique. Returns 'now', or holds (sets the hold and returns 'hold').
 * `burst`: the target is visibly open for a short time (staggered, reeling), when landing together pays.
 */
export function timeTechnique(sim: FlowSim, u: Unit, target: Unit, startupMs: number, burst: boolean): 'now' | 'hold' {
  const policy = asTimingPolicy(sim.tac(u).timing);
  const seen = seenImpacts(sim, u, target);
  const wait = impactDelay(policy, sim.t * TICK, startupMs, seen, chainGapMs(u.attributes), burst);
  if (wait === null || wait < TICK / 2) {
    if (u.flow) u.flow.holdUntil = undefined;
    if (seen.length) u.stats.chainFits = (u.stats.chainFits ?? 0) + (wait === null ? 0 : 1);
    return 'now';
  }
  flow(u).holdUntil = sim.t + ticks(wait);
  u.stats.chainHolds = (u.stats.chainHolds ?? 0) + 1;
  return 'hold';
}

/** Bodies take room: members of any party keep a little apart (combat-1.1; older rules separated within a party). */
export function separateBodies(sim: FlowSim, u: Unit, spacing: number) {
  for (const o of sim.allies()) {
    if (o.id === u.id) continue;
    const d = dist(u.pos, o.pos);
    const min = o.partyId === u.partyId ? spacing * 0.6 : 0.55;
    if (d < min && d > 0.001) {
      const a = angleTo(o.pos, u.pos);
      const push = Math.min(0.08, (min - d) / 2);
      u.pos = { x: clamp(u.pos.x + push * Math.cos(a), 0, sim.init.field.w), y: clamp(u.pos.y + push * Math.sin(a), 0, sim.init.field.h) };
    }
  }
}

/** combat-1.2: allies waiting just outside for a place on this target (their claim says so, and it is fresh). */
export function waitingFor(sim: FlowSim, target: Unit): Unit[] {
  const O = BALANCE.combat.occupancy;
  return sim.allies().filter((a) => a.flow?.claim?.wait && a.flow.claim.target === target.id && sim.t - a.flow.claim.t <= O.claimTicks);
}


import { BALANCE, SWORD_SKILLS, skillSpace, type SkillMotionKind, type SkillSpaceDef } from '@aincrad/game-data';
import type { CombatEvent, CombatInit, CombatSkill, CombatState, Tactics, Unit } from './combat.ts';
import { capsuleDistance, type Capsule } from './combatMeasure.ts';
import { contactDistance, skillReach, startMotion } from './combatFlow.ts';
import { skillMotion } from './coordination.ts';
import { angDiff, angleTo, dist, inArea, type Vec } from './geometry.ts';
import { bodyRadius } from './occupancy.ts';
import type { Rng } from './rng.ts';
import { frontCommit, isDefender } from './front.ts';
import { vulnerable } from './sweep.ts';
import { counterStakes } from './calibration.ts';
import { nerveOf } from './cohesion.ts';

/**
 * combat-1.8 Sword Skill assault: preparation, armed holding, skill-specific space and time, and commitment.
 *
 * A technique is selected, then prepared (its visible pre-motion), then held prepared (armed) for a limited time, then
 * committed (lunge and execution up to the impact), then the authored post-motion. Before commitment a fighter may keep
 * holding, give the technique up (it cannot be prepared again at once: no cancellation exploit), or walk slowly to a
 * place it can strike from; after commitment the existing action lock, authored lunge and impact rules apply.
 *
 * Space: each technique has its own corridor (game-data skillSpace.ts) from the body to the target's surface; a
 * reservation describes the intended action in space and time (body path, weapon corridor, blade path, when). Two actions
 * conflict only when their relevant volumes meet during overlapping times: blade against blade, weapon against a body,
 * body path against body path. Blades meeting inside the target's own body do not interfere. Reservations are
 * intentions others can read (a visible stance and where it faces), never walls: the engine still resolves movement,
 * bodies and strikes, and checks the actual geometry again at impact.
 *
 * Openings and allies' preparation are read from what a fighter can see (a posture broken, a recovery, a defender
 * visibly preparing a clash), with its own reaction, judgment and trust; never the outcome of a clash before it
 * happens, the hidden end of a window, or the boss's next attack.
 */
export const ASSAULT_RULES_VERSION = 'combat-1.8';

const A = BALANCE.combat.assault;
const TICK = BALANCE.combat.tickMs;
const BASE = BALANCE.creation.baseAttribute;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const over = (u: Unit, k: keyof NonNullable<Unit['attributes']>) => (u.attributes?.[k] ?? BASE) - BASE;

export type AssaultStage = 'preMotion' | 'armed' | 'committed';
/** why it prepared: an opening it saw, an opening it expects from a defender's visible clash, or a plain attack */
export type AssaultWhy = 'opening' | 'anticipate' | 'direct';
export type ReleaseWhy = 'cancel' | 'lapse' | 'cut' | 'danger' | 'target' | 'switch';
export type ConflictKind = 'weapon' | 'weaponBody' | 'path' | 'rear';

export interface AssaultAct {
  stage: AssaultStage;
  why: AssaultWhy;
  /** preparation began; the pre-motion ends (armed); the armed stance lapses (ticks) */
  since: number;
  armAt: number;
  lapseAt: number;
  /** damage taken so far when it began (a blow while preparing breaks the stance) */
  taken: number;
  /** the wind-up whose clash it anticipated */
  inst?: number;
  commitAt?: number;
  /** the reservation it holds (tentative while preparing, committed from commitment until its release) */
  res?: AttackSpaceReservation;
  /** armed, the space it would strike into is taken (what by, and when it frees): lab overlay and metrics */
  blocked?: Clash;
  /** what the armed stance was last waiting for (metrics) */
  waiting?: string;
  /** combat-1.9: metres the execution dash covers beyond the technique's own lunge (from where it stood planted) */
  dash?: number;
}

/** The space and timing of a technique for this fighter. */
export interface SkillGeometry {
  space: SkillSpaceDef;
  lateral: number;
  rear: number;
  blade: number;
  preMs: number;
  execMs: number;
  /** authored lunge (m): skill reach beyond weapon contact */
  lunge: number;
}

/** combat-1.8 data model of an intended action in space and time (ticks). */
export interface AttackSpaceReservation {
  attackerId: string;
  targetId: string;
  skillId: string;
  origin: Vec;
  destination: Vec;
  facing: number;
  /** the point on the target's surface the weapon reaches */
  tip: Vec;
  preparationStart: number;
  executionStart: number;
  impactAt: number;
  releaseAt: number;
  bodyRadius: number;
  lateral: number;
  rear: number;
  blade: number;
  motion: SkillMotionKind;
  multi: boolean;
  state: 'tentative' | 'committed';
}

/** The engine surface these rules use. */
export interface AssaultSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly t: number;
  readonly rng: Rng;
  readonly v16?: boolean;
  allies(): Unit[];
  enemies(): Unit[];
  solid(): Unit[];
  unit(id: string | null): Unit | null;
  tac(u: Unit): Tactics;
  ev(e: CombatEvent): void;
  begin(u: Unit, kind: 'skill', ms: number, target: Unit | null, extra: { skill: CombatSkill; assault: AssaultAct }): void;
  startRange(u: Unit, skill: CombatSkill, target: Unit): number;
  moveToward(u: Unit, p: Vec, stopAt?: number): boolean;
}

/* ------------------------------------------------------------ geometry */

const UNLOCK = new Map(SWORD_SKILLS.map((s) => [s.id, s.unlockAt]));

/**
 * Mastery of the weapon: its proficiency frozen at launch, normalised (else, for an older snapshot, the most advanced
 * technique it has unlocked, a lower bound of its proficiency). Only the extra handling margin shrinks with it, never the technique's own room.
 */
export function masteryOf(u: Unit): number {
  if (u.weaponMastery !== undefined) return u.weaponMastery;
  const top = Math.max(0, ...u.skills.map((s) => UNLOCK.get(s.id) ?? 0));
  return clamp(top / A.masteryAt, 0, 1);
}

export function skillGeometry(u: Unit, skill: CombatSkill): SkillGeometry {
  const space = skillSpace(skill.id);
  const extra = 1 + A.noviceMargin * Math.pow(1 - masteryOf(u), 1.35);
  const lateral = space.lateral * extra;
  const slash = space.blade >= space.lateral - 1e-9;
  const preMs = clamp(Math.round((skill.startupMs * space.preFrac) / TICK) * TICK, TICK, Math.max(TICK, skill.startupMs - TICK));
  return {
    space, lateral, rear: space.rear, blade: slash ? lateral : space.blade, preMs, execMs: Math.max(TICK, skill.startupMs - preMs),
    lunge: skillMotion(u.weaponType, u.reach, skillReach(skill), true).lunge,
  };
}

/** Lateral room (m) a fighter needs on a ring of attack places: its narrowest technique, never less than its body. */
export function assaultRoom(u: Unit): number {
  // asked for every ally many times a tick; it depends only on the fighter's loadout
  const mastery = masteryOf(u);
  const hit = ROOMS.get(u.skills);
  if (hit && hit.n === u.skills.length && hit.mastery === mastery && hit.side === u.side && hit.monsterId === u.monsterId) return hit.room;
  const room = roomOf(u);
  ROOMS.set(u.skills, { n: u.skills.length, mastery, side: u.side, monsterId: u.monsterId, room });
  return room;
}
const ROOMS = new WeakMap<object, { n: number; mastery: number; side: Unit['side']; monsterId: Unit['monsterId']; room: number }>();

function roomOf(u: Unit): number {
  const narrow = u.skills.length ? Math.min(...u.skills.map((s) => skillGeometry(u, s).lateral)) : 0.5;
  return 2 * Math.max(bodyRadius(u) + 0.02, narrow);
}

const along = (p: Vec, a: number, d: number): Vec => ({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d });

/** The reservation of `skill` committed from `at`, its execution starting at tick `start`. */
export function reservationFor(u: Unit, target: Unit, skill: CombatSkill, at: Vec, start: number, prepared: number,
  state: AttackSpaceReservation['state'], geo?: SkillGeometry): AttackSpaceReservation {
  const g = geo ?? skillGeometry(u, skill);
  const facing = angleTo(at, target.pos);
  const gap = Math.max(0, dist(at, target.pos) - contactDistance(u, target, true));
  const destination = along(at, facing, Math.min(g.lunge, gap));
  const impactAt = start + ticks(g.execMs);
  return {
    attackerId: u.id, targetId: target.id, skillId: skill.id, origin: { ...at }, destination, facing,
    tip: along(target.pos, facing + Math.PI, bodyRadius(target)),
    preparationStart: prepared, executionStart: start, impactAt, releaseAt: impactAt + ticks(skill.postMs),
    bodyRadius: bodyRadius(u), lateral: g.lateral, rear: g.rear, blade: g.blade, motion: g.space.motion, multi: Boolean(g.space.multi), state,
  };
}

/** The corridor the weapon and arms sweep from the body (at its destination) to the target's surface. */
export function corridor(r: AttackSpaceReservation): Capsule {
  if (r.motion === 'rotation') return { a: r.destination, b: r.destination, radius: Math.max(r.lateral, dist(r.destination, r.tip)) };
  return { a: r.destination, b: r.tip, radius: r.lateral };
}

/** The blade's own path, short of the target's surface (blades meeting inside the target do not interfere). */
export function bladePath(r: AttackSpaceReservation): Capsule {
  if (r.motion === 'rotation') return corridor(r);
  const len = dist(r.destination, r.tip);
  const end = along(r.destination, r.facing, Math.max(0, len - A.sharedTipM));
  if (r.blade >= r.lateral - 1e-9) return { a: r.destination, b: end, radius: r.lateral };
  return { a: along(r.destination, r.facing, Math.min(r.bodyRadius, len)), b: end, radius: r.blade };
}

/** Where the body goes: from where it commits to where the lunge ends. */
export const bodyPath = (r: AttackSpaceReservation): Capsule => ({ a: r.origin, b: r.destination, radius: r.bodyRadius });
/** Room behind the body for the pre-motion's draw-back. */
const rearSpace = (r: AttackSpaceReservation): Capsule => ({ a: r.origin, b: along(r.origin, r.facing + Math.PI, r.rear), radius: 0.12 });

/** Whether a body could touch the space at all (its box; the hair keeps every borderline case for the exact test). */
const reaches = (s: Capsule, body: Capsule) => {
  const m = s.radius + body.radius + 1e-6, p = body.a;
  return p.x >= Math.min(s.a.x, s.b.x) - m && p.x <= Math.max(s.a.x, s.b.x) + m && p.y >= Math.min(s.a.y, s.b.y) - m && p.y <= Math.max(s.a.y, s.b.y) + m;
};
const overlaps = (a: Capsule, b: Capsule, slack = 0.02) => capsuleDistance(a, b) + slack < a.radius + b.radius;
const meets = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
const weaponSpan = (r: AttackSpaceReservation): [number, number] => [r.executionStart, r.multi ? Math.round((r.impactAt + r.releaseAt) / 2) : r.impactAt + 1];
const bodySpan = (r: AttackSpaceReservation): [number, number] => [r.preparationStart, r.releaseAt];

/** How two intended actions interfere, if they do (null when compatible). */
export function conflict(a: AttackSpaceReservation, b: AttackSpaceReservation): ConflictKind | null {
  const [wa0, wa1] = weaponSpan(a), [wb0, wb1] = weaponSpan(b);
  const [ba0, ba1] = bodySpan(a), [bb0, bb1] = bodySpan(b);
  if (meets(wa0, wa1, wb0, wb1) && overlaps(bladePath(a), bladePath(b))) return 'weapon';
  if (meets(wa0, wa1, bb0, bb1) && overlaps(corridor(a), bodyPath(b))) return 'weaponBody';
  if (meets(wb0, wb1, ba0, ba1) && overlaps(corridor(b), bodyPath(a))) return 'weaponBody';
  const moving = dist(a.origin, a.destination) > 0.05 || dist(b.origin, b.destination) > 0.05;
  if (moving && meets(wa0, a.releaseAt, wb0, b.releaseAt) && overlaps(bodyPath(a), bodyPath(b), 0.05)) return 'path';
  return null;
}

/** A body (an ally not acting on a reservation, another enemy) inside the action's space. */
export function bodyConflict(r: AttackSpaceReservation, bodies: readonly Unit[]): { kind: ConflictKind; by: Unit } | null {
  const sweep = corridor(r), way = dist(r.origin, r.destination) > 0.05 ? bodyPath(r) : null, back = r.rear > 0.5 ? rearSpace(r) : null;
  for (const b of bodies) {
    if (b.id === r.attackerId || b.id === r.targetId) continue;
    const c: Capsule = { a: b.pos, b: b.pos, radius: bodyRadius(b) };
    if (reaches(sweep, c) && overlaps(sweep, c)) return { kind: 'weaponBody', by: b };
    if (way && reaches(way, c) && overlaps(way, c, 0.05)) return { kind: 'path', by: b };
    if (back && reaches(back, c) && overlaps(back, c)) return { kind: 'rear', by: b };
  }
  return null;
}

/* ------------------------------------------------------------ reservations others hold */

/** The reservation an ally's current action holds, if it is a technique (tentative while it is still uncommitted). */
export function heldReservation(sim: AssaultSim, a: Unit): AttackSpaceReservation | null {
  const act = a.act;
  if (!act || act.kind !== 'skill' || !act.skill || a.state !== 'active') return null;
  const target = sim.unit(act.target);
  if (!target) return null;
  if (act.assault?.res) return act.assault.res;
  if (act.phase === 'recover') return null;
  // a technique started outside the assault rules (a defender's clash, a scripted strike): committed where it stands
  const g = skillGeometry(a, act.skill);
  const r = reservationFor(a, target, act.skill, a.pos, Math.max(sim.t, act.until - ticks(g.execMs)), sim.t, 'committed', g);
  r.impactAt = act.until;
  r.releaseAt = act.until + ticks(act.skill.postMs);
  return r;
}

/** Whether `other` has the right of way over `mine`: committed first, then whoever prepared first (then the id). */
function precedes(other: AttackSpaceReservation, mine: AttackSpaceReservation): boolean {
  if (other.state !== mine.state) return other.state === 'committed';
  return other.preparationStart < mine.preparationStart || (other.preparationStart === mine.preparationStart && other.attackerId < mine.attackerId);
}

export interface Clash { kind: ConflictKind; with: string; freeAt: number }

/**
 * The first interference of an intended action with what others visibly do: actions with the right of way, and bodies
 * standing in its space. `courtesy` < 1: a fighter who cooperates less ignores some tentative preparations of others.
 */
export function firstConflict(sim: AssaultSim, u: Unit, mine: AttackSpaceReservation, courtesy = 1): Clash | null {
  if (sim.init.lab?.assault?.reserve === false) return null;
  const holders = new Set<string>();
  for (const a of sim.allies()) {
    if (a.id === u.id) continue;
    const r = heldReservation(sim, a);
    if (!r) continue;
    holders.add(a.id);
    if (!precedes(r, mine)) continue;
    if (r.state === 'tentative' && courtesy < 1 && (hash01(u.id, a.id, r.preparationStart) > courtesy)) continue;
    const k = conflict(mine, r);
    if (k) return { kind: k, with: a.id, freeAt: r.state === 'committed' ? r.releaseAt : r.impactAt };
  }
  const bodies = sim.solid().filter((b) => !holders.has(b.id) && b.id !== u.id);
  const b = bodyConflict(mine, bodies);
  return b ? { kind: b.kind, with: b.by.id, freeAt: Infinity } : null;
}

/** A stable value in [0,1) for a pair at a moment (no draw on the battle RNG). */
function hash01(a: string, b: string, n: number): number {
  let h = 2166136261 ^ n;
  for (const s of [a, '|', b]) for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

/* ------------------------------------------------------------ what a fighter sees */

export function reactionTicks(u: Unit): number {
  return ticks(Math.max(A.reactionMin, A.reactionMs + A.reactionPerPoint * over(u, 'reaction')));
}

/** How long it believes a broken posture lasts (the rule as it has learned to read it), ms. */
export function windowBeliefMs(u: Unit): number {
  const read = clamp(A.windowBelief.base + A.windowBelief.perPoint * (over(u, 'judgment') + over(u, 'anticipation')) / 2, A.windowBelief.min, A.windowBelief.max);
  return BALANCE.combat.sweep.vulnerability.durationMs * read;
}

export interface Opening {
  kind: 'window' | 'recover' | 'flank';
  /** what it believes is left of it (ms); Infinity for a flank */
  leftMs: number;
  /** a Sword Skill landing inside it is amplified */
  amplifies: boolean;
}

/** An opening this fighter has seen (after its own reaction), with what it believes is left. */
export function seenOpening(sim: AssaultSim, u: Unit, target: Unit): Opening | null {
  const t = sim.t;
  // laboratory training dummy: it never attacks, so anyone may strike it whenever its space allows
  if (sim.init.lab?.boss?.dummy) return { kind: 'flank', leftMs: Infinity, amplifies: false };
  const v = vulnerable(target, t);
  if (v && t >= v.from + reactionTicks(u)) return { kind: 'window', leftMs: windowBeliefMs(u) - (t - v.from) * TICK, amplifies: true };
  if (target.staggerUntil > t || target.act?.phase === 'recover') return { kind: 'recover', leftMs: 600, amplifies: false };
  const arc = (BALANCE.combat.sweep.attention.frontDeg * Math.PI) / 180;
  if (target.patterns?.length && angDiff(target.facing, angleTo(target.pos, u.pos)) > arc && target.act?.target !== u.id) return { kind: 'flank', leftMs: Infinity, amplifies: false };
  if (!target.patterns?.length) return { kind: 'flank', leftMs: Infinity, amplifies: false };
  return null;
}

/** A perceived attack of the target covers this point (only one this fighter has noticed). */
export function perceivedDanger(u: Unit, target: Unit, p: Vec): boolean {
  const a = target.act;
  if (!a || a.phase !== 'prep' || !a.area) return false;
  if (a.instance !== undefined && !(u.cue?.noticed && u.cue.inst === a.instance)) return false;
  return inArea(a.area, p);
}

/**
 * A defender this fighter sees squaring up in the path of the target's wind-up to meet it (a raised guard or a Sword Skill
 * clash being prepared: from outside the two look alike until the technique's pre-motion shows), and how far it trusts
 * that this brings an opening. Weighed once per wind-up; it cannot know the clash's result.
 */
export function anticipation(sim: AssaultSim, u: Unit, target: Unit): { inst: number; defender: Unit; trust: number; shown: boolean } | null {
  const act = target.act;
  if (!act?.sweep || act.phase !== 'prep' || act.instance === undefined) return null;
  const f = (u.flow ??= {});
  if (f.assaultSeen === act.instance && !f.assaultNoticed) return null;
  const near = (a: Unit) => a.id !== u.id && a.state === 'active' && dist(a.pos, u.pos) <= A.notice.rangeM;
  // squaring up to it: a prepared answer (guard or clash) to this wind-up, or else a defender the boss is fighting,
  // standing in the attack's path facing it (it may still evade: less trust)
  const set = sim.allies().find((a) => near(a) && a.sweepDefense?.caster === target.id && a.sweepDefense.inst === act.instance);
  const holder = set ? undefined : sim.allies().find((a) => near(a) && a.role === 'tank' && target.attnTarget === a.id && !a.dodgeTo
    && act.area && inArea(act.area, a.pos) && angDiff(a.facing, angleTo(a.pos, target.pos)) < Math.PI / 4);
  const defender = set ?? holder;
  if (!defender) return null;
  // whether it notices at all is decided once per wind-up
  if (f.assaultSeen !== act.instance) {
    f.assaultSeen = act.instance;
    const notice = clamp(A.notice.base + A.notice.perPoint * (over(u, 'cooperation') + over(u, 'observation')) / 2, 0, A.notice.max);
    f.assaultNoticed = sim.rng.next() < notice;
    if (!f.assaultNoticed) return null;
  }
  // a Sword Skill visibly begun against the wind-up is a clash; until then (a defender squaring up, a raised guard)
  // it may as well be a guard, which never throws the attacker off balance
  const shown = defender.sweepDefense?.mode === 'clash' && defender.sweepDefense.started === true && defender.act?.kind === 'skill';
  const trust = clamp(clamp(A.anticipate.base + A.anticipate.perPoint * (over(u, 'cooperation') + over(u, 'judgment')) / 2, A.anticipate.min, A.anticipate.max)
    * (0.5 + 0.5 * defender.hp / defender.maxHp) * (shown ? 1.25 : 0.75), 0, A.anticipate.max);
  return { inst: act.instance, defender, trust, shown };
}

/* ------------------------------------------------------------ choosing a technique */

export interface Pick {
  skill: CombatSkill;
  geo: SkillGeometry;
  /** where it would commit from, and metres to walk there */
  at: Vec;
  walk: number;
  res: AttackSpaceReservation;
  utility: number;
  blocked: Clash | null;
}

const riskWeight = (u: Unit) => Math.max(A.utility.riskMin, A.utility.riskBase + A.utility.riskPerPoint * over(u, 'composure'));
export const courtesyOf = (u: Unit) => clamp(1 + 0.1 * over(u, 'cooperation'), A.courtesyMin, 1);

/**
 * Scores every ready technique from where this fighter stands (or the nearest point it could strike from):
 * expected damage (power, ×window if it believes its impact lands inside the opening) against blows expected while it
 * is exposed, the cooldown spent outside an opening, the walk, and the wait for room if the space is taken.
 */
export function pickSkill(sim: AssaultSim, u: Unit, target: Unit, o: { opening: Opening | null; anticipating: boolean; armedFrom?: number; only?: string }): Pick | null {
  const t = sim.t;
  const U = A.utility;
  const arc = (BALANCE.combat.sweep.attention.frontDeg * Math.PI) / 180;
  const picks: Pick[] = [];
  for (const skill of u.skills) {
    if (o.only ? skill.id !== o.only : (u.skillReady[skill.id] ?? 0) > t) continue;
    const geo = skillGeometry(u, skill);
    const range = sim.startRange(u, skill, target);
    const d = dist(u.pos, target.pos);
    const at = d <= range ? { ...u.pos } : along(target.pos, angleTo(target.pos, u.pos), Math.max(0.1, range - 0.1));
    const walk = dist(u.pos, at);
    const preLeft = o.armedFrom !== undefined ? 0 : geo.preMs;
    const walkMs = (walk / Math.max(0.3, u.speed * A.armedMoveMult)) * 1000;
    const start = t + Math.round((Math.max(preLeft, walkMs)) / TICK);
    const res = reservationFor(u, target, skill, at, start, o.armedFrom ?? t, 'tentative', geo);
    const blocked = firstConflict(sim, u, res, courtesyOf(u));
    const waitMs = blocked ? (blocked.freeAt === Infinity ? 1500 : Math.max(0, (blocked.freeAt - start) * TICK)) : 0;
    const impactMs = (res.impactAt - t) * TICK + waitMs;
    const v19 = (sim as { v19?: boolean }).v19;
    const amp = o.opening?.amplifies && impactMs <= o.opening.leftMs
      ? (v19 ? BALANCE.combat.calibration.pacing.swordSkillDamageMultiplier : BALANCE.combat.sweep.vulnerability.swordSkillDamageMultiplier) : 1;
    const exposed = (preLeft + geo.execMs + skill.postMs) / 1000;
    const frontal = angDiff(target.facing, angleTo(target.pos, res.destination)) <= arc && !(o.opening && o.opening.kind !== 'flank');
    // combat-1.9: what a blow caught mid-technique would cost it, against the health it has left (its own experience)
    const incoming = exposed * (frontal && target.patterns?.length ? U.incomingPerSec : U.offArcIncoming) * riskWeight(u) * (v19 ? counterStakes(u) : 1);
    const cooldownS = ((skill.startupMs + skill.postMs) * BALANCE.combat.swordSkillCooldownFactor) / 1000;
    const spent = amp === 1 && (o.anticipating || o.opening?.amplifies) ? U.cooldownPerSec * cooldownS * skill.power : 0;
    const utility = skill.power * amp - incoming - spent - U.movePerM * walk - U.waitPerSec * (waitMs / 1000);
    picks.push({ skill, geo, at, walk, res, utility, blocked });
  }
  if (!picks.length) return null;
  picks.sort((a, b) => (a.blocked ? 1 : 0) - (b.blocked ? 1 : 0) || b.utility - a.utility || (a.skill.id < b.skill.id ? -1 : 1));
  return picks[0]!;
}

/* ------------------------------------------------------------ the lifecycle */

/** How long this fighter can hold a technique armed before the stance lapses (its composure lengthens it). */
export function holdTicks(u: Unit, geo: SkillGeometry): number {
  return ticks(geo.space.armedMs * clamp(1 + 0.05 * over(u, 'composure'), 0.7, 1.3));
}

/**
 * Whether a technique prepared now for the opening a clash may bring would meet it, by what the fighter can see: the
 * warned attack's end (the telegraph shows it), its own reaction to the opening, the pre-motion, the walk to its place
 * at the armed pace and the execution (T_impact = reaction + preparation + movement + execution). 'early': the stance
 * would lapse before the opening could be seen (wait, prepare later); 'late': it could not strike before the opening it
 * believes in is over; 'fits'.
 */
export function anticipationTiming(sim: AssaultSim, u: Unit, target: Unit, p: Pick): 'early' | 'late' | 'fits' {
  const end = target.act?.until ?? sim.t;
  const seen = end + reactionTicks(u);
  const armAt = sim.t + ticks(p.geo.preMs);
  if (armAt + holdTicks(u, p.geo) < seen) return 'early';
  const arrive = sim.t + Math.max(ticks(p.geo.preMs), Math.round((p.walk / Math.max(0.3, u.speed * A.armedMoveMult)) * 1000 / TICK));
  const impact = Math.max(arrive, seen) + ticks(p.geo.execMs);
  return impact > end + ticks(windowBeliefMs(u)) ? 'late' : 'fits';
}

/** Begin preparing a technique (its pre-motion). The prep event shows the pre-motion's end, not an impact. */
export function prepare(sim: AssaultSim, u: Unit, target: Unit, p: Pick, why: AssaultWhy, inst?: number) {
  const t = sim.t;
  const armAt = t + ticks(p.geo.preMs);
  const assault: AssaultAct = { stage: 'preMotion', why, since: t, armAt, lapseAt: armAt + holdTicks(u, p.geo), taken: u.stats.dmgTaken, ...(inst !== undefined ? { inst } : {}) };
  sim.begin(u, 'skill', p.geo.preMs, target, { skill: p.skill, assault });
  if (u.act) u.act.until = assault.lapseAt;
  assault.res = reservationFor(u, target, p.skill, u.pos, armAt, t, 'tentative', p.geo);
  const st = u.stats;
  st.assaultPrepared = (st.assaultPrepared ?? 0) + 1;
  if (why === 'anticipate') st.assaultAnticipated = (st.assaultAnticipated ?? 0) + 1;
}

/** Give an uncommitted technique up. It cannot be prepared again at once; an existing cooldown is never shortened. */
export function release(sim: AssaultSim, u: Unit, why: ReleaseWhy) {
  const act = u.act;
  if (!act?.skill || !act.assault || act.assault.stage === 'committed') return;
  const lock = why === 'lapse' ? A.lapseLockMs : why === 'cut' ? A.cutLockMs : A.cancelLockMs;
  u.skillReady[act.skill.id] = Math.max(u.skillReady[act.skill.id] ?? 0, sim.t + ticks(lock));
  const st = u.stats;
  const by = (st.releasedBy ??= {});
  const key = `${why}:${act.assault.why}${why === 'lapse' ? `:${act.assault.waiting ?? '-'}` : ''}`;
  by[key] = (by[key] ?? 0) + 1;
  if (why === 'lapse') st.assaultLapses = (st.assaultLapses ?? 0) + 1;
  else if (why === 'cut') st.assaultCuts = (st.assaultCuts ?? 0) + 1;
  else st.assaultCancels = (st.assaultCancels ?? 0) + 1;
  sim.ev({ t: sim.t, k: 'release', u: u.id, skill: act.skill.id, why });
  u.act = null;
}

/** Commit: the lunge and execution to the impact (the existing lock, movement and impact rules from here on). */
export function commit(sim: AssaultSim, u: Unit, target: Unit, res: AttackSpaceReservation) {
  const act = u.act!;
  const as = act.assault!;
  const g = skillGeometry(u, act.skill!);
  as.stage = 'committed';
  as.commitAt = sim.t;
  // combat-1.9: committed from where it stood planted: the dash also covers the way to its striking place
  if (v19(sim)) as.dash = Math.min(A.dashExtraM, dist(u.pos, res.origin));
  act.until = sim.t + ticks(g.execMs);
  as.res = { ...res, origin: { ...u.pos }, executionStart: sim.t, impactAt: act.until, releaseAt: act.until + ticks(act.skill!.postMs), state: 'committed' };
  u.facing = angleTo(u.pos, target.pos);
  if (sim.v16 && target.patterns?.length) frontCommit(u, target, sim.t);
  startMotion(u, act, target, true);
  const st = u.stats;
  st.assaultCommits = (st.assaultCommits ?? 0) + 1;
  st.lungeM = (st.lungeM ?? 0) + dist(as.res.origin, as.res.destination);
  const len = dist(as.res.destination, as.res.tip);
  st.spaceM2 = (st.spaceM2 ?? 0) + (as.res.motion === 'rotation' ? Math.PI * Math.max(as.res.lateral, len) ** 2 : 2 * as.res.lateral * len);
  if (vulnerable(target, sim.t) && as.why === 'anticipate' && as.since < vulnerable(target, sim.t)!.from) st.preparedBeforeWindow = (st.preparedBeforeWindow ?? 0) + 1;
  u.stats.skillsUsed++;
  sim.ev({ t: sim.t, k: 'commit', u: u.id, skill: act.skill!.id, target: target.id, until: act.until });
}

function walkArmed(sim: AssaultSim, u: Unit, p: Vec) {
  // combat-1.9: a prepared technique is held standing still; the lunge on commitment is its only movement
  if (v19(sim)) return;
  const speed = u.speed;
  u.speed = speed * A.armedMoveMult;
  sim.moveToward(u, p);
  u.speed = speed;
}

/**
 * One tick of a prepared technique (pre-motion or armed). Returns nothing; the action goes on, commits or is given up.
 */
export function assaultTick(sim: AssaultSim, u: Unit) {
  const t = sim.t;
  const act = u.act!;
  const as = act.assault!;
  const target = sim.unit(act.target);
  const st = u.stats;
  if (!target || target.state !== 'active') return release(sim, u, 'target');
  // a blow while preparing breaks the stance (the technique was not committed: no execution, a short lock)
  if (u.stats.dmgTaken > as.taken) return release(sim, u, 'cut');
  u.facing = angleTo(u.pos, target.pos);
  if (as.stage === 'preMotion') {
    st.preMotionTicks = (st.preMotionTicks ?? 0) + 1;
    if (t < as.armAt) return;
    as.stage = 'armed';
    sim.ev({ t, k: 'arm', u: u.id, skill: act.skill!.id, target: target.id });
  }
  st.armedTicks = (st.armedTicks ?? 0) + 1;
  if (t >= as.lapseAt) return release(sim, u, 'lapse');
  const opening = seenOpening(sim, u, target);
  const danger = perceivedDanger(u, target, u.pos);
  const pick = pickSkill(sim, u, target, { opening, anticipating: as.why === 'anticipate', armedFrom: as.since, only: act.skill!.id })!;
  as.res = { ...pick.res, preparationStart: as.since };
  if (pick.blocked) as.blocked = pick.blocked;
  else as.blocked = undefined;
  const held = (why: string) => { const h = (st.armedHeld ??= {}); h[why] = (h[why] ?? 0) + 1; as.waiting = why; };
  if (!opening) {
    held(`none:${as.why}`);
    // nothing to strike into yet: a perceived attack on its place sends it out (the evasion follows), else it waits
    if (danger) return release(sim, u, 'danger');
    // the clash it waited for failed (visible): a cautious fighter gives up, a bold one keeps holding while it may
    if (as.why === 'anticipate' && as.inst !== undefined && clashFailed(sim, target, as.inst)
        && sim.rng.next() < clamp(0.55 - 0.06 * over(u, 'composure') + 0.04 * over(u, 'judgment'), 0.1, 0.9)) return release(sim, u, 'cancel');
    // prepared for an opening that is over (not one it expects): after a moment's hold it gives the technique up
    if (as.why !== 'anticipate' && t - as.armAt >= ticks(A.idleHoldMs)) return release(sim, u, 'cancel');
    if (pick.walk > 0.05 && !perceivedDanger(u, target, pick.at)) walkArmed(sim, u, pick.at);
    return;
  }
  // prepared for the opening a clash may bring: a flank or a recovery is not spent on while that wind-up goes on
  if (as.why === 'anticipate' && !opening.amplifies && target.act?.instance === as.inst && target.act?.phase === 'prep') {
    held('awaitClash');
    if (pick.walk > 0.05 && !perceivedDanger(u, target, pick.at)) walkArmed(sim, u, pick.at);
    return;
  }
  if (pick.walk > 0.05) {
    held('walk');
    if (danger && sim.rng.next() < 0.5) return release(sim, u, 'danger');
    // combat-1.9: it does not shuffle with a technique held. Within a dash of its place it strikes from where it stands
    // (the dash covers the gap); further off, it gives the technique up and walks there
    if (v19(sim)) {
      if (pick.walk > A.dashExtraM) return release(sim, u, 'cancel');
    } else {
      walkArmed(sim, u, pick.at);
      return;
    }
  }
  if (pick.blocked) {
    held('blocked');
    st.spaceWaitTicks = (st.spaceWaitTicks ?? 0) + 1;
    const ck = (st.conflicts ??= {});
    ck[pick.blocked.kind] = (ck[pick.blocked.kind] ?? 0) + 1;
    // a faster or narrower technique that fits now, worth giving this one up for
    const alt = pickSkill(sim, u, target, { opening, anticipating: false });
    if (alt && !alt.blocked && alt.skill.id !== act.skill!.id && alt.walk <= 0.05 && placed(sim, alt) && alt.utility > pick.utility + 0.3) {
      release(sim, u, 'switch');
      st.altSkills = (st.altSkills ?? 0) + 1;
      prepare(sim, u, target, alt, 'opening');
      return;
    }
    if (danger) return release(sim, u, 'danger');
    // the opening will be over before the room frees up: keep it ready for the next one, or give it up
    return;
  }
  // an opening it would miss by the time of its impact: strike anyway only if it is still worth it
  if (pick.utility <= 0 && opening.kind === 'window') {
    held('lowValue');
    if (danger) return release(sim, u, 'danger');
    return;
  }
  if ((sim as { v19?: boolean }).v19) {
    // combat-1.9: a wind-up it has seen covers its place or the place it would strike from: committing now would
    // leave it inside the swing mid-technique (startup or post-motion: a counter hit); it breaks off and answers it
    if (danger || perceivedDanger(u, target, pick.at)) return release(sim, u, 'danger');
    // a defender spends a technique on the boss only into a real opening (the window a clash opened): its techniques
    // are what it meets the next swing with
    if (isDefender(u) && !opening.amplifies) return release(sim, u, 'cancel');
    // shaken after a teammate fell: it no longer trusts itself outside a sure opening
    if (nerveOf(u, sim.t) === 'shaken' && !opening.amplifies) return release(sim, u, 'cancel');
  }
  commit(sim, u, target, pick.res);
}

/** The defender's clash against this wind-up has visibly failed (or its technique was broken off). */
function clashFailed(sim: AssaultSim, target: Unit, inst: number): boolean {
  const act = target.act;
  // the wind-up is over without a broken posture, or the clash it waited for visibly failed (seen in the swing)
  if (act?.instance !== inst) return !vulnerable(target, sim.t);
  const log = act.sweep?.log ?? [];
  return log.some((c) => c.res === 'clashFailed' || c.res === 'clashPartial') && !log.some((c) => c.res === 'clashFull');
}

const v19 = (sim: AssaultSim) => !!(sim as { v19?: boolean }).v19;
/** combat-1.9: a technique is begun only within a dash of its striking place; further off, the fighter walks in first. */
const placed = (sim: AssaultSim, p: Pick) => !v19(sim) || p.walk <= A.dashExtraM;

/**
 * At a boss (or any enemy), a fighter without an action decides whether to prepare a technique: for an opening it sees,
 * or one it expects from a defender visibly preparing a clash. True when it began preparing.
 */
export function considerAssault(sim: AssaultSim, u: Unit, target: Unit, o: { reserving: boolean }): boolean {
  if (u.act || u.role === 'support' || !u.skills.some((s) => (u.skillReady[s.id] ?? 0) <= sim.t)) return false;
  if (perceivedDanger(u, target, u.pos)) return false;
  const opening = seenOpening(sim, u, target);
  // a defender squaring up to a wind-up: strike now (a flank, a punish) or prepare and hold for the opening it may bring
  // the front's defenders meet the wind-up themselves (their party assignment); the others may prepare behind them
  const defends = isDefender(u) || u.sweepDefense !== undefined;
  const ant = !defends && sim.init.lab?.assault?.prepare !== false ? anticipation(sim, u, target) : null;
  if (ant) {
    const hold = pickSkill(sim, u, target, { opening: { kind: 'window', leftMs: windowBeliefMs(u), amplifies: true }, anticipating: true });
    const timing = hold ? anticipationTiming(sim, u, target, hold) : 'late';
    const now = opening && !opening.amplifies ? pickSkill(sim, u, target, { opening, anticipating: false }) : null;
    const nowValue = now && !now.blocked && now.walk <= 0.05 ? now.utility : 0;
    // the space it would strike into must not already be promised to another prepared technique (tentative reservations)
    const worth = hold !== null && !hold.blocked && hold.utility > 0 && hold.utility * ant.trust > nowValue;
    // prepared once the clash itself shows (its technique begun) and a stance would last until the opening is seen
    if (worth && ant.shown && timing === 'fits' && placed(sim, hold!)) {
      prepare(sim, u, target, hold, 'anticipate', ant.inst);
      return true;
    }
    // a defender squaring up, or too early to hold a stance: keep the technique (a punish now would spend it)
    if (worth && timing !== 'late') return false;
  }
  if (opening) {
    if (o.reserving && !opening.amplifies) return false;
    const p = pickSkill(sim, u, target, { opening, anticipating: false });
    if (!p || p.utility <= 0) return false;
    if (p.blocked) {
      // not yet prepared: no room to begin (an armed technique's wait is `spaceWaitTicks`)
      u.stats.roomDenied = (u.stats.roomDenied ?? 0) + 1;
      // the technique it wanted has no room: only a compatible alternative is taken
      return false;
    }
    if (!placed(sim, p)) return false;
    noteAlternative(sim, u, target, p, opening);
    prepare(sim, u, target, p, opening.kind === 'window' ? 'opening' : 'direct');
    return true;
  }
  return false;
}

/** Going for the Last Attack (lastAttack.ts), with the boss one of its blows from falling: any technique with room, at once. */
export function strikeLast(sim: AssaultSim, u: Unit, target: Unit): boolean {
  if (u.act || !u.skills.some((s) => (u.skillReady[s.id] ?? 0) <= sim.t)) return false;
  const p = pickSkill(sim, u, target, { opening: seenOpening(sim, u, target), anticipating: false });
  if (!p || p.blocked || !placed(sim, p)) return false;
  prepare(sim, u, target, p, 'direct');
  return true;
}

/** Counts a narrower technique chosen because the strongest one had no room (congestion). */
function noteAlternative(sim: AssaultSim, u: Unit, target: Unit, p: Pick, opening: Opening) {
  const best = u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= sim.t).sort((a, b) => b.power - a.power)[0];
  if (!best || best.id === p.skill.id) return;
  const q = pickSkill(sim, u, target, { opening, anticipating: false, only: best.id });
  if (q?.blocked) u.stats.altSkills = (u.stats.altSkills ?? 0) + 1;
}

/**
 * At impact, the actual geometry again: a body (not the target) standing in the blade's path, or another blade crossing
 * it now, stops the technique. Reservations were intentions; this is what happened.
 */
export function actualInterference(sim: AssaultSim, u: Unit, target: Unit): { by: string; kind: 'weapon' | 'weaponBody' } | null {
  const act = u.act;
  if (!act?.skill) return null;
  const r = reservationFor(u, target, act.skill, act.assault?.res?.origin ?? u.pos, sim.t, sim.t, 'committed');
  r.destination = { ...u.pos };
  const blade = bladePath(r);
  for (const b of sim.solid()) {
    if (b.id === u.id || b.id === target.id) continue;
    if (capsuleDistance(blade, { a: b.pos, b: b.pos, radius: 0 }) + 0.05 < blade.radius + bodyRadius(b) * 0.6) return { by: b.id, kind: 'weaponBody' };
  }
  for (const a of sim.allies()) {
    if (a.id === u.id || a.act?.kind !== 'skill' || a.act.phase !== 'prep' || a.act.assault?.stage === 'preMotion' || a.act.assault?.stage === 'armed') continue;
    const o = heldReservation(sim, a);
    if (!o || o.impactAt < sim.t - 1 || o.executionStart > sim.t) continue;
    if (capsulesTouch(blade, bladePath({ ...o, destination: { ...a.pos } }))) return { by: a.id, kind: 'weapon' };
  }
  return null;
}

const capsulesTouch = (a: Capsule, b: Capsule) => capsuleDistance(a, b) < a.radius + b.radius - 0.02;

/* ------------------------------------------------------------ lab overlay (raid lab only; never production views) */

/** One stretch of time a fighter's prepared or committed technique held the same space (ticks; positions in metres). */
export interface AssaultSpan {
  u: string;
  skill: string;
  stage: AssaultStage;
  state: 'tentative' | 'committed';
  from: number;
  to: number;
  origin: [number, number];
  dest: [number, number];
  tip: [number, number];
  lateral: number;
  rear: number;
  motion: SkillMotionKind;
  impactAt: number;
  /** armed and waiting: the conflict that holds it (kind, with whom) */
  blocked?: { kind: ConflictKind; with: string };
}

/**
 * Collects every prepared and committed technique's space over a battle, merged into spans while it stays the same
 * (call `step(state)` after every tick). For the laboratory's reservation overlay.
 */
export function assaultRecorder() {
  const spans: AssaultSpan[] = [];
  const open = new Map<string, { key: string; span: AssaultSpan }>();
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    spans,
    step(state: CombatState) {
      const seen = new Set<string>();
      for (const u of state.units) {
        const as = u.act?.assault;
        if (!as?.res || u.state !== 'active') continue;
        const r = as.res;
        const span: AssaultSpan = {
          u: u.id, skill: r.skillId, stage: as.stage, state: r.state, from: state.tick, to: state.tick,
          origin: [r2(r.origin.x), r2(r.origin.y)], dest: [r2(r.destination.x), r2(r.destination.y)], tip: [r2(r.tip.x), r2(r.tip.y)],
          lateral: r2(r.lateral), rear: r2(r.rear), motion: r.motion, impactAt: r.impactAt,
          ...(as.blocked ? { blocked: { kind: as.blocked.kind, with: as.blocked.with } } : {}),
        };
        const key = JSON.stringify([span.skill, span.stage, span.state, span.dest, span.tip, span.blocked ?? null, span.impactAt]);
        seen.add(u.id);
        const cur = open.get(u.id);
        if (cur && cur.key === key) { cur.span.to = state.tick; continue; }
        spans.push(span);
        open.set(u.id, { key, span });
      }
      for (const id of [...open.keys()]) if (!seen.has(id)) open.delete(id);
    },
  };
}

import { BALANCE, type BossPatternDef } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';
import type { Act, ActKind, CombatAbility, CombatEvent, CombatInit, CombatState, ParryResult, Tactics, Unit } from './combat.ts';
import { angDiff, angleTo, dist, escapePoint, inArea, type Area, type Vec } from './geometry.ts';
import { bodyRadius, ringJudgement, swingRoom } from './occupancy.ts';
import { guardContribution } from './guardClash.ts';
import { wayDefence, waySoftened } from './ways.ts';
import { sweepReserving } from './front.ts';
import { atLeast, type Confidence } from './knowledge.ts';
import { estimateSpreadMs, noticeChance } from './perception.ts';
import type { Rng } from './rng.ts';
import { responseLatency } from './telegraphResponse.ts';
import { contactMsAt, endSweep, openVulnerability, sweepGuardReduction, type SweepSim, type VulnState } from './sweep.ts';

/**
 * R1.6 boss combat (rules combat-1.0). Pure and deterministic; every roll uses the battle's own stream and only in
 * combat-1.0 battles, so older rules versions replay unchanged.
 *
 *   boss patterns   authored attacks with their own geometry, visible wind-up, targeting, timing, damage and
 *                   recovery. Area attacks strike every ally inside the real area at resolution.
 *   stagger         ordinary Sword Skills only wear down poise (a rare short flinch). The meaningful stagger comes from
 *                   a Sword Skill landing inside the counter window opened by a full cooperative parry of the
 *                   signature attack; it is bounded and cannot be extended or chained.
 *   cooperative     each participant must notice the wind-up, judge it in time, be free, stand legally in reach and in
 *   parry           the blade's path, face the boss, carry a suitable weapon and release within its own timing
 *                   window. The group resolves once per attack instance, deterministically.
 *   perception      allies act on what they perceive (notice, estimated timing with error, response latency), never
 *                   on the hidden resolve tick.
 */

export const BOSS_RULES_VERSION = 'combat-1.0';

const C = BALANCE.combat;
const B = C.boss;
const TICK = C.tickMs;
const BASE = BALANCE.creation.baseAttribute;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Prepared boss directives (R1.6 data contract; the raid planner UI arrives later). Unit ids. */
export interface BossPlan {
  /** assigned to the cooperative parry of a signature attack */
  parry?: string[];
  /** assigned to the counterattack once a parry succeeds */
  counter?: string[];
  /** hold a Sword Skill whenever a signature attack is being prepared */
  reserve?: string[];
  /** a parrier left without enough partners evades instead (default true) */
  evadeFallback?: boolean;
  /** melee spacing around the boss: press in, keep spaced, or each fighter's own judgment (default) */
  spacing?: 'press' | 'spaced';
}

/** A perceived boss wind-up, per ally: what that ally believes, not the hidden truth. */
export interface Cue {
  inst: number;
  caster: string;
  pattern: string;
  signature: boolean;
  noticed: boolean;
  /** recognised and judged (recall + judgment + reaction) */
  readyAt: number;
  /** estimated impact (ms); error from anticipation, distance sense and knowledge */
  estMs: number;
  decided: boolean;
  /** told by a partner's call (the call carries the caller's timing) */
  heard?: boolean;
}

export interface ParryPlan { inst: number; caster: string; releaseMs: number; spot: Vec | null; committedAt: number }
export interface CounterWindow { inst: number; opensAt: number; until: number; consumed: boolean; late: boolean; openers: string[] }

export interface BossUnitState {
  patternReady: Record<string, number>;
  seq: number;
  poise: number;
  poiseAt: number;
  flinchReadyAt: number;
  immuneUntil: number;
  fightStart: number | null;
  counter?: CounterWindow;
  /** the recovery now under way: when it visibly began and after which pattern (its length is not stored here) */
  recovering?: { from: number; pattern: string };
  /** combat-1.7: the counter vulnerability (open window) and when the next one may open (refractory) */
  vuln?: VulnState;
  vulnReadyAt?: number;
  /** combat-1.9: when its next basic swing may start */
  basicReadyAt?: number;
  /** combat-1.7 lab: next scripted pattern */
  labNext?: number;
}

/** The engine surface these rules use (the combat simulator). */
export interface BossSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly rng: Rng;
  readonly t: number;
  ev(e: CombatEvent): void;
  obs(id: string): void;
  unit(id: string | null): Unit | null;
  allies(): Unit[];
  tac(u: Unit): Tactics;
  known(id: string): Confidence | undefined;
  begin(u: Unit, kind: ActKind, ms: number, target: Unit | null, extra?: Partial<Act>): void;
  recover(u: Unit, ms: number): void;
  damage(target: Unit, dmg: number, by: Unit): void;
  moveToward(u: Unit, p: Vec, stopAt?: number): boolean;
  /** combat-1.2 occupancy (absent in older rules) */
  readonly v12?: boolean;
  readonly v13?: boolean;
  readonly v16?: boolean;
  readonly v17?: boolean;
  /** combat-1.9 damage calibration and crowd punishment */
  readonly v19?: boolean;
  reachOf?(u: Unit, t: Unit): number;
  solid?(): Unit[];
}

export const isBossUnit = (u: Unit) => Boolean(u.patterns?.length);

export function bossState(e: Unit): BossUnitState {
  return e.boss ??= { patternReady: {}, seq: 0, poise: 0, poiseAt: 0, flinchReadyAt: 0, immuneUntil: 0, fightStart: null };
}

/* ------------------------------------------------------------ capability (self-knowledge, real attributes) */

export { heavyParryRating, parryWindowMs, weaponParry } from './parryRules.ts';
import { heavyParryRating, parryWindowMs, weaponParry } from './parryRules.ts';

/** Defensive contribution at a timing quality (1 = perfect, `edgeQuality` = edge of the window). */
export function parryContribution(u: Unit, quality: number): number {
  return weaponParry(u) * heavyParryRating(u.attributes) * (u.role === 'tank' ? 1 + B.parry.tankBonus : 1) * quality;
}

function confidenceOf(sim: BossSim, e: Unit, patternId: string): Confidence | undefined {
  const id = `monster:${e.monsterId}:ability:${patternId}`;
  const k = sim.known(id);
  // seen once in this battle: the room has now observed it
  if (!k && sim.s.observations[id]) return 'observed';
  return k;
}

/* ------------------------------------------------------------ boss: choosing an attack */

function phaseReached(e: Unit, phaseId: string) {
  const i = e.phases?.findIndex((p) => p.id === phaseId) ?? -1;
  return i >= 0 && i < e.phaseCount;
}

function areaFor(sim: BossSim, e: Unit, p: BossPatternDef, target: Unit, allies: Unit[], facing?: number): { area: Area; aim: Unit } | null {
  let aim = target;
  if (p.role === 'leap') {
    // the leap lands on a distant group it can see: the ally 5–14 m away with the most allies around it
    const far = allies.filter((a) => { const d = dist(a.pos, e.pos); return d >= 5 && d <= 14; });
    if (far.length === 0) return null;
    const around = (a: Unit) => allies.filter((b) => dist(a.pos, b.pos) <= p.shape.radius).length;
    aim = far.reduce((best, a) => (around(a) > around(best) ? a : best));
  }
  const at = p.shape.at === 'target' ? aim.pos : e.pos;
  const area: Area = {
    // combat-1.7: an attack from the boss goes where it faces (it turned to commit), a leap toward its landing point
    shape: p.shape.shape, x: at.x, y: at.y, dir: facing !== undefined && p.shape.at !== 'target' ? facing : angleTo(e.pos, aim.pos), radius: p.shape.radius,
    ...(p.shape.angle ? { angle: p.shape.angle } : {}), ...(p.shape.width ? { width: p.shape.width } : {}),
  };
  return { area, aim };
}

/** One weighted choice among the basic attack and every available pattern (situational weights from what it sees). */
export function chooseBossAction(sim: BossSim, e: Unit, target: Unit, facing?: number): { pattern: BossPatternDef; area: Area; aim: Unit } | null {
  const st = bossState(e);
  const t = sim.t;
  st.fightStart ??= t;
  const allies = sim.allies();
  // combat-1.7 laboratory: the scripted sequence of patterns, one per attack
  // combat-1.8 laboratory: a training dummy never attacks (space and timing experiments without a threat)
  if (sim.init.lab?.boss?.dummy) return null;
  const script = sim.init.lab?.boss?.patterns;
  if (script?.length) {
    const id = script[(st.labNext ?? 0) % script.length]!;
    const p = (e.patterns ?? []).find((x) => x.id === id);
    const a = p ? areaFor(sim, e, p, target, allies, facing) : null;
    if (!p || !a) return null;
    st.labNext = (st.labNext ?? 0) + 1;
    return { ...a, pattern: p };
  }
  const cands: { pattern: BossPatternDef; area: Area; aim: Unit; w: number }[] = [];
  for (const p of e.patterns ?? []) {
    if ((st.patternReady[p.id] ?? 0) > t) continue;
    if (p.firstAfterMs && (t - st.fightStart) * TICK < p.firstAfterMs) continue;
    if (p.phases && !p.phases.every((ph) => phaseReached(e, ph))) continue;
    const a = areaFor(sim, e, p, target, allies, facing);
    if (!a) continue;
    const n = allies.filter((x) => inArea(a.area, x.pos)).length;
    const min = p.minTargets ?? 1;
    if (n < min) continue;
    // wide swings are drawn to crowds: the more it would catch, the likelier it is
    // combat-1.9: a dense crowd makes them clearly more attractive (only what it sees now: who stands in the reach)
    const w = p.role === 'circle' || p.role === 'frontal' ? p.weight * (sim.v19 ? (n / min) ** BALANCE.combat.calibration.crowdExponent : n / min) : p.weight;
    cands.push({ ...a, pattern: p, w });
  }
  const basic = 4;
  const total = basic + cands.reduce((n, c) => n + c.w, 0);
  let roll = sim.rng.next() * total - basic;
  if (roll < 0) return null;
  for (const c of cands) { roll -= c.w; if (roll < 0) return c; }
  return cands.at(-1) ?? null;
}

export function patternAbility(p: BossPatternDef): CombatAbility {
  return {
    id: p.id, nameKo: p.nameKo, chance: 0, power: p.power, telegraphed: true, unblockable: !p.guardable,
    shape: { ...p.shape, windupMs: p.windupMs, recoverMs: p.recoverMs },
  };
}

/** Called once the wind-up began (the telegraph is visible to everyone): each ally perceives it on its own. */
export function perceiveBossTelegraph(sim: BossSim, e: Unit) {
  const act = e.act!;
  const p = act.boss!;
  const st = bossState(e);
  st.patternReady[p.id] = sim.t + ticks(p.cooldownMs);
  const conf = confidenceOf(sim, e, p.id);
  for (const a of sim.allies()) {
    const at = a.attributes;
    // four draws per ally, whatever the outcome, so the stream never depends on who noticed
    const r1 = sim.rng.next(), r2 = 1 - sim.rng.next(), r3 = sim.rng.next();
    sim.rng.next();
    // combat-1.7: a directional attack warns along its real path (the cone unfolds, then a line travels the path in the
    // swing's own rhythm): easier to notice, and the moment the blade reaches one's place is read more closely
    const SP = BALANCE.combat.sweep.perception;
    const traced = Boolean(act.sweep);
    const seen = a.wayRun ? wayDefence(a.ways, a.wayRun, `${e.monsterId}:${p.id}`).known : 0;
    const chance = (at ? noticeChance(at, conf, undefined, false) : clamp(a.read + 0.5, 0.3, 0.97)) + seen;
    const noticed = r1 < (traced ? Math.min(SP.noticeMax, chance + SP.noticeBonus) : chance);
    const z = Math.sqrt(-2 * Math.log(r2)) * Math.cos(2 * Math.PI * r3);
    const errMs = z * (at ? estimateSpreadMs(at, conf) : BALANCE.statusPipeline.estimate.baseMs) * (traced ? SP.spreadMult : 1);
    const latency = at ? responseLatency(at.reaction, at.judgment, conf).totalMs : 400;
    // combat-1.7: what matters to each ally is when the weapon would reach where it stands (the warning line shows the
    // path); out of the path, the end of the strike
    const own = act.sweep ? contactMsAt(act.sweep.tr, a.pos, bodyRadius(a)) : null;
    a.cue = {
      inst: act.instance!, caster: e.id, pattern: p.id, signature: p.role === 'signature', noticed,
      readyAt: sim.t + ticks(latency), estMs: (own ?? act.until * TICK) + errMs, decided: false,
    };
  }
}

/* ------------------------------------------------------------ allies: deciding what to do about a wind-up */

const plan = (sim: BossSim) => sim.init.bossPlan;
const listed = (ids: string[] | undefined, u: Unit) => Boolean(ids?.includes(u.id));

function readySkill(u: Unit, t: number) {
  return u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= t).sort((a, b) => a.startupMs - b.startupMs)[0];
}

function participants(sim: BossSim, inst: number, caster: string) {
  return sim.allies().filter((a) => a.parryPlan?.inst === inst && a.parryPlan.caster === caster && a.act?.kind === 'parry');
}

/**
 * Per-tick boss handling for an ally. Returns true when it used the unit's tick (stance, step-in, evasion start).
 * Never acts while the unit is committed (Sword Skill startup or post-motion, hit stagger, a dodge).
 */
export function allyBossTick(sim: BossSim, u: Unit): boolean {
  const t = sim.t;
  // a parry stance: step into a legal position, face the attacker, or abandon it when left alone
  if (u.act?.kind === 'parry' && u.parryPlan) {
    const boss = sim.unit(u.parryPlan.caster);
    if (!boss || boss.state !== 'active') return true;
    const pp = u.parryPlan;
    const pattern = boss.act?.boss;
    // the latest moment it could still get clear: wait for partners until then, then give the parry up
    const area = boss.act?.area;
    const outMs = area && inArea(area, u.pos) ? (dist(u.pos, fieldEscape(sim, area, u.pos)) / u.speed) * 1000 : 0;
    if (pattern?.parry && area && boss.act?.instance === pp.inst && plan(sim)?.evadeFallback !== false
        && t * TICK >= pp.releaseMs - outMs - 2 * TICK && participants(sim, pp.inst, boss.id).length < pattern.parry.minContributors
        && canEscape(sim, u, area, pp.releaseMs)) {
      // too few partners as the blow comes: emergency evasion (it may already be too late)
      u.act = null;
      u.parryPlan = undefined;
      sim.ev({ t, k: 'parry', u: u.id, target: boss.id, inst: pp.inst, res: 'abort' });
      startEvade(sim, u, boss);
      return true;
    }
    if (pp.spot && dist(u.pos, pp.spot) > 0.1) sim.moveToward(u, pp.spot);
    u.facing = angleTo(u.pos, boss.pos);
    return true;
  }
  // combat-1.7: a prepared answer to a trajectory attack: a raised guard holds still facing the boss; a clash starts its
  // technique so that it completes at the moment the defender expects the blade
  const sd = u.sweepDefense;
  if (sim.v17 && sd) {
    const boss = sim.unit(sd.caster);
    const live = boss && boss.state === 'active' && boss.act?.instance === sd.inst && boss.act.phase === 'prep' && boss.act.sweep && boss.act.sweep.stopped === undefined;
    if (!live || !boss) { if (!sd.started) u.sweepDefense = undefined; }
    else if (!sd.started) {
      if (u.dodgeTo || t < u.holdUntil || (u.act && !(u.act.kind === 'attack' && u.act.phase === 'prep'))) return false;
      u.facing = angleTo(u.pos, boss.pos);
      if (sd.mode === 'guard') return true;
      const skill = u.skills.find((s) => s.id === sd.skill);
      if (!skill || (u.skillReady[skill.id] ?? 0) > t) { sd.mode = 'guard'; return true; }
      if (sd.atMs - t * TICK - skill.startupMs > TICK / 2) return true;
      if (u.act?.kind === 'attack') u.act = null;
      sd.started = true;
      u.stats.skillsUsed++;
      sim.begin(u, 'skill', skill.startupMs, boss, { skill });
      // the technique completes its startup at this exact moment (sub-tick); its timing is judged against the real contact
      sd.releaseMs = t * TICK + skill.startupMs;
      return true;
    }
  }
  const c = u.cue;
  if (!c || c.decided || t < c.readyAt) return false;
  const boss = sim.unit(c.caster);
  if (!boss || boss.state !== 'active' || boss.act?.instance !== c.inst || boss.act.phase !== 'prep') { u.cue = undefined; return false; }
  if (!c.noticed) { c.decided = true; return false; }
  // believes it already landed: nothing to do any more
  if (c.estMs <= t * TICK) { c.decided = true; return false; }
  // committed to something else: re-check next tick (a basic swing's wind-up can still be abandoned)
  const busy = (u.act && !(u.act.kind === 'attack' && u.act.phase === 'prep')) || t < u.holdUntil || u.dodgeTo;
  if (busy) return false;
  c.decided = true;
  if (sim.v17 && boss.act?.sweep) {
    const choice = decideSweep(sim, u, boss, c);
    if (choice === 'evade') { startEvade(sim, u, boss); return true; }
    return choice === 'defend';
  }
  const choice = decide(sim, u, boss, c);
  if (choice === 'parry') { commitParry(sim, u, boss, c); return true; }
  if (choice === 'evade') { startEvade(sim, u, boss); return true; }
  if (choice === 'reserve') u.reserve = c.inst;
  return false;
}

const wrapAngle = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const EDGE_MARGIN = 0.6;
function inField(sim: BossSim, p: Vec, m = EDGE_MARGIN) {
  return p.x >= m && p.y >= m && p.x <= sim.init.field.w - m && p.y <= sim.init.field.h - m;
}

/**
 * Where to get clear of an attack area without running into the edge of the room: straight out if that stays on the
 * field, otherwise around the area (sideways out of a cone at the same distance, or round the rim of a circle), or to
 * the other side of a line. Falls back to the straight escape when nothing better exists.
 */
export function fieldEscape(sim: BossSim, area: Area, p: Vec): Vec {
  const straight = escapePoint(area, p);
  if (inField(sim, straight)) return straight;
  const cands: Vec[] = [];
  if (area.shape === 'line') {
    const mirror = { x: p.x, y: p.y };
    const dx = p.x - area.x, dy = p.y - area.y;
    const along = dx * Math.cos(area.dir) + dy * Math.sin(area.dir);
    const perp = -dx * Math.sin(area.dir) + dy * Math.cos(area.dir);
    mirror.x = area.x + along * Math.cos(area.dir) + perp * Math.sin(area.dir);
    mirror.y = area.y + along * Math.sin(area.dir) - perp * Math.cos(area.dir);
    cands.push(escapePoint(area, mirror));
  } else {
    const a0 = angleTo(area, p);
    const d = dist(area, p);
    for (let k = 1; k <= 12; k++) {
      for (const sgn of [1, -1]) {
        const a = a0 + sgn * k * (Math.PI / 12);
        cands.push({ x: area.x + (area.radius + 0.8) * Math.cos(a), y: area.y + (area.radius + 0.8) * Math.sin(a) });
        if (area.shape === 'cone') cands.push({ x: area.x + d * Math.cos(a), y: area.y + d * Math.sin(a) });
      }
    }
  }
  const ok = cands.filter((q) => inField(sim, q) && !inArea(area, q));
  if (!ok.length) return straight;
  return ok.reduce((b, q) => (dist(p, q) < dist(p, b) ? q : b));
}

/**
 * Keeping the fight off the walls: once the boss is close to an edge, fighters who read space well take their places
 * on the open side, so its next advance carries it back into the room instead of pinning the raid against the wall.
 * How early they notice and how far they shift grows with spatial awareness; a poor sense of space barely reacts.
 */
function openSideAngle(sim: BossSim, u: Unit, boss: Unit, theta: number) {
  const f = sim.init.field;
  const edge = Math.min(boss.pos.x, f.w - boss.pos.x, boss.pos.y, f.h - boss.pos.y);
  const sense = u.attributes ? u.attributes.spatialAwareness - BASE : 0;
  const S = B.spacing.wall;
  const notice = clamp(S.notice + S.noticePerPoint * sense, S.noticeMin, S.noticeMax);
  if (edge >= notice) return theta;
  const toCentre = angleTo(boss.pos, { x: f.w / 2, y: f.h / 2 });
  const pull = clamp(S.shift + S.shiftPerPoint * sense, 0, S.shiftMax) * clamp((notice - edge) / notice, 0, 1);
  return theta + wrapAngle(toCentre - theta) * pull;
}

/** The first angle around the boss, searching outward from theta, whose point at radius r is on the field. */
function onFieldAngle(sim: BossSim, boss: Unit, theta: number, r: number) {
  for (let k = 0; k <= 24; k++) {
    const a = theta + (Math.PI / 12) * Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    if (inField(sim, { x: boss.pos.x + Math.cos(a) * r, y: boss.pos.y + Math.sin(a) * r })) return a;
  }
  return theta;
}

/** Whether leaving the area before the (estimated) impact is physically possible from here. */
function canEscape(sim: BossSim, u: Unit, area: Area, estMs: number) {
  if (!inArea(area, u.pos)) return true;
  const to = fieldEscape(sim, area, u.pos);
  // the only way out runs off the field: there is none
  if (!inField(sim, to, 0)) return false;
  const out = dist(u.pos, to);
  return (out / u.speed) * 1000 + TICK <= estMs - sim.t * TICK;
}

/** The nearest place inside the attack's arc and within this member's weapon reach: where it would meet the blade. */
export function parrySpot(u: Unit, boss: Unit, area: Area): Vec {
  const th = angleTo(boss.pos, u.pos);
  let dir = th;
  if (area.shape === 'cone' && area.angle) {
    const half = (area.angle * Math.PI) / 360 - 0.15;
    let d = th - area.dir;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    dir = area.dir + clamp(d, -half, half);
  } else if (area.shape === 'line') dir = area.dir;
  const r = clamp(dist(u.pos, boss.pos), 0.8, u.reach * 0.9);
  return { x: boss.pos.x + Math.cos(dir) * r, y: boss.pos.y + Math.sin(dir) * r };
}

/** Whether `x` can be at its parry spot before `atMs` (after `latencyMs` to see and decide), by its visible speed. */
function canReachSpot(sim: BossSim, x: Unit, boss: Unit, area: Area, atMs: number, latencyMs: number) {
  if (weaponParry(x) < B.parry.minWeapon) return false;
  const spot = parrySpot(x, boss, area);
  const d = dist(x.pos, spot);
  return d <= B.parry.callRadius && latencyMs + (d / x.speed) * 1000 + TICK < atMs - sim.t * TICK;
}

/** What a member can see of an ally's ability to join: weapon, role and position, never hidden attributes. */
function visibleParryValue(x: Unit) {
  return weaponParry(x) * (x.role === 'tank' ? 1 + B.parry.tankBonus : 1) * B.parry.expectedQuality;
}

function decide(sim: BossSim, u: Unit, boss: Unit, c: Cue): 'parry' | 'evade' | 'reserve' | 'continue' {
  const area = boss.act!.area!;
  const p = boss.act!.boss!;
  const a = u.attributes;
  const spatial = a ? clamp(0.06 * (a.spatialAwareness - BASE), -0.3, 0.6) : 0;
  const inside = inArea(area, u.pos);
  const near = inside || inArea({ ...area, radius: area.radius + 0.8 + spatial, ...(area.width ? { width: area.width + 1 + spatial } : {}) }, u.pos);
  const hold = sim.tac(u).mechanic === 'hold';
  if (c.signature && p.parry) {
    const bp = plan(sim);
    const assigned = listed(bp?.parry, u);
    // an assignment says what to do once the attack is recognised; it does not recognise an attack nobody has seen
    const knows = Boolean(c.heard) || atLeast(confidenceOf(sim, boss, p.id), 'observed');
    if (knows && canReachSpot(sim, u, boss, area, c.estMs, 0)) {
      const self = parryContribution(u, B.parry.expectedQuality);
      const committed = participants(sim, c.inst, boss.id).filter((x) => dist(x.pos, u.pos) <= B.parry.callRadius);
      const have = committed.reduce((n, x) => n + visibleParryValue(x), self);
      // how far this member counts on others answering a call (cooperation)
      const trust = clamp(0.5 + 0.05 * ((a?.cooperation ?? BASE) - BASE), 0.3, 0.8);
      // allies who could still be in place in time after hearing a call (their weapon, position and speed are visible)
      const could = sim.allies().filter((x) => x !== u && x.act?.kind !== 'parry' && dist(x.pos, u.pos) <= B.parry.callRadius
        && canReachSpot(sim, x, boss, area, c.estMs, 400) && (!bp?.parry || listed(bp.parry, x)));
      const expected = have + trust * could.reduce((n, x) => n + visibleParryValue(x), 0);
      const initiative = u.role === 'tank' || (a ? a.cooperation >= BASE + 1 || a.judgment >= BASE + 2 : false);
      const escape = canEscape(sim, u, area, c.estMs);
      // risk: a member near the end of its health keeps out of a blow it may not survive, if it still can
      const hp = u.hp / u.maxHp;
      // combat-1.9: by what this blow did to it before (or a cautious guess): it must survive a parry that fails
      const fear = (u.flow?.blowLoss?.[p.id] ?? BALANCE.combat.calibration.endurance.parryFear) * (1 + BALANCE.combat.calibration.endurance.spread);
      const risk = sim.v19 ? (hp - fear < 0.1 ? 0.8 : hp - fear < 0.3 ? 0.25 : 0) : hp < 0.35 ? 0.8 : hp < 0.6 ? 0.25 : 0;
      // need: a parry already strong enough does not want more bodies in the blade's path
      const committedValue = committed.reduce((n, x) => n + visibleParryValue(x), 0);
      const stillNeeded = committed.length < p.parry.minContributors || committedValue < p.parry.required * 1.15;
      const disposition = a ? 0.04 * (a.cooperation - BASE) + 0.03 * (a.judgment - BASE) : 0;
      const joinScore = self / (p.parry.required / p.parry.minContributors) + disposition + (stillNeeded ? 0.25 : -0.6) - risk;
      const willing = (assigned && (risk < 0.8 || !escape))
        // joining a parry that is already forming, when it is still needed and this member adds something real
        || (committed.length > 0 && self >= 0.5 && joinScore >= 0.75)
        // starting one (and calling for help) when enough capable allies are in place
        || (committed.length === 0 && initiative && self >= 0.5 && risk < 0.8 && expected >= p.parry.required)
        // cornered: no way out in time, so meet the blow instead of taking it
        || (inside && !escape && self >= 0.5);
      if (willing) return 'parry';
    }
    if (near && !hold) return 'evade';
    const restraint = a ? a.judgment + a.cooperation >= 2 * BASE + 2 : false;
    if (knows && readySkill(u, sim.t) && (listed(bp?.counter, u) || listed(bp?.reserve, u) || restraint)) return 'reserve';
    return 'continue';
  }
  return near && !hold ? 'evade' : 'continue';
}

/**
 * combat-1.7: answering a trajectory attack the ally has noticed. What it can see: the path (the warning), where it
 * stands on it, who stands ahead of it on the path, its own weapon and techniques, its health. Defenders (a tank, or a
 * fighter whose weapon and body can meet a heavy swing) meet the blade with a Sword Skill timed to their own reading of
 * the contact, or raise a guard and hold the front; everyone else gets out of the path when it can.
 */
function decideSweep(sim: BossSim, u: Unit, boss: Unit, c: Cue): 'defend' | 'evade' | 'continue' {
  const t = sim.t;
  const act = boss.act!;
  const p = act.boss!;
  const def = p.trajectory!;
  const tr = act.sweep!.tr;
  const lab = sim.init.lab?.allies?.[u.id];
  const S = BALANCE.combat.sweep;
  const own = contactMsAt(tr, u.pos, bodyRadius(u));
  const inside = own !== null;
  const area = act.area!;
  const a = u.attributes;
  const spatial = a ? clamp(0.06 * (a.spatialAwareness - BASE), -0.3, 0.6) : 0;
  const near = inside || inArea({ ...area, radius: area.radius + 0.8 + spatial, ...(area.width ? { width: area.width + 1 + spatial } : {}) }, u.pos);
  const left = c.estMs - t * TICK;
  // the best technique it could still start in time (its own techniques and their startups are known to it)
  const fits = u.skills.filter((s) => (u.skillReady[s.id] ?? 0) <= t && s.startupMs + TICK <= left);
  const skill = fits.length && def.clash && weaponParry(u) >= B.parry.minWeapon
    ? fits.reduce((best, s) => (guardContribution(u, s, 1) > guardContribution(u, best, 1) ? s : best)) : undefined;
  const set = (mode: 'clash' | 'guard') => {
    u.sweepDefense = { inst: act.instance!, caster: boss.id, mode, atMs: c.estMs, ...(mode === 'clash' && skill ? { skill: skill.id } : {}) };
    return 'defend' as const;
  };
  // laboratory script: the answer a placed fighter gives when the path covers it (off the path it does nothing)
  if (lab) {
    if (!inside) return 'continue';
    if (lab === 'evade') return 'evade';
    if (lab === 'exposed') return 'continue';
    if (lab === 'guard') return set('guard');
    return set(skill ? 'clash' : 'guard');
  }
  const hold = sim.tac(u).mechanic === 'hold';
  if (!inside) return near && !hold ? 'evade' : 'continue';
  // how much of the swing's momentum is left when it gets here: the bodies it can see ahead of it on the path
  const mine = contactMsAt(tr, u.pos, bodyRadius(u))!;
  const ahead = sim.allies().filter((x) => x !== u && (contactMsAt(tr, x.pos, bodyRadius(x)) ?? Infinity) < mine).length;
  const need = (def.clash?.need ?? Infinity) * (def.momentum ? momentumAhead(ahead) : 1);
  const self = skill ? guardContribution(u, skill, B.parry.expectedQuality) : 0;
  const hp = u.hp / u.maxHp;
  const guardCut = p.guardable ? sweepGuardReduction(u) : 0;
  const defender = u.role === 'tank' || (weaponParry(u) >= 0.9 && heavyParryRating(a) >= 1);
  const escape = canEscape(sim, u, area, c.estMs);
  // a defender who sees an ally ahead of it on the path readying a technique against this swing leaves the clash to
  // it (visible: the technique readied at the boss), raises its guard and keeps its own Sword Skill for the opening
  const clashAhead = sim.allies().some((x) => x !== u && x.sweepDefense?.inst === act.instance && x.sweepDefense?.mode === 'clash'
    && (contactMsAt(tr, x.pos, bodyRadius(x)) ?? Infinity) <= mine);
  if (skill && defender && !clashAhead && hp >= 0.4 && self >= need * S.clash.partialAt * 1.6) return set('clash');
  if (defender && hp >= 0.5 && guardCut >= 0.5) return set('guard');
  if (escape && !hold) return 'evade';
  return guardCut > 0 ? set('guard') : 'continue';
}

function momentumAhead(n: number) {
  const m = BALANCE.combat.sweep.momentum;
  return m[Math.min(n, m.length - 1)]!;
}

function startEvade(sim: BossSim, u: Unit, boss: Unit) {
  if (u.act?.phase === 'prep' && u.act.kind === 'attack') u.act = null;
  if (u.act) return;
  u.dodgeTo = fieldEscape(sim, boss.act?.area ?? { shape: 'circle', x: boss.pos.x, y: boss.pos.y, dir: 0, radius: 3 }, u.pos);
  u.holdUntil = (boss.act?.until ?? sim.t) + 1;
  u.dodging = boss.id;
  u.stats.evadeDecisions = (u.stats.evadeDecisions ?? 0) + 1;
  sim.ev({ t: sim.t, k: 'dodgeStart', u: u.id });
}

function commitParry(sim: BossSim, u: Unit, boss: Unit, c: Cue) {
  const t = sim.t;
  if (u.act?.phase === 'prep' && u.act.kind === 'attack') u.act = null;
  const legal = parrySpot(u, boss, boss.act!.area!);
  const spot = dist(u.pos, legal) > 0.15 ? legal : null;
  const first = participants(sim, c.inst, boss.id).length === 0;
  u.parryPlan = { inst: c.inst, caster: boss.id, releaseMs: c.estMs, spot, committedAt: t };
  u.act = { kind: 'parry', phase: 'prep', until: boss.act!.until + 1, target: boss.id, instance: c.inst };
  u.facing = angleTo(u.pos, boss.pos);
  u.stats.parryAttempts = (u.stats.parryAttempts ?? 0) + 1;
  sim.ev({ t, k: 'prep', u: u.id, act: 'parry', target: boss.id, until: Math.round(c.estMs / TICK) });
  if (!first) return;
  // request assistance: allies in earshot learn what is coming and when the caller thinks it lands
  sim.ev({ t, k: 'parryCall', u: u.id, target: boss.id });
  for (const o of sim.allies()) {
    const oc = o.cue;
    if (o === u || !oc || oc.inst !== c.inst || dist(o.pos, u.pos) > B.parry.callRadius || o.act?.kind === 'parry') continue;
    const at = o.attributes;
    const heard = at ? responseLatency(at.reaction, at.judgment, 'verified').reactionMs + responseLatency(at.reaction, at.judgment, 'verified').judgmentMs : 300;
    if (!oc.noticed) { oc.noticed = true; oc.estMs = c.estMs; }
    oc.heard = true;
    oc.decided = false;
    oc.readyAt = Math.max(oc.readyAt, t + ticks(heard));
  }
}

/* ------------------------------------------------------------ resolution */

/** Resolves a boss pattern at its impact tick. Returns the boss's recovery (ms). */
export function resolveBossPattern(sim: BossSim, e: Unit, act: Act): number {
  const p = act.boss!;
  const area = act.area!;
  sim.obs(`monster:${e.monsterId}:ability:${p.id}`);
  const t = sim.t;
  const inArea_ = sim.s.units.filter((u) => u.side === 'ally' && (u.state === 'active' || u.state === 'withdrawing') && inArea(area, u.pos));
  let recoverMs = p.recoverMs;
  // combat-1.7: a trajectory attack has struck what it met along its path already (sweep.ts)
  if (sim.v17 && act.sweep) recoverMs = endSweep(sim as unknown as SweepSim, e, act);
  else if (p.role === 'signature' && p.parry) recoverMs = resolveSignature(sim, e, act, inArea_);
  else for (const a of inArea_) strikeArea(sim, e, a, p);
  if (!(sim.v17 && act.sweep)) for (const a of sim.allies()) if (a.dodging === e.id) {
    a.dodging = null;
    if (!inArea(area, a.pos)) {
      a.stats.dodges++;
      sim.ev({ t, k: 'avoid', u: e.id, target: a.id, res: 'dodge' });
    }
  }
  if (p.role === 'leap' && e.state === 'active') {
    // the boss lands at the edge of the struck area facing where it aimed
    const back = angleTo({ x: area.x, y: area.y }, e.pos);
    e.pos = { x: clamp(area.x + Math.cos(back) * 0.8, 0, sim.init.field.w), y: clamp(area.y + Math.sin(back) * 0.8, 0, sim.init.field.h) };
    e.facing = back + Math.PI;
    sim.ev({ t, k: 'leap', u: e.id, x: Math.round(e.pos.x * 10) / 10, y: Math.round(e.pos.y * 10) / 10,
      impact: { x:area.x, y:area.y, radius:area.radius } });
  }
  for (const a of sim.allies()) if (a.cue && a.cue.inst === act.instance && a.cue.caster === e.id) a.cue = undefined;
  bossState(e).recovering = { from: sim.t, pattern: p.id };
  return recoverMs;
}

function baseDamage(sim: BossSim, e: Unit, target: Unit, power: number) {
  return e.atk * power * (0.85 + sim.rng.next() * 0.3) - target.def;
}

/** An ordinary pattern: every ally inside the real area at resolution is struck once (guard if guardable). */
function strikeArea(sim: BossSim, e: Unit, a: Unit, p: BossPatternDef) {
  let dmg = baseDamage(sim, e, a, p.power);
  let res: 'hit' | 'guard' | 'counter' = 'hit';
  const exposed = a.act?.kind === 'skill';
  if (exposed) { dmg *= BALANCE.hunting.counterHitMult; res = 'counter'; a.stats.counterHitsTaken++; }
  else if (p.guardable && sim.rng.next() < clamp(a.guard + (a.wayRun ? wayDefence(a.ways, a.wayRun, '').guard : 0), 0, 0.8)) { dmg *= 1 - BALANCE.hunting.guardReduction; res = 'guard'; a.stats.guarded++; }
  a.stats.hitByTelegraph++;
  const n = waySoftened(a, Math.max(1, Math.round(dmg)));
  sim.damage(a, n, e);
  sim.ev({ t: sim.t, k: 'hit', u: e.id, target: a.id, dmg: n, res, ability: p.id });
  if (res !== 'guard' && a.state === 'active') a.holdUntil = Math.max(a.holdUntil, sim.t + ticks(BALANCE.hunting.hitStaggerMs));
  if (a.state === 'active' && a.act?.kind === 'skill' && a.act.phase === 'prep' && a.act.skill) {
    sim.ev({ t: sim.t, k: 'cut', u: a.id, skill: a.act.skill.id });
    a.stats.skillsCut = (a.stats.skillsCut ?? 0) + 1;
    a.act = null;
  }
}

interface Attempt { u: Unit; res: ParryResult; c: number; errMs: number }

function evaluate(sim: BossSim, e: Unit, area: Area, u: Unit, impactMs: number): Attempt {
  const errMs = (u.parryPlan?.releaseMs ?? impactMs) - impactMs;
  const out = (res: ParryResult): Attempt => ({ u, res, c: 0, errMs });
  if (u.state !== 'active') return out('disrupted');
  if (sim.t < u.holdUntil) return out('disrupted');
  if (weaponParry(u) < B.parry.minWeapon) return out('weapon');
  if (!inArea(area, u.pos)) return out('outOfArea');
  if (dist(u.pos, e.pos) > u.reach + B.parry.reachMargin) return out('outOfReach');
  if (angDiff(u.facing, angleTo(u.pos, e.pos)) > (B.parry.facingDeg * Math.PI) / 180) return out('facing');
  const w = parryWindowMs(u.attributes);
  if (Math.abs(errMs) > w) return out('mistimed');
  const quality = 1 - (1 - B.parry.edgeQuality) * (Math.abs(errMs) / w);
  return { u, res: 'success', c: parryContribution(u, quality), errMs };
}

/** The signature attack: one deterministic group resolution per instance. Returns the boss's recovery (ms). */
function resolveSignature(sim: BossSim, e: Unit, act: Act, struck: Unit[]): number {
  const p = act.boss!;
  const rule = p.parry!;
  const t = sim.t;
  const impactMs = act.until * TICK;
  const inst = act.instance!;
  // each participant exactly once, in unit order
  const seen = new Set<string>();
  const attempts: Attempt[] = [];
  for (const u of sim.s.units) {
    if (u.side !== 'ally' || u.parryPlan?.inst !== inst || u.parryPlan.caster !== e.id || u.act?.kind !== 'parry' || seen.has(u.id)) continue;
    seen.add(u.id);
    attempts.push(evaluate(sim, e, act.area!, u, impactMs));
  }
  const ok = attempts.filter((x) => x.res === 'success');
  const sumC = ok.reduce((n, x) => n + x.c, 0);
  const coop = ok.length ? ok.reduce((n, x) => n + ((x.u.attributes?.cooperation ?? BASE) - BASE), 0) / ok.length : 0;
  const synergy = 1 + clamp(B.parry.synergyPerPartner * Math.max(0, ok.length - 1) + B.parry.synergyPerCooperation * coop, 0, B.parry.synergyMax);
  const total = sumC * synergy;
  const full = ok.length >= rule.minContributors && total >= rule.required;
  const mitigation = full ? 1 - rule.residual
    : ok.length === 0 ? 0 : Math.min(ok.length >= rule.minContributors ? rule.partialCap : rule.soloCap, total / rule.required);
  for (const x of attempts) {
    sim.ev({ t, k: 'parry', u: x.u.id, target: e.id, inst, res: x.res, ...(x.res === 'success' ? { contribution: Math.round(x.c * 100) / 100 } : {}), errMs: Math.round(x.errMs) });
    if (x.res === 'success') x.u.stats.parrySuccesses = (x.u.stats.parrySuccesses ?? 0) + 1;
  }
  const byId = new Map(attempts.map((x) => [x.u.id, x]));
  // damage: every struck ally exactly once
  let mitigated = 0;
  // one blow: its residual is a fixed total shared by those who met it, never multiplied by their number
  const pool = full ? e.atk * p.power * rule.residual : 0;
  for (const a of struck) {
    const x = byId.get(a.id);
    const base = Math.max(1, baseDamage(sim, e, a, p.power));
    let dmg: number;
    let res: 'hit' | 'counter' | 'deflect';
    if (x?.res === 'success') {
      dmg = full ? Math.max(1, pool * (x.c / sumC) - a.def * 0.5) : base * (1 - mitigation);
      res = 'deflect';
    } else if (x?.res === 'mistimed') {
      // caught off balance by a mistimed parry: the blade still lands on them
      dmg = base * B.parry.mistimedDamage;
      res = 'counter';
    } else {
      // the deflected blade stops short of everyone behind the parriers; an incomplete parry only slows it
      dmg = full ? 0 : base * (1 - mitigation);
      res = 'hit';
    }
    if (res !== 'counter') mitigated += Math.max(0, base - dmg);
    if (dmg <= 0) continue;
    const n = waySoftened(a, Math.max(1, Math.round(dmg)));
    a.stats.hitByTelegraph++;
    sim.damage(a, n, e);
    sim.ev({ t, k: 'hit', u: e.id, target: a.id, dmg: n, res, ability: p.id });
  }
  // credit the mitigation to the successful participants, by contribution
  for (const x of ok) x.u.stats.impactMitigated = (x.u.stats.impactMitigated ?? 0) + Math.round(mitigated * (x.c / sumC));
  sim.ev({ t, k: 'parryResolve', u: e.id, ability: p.id, inst, res: full ? 'full' : ok.length ? 'partial' : attempts.length ? 'failed' : 'none', participants: attempts.length, mitigated: Math.round(mitigated) });
  // participants leave the stance: a clean parry recovers fast, anything else costs balance
  for (const x of attempts) {
    const u = x.u;
    u.parryPlan = undefined;
    if (u.state !== 'active') continue;
    const clean = x.res === 'success' && full;
    const ms = clean ? B.parry.stanceRecoverMs : x.res === 'success' ? B.parry.brokenHoldMs / 2 : B.parry.brokenHoldMs;
    if (!clean) u.holdUntil = Math.max(u.holdUntil, t + ticks(ms));
    if (u.act?.kind === 'parry') sim.recover(u, ms);
  }
  if (!full) return p.recoverMs;
  // combat-1.7: a full deflection opens the same counter vulnerability as a full Sword Skill clash
  if (sim.v17) return openVulnerability(sim as unknown as SweepSim, e, inst, ok.map((x) => x.u.id)) ? 0 : p.recoverMs;
  // a full deflection: the boss reels; a short, explicit counter window opens once
  const st = bossState(e);
  st.counter = { inst, opensAt: t, until: t + ticks(rule.counterWindowMs), consumed: false, late: false, openers: ok.map((x) => x.u.id) };
  sim.ev({ t, k: 'counterWindow', u: e.id, inst, until: st.counter.until });
  for (const x of ok) x.u.stats.counterWindows = (x.u.stats.counterWindows ?? 0) + 1;
  // who may try a counter: participants after their stance recovery, nearby allies after seeing it (reaction + judgment)
  for (const a of sim.allies()) {
    const d = dist(a.pos, e.pos);
    const part = byId.get(a.id)?.res === 'success';
    const reserved = a.reserve === inst || listed(plan(sim)?.counter, a);
    if (!part && d > B.counterRadius && !(reserved && d <= B.parry.callRadius)) continue;
    const at = a.attributes;
    const seeMs = part ? B.parry.stanceRecoverMs
      : at ? responseLatency(at.reaction, at.judgment, 'verified').reactionMs + responseLatency(at.reaction, at.judgment, 'verified').judgmentMs : 300;
    a.counterCue = { inst, caster: e.id, readyAt: t + ticks(seeMs) };
  }
  return rule.deflectRecoverMs;
}

/* ------------------------------------------------------------ allies: counters, reserve and spacing */

/**
 * Inside allyDecide for a free ally. Returns true when it used the decision (a counter started or the unit closes in).
 * The ally sees the boss reeling (its recovery is visible); it does not know when the window closes.
 */
export function bossAllyDecide(sim: BossSim, u: Unit): boolean {
  const t = sim.t;
  const cc = u.counterCue;
  if (!cc) return false;
  if (t < cc.readyAt) return false;
  const boss = sim.unit(cc.caster);
  if (!boss || boss.state !== 'active' || boss.act?.phase !== 'recover' || boss.boss?.counter?.inst !== cc.inst || boss.boss.counter.consumed) {
    u.counterCue = undefined;
    return false;
  }
  const skill = readySkill(u, t);
  if (!skill) { u.counterCue = undefined; return false; }
  const reach = u.role === 'support' && !sim.v16 ? Math.max(u.reach, 6) : sim.reachOf ? sim.reachOf(u, boss) : u.reach;
  if (dist(u.pos, boss.pos) > reach) { sim.moveToward(u, boss.pos, reach * 0.85); return true; }
  u.counterCue = undefined;
  u.reserve = undefined;
  u.stats.counterAttempts = (u.stats.counterAttempts ?? 0) + 1;
  u.stats.skillsUsed++;
  sim.begin(u, 'skill', skill.startupMs, boss, { skill });
  return true;
}

/** True while this ally holds its Sword Skills for a signature counter that has not resolved yet. */
export function reservingSkill(sim: BossSim, u: Unit): boolean {
  if (sim.v17 && u.side === 'ally') {
    const boss = sim.s.units.find((e) => e.side === 'enemy' && e.state === 'active' && isBossUnit(e));
    if (boss && sweepReserving(sim as never, u, boss)) return true;
  }
  if (u.reserve === undefined) return false;
  const inst = u.reserve;
  for (const e of sim.s.units) {
    if (e.side !== 'enemy' || e.state !== 'active') continue;
    if (e.act?.instance === inst && e.act.boss?.role === 'signature' && e.act.phase === 'prep') return true;
    const w = e.boss?.counter;
    if (w && w.inst === inst && !w.consumed && sim.t <= w.until) return true;
  }
  u.reserve = undefined;
  return false;
}

/**
 * Where a melee ally should go to fight a boss. Fighters spread around it by arc spacing (spatial awareness,
 * formation directive, or the prepared spacing plan). When every slot in reach is taken, a fighter waits just
 * outside the boss's reach and comes in when the boss is recovering or reeling.
 */
export function bossApproach(sim: BossSim, u: Unit, boss: Unit): { at: Vec; wait: boolean; hold?: boolean } {
  const S = B.spacing;
  // reading a wind-up it has noticed: hold still until it has decided what to do about it
  if (u.cue?.noticed && !u.cue.decided && boss.act?.instance === u.cue.inst && boss.act.phase === 'prep') return { at: { ...u.pos }, wait: true, hold: true };
  const p = plan(sim)?.spacing;
  const formation = sim.tac(u).formation;
  const own = u.attributes ? clamp(S.base + S.perPoint * (u.attributes.spatialAwareness - BASE), S.min, S.max) : S.base;
  const spacing = p === 'press' ? S.press : p === 'spaced' ? S.spaced
    : clamp(own * (formation === 'tight' ? 0.8 : formation === 'spread' ? 1.25 : 1), S.min, S.max * 1.25);
  // combat-1.2: reach counts the boss's body; a fighter needs the room its weapon swings in; distance sense sets the ring
  const occ = Boolean(sim.v12);
  const rOf = (a: Unit) => (occ ? sim.reachOf!(a, boss) : a.reach);
  const room = occ ? Math.max(spacing, swingRoom(u, formation)) : spacing;
  const r = rOf(u) * 0.85 * (occ ? ringJudgement(u.attributes) : 1);
  const here = dist(u.pos, boss.pos);
  const others = sim.allies().filter((a) => a.id !== u.id && a.role !== 'support' && dist(a.pos, boss.pos) <= rOf(a) + 0.2);
  const slots = Math.max(3, Math.floor((2 * Math.PI * r) / room));
  // a staggered boss draws the waiting fighters in; so does the long recovery after an authored attack, but only for
  // those who know that attack well enough to judge there is time to close in and strike
  const travelMs = Math.max(0, here - rOf(u)) / u.speed * 1000;
  const open = boss.staggerUntil > sim.t || recoveryOpening(sim, u, boss) >= travelMs + C.basicPrepMs + C.basicFollowMs;
  const theta0 = openSideAngle(sim, u, boss, angleTo(boss.pos, u.pos));
  // more fighters in reach than places: those who can make the least of a place right now step back out between
  // openings (engagement priority; the stable id only breaks exact ties)
  const crowd = [...others, u].filter((a) => dist(a.pos, boss.pos) <= rOf(a) + 0.2 || a === u);
  const value = new Map(crowd.map((a) => [a.id, engagementValue(sim, a, boss, a === u)]));
  const ahead = (a: Unit) => value.get(a.id)! > value.get(u.id)! || (value.get(a.id) === value.get(u.id) && a.id < u.id);
  // the same ranking decides who waits outside: an incumbent keeps its place unless someone can make clearly more of it
  const excess = crowd.filter((a) => a !== u && ahead(a)).length >= slots;
  if (!open && excess) {
    // once the wide swings have been seen, wait just beyond the widest of them; before that, a step beyond its reach
    const seen = (boss.patterns ?? []).filter((p) => (p.role === 'circle' || p.role === 'frontal') && atLeast(confidenceOf(sim, boss, p.id), 'observed'));
    const sr = seen.length ? Math.max(...seen.map((p) => p.shape.radius)) + S.seenMargin : boss.reach + S.standoff;
    const tw = onFieldAngle(sim, boss, theta0, sr);
    return { at: { x: boss.pos.x + Math.cos(tw) * sr, y: boss.pos.y + Math.sin(tw) * sr }, wait: true };
  }
  const gap = room / r;
  // combat-1.2: places others have claimed while walking to them count as taken; nobody else may stand on the spot
  const claimed = occ ? sim.allies().filter((a) => a.id !== u.id && !others.includes(a) && a.flow?.claim?.target === boss.id && !a.flow.claim.wait
    && sim.t - a.flow.claim.t <= BALANCE.combat.occupancy.claimTicks).map((a) => a.flow!.claim!.theta) : [];
  const taken = [...others.map((a) => angleTo(boss.pos, a.pos)), ...claimed];
  const solid = occ ? sim.solid!().filter((b) => b.id !== u.id && b.id !== boss.id) : [];
  const free = (th: number) => {
    const p = { x: boss.pos.x + Math.cos(th) * r, y: boss.pos.y + Math.sin(th) * r };
    return taken.every((x) => angDiff(x, th) >= gap) && inField(sim, p, 0.3)
      && solid.every((b) => dist(b.pos, p) >= bodyRadius(u) + bodyRadius(b) - 0.02);
  };
  let theta = theta0;
  for (let k = 0; k <= 24 && !free(theta); k++) {
    const step = gap / 2 * Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    if (free(theta0 + step)) { theta = theta0 + step; break; }
  }
  return { at: { x: boss.pos.x + Math.cos(theta) * r, y: boss.pos.y + Math.sin(theta) * r }, wait: false };
}

/**
 * Engagement priority for a place at the boss: what a fighter can make of it now, from what the others can see
 * (Sword Skill ready, free to act, health, metres still to cover, weapon reach, holding the boss's attention, already
 * in place). The fighter's own judgment and cooperation colour only its own claim: a confident fighter presses its
 * claim, a cooperative one gives way.
 */
export function engagementValue(sim: BossSim, a: Unit, boss: Unit, self: boolean): number {
  const t = sim.t;
  const ready = a.skills.some((s) => (a.skillReady[s.id] ?? 0) <= t) ? 0.8 : 0;
  const free = a.act && a.act.kind !== 'attack' ? 0 : t < a.holdUntil ? 0.2 : 0.6;
  const hp = a.hp / a.maxHp;
  const move = Math.max(0, dist(a.pos, boss.pos) - a.reach);
  const held = boss.act?.target === a.id || boss.act === null && Object.entries(boss.threat).sort((x, y) => y[1] - x[1])[0]?.[0] === a.id;
  const inPlace = dist(a.pos, boss.pos) <= a.reach + 0.2 ? 0.4 : 0;
  const own = self && a.attributes ? 0.04 * (a.attributes.judgment - BASE) - 0.03 * (a.attributes.cooperation - BASE) : 0;
  return ready + free + hp - 0.25 * move + 0.2 * (a.reach - 1.5) + (held ? 0.8 : 0) + inPlace + own;
}

/**
 * How long (ms) this fighter believes the boss's ordinary recovery still lasts: zero unless it knows the pattern
 * (inferred or better). It knows the pattern's usual recovery, sees when the recovery began, and reads it
 * conservatively by anticipation and judgment; it never sees the hidden end tick.
 */
export function recoveryOpening(sim: BossSim, u: Unit, boss: Unit): number {
  const r = boss.boss?.recovering;
  if (!r || boss.act?.phase !== 'recover' || !boss.act.boss || boss.act.boss.id !== r.pattern) return 0;
  const conf = confidenceOf(sim, boss, r.pattern);
  if (!atLeast(conf, 'inferred')) return 0;
  const a = u.attributes;
  const over = a ? 0.04 * (a.anticipation - BASE) + 0.02 * (a.judgment - BASE) : 0;
  const read = conf === 'verified' ? clamp(0.8 + over / 2, 0.7, 1) : clamp(0.55 + over, 0.4, 0.9);
  return boss.act.boss.recoverMs * read - (sim.t - r.from) * TICK;
}

/* ------------------------------------------------------------ allies hitting the boss: poise, flinch, major stagger */

export function bossHitRules(sim: BossSim, u: Unit, act: Act, e: Unit) {
  if (!act.skill || e.state !== 'active') return;
  const t = sim.t;
  const st = bossState(e);
  const w = st.counter;
  if (w && !w.consumed && t >= w.opensAt && t <= w.until) {
    w.consumed = true;
    if (t >= st.immuneUntil) {
      e.staggerUntil = t + ticks(B.majorStaggerMs);
      st.immuneUntil = e.staggerUntil + ticks(B.staggerImmunityMs);
      e.nextAttack = Math.max(e.nextAttack, e.staggerUntil);
      sim.ev({ t, k: 'stagger', u: e.id, until: e.staggerUntil, kind: 'major' });
      sim.ev({ t, k: 'counter', u: u.id, target: e.id, inst: w.inst, res: 'stagger', openers: [...w.openers] });
      // attribution: the counter that landed, and the parriers whose deflection opened it
      u.stats.staggerCounters = (u.stats.staggerCounters ?? 0) + 1;
      for (const id of w.openers) {
        const o = sim.unit(id);
        if (o) o.stats.staggerAssists = (o.stats.staggerAssists ?? 0) + 1;
      }
    }
    return;
  }
  if (w && !w.consumed && !w.late && t > w.until && t <= w.until + ticks(B.lateCounterGraceMs)) {
    w.late = true;
    sim.ev({ t, k: 'counter', u: u.id, target: e.id, inst: w.inst, res: 'late' });
  }
  // combat-1.3: ordinary blows go through the shared impact model (impact.ts) instead
  if (sim.v13) return;
  // ordinary Sword Skills: poise only
  st.poise = Math.max(0, st.poise - B.poise.regenPerSec * ((t - st.poiseAt) * TICK) / 1000) + act.skill.power * B.poise.perSkillPower;
  st.poiseAt = t;
  if (st.poise >= B.poise.threshold && t >= st.flinchReadyAt && t >= st.immuneUntil && t >= e.staggerUntil) {
    st.poise = 0;
    st.flinchReadyAt = t + ticks(B.poise.cooldownMs);
    e.staggerUntil = t + ticks(B.poise.flinchMs);
    e.nextAttack = Math.max(e.nextAttack, e.staggerUntil);
    // a flinch only stops a basic swing; an authored pattern's wind-up carries on
    if (e.act?.phase === 'prep' && e.act.kind === 'attack') e.act = null;
    sim.ev({ t, k: 'stagger', u: e.id, until: e.staggerUntil, kind: 'flinch' });
  }
}

export { patternAbility as bossPatternAbility };

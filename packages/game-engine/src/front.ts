import { BALANCE } from '@aincrad/game-data';
import type { CombatInit, CombatState, Tactics, Unit } from './combat.ts';
import { angDiff, angleTo, dist, inArea, type Area, type Vec } from './geometry.ts';
import { atLeast, type Confidence } from './knowledge.ts';
import { bodyRadius, reachTo, rethinkTicks, ringJudgement, strikeBlocker, swingRoom } from './occupancy.ts';
import { vulnerable } from './sweep.ts';
import { assaultRoom } from './assault.ts';
import { enduranceCall, failLossOf, strikerMustStepBack } from './calibration.ts';
import { bossSeenBy } from './cohesion.ts';
import { distanceFactor } from './rout.ts';
import { goesForLast } from './lastAttack.ts';

/**
 * Illfang Stage 3 (rules combat-1.6): the combat front around a boss.
 *
 * Bands, not rings. A fighter near a boss is in one of three modes, each with a preferred behavioural distance:
 *   attack   a place in weapon reach, reserved for one specific attack (or defensive action) and released after it;
 *   ready    just outside the boss's own reach, a technique due soon, waiting for a place or an opening;
 *   observe  beyond the wide swings it has seen, reading the boss while nothing is due.
 * Within a band the place is chosen by cost, not by an angle formula: the boss's facing (the one it is fighting
 * holds the front, the others prefer flanks and rear), the fighter's own preferred flank, crowding, walls, the walk
 * there and the danger it has perceived. So the raid forms an uneven front that follows the boss, not a circle.
 *
 * Movement intent. The chosen place is kept, relative to the boss, until a reason to reconsider appears: the place
 * became invalid (a body stays on it, it left the field, its strike line closed), the boss changed what it does or
 * turned, a perceived attack covers it, the way there is blocked, a better opportunity opened (an attack place freed
 * while a technique is ready), or its attack is done. Each reconsideration is counted with its reason.
 *
 * Reservations. An attack place is held by an attack intent from the moment it is chosen until the attack it was
 * chosen for has finished (or the reservation lapses unused). Others treat a reserved arc as taken. A fighter that
 * found no free place waits in the ready band and tries again only when a place is released or the boss changes
 * what it does: it does not keep walking at an occupied place.
 *
 * Perception: a fighter avoids only telegraphs it has noticed (its own cue), and reads only the boss's visible
 * state (what it is doing, where it faces, whom it attacks). Deterministic: no random draws.
 */
export const SPATIAL_RULES_VERSION = 'combat-1.6';

const FR = BALANCE.combat.front;
const B = BALANCE.combat.boss;
const TICK = BALANCE.combat.tickMs;
const BASE = BALANCE.creation.baseAttribute;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export type FrontMode = 'attack' | 'ready' | 'observe';
/**
 * Why a fighter chose a new place: first time; the place became invalid; the boss changed what it does or turned;
 * a perceived attack covers the place; the way there is blocked; an attack place opened while it has a reason to
 * attack; its own technique came due or fell out of reach (readiness); its attack is over; an unused reservation
 * lapsed; a passing ally asked it to keep its way clear.
 */
export type ReplanReason = 'start' | 'invalid' | 'boss' | 'danger' | 'blocked' | 'opportunity' | 'readiness' | 'done' | 'expired' | 'makeWay' | 'engaged';
export const REPLAN_REASONS: readonly ReplanReason[] = ['start', 'invalid', 'boss', 'danger', 'blocked', 'opportunity', 'readiness', 'done', 'expired', 'makeWay', 'engaged'];

export interface FrontIntent {
  mode: FrontMode;
  target: string;
  /** the place, relative to the boss (it follows the boss without being re-planned) */
  theta: number;
  r: number;
  since: number;
  /** an attack reservation lapses after this tick unless its attack has begun */
  until: number;
  /** the attack it was reserved for has begun */
  committed?: boolean;
  /** what the boss was doing and where it faced when the place was chosen */
  sig: string;
  facing: number;
  /** releases seen at the boss when this fighter last looked for an attack place */
  releases: number;
  /** it looked for an attack place and found none (it waits for a release or a change at the boss) */
  denied?: boolean;
  /** a lane another fighter asked it to keep clear of (its own place is chosen off it) */
  clear?: { from: Vec; to: Vec };
  /** why the place was chosen */
  why?: ReplanReason;
}

export interface FrontSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly t: number;
  allies(): Unit[];
  solid(): Unit[];
  tac(u: Unit): Tactics;
  known(id: string): Confidence | undefined;
  /** who the boss is going for when it is not acting (what anyone sees it walk at) */
  enemyTarget?(e: Unit): Unit | null;
  readonly v17?: boolean;
  /** combat-1.8: attack places are as wide as the fighter's narrowest technique needs (assault.ts), not its weapon */
  readonly v18?: boolean;
  /** combat-1.9: defenders rotate from their expected heavy-blow damage (calibration.ts) */
  readonly v19?: boolean;
}

/** What a fighter can see of what the boss is doing (its signature changes when it starts or ends something). */
export function bossSignature(boss: Unit, t: number): string {
  const a = boss.act;
  const staggered = boss.staggerUntil > t;
  return `${a?.kind ?? '-'}:${a?.phase ?? '-'}:${a?.instance ?? a?.boss?.id ?? a?.target ?? ''}:${staggered ? 's' : ''}:${boss.phaseCount}`;
}

/** Releases of attack places at this boss so far (kept on the boss's own flow state). */
export function frontReleases(boss: Unit): number {
  return boss.flow?.frontReleases ?? 0;
}

function release(sim: FrontSim, u: Unit, boss: Unit) {
  (boss.flow ??= {}).frontReleases = frontReleases(boss) + 1;
  void sim;
  void u;
}

/** A small deterministic number in [0, 1) from a unit id (its own taste: preferred flank, preferred distance). */
function taste(id: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

const placeOf = (boss: { pos: Vec }, theta: number, r: number): Vec => ({ x: boss.pos.x + Math.cos(theta) * r, y: boss.pos.y + Math.sin(theta) * r });
const inField = (sim: FrontSim, p: Vec, m: number) => p.x >= m && p.y >= m && p.x <= sim.init.field.w - m && p.y <= sim.init.field.h - m;

/** The name of what is known about a monster's ability (every fighter asks for the same few, every tick). */
const FACTS = new Map<string, Map<string, string>>();
function abilityFact(monsterId: string | null | undefined, patternId: string): string {
  const key = String(monsterId);
  let of = FACTS.get(key);
  if (!of) FACTS.set(key, of = new Map());
  let id = of.get(patternId);
  if (!id) of.set(patternId, id = `monster:${monsterId}:ability:${patternId}`);
  return id;
}

function confidence(sim: FrontSim, boss: Unit, patternId: string): Confidence | undefined {
  const id = abilityFact(boss.monsterId, patternId);
  return sim.known(id) ?? (sim.s.observations[id] ? 'observed' : undefined);
}

/** Centre distances of the three bands for this fighter (its own preference inside each). */
export function bandRadii(sim: FrontSim, u: Unit, boss: Unit) {
  const floor = bodyRadius(u) + bodyRadius(boss) + 0.05;
  const attack = Math.max(floor, reachTo(u, boss) * FR.attackRing * ringJudgement(u.attributes));
  // the boss's own reach to this fighter (a body is struck within it): the ready band starts just beyond
  const bossReach = reachTo(boss, u) + BALANCE.combat.occupancy.connectTolerance;
  const ready = Math.max(attack + 0.6, bossReach + FR.readyMargin + FR.readySpread * taste(u.id, 2));
  const seen = (boss.patterns ?? []).filter((p) => (p.role === 'circle' || p.role === 'frontal') && atLeast(confidence(sim, boss, p.id), 'observed'));
  const wide = seen.length ? Math.max(...seen.map((p) => p.shape.radius)) + B.spacing.seenMargin : 0;
  const observe = Math.max(wide, ready + FR.observeMin) + FR.observeSpread * taste(u.id, 3) + bodyRadius(u);
  if (!sim.v19) return { attack, ready, observe };
  // combat-1.9: an attacker waits well clear of the boss (it is faster than any fighter and its basic swing is wide):
  // at least `attackerReach` × the boss's reach, until it steps in for a technique. The defenders standing by keep
  // the near band: they are the bodies the boss meets first. The waiting group (neither defending nor about to
  // strike: resting, recharging) stands `waiting` × further off, plainly apart from the fight.
  const D = BALANCE.combat.calibration.distance;
  // where it waits is its own draw around the band (N(1, σ), redrawn at each reposition), pushed out by its wounds
  // (lost HP squared): some stand nearer, some further, the wounded well back. Never inside the boss's reach.
  const k = distanceFactor(u);
  const floor19 = bossReach + FR.readyMargin;
  // going for the Last Attack it does not wait back there, wounded or not: right at the edge of the boss's reach
  if (goesForLast(u, boss)) return { attack, ready: floor19, observe: floor19 + FR.observeMin };
  const ready19 = Math.max(floor19, (isDefender(u) ? ready : Math.max(ready, D.attackerReach * bossReach + FR.readySpread * taste(u.id, 2))) * k);
  return { attack, ready: ready19, observe: Math.max(observe * D.waiting * k, ready19 + FR.observeMin) };
}

/** The one the boss is fighting, as seen: the target of what it is doing, else the one it goes for. */
function holdsBoss(boss: Unit, u: Unit, sim?: FrontSim) {
  if (boss.act?.target) return boss.act.target === u.id;
  // combat-1.7: the fighter it is committed to (attention; visible as whom it turns to)
  if (sim?.v17 && boss.attnTarget) return boss.attnTarget === u.id;
  if (sim?.enemyTarget) return sim.enemyTarget(boss)?.id === u.id;
  const top = Object.entries(boss.threat).sort((a, b) => b[1] - a[1])[0];
  return top?.[0] === u.id;
}

/** Whether a perceived wind-up of the boss covers this point (only a telegraph this fighter has noticed). */
function perceivedDanger(u: Unit, boss: Unit, p: Vec) {
  const a = boss.act;
  if (!a || a.phase !== 'prep' || !a.area) return false;
  if (a.instance !== undefined && !(u.cue?.noticed && u.cue.inst === a.instance)) return false;
  return inArea(a.area, p);
}

interface Taken { theta: number; r: number; room: number }

/** Attack places held at this boss by others: live reservations, and allies striking it from where they stand. */
function attackHolds(sim: FrontSim, u: Unit, boss: Unit): Taken[] {
  const out: Taken[] = [];
  for (const a of sim.allies()) {
    if (a.id === u.id) continue;
    const it = a.flow?.intent;
    const room = sim.v18 ? assaultRoom(a) : swingRoom(a, sim.tac(a).formation);
    if (it?.target === boss.id && it.mode === 'attack' && (it.committed || sim.t <= it.until)) out.push({ theta: it.theta, r: it.r, room });
    // where it actually strikes from (a counter, a parry stance, a body a little off its place)
    if (a.act && a.act.target === boss.id && dist(a.pos, boss.pos) <= reachTo(a, boss) + 0.2) out.push({ theta: angleTo(boss.pos, a.pos), r: dist(a.pos, boss.pos), room });
  }
  return out;
}

/** Points others intend to stand on (any mode), so waiting fighters do not choose the same spot. */
function intendedSpots(sim: FrontSim, u: Unit, boss: Unit): Vec[] {
  const out: Vec[] = [];
  for (const a of sim.allies()) {
    if (a.id === u.id) continue;
    const it = a.flow?.intent;
    if (it?.target === boss.id) out.push(placeOf(boss, it.theta, it.r));
  }
  return out;
}

/**
 * Whether anybody else means to stand within `w` of the point p at (·, r) around the boss. Two points around one centre are
 * at least as far apart as their distances from it differ, which spares most of the angles.
 */
function spotTaken(sim: FrontSim, u: Unit, boss: Unit, p: Vec, r: number, w: number): boolean {
  for (const a of sim.allies()) {
    const it = a.flow?.intent;
    if (!it || it.target !== boss.id || Math.abs(it.r - r) > w + 1e-6 || a.id === u.id) continue;
    const q = placeOf(boss, it.theta, it.r);
    if (!apart(q, p, w) && dist(q, p) < w) return true;
  }
  return false;
}

/** Surely further apart than `w` on one axis (cheap; the small slack keeps every borderline case for the exact test). */
const apart = (a: Vec, b: Vec, w: number) => Math.abs(a.x - b.x) > w + 1e-6 || Math.abs(a.y - b.y) > w + 1e-6;

function nearLane(p: Vec, lane: { from: Vec; to: Vec }, w: number) {
  const { from, to } = lane, m = w + 1e-6;
  if (p.x < Math.min(from.x, to.x) - m || p.x > Math.max(from.x, to.x) + m || p.y < Math.min(from.y, to.y) - m || p.y > Math.max(from.y, to.y) + m) return false;
  const dx = lane.to.x - lane.from.x, dy = lane.to.y - lane.from.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return dist(p, lane.from) < w;
  const k = clamp(((p.x - lane.from.x) * dx + (p.y - lane.from.y) * dy) / len2, 0, 1);
  return dist(p, { x: lane.from.x + dx * k, y: lane.from.y + dy * k }) < w;
}

/** combat-1.9: a known wide attack's reach, how likely it is, and how many others stand (or mean to stand) in it */
interface Exposure { area: Area; lik: number; others: number; self: number }

interface Ctx { holds: Taken[]; spots: Vec[]; solid: Unit[]; room: number; holder: boolean; aware: number; side: number; flank: number; clear?: { from: Vec; to: Vec }; expo?: Exposure[] }

/**
 * combat-1.9: the reaches of the boss's wide attacks this fighter knows (where it faces, and where whoever it turned
 * to stands), with the allies inside each. Its sense of space, judgment and cooperation scale how much it weighs them.
 */
function exposures(sim: FrontSim, u: Unit, boss: Unit): Exposure[] {
  const X = BALANCE.combat.calibration.exposure;
  const a = u.attributes;
  const pts = a ? (a.spatialAwareness + a.judgment + a.cooperation) / 3 - BASE : 0;
  const sense = clamp(X.sense.base + X.sense.perPoint * pts, X.sense.min, X.sense.max);
  const others = sim.allies().filter((x) => x.id !== u.id && (x.state === 'active' || x.state === 'withdrawing'))
    .map((x) => (x.flow?.intent?.target === boss.id ? placeOf(boss, x.flow.intent.theta, x.flow.intent.r) : x.pos));
  const turned = boss.attnTarget ? sim.allies().find((x) => x.id === boss.attnTarget) : undefined;
  const dirs: [number, number][] = turned && angDiff(angleTo(boss.pos, turned.pos), boss.facing) > 0.35
    ? [[boss.facing, 1 - X.turnShare], [angleTo(boss.pos, turned.pos), X.turnShare]] : [[boss.facing, 1]];
  // a defender in front, visibly ready to meet the swing with a technique
  const cover = sim.allies().some((x) => x.id !== u.id && isDefender(x) && x.flow?.resting === undefined && x.skills.some((s) => (x.skillReady[s.id] ?? 0) <= sim.t)
    && angDiff(angleTo(boss.pos, x.pos), boss.facing) < 0.6 && dist(x.pos, boss.pos) <= reachTo(x, boss) + 0.5);
  const out: Exposure[] = [];
  for (const p of boss.patterns ?? []) {
    if (p.role !== 'frontal' && p.role !== 'circle') continue;
    const k = X.knowledge[confidence(sim, boss, p.id) ?? ''];
    if (!k) continue;
    const radius = p.shape.radius + X.margin;
    if (p.role === 'circle') {
      const area: Area = { shape: 'circle', x: boss.pos.x, y: boss.pos.y, dir: 0, radius };
      out.push({ area, lik: X.likelihood.circle * k * sense, others: others.filter((q) => inArea(area, q)).length, self: X.wSelf });
      continue;
    }
    for (const [dir, share] of dirs) {
      const area: Area = { shape: 'cone', x: boss.pos.x, y: boss.pos.y, dir, radius, angle: p.shape.angle ?? 90 };
      out.push({ area, lik: X.likelihood.frontal * share * k * sense * (cover ? 1 - X.clashCover : 1), others: others.filter((q) => inArea(area, q)).length, self: 0 });
    }
  }
  return out;
}

function context(sim: FrontSim, u: Unit, boss: Unit, clear?: { from: Vec; to: Vec }): Ctx {
  const sense = u.attributes ? u.attributes.spatialAwareness - BASE : 0;
  // most ticks only re-check the place held, which reads few of these: the costly ones are worked out when first read
  // (within the same decision, before anything moves, so the value is the one it would have had here)
  let holds: Taken[] | undefined, spots: Vec[] | undefined, expo: Exposure[] | undefined;
  const weighs = sim.v19 && sim.init.lab?.exposure !== false;
  return {
    get holds() { return (holds ??= attackHolds(sim, u, boss)); },
    get spots() { return (spots ??= intendedSpots(sim, u, boss)); },
    get expo() { return weighs ? (expo ??= exposures(sim, u, boss)) : undefined; },
    solid: sim.solid().filter((b) => b.id !== u.id && b.id !== boss.id), room: sim.v18 ? assaultRoom(u) : swingRoom(u, sim.tac(u).formation),
    holder: u.role === 'tank' || holdsBoss(boss, u, sim),
    // how strongly it reads the boss's front: a poor sense of space barely avoids it
    aware: clamp(0.75 + 0.08 * sense, 0.35, 1.3),
    side: taste(u.id, 1) < 0.5 ? 1 : -1,
    flank: ((FR.flankDeg + FR.flankSpreadDeg * taste(u.id, 4)) * Math.PI) / 180,
    ...(clear ? { clear } : {}),
  };
}

/** A body only passing (walking to its own place elsewhere). */
const passing = (b: Unit, boss: Unit) => b.side === 'ally' && b.state === 'active' && !b.act && Boolean(b.flow?.intent)
  && dist(placeOf(boss, b.flow!.intent!.theta, b.flow!.intent!.r), b.pos) > 0.6;

/** Whether an attack from (theta, r) would need room another attacker holds. */
function reservedAt(u: Unit, theta: number, r: number, c: Ctx): boolean {
  const ring = bodyRadius(u) * 2 + 0.2;
  for (const h of c.holds) {
    if (Math.abs(h.r - r) < ring && angDiff(h.theta, theta) * Math.min(r, h.r) < (c.room + h.room) / 2) return true;
  }
  return false;
}

/** Hard conditions for standing at (theta, r) in a mode; null when allowed, else why not. */
function blockedAt(sim: FrontSim, u: Unit, boss: Unit, mode: FrontMode, theta: number, r: number, c: Ctx, near: Unit[] = c.solid): string | null {
  const p = placeOf(boss, theta, r);
  if (!inField(sim, p, 0.4)) return 'field';
  const ra = bodyRadius(u);
  // a body on the place, unless it is only passing (`near`: the bodies that can be on it at all, if already known)
  for (const b of near) {
    const w = ra + bodyRadius(b);
    if (!apart(b.pos, p, w) && dist(b.pos, p) < w - 0.02 && !passing(b, boss)) return 'body';
  }
  if (perceivedDanger(u, boss, p)) return 'danger';
  if (c.clear && nearLane(p, c.clear, ra * 2 + 0.2)) return 'lane';
  if (mode === 'attack') {
    if (reservedAt(u, theta, r, c)) return 'reserved';
    if (strikeBlocker({ id: u.id, side: u.side, monsterId: u.monsterId, reach: u.reach, ...(u.weaponType ? { weaponType: u.weaponType } : {}), pos: p }, boss, c.solid)) return 'line';
  } else if (spotTaken(sim, u, boss, p, r, ra * 2.1)) return 'spot';
  return null;
}

/** The way to a place: around the boss at the larger of the two radii, then in or out. */
const travelCost = (rU: number, bearing: number, theta: number, r: number) => FR.wTravel * (Math.abs(rU - r) + angDiff(bearing, theta) * Math.max(r, Math.min(rU, r + 2)));

/**
 * Less than any place at (theta, r) can cost, from the walk and the boss's facing alone. Everything else costAt adds counts
 * against a place, so one whose least is above the best found is not worth the rest (the hair covers rounding).
 */
function leastCost(boss: Unit, mode: FrontMode, theta: number, r: number, c: Ctx, rU: number, bearing: number): number {
  const front = Math.cos(angDiff(theta, boss.facing));
  const turned = c.holder ? -FR.wHolderFront * front
    : FR.wFront * c.aware * Math.max(0, front - 0.2) * (mode === 'observe' ? 0.5 : 1) - FR.wPersonal * (mode === 'attack' ? 0.35 : 1) * Math.cos(angDiff(theta, boss.facing + c.side * c.flank));
  return travelCost(rU, bearing, theta, r) + turned - 1e-6;
}

/** Cost of a place (lower is better); Infinity as soon as it is clear that it reaches `limit`. */
function costAt(sim: FrontSim, u: Unit, boss: Unit, mode: FrontMode, theta: number, r: number, c: Ctx, limit = Infinity): number {
  const p = placeOf(boss, theta, r);
  let cost = travelCost(dist(u.pos, boss.pos), angleTo(boss.pos, u.pos), theta, r);
  // bodies on the straight way there (each one is a detour or a stop on the way)
  const ra = bodyRadius(u);
  const way = { from: u.pos, to: p };
  for (const b of c.solid) if (nearLane(b.pos, way, ra + bodyRadius(b)) && dist(b.pos, p) > 0.05) cost += FR.wPath;
  const front = Math.cos(angDiff(theta, boss.facing));
  if (c.holder) cost -= FR.wHolderFront * front;
  else cost += FR.wFront * c.aware * Math.max(0, front - 0.2) * (mode === 'observe' ? 0.5 : 1);
  // its own flank: some fighters favour the left, some the right, at their own angle from the boss's facing (a taste
  // that shapes where it waits; for an attack the nearest good place matters more)
  if (!c.holder) cost -= FR.wPersonal * (mode === 'attack' ? 0.35 : 1) * Math.cos(angDiff(theta, boss.facing + c.side * c.flank));
  if (cost >= limit) return Infinity; // from here on it only grows
  for (const b of c.solid) {
    if (b.side !== 'ally' || apart(b.pos, p, FR.crowdRadius)) continue;
    const d = dist(b.pos, p);
    if (d < FR.crowdRadius) cost += FR.wCrowd * (FR.crowdRadius - d);
  }
  for (const q of c.spots) {
    if (apart(q, p, FR.crowdRadius)) continue;
    const d = dist(q, p);
    if (d < FR.crowdRadius) cost += FR.wCrowd * 0.5 * (FR.crowdRadius - d);
  }
  // combat-1.9: standing where a known wide attack would also catch many allies (correlated exposure); the one
  // holding the boss stands in front by design (others weigh it among those exposed)
  if (c.expo && !(c.holder && mode === 'attack')) {
    const X = BALANCE.combat.calibration.exposure;
    for (const e of c.expo) if (inArea(e.area, p)) cost += e.lik * (e.self + X.wGroup * e.others);
  }
  const f = sim.init.field;
  const edge = Math.min(p.x, p.y, f.w - p.x, f.h - p.y);
  if (edge < FR.wallRadius) cost += FR.wWall * (FR.wallRadius - edge);
  return cost;
}

/** The best place in a mode, searched around the fighter's current bearing; null when none is allowed. */
function bestPlace(sim: FrontSim, u: Unit, boss: Unit, mode: FrontMode, c: Ctx): { theta: number; r: number; cost: number } | null {
  const radii = bandRadii(sim, u, boss);
  const rs = mode === 'attack' ? [radii.attack] : mode === 'ready' ? [radii.ready, radii.ready + 0.7, radii.ready + 1.4] : [radii.observe, radii.observe + 0.9, radii.observe + 1.8];
  const bearing = angleTo(boss.pos, u.pos), rU = dist(u.pos, boss.pos);
  const ring = (rs: number[], samples: number) => {
    let best: { theta: number; r: number; cost: number } | null = null;
    // the bodies about as far from the boss as a place on each ring: nobody else can stand on one
    const near: Unit[][] = [];
    const bodiesNear = (i: number) => near[i] ??= c.solid.filter((b) => Math.abs(dist(b.pos, boss.pos) - rs[i]!) <= bodyRadius(u) + bodyRadius(b) + 1e-6);
    for (let k = 0; k <= 2 * samples; k++) {
      const th = bearing + FR.sampleStep * Math.ceil(k / 2) * (k % 2 ? 1 : -1);
      for (let i = 0; i < rs.length; i++) {
        const r = rs[i]!;
        // the cheap reasons against a place first: most attack places are simply taken
        if (mode === 'attack' && reservedAt(u, th, r, c)) continue;
        if (best && leastCost(boss, mode, th, r, c, rU, bearing) >= best.cost) continue;
        if (blockedAt(sim, u, boss, mode, th, r, c, bodiesNear(i))) continue;
        const cost = costAt(sim, u, boss, mode, th, r, c, best ? best.cost - 1e-9 : Infinity);
        if (!best || cost < best.cost - 1e-9) best = { theta: th, r, cost };
      }
    }
    return best;
  };
  const best = ring(rs, FR.samples);
  if (best || !sim.v19 || mode !== 'observe') return best;
  // combat-1.9: the far waiting ring may run into the walls: all the way round, then nearer rings, never into the ready band
  const D = BALANCE.combat.calibration.distance;
  for (const k of D.fallbackRings) {
    const r = Math.max(radii.ready + FR.observeMin, radii.observe * k);
    const found = ring([r], Math.ceil(Math.PI / FR.sampleStep));
    if (found) return found;
  }
  return null;
}

function count(u: Unit, reason: ReplanReason) {
  const s = (u.stats.replans ??= {});
  s[reason] = (s[reason] ?? 0) + 1;
}

function choose(sim: FrontSim, u: Unit, boss: Unit, mode: FrontMode, reason: ReplanReason, clear?: { from: Vec; to: Vec }): FrontIntent | null {
  const c = context(sim, u, boss, clear);
  let m = mode;
  let pl = bestPlace(sim, u, boss, m, c);
  // no attack place free: wait ready (it will try again when one is released or the boss changes what it does)
  if (!pl && m === 'attack') { m = 'ready'; pl = bestPlace(sim, u, boss, m, c); }
  if (!pl && m === 'ready') { m = 'observe'; pl = bestPlace(sim, u, boss, m, c); }
  const f = (u.flow ??= {});
  const prev = f.intent;
  if (!pl) {
    // nowhere free at all (a crowded room): keep standing where it is, relative to the boss
    pl = { theta: angleTo(boss.pos, u.pos), r: dist(u.pos, boss.pos), cost: 0 };
  }
  const travelMs = (Math.max(0, dist(u.pos, placeOf(boss, pl.theta, pl.r)) - 0.3) / Math.max(0.5, u.speed)) * 1000;
  const it: FrontIntent = {
    mode: m, target: boss.id, theta: pl.theta, r: pl.r, since: sim.t, until: sim.t + ticks(travelMs + FR.attackHoldMs),
    sig: bossSignature(boss, sim.t), facing: boss.facing, releases: frontReleases(boss), why: reason, ...(clear ? { clear } : {}),
    ...(mode === 'attack' && m !== 'attack' ? { denied: true } : {}),
  };
  if (prev?.target === boss.id && prev.mode === 'attack') release(sim, u, boss);
  f.intent = it;
  f.moving = undefined;
  count(u, reason);
  return it;
}

export interface FrontWant {
  /** wants an attack place now (a technique ready by the time it gets there, an opening, or holding the boss) */
  attack: boolean;
  /** expects a technique soon: waits in the ready band instead of observing */
  soon: boolean;
  /** a basic swing is worth taking from an attack place now (an opening, holding the boss, or places to spare) */
  basic: boolean;
  /** allies are waiting for an attack place at this boss (they looked and found none) */
  queue: boolean;
  /** combat-1.7: stepping out of the fight to recover (the stand-ground rule no longer holds it) */
  rest?: boolean;
}

/** Whether allies are waiting for an attack place at this boss (visible: they stand ready and found none). */
export function placesShort(sim: FrontSim, u: Unit, boss: Unit): boolean {
  return sim.allies().some((a) => a.id !== u.id && a.flow?.intent?.target === boss.id && a.flow.intent.mode !== 'attack' && a.flow.intent.denied);
}

/** What a fighter wants at the boss right now, from what it can see and its own cooldowns. */
export function frontWant(sim: FrontSim & { t: number }, u: Unit, boss: Unit, o: { reserving: boolean; hpFrac: number }): FrontWant {
  const t = sim.t;
  // going for the Last Attack: no turn to wait for and no rest; only a blow it sees coming moves it
  if (goesForLast(u, boss)) return { attack: true, soon: true, basic: !perceivedDanger(u, boss, u.pos), queue: false };
  let v17Strike = false;
  if (sim.v17) {
    const role = sweepRole(sim, u, boss, o.hpFrac);
    if (role === 'recover') return { attack: false, soon: false, basic: false, queue: false, rest: true };
    const vuln = vulnerable(boss, t) !== null;
    // Fresh reserves can make basic attacks. Keep their skills for a clash or handover.
    if (role === 'standby' && !vuln && (!sim.v19 || o.hpFrac < BALANCE.combat.calibration.endurance.reliefAt)) {
      return { attack: false, soon: true, basic: false, queue: false };
    }
    // the defender holding the front stays at it (its Sword Skills are kept for the boss's swings: sweepReserving)
    // combat-1.9: not a swing of its own while a wind-up it has noticed is coming at it (it answers the wind-up first)
    if (role === 'defend') return { attack: true, soon: true, basic: u.nextAttack <= t + ticks(FR.attackHoldMs) && !(sim.v19 && perceivedDanger(u, boss, u.pos)), queue: placesShort(sim, u, boss) };
    v17Strike = !vuln && role !== 'standby' && (sim.v19 || u.role !== 'support');
  }
  const radii = bandRadii(sim, u, boss);
  const here = dist(u.pos, boss.pos);
  const travelMs = (Math.max(0, here - radii.attack) / Math.max(0.5, u.speed)) * 1000;
  const nextSkill = u.skills.length ? Math.min(...u.skills.map((s) => u.skillReady[s.id] ?? 0)) : Infinity;
  const skillIn = Math.max(0, nextSkill - t) * TICK;
  const open = boss.staggerUntil > t || boss.act?.phase === 'recover';
  // combat-1.9: a wind-up it has noticed covers its place: no new swing or technique until it is answered
  const exposedFront = (boss.act?.phase === 'prep' && boss.act.target === u.id) || Boolean(sim.v19 && perceivedDanger(u, boss, u.pos));
  const tank = u.role === 'tank';
  // the tank the boss is fighting holds its place; other tanks take turns like everyone else (a Switch, not a crowd)
  const holding = tank && holdsBoss(boss, u, sim);
  const support = u.role === 'support';
  // hurt, it stands back while someone else holds the boss; the one the boss is chasing cannot stand back (it would
  // only be chased round the room): it fights on until its withdrawal threshold takes it out
  if (o.hpFrac < 0.35 && !tank && !holdsBoss(boss, u, sim)) return { attack: false, soon: false, basic: false, queue: false };
  // one already holding an attack place keeps it while its next swing comes sooner than stepping back and returning
  // would take, or within a reservation's length: walking away for a cooldown and straight back is no tactic. That
  // includes the one the boss fights: stepping out of its reach only makes the boss follow (measured: the boss and
  // its target drifted step by step into a wall); a perceived telegraph or the boss winding up at it still sends it out
  const held = u.flow?.intent?.target === boss.id && u.flow.intent.mode === 'attack';
  const roundTripMs = (2 * Math.max(0, radii.ready - radii.attack) / Math.max(0.5, u.speed)) * 1000;
  const horizonMs = Math.max(travelMs, held ? Math.max(roundTripMs, FR.attackHoldMs) : 0);
  // combat-1.7: a striker commits a technique on visible information: an opening (the boss recovering or reeling), or
  // from outside the boss's front arc; facing a boss that is ready, it keeps its distance and its techniques
  const exposedTo = v17Strike && angDiff(boss.facing, angleTo(boss.pos, u.pos)) <= (BALANCE.combat.sweep.attention.frontDeg * Math.PI) / 180;
  const skill = !support && !o.reserving && skillIn <= horizonMs + TICK && !(exposedTo && !(boss.staggerUntil > t || boss.act?.phase === 'recover')) && !(sim.v19 && exposedFront);
  const queue = placesShort(sim, u, boss);
  // In 1.9, frontTick rotates occupants after a swing, so queued fighters can approach a safe position.
  const rotate = sim.v19 === true;
  const basic = (!support || rotate) && u.nextAttack <= t + ticks(horizonMs) && !exposedFront &&
    (rotate || open || holding || !queue) && !(exposedTo && !open);
  const supportOpening = !sim.v19 && support && open && u.nextAttack <= t;
  const soon = tank || (!support && skillIn <= FR.readyWithinMs) || (rotate && u.nextAttack <= t + ticks(FR.readyWithinMs));
  return { attack: (holding && !(sim.v19 && exposedFront)) || skill || basic || supportOpening, soon, basic: basic || supportOpening, queue };
}

/**
 * One tick of a fighter at the boss: keep (or reconsider) its intent and say where it should be.
 * `arrived`: it is at its place (an attack place: in reach of the boss); the caller then strikes or waits.
 */
export function frontTick(sim: FrontSim, u: Unit, boss: Unit, want: FrontWant): { intent: FrontIntent; at: Vec; arrived: boolean } {
  const t = sim.t;
  const f = (u.flow ??= {});
  let it = f.intent?.target === boss.id ? f.intent : undefined;
  const wantMode: FrontMode = want.attack ? 'attack' : want.soon ? 'ready' : 'observe';
  // the one the boss is fighting does not back away from it as it comes (see standGround below): its waiting place is
  // the ground it stands on, so a boss walking at it cannot push that place off the field and make it run. A fighter
  // rotating out to recover (combat-1.7) does leave: a replacement takes the front, or the boss turns elsewhere
  const fought = holdsBoss(boss, u, sim) && !want.rest;
  if (it && fought && it.mode !== 'attack' && !stepping(it, u, boss, f, t)) {
    it.theta = angleTo(boss.pos, u.pos);
    it.r = dist(u.pos, boss.pos);
  }
  if (!it) it = choose(sim, u, boss, wantMode, 'start')!;
  else {
    let reason: ReplanReason | null = null;
    let mode: FrontMode = it.mode;
    if (it.mode === 'attack' && it.committed) {
      // its attack is over: stay for the next one only if it is due at once, else give the place back
      it.committed = false;
      if (want.attack && ((u.role === 'tank' && holdsBoss(boss, u, sim)) || (!sim.v19 && nextSkillMs(u, t) <= FR.pressMs) || !want.queue)) it.until = t + ticks(FR.attackHoldMs);
      else { reason = 'done'; mode = want.soon ? 'ready' : 'observe'; }
    } else if (it.mode === 'attack' && t > it.until) { reason = 'expired'; mode = want.attack ? 'attack' : want.soon ? 'ready' : 'observe'; }
    else if (it.mode === 'attack' && !want.attack) { reason = 'done'; mode = want.soon ? 'ready' : 'observe'; }
    if (!reason) {
      const c = context(sim, u, boss, it.clear);
      const why = blockedAt(sim, u, boss, it.mode, it.theta, it.r, c);
      // a body on the place counts only once it stays there (a passer-by is not a reason to move)
      f.placeBlocked = why === 'body' || why === 'spot' ? (f.placeBlocked ?? 0) + 1 : 0;
      const changed = bossSignature(boss, t) !== it.sig || angDiff(boss.facing, it.facing) > FR.facingReplan;
      if (why === 'danger') reason = 'danger';
      // a place the boss came to (engaged) is held whatever others reserved around it
      else if (why === 'field' || (why === 'reserved' && it.why !== 'engaged') || why === 'line' || ((why === 'body' || why === 'spot') && f.placeBlocked >= FR.invalidTicks)) reason = 'invalid';
      else if ((f.blocked ?? 0) >= rethinkTicks(u.attributes)) { reason = 'blocked'; f.side = f.side === -1 ? 1 : -1; f.blocked = 0; }
      else if (it.mode !== 'attack' && want.attack) {
        // a reason to attack: look for a place, unless it already found none and nothing has changed since. Finding
        // none, it stays where it waits (looking is not moving) and remembers what it saw
        // A passing body can clear the line without releasing a reservation or turning the boss.
        const retry = sim.v19 && (t - it.since) % ticks(FR.attackHoldMs) === 0;
        if (!it.denied || it.releases !== frontReleases(boss) || changed || retry) {
          if (bestPlace(sim, u, boss, 'attack', c)) { reason = 'opportunity'; mode = 'attack'; }
          else {
            it.denied = true;
            it.releases = frontReleases(boss);
            it.sig = bossSignature(boss, t);
            it.facing = boss.facing;
            u.stats.frontDenied = (u.stats.frontDenied ?? 0) + 1;
          }
        }
      } else if (it.mode !== wantMode) { reason = 'readiness'; mode = wantMode; }
      if (!reason && changed) {
        // the boss changed what it does (or turned): look again, but move only for a clearly better place
        it.sig = bossSignature(boss, t);
        it.facing = boss.facing;
        if (it.mode !== 'attack') {
          const best = bestPlace(sim, u, boss, it.mode, c);
          const now = why ? Infinity : costAt(sim, u, boss, it.mode, it.theta, it.r, c);
          if (best && best.cost < now - FR.hysteresis) reason = 'boss';
        }
      }
    }
    if (reason) it = choose(sim, u, boss, mode, reason, reason === 'invalid' ? it.clear : undefined)!;
  }
  // the one the boss is fighting does not back away from it as it comes: a waiting place that only keeps its
  // distance becomes the ground it stands on (a place it chose to step to — out of a telegraph, off a blocked spot,
  // out of reach after its swing — is still walked to once), and once the boss is in its reach a tank, or anyone who
  // wants to strike, takes that ground as its attack place (the boss came to it; no reservation is needed to defend
  // where it stands). Without this, a waiting place relative to the boss retreats as fast as the boss advances.
  // standGround
  if (it.mode !== 'attack' && fought) {
    if (!stepping(it, u, boss, f, t)) {
      const here = dist(u.pos, boss.pos);
      if ((u.role === 'tank' || want.attack) && here <= reachTo(u, boss) && !blockedAt(sim, u, boss, 'attack', angleTo(boss.pos, u.pos), here, context(sim, u, boss))?.match(/danger|line/)) {
        it = { ...it, mode: 'attack', theta: angleTo(boss.pos, u.pos), r: here, since: t, until: t + ticks(FR.attackHoldMs), denied: false, why: 'engaged' };
        f.intent = it;
        count(u, 'engaged');
      } else {
        it.theta = angleTo(boss.pos, u.pos);
        it.r = here;
      }
    }
  }
  // combat-1.9: a waiting place is where it believes the boss stands (its own picture, cohesion.ts). One attacking watches
  // the boss itself, as does the one the boss is fighting and one stepping out of a seen telegraph
  const anchor = sim.v19 && !fought && it.mode !== 'attack' && it.why !== 'danger' ? { pos: bossSeenBy(u, boss) } : boss;
  const at = placeOf(anchor, it.theta, it.r);
  const dd = dist(u.pos, at);
  let arrived: boolean;
  if (it.mode === 'attack') {
    // an attack place is reached once in reach of the boss on its own arc: any depth in reach (no fine shuffling in
    // and out), but sideways no further than a quarter of its swing room (never on a neighbour's place)
    const side = angDiff(angleTo(boss.pos, u.pos), it.theta) * it.r;
    arrived = dd <= FR.attackArrive || (dist(u.pos, boss.pos) <= reachTo(u, boss) && side <= swingRoom(u, sim.tac(u).formation) / 4);
  } else {
    // waiting places follow the boss in steps: start walking only once it has drifted away (deadband)
    arrived = f.moving ? dd <= FR.arrive : dd <= FR.driftStart;
  }
  f.moving = arrived ? undefined : true;
  // mirror the intent into the engagement claim other rules read (waiting allies, impact timing)
  f.claim = { target: boss.id, theta: it.theta, r: it.r, t, wait: it.mode !== 'attack' };
  return { intent: it, at, arrived };
}

/**
 * The fighter the boss is fighting is walking to a place it chose to step to: out of a perceived telegraph, or out of
 * a lane it was asked to clear. Any other reconsidered waiting place (off a spot that became invalid, after a swing)
 * is not a reason to walk away from a boss that comes at it — it would be chased, its place moving with the boss.
 */
function stepping(it: FrontIntent, u: Unit, boss: Unit, f: NonNullable<Unit['flow']>, t: number) {
  const chosen = it.why === 'danger' || it.why === 'makeWay';
  return chosen && (it.since === t || (f.moving === true && dist(u.pos, placeOf(boss, it.theta, it.r)) > FR.arrive));
}

/**
 * combat-1.7: Sword Skills kept back. The defender holding the front keeps them to meet the boss's swings (a clash);
 * a striker who sees a clash being prepared (an ally's technique readied at the boss while it winds up a directional
 * attack) keeps its own for the opening it may create. In an open window nothing is kept back.
 */
export function sweepReserving(sim: FrontSim & { t: number }, u: Unit, boss: Unit): boolean {
  const t = sim.t;
  if (vulnerable(boss, t) !== null || u.role === 'support') return false;
  const hpFrac = u.hp / u.maxHp;
  const role = sweepRole(sim, u, boss, hpFrac);
  if (role === 'defend' || role === 'standby') return true;
  // combat-1.9: one stepping out to recover does not start a technique at the boss on its way (its post-motion would
  // leave it in reach, exposed); in a vulnerability window anyone strikes
  if (sim.v19 && role === 'recover') return true;
  return Boolean(boss.act?.sweep) && boss.act!.phase === 'prep'
    && sim.allies().some((a) => a !== u && a.sweepDefense?.mode === 'clash' && a.sweepDefense.caster === boss.id);
}

/**
 * combat-1.7: a fighter who holds the front and takes turns at it (what others can see: its role). Anyone whose weapon
 * can meet a heavy swing may clash one that reaches it (bossCombat decideSweep); holding the front is a tank's.
 */
export function isDefender(u: Unit) {
  return u.role === 'tank';
}

/**
 * combat-1.7 tactical intent at a boss (not a fixed class): a defender holds the front (or stands by to take it over),
 * a striker attacks, and anyone whose resources ran down steps out to recover. Rotation comes from resources: health,
 * techniques ready, someone fresher to take over. Hysteresis: a resting fighter returns only once recovered.
 */
export function sweepRole(sim: FrontSim & { t: number }, u: Unit, boss: Unit, hpFrac: number): 'defend' | 'standby' | 'strike' | 'recover' {
  const t = sim.t;
  const f = (u.flow ??= {});
  // A fighter with no learned skills can still return from rest to make basic attacks.
  const skillIn = sim.v19 && !u.skills.length ? 0 : nextSkillMs(u, t);
  const R = BALANCE.combat.sweep.rotation;
  const ready = (x: Unit) => x.skills.some((s) => (x.skillReady[s.id] ?? 0) <= t);
  if (isDefender(u)) {
    if (f.resting !== undefined) {
      const backAt = sim.v19 ? BALANCE.combat.calibration.endurance.backAt : R.defenderBackAt;
      if (t - f.resting < ticks(R.minRestMs) || hpFrac < backAt || skillIn > 0) return 'recover';
      f.resting = undefined;
    }
    // who holds the front: the defender the boss is fighting, else the readiest one nearest to it
    if (sim.v19) {
      // combat-1.9: whether it can take the next heavy blow, by what such blows have actually cost it; a replacement
      // is someone who could take it (its own expectation) and is ready and near
      const E = BALANCE.combat.calibration.endurance;
      // how well the raid reads the heavy swing (unknown: nothing to fear in advance)
      const heavy = (boss.patterns ?? []).filter((p) => p.trajectory?.heavy);
      const know = Math.max(0, ...heavy.map((p) => BALANCE.combat.calibration.exposure.knowledge[confidence(sim, boss, p.id) ?? ''] ?? 0));
      const others = sim.allies().filter((x) => x !== u && isDefender(x) && x.flow?.resting === undefined && x.hp / x.maxHp >= E.reliefAt && enduranceCall(x, x.hp / x.maxHp) === 'stay');
      const relief = others.some((x) => ready(x) && dist(x.pos, boss.pos) <= R.handoverM);
      const call = enduranceCall(u, hpFrac, failLossOf(u, know));
      // At full health a known heavy swing can still trigger 'seek'. Resting cannot improve those odds,
      // so a ready defender stays available for a clash. Mandatory retreats still take priority.
      if (call === 'must' || (relief && ((call === 'seek' && hpFrac < 1) || skillIn > R.spentSkillMs))) {
        f.resting = t;
        u.stats.rotations = (u.stats.rotations ?? 0) + 1;
        return 'recover';
      }
      const target = boss.attnTarget ? sim.allies().find((x) => x.id === boss.attnTarget) : undefined;
      if (target && target !== u && isDefender(target) && target.flow?.resting === undefined) return 'standby';
      if (!target || target === u) return 'defend';
      const best = [u, ...others].sort((a, b) => dist(a.pos, boss.pos) - dist(b.pos, boss.pos) || (a.id < b.id ? -1 : 1))[0]!;
      return best === u ? 'defend' : 'standby';
    }
    const others = sim.allies().filter((x) => x !== u && isDefender(x) && x.flow?.resting === undefined && x.hp / x.maxHp >= R.defenderOutAt);
    const fresher = others.some((x) => x.hp / x.maxHp >= hpFrac + R.fresherBy && ready(x) && dist(x.pos, boss.pos) <= R.handoverM);
    if (hpFrac < R.defenderMustRestAt || (fresher && (hpFrac < R.defenderOutAt || skillIn > R.spentSkillMs))) { f.resting = t; return 'recover'; }
    const target = boss.attnTarget ? sim.allies().find((x) => x.id === boss.attnTarget) : undefined;
    if (target && target !== u && isDefender(target) && target.flow?.resting === undefined) return 'standby';
    if (!target || target === u) return 'defend';
    // the boss fights someone who is not a defender (or one who is leaving): the nearest ready defender steps in
    const best = [u, ...others].sort((a, b) => dist(a.pos, boss.pos) - dist(b.pos, boss.pos) || (a.id < b.id ? -1 : 1))[0]!;
    return best === u ? 'defend' : 'standby';
  }
  // combat-1.9: a support steps back like a striker (the same resources), it is no more able to take the boss's blows
  if (u.role === 'support' && !sim.v19) return 'strike';
  if (f.resting !== undefined) {
    if (t - f.resting < ticks(R.minRestMs) || hpFrac < R.strikerBackAt || skillIn > R.readyWithinMs) return 'recover';
    // combat-1.9: and only once it could take that blow again
    if (sim.v19 && strikerMustStepBack(u, hpFrac) && hpFrac < BALANCE.combat.calibration.endurance.backAt) return 'recover';
    f.resting = undefined;
  }
  if (hpFrac < R.strikerOutAt && skillIn > R.spentSkillMs) { f.resting = t; return 'recover'; }
  // combat-1.9: one more blow like those it has taken would likely finish it
  if (sim.v19 && strikerMustStepBack(u, hpFrac)) { f.resting = t; u.stats.rotations = (u.stats.rotations ?? 0) + 1; return 'recover'; }
  return 'strike';
}

function nextSkillMs(u: Unit, t: number) {
  if (!u.skills.length) return Infinity;
  return Math.max(0, Math.min(...u.skills.map((s) => u.skillReady[s.id] ?? 0)) - t) * TICK;
}

/** The attack it holds a place for has begun: the reservation stays until the attack is over. */
export function frontCommit(u: Unit, boss: Unit, t: number) {
  const it = u.flow?.intent;
  if (!it || it.target !== boss.id) return;
  if (it.mode !== 'attack') {
    // a counter or a lunge from a waiting place: the place it strikes from is the one it now holds
    it.mode = 'attack';
    it.theta = angleTo(boss.pos, u.pos);
    it.r = dist(u.pos, boss.pos);
    it.since = t;
  }
  it.committed = true;
}

/** Whether a lunge from here would end on its own reserved place (not across an ally's). */
export function lungeOnPlace(u: Unit, boss: Unit, room: number): boolean {
  const it = u.flow?.intent;
  if (!it || it.mode !== 'attack' || it.target !== boss.id) return false;
  return angDiff(angleTo(boss.pos, u.pos), it.theta) * it.r <= room / 2 + 0.15;
}

/** A passing ally asked it to step aside: choose a place off that ally's way (at most once per cooldown). */
export function frontMakeWay(sim: FrontSim, u: Unit, boss: Unit, lane: { from: Vec; to: Vec }) {
  const f = (u.flow ??= {});
  if ((f.madeWayAt ?? -Infinity) + ticks(FR.makeWayCooldownMs) > sim.t) return false;
  const it = f.intent;
  if (!it || it.target !== boss.id || it.mode === 'attack') return false;
  f.madeWayAt = sim.t;
  choose(sim, u, boss, it.mode, 'makeWay', lane);
  return true;
}

import { BALANCE } from '@aincrad/game-data';
import {
  PERSISTENT_MISSIONS, type ArrivalRule, type LiveOrder, type MissionKind, type MissionState, type MissionStep, type OperationPlan,
  type PositionRef, type Trigger, type ZoneDef,
} from '@aincrad/shared';
import type { CombatEvent, CombatInit, CombatState, Tactics, Unit, Vec } from './combat.ts';

/**
 * Raid Operation runtime (R1, rules combat-0.9). Pure and deterministic, no RNG: missions advance only on what the
 * simulation actually did (adds down, members physically inside the destination). Kept apart from character action
 * selection (which asks `intentFor`) and from physical execution (movement and blows stay in combat.ts).
 *
 * Truth vs perception: R1 evaluates objectives on engine truth, which every participant can see in the open Floor 1
 * arena (all units are visible). R2 routes completion through reports; the evaluation points are `complete()` and
 * `arrival()`, which take the observer-independent truth today and can take a perceived view later.
 */

export const OPERATION_RULES_VERSION = 'combat-0.9';
const O = BALANCE.raid.operation;
const C = BALANCE.combat;
const TICK = C.tickMs;

export type EnemyClass = 'boss' | 'add';

/** Frozen into CombatInit at launch. */
export interface OperationInit {
  plan: OperationPlan;
  zones: ZoneDef[];
  /** snapshot-authored classification by monster id (summons included); never inferred from HP */
  enemyClass: Record<string, EnemyClass>;
}

export interface MissionRuntime {
  id: string;
  partyId: string;
  kind: MissionKind;
  state: MissionState;
  source: 'plan' | 'order';
  step: MissionStep;
  activatedAt?: number;
  /** estimated tick of arrival/contact, from distance and speed at activation (an estimate, not a promise) */
  expectedAt?: number;
  /** first contact (fight missions) */
  contactAt?: number;
  arrivedAt?: number;
  endedAt?: number;
  reason?: MissionReason;
  /** clearAdds: the enemy units assigned at activation ('present' wave) */
  targets?: string[];
  /** resolved destination (point), re-aimed with hysteresis for relative references */
  dest?: Vec;
  /** reference position the relative destination was last aimed from */
  anchor?: Vec;
  /** approach direction (radians) fixed when the destination was set: slots do not wobble on arrival */
  approach?: number;
  /** members inside the destination / required, at the last update */
  arrived?: number;
  required?: number;
  /** state to return to after a suspension */
  resume?: MissionState;
}

export type MissionReason = 'objectiveMet' | 'arrived' | 'partyLost' | 'superseded' | 'withdrawn' | 'nextStep' | 'previousFailed' | 'addsAppeared' | 'addsCleared';

export interface PartyOperation {
  /** step ids not yet started, in order */
  queue: string[];
  active: string | null;
  /** where the party stands after a finished move/regroup with nothing queued */
  standing: Vec | null;
  /** the plan is used up after a finished fight mission: back to the legacy behaviour */
  free?: boolean;
}

export interface OperationState {
  missions: MissionRuntime[];
  parties: Record<string, PartyOperation>;
}

export type OperationEvent =
  | { t: number; k: 'mission'; party: string; mission: string; kind: MissionKind; state: MissionState; reason?: MissionReason }
  | { t: number; k: 'order'; party: string; mission: string; kind: MissionKind; seq: number };

/** What a member should do this decision (asked only when the member is free to act). */
export type Intent =
  | { kind: 'legacy' }
  /** walk to a slot; do not start attacks */
  | { kind: 'move'; to: Vec }
  /** fight only these enemies; `leash` keeps the party near a post */
  | { kind: 'fight'; pool: Unit[]; leash?: { at: Vec; r: number } }
  | { kind: 'idle' };

export interface OperationHost {
  readonly t: number;
  readonly init: CombatInit;
  readonly s: CombatState;
  ev(e: CombatEvent): void;
  tac(u: Unit): Tactics;
  startWithdraw(u: Unit): void;
  /** combat-1.6: target hysteresis */
  readonly v16?: boolean;
}

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Rules versions that carry the operation layer (combat-0.9 and every later spatial version). */
const OPERATION_VERSIONS: readonly string[] = [OPERATION_RULES_VERSION, 'combat-1.0', 'combat-1.1', 'combat-1.2', 'combat-1.3', 'combat-1.4', 'combat-1.5', 'combat-1.6', 'combat-1.8', 'combat-1.9'];

export function hasOperation(init: CombatInit): init is CombatInit & { operation: OperationInit } {
  // combat-1.0 (R1.6 boss combat) keeps the operation layer
  return OPERATION_VERSIONS.includes(init.rulesVersion) && Boolean(init.operation);
}

export function initOperation(init: CombatInit & { operation: OperationInit }): OperationState {
  const parties: Record<string, PartyOperation> = {};
  const missions: MissionRuntime[] = [];
  // every party in the battle gets an entry, planned or not (an unplanned party keeps the legacy behaviour)
  for (const partyId of Object.keys(init.tactics).sort()) {
    const steps = init.operation.plan.parties[partyId] ?? [];
    parties[partyId] = { queue: steps.map((s) => s.id), active: null, standing: null };
    for (const step of steps) missions.push({ id: step.id, partyId, kind: step.kind, state: 'pending', source: 'plan', step: structuredClone(step) });
  }
  return { missions, parties };
}

/* ------------------------------------------------------------ helpers */

export function enemyClassOf(init: CombatInit & { operation: OperationInit }, u: Unit): EnemyClass {
  return (u.monsterId && init.operation.enemyClass[u.monsterId]) || 'add';
}

function members(h: OperationHost, partyId: string) {
  return h.s.units.filter((u) => u.side === 'ally' && u.partyId === partyId);
}
const eligible = (ms: Unit[]) => ms.filter((u) => u.state === 'active');

function centroid(us: Unit[]): Vec | null {
  if (us.length === 0) return null;
  return { x: us.reduce((s, u) => s + u.pos.x, 0) / us.length, y: us.reduce((s, u) => s + u.pos.y, 0) / us.length };
}

const SECTOR_ANGLE = { front: Math.PI, rear: 0, flankN: -Math.PI / 2, flankS: Math.PI / 2 } as const;

/** The point a reference resolves to now (null when its reference no longer exists). */
function resolve(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime, ref: PositionRef): Vec | null {
  const field = h.init.field;
  if (ref.kind === 'point') return { x: clamp(ref.x, 0, field.w), y: clamp(ref.y, 0, field.h) };
  if (ref.kind === 'zone') {
    const z = h.init.operation.zones.find((x) => x.id === ref.zoneId);
    return z ? { x: z.x, y: z.y } : null;
  }
  const base = ref.ref === 'boss'
    ? h.s.units.find((u) => u.side === 'enemy' && u.state === 'active' && enemyClassOf(h.init, u) === 'boss')?.pos ?? null
    : centroid(eligible(members(h, ref.partyId ?? '')));
  if (!base) return m.dest ?? null;
  // hysteresis: keep the current aim until the reference has really moved
  if (m.anchor && m.dest && dist(m.anchor, base) < O.relativeHysteresis) return m.dest;
  m.anchor = { ...base };
  // "front" faces the arena entrance (where allies come from); flanks are north/south of the reference
  const a = SECTOR_ANGLE[ref.sector];
  return { x: clamp(base.x + ref.distance * Math.cos(a), 0, field.w), y: clamp(base.y + ref.distance * Math.sin(a), 0, field.h) };
}

function destinationOf(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime): Vec | null {
  if (m.kind === 'reinforce') {
    const ref: PositionRef = m.step.destination ?? { kind: 'relative', ref: 'party', partyId: m.step.reinforce, sector: 'front', distance: 1 };
    return resolve(h, m, ref);
  }
  if (m.step.destination) return resolve(h, m, m.step.destination);
  return m.dest ?? null;
}

function spacingOf(h: OperationHost, partyId: string) {
  const any = members(h, partyId)[0];
  const tac = any ? h.tac(any) : null;
  return C.formationSpacing[(tac?.formation ?? 'line') as keyof typeof C.formationSpacing] ?? C.formationSpacing.line;
}

/**
 * A member has arrived when it stands at its own slot (within the margin), or — with an explicit radius — anywhere
 * within that radius of the destination. Being "somewhere nearby" while fighting does not count as arriving.
 */
function hasArrived(h: OperationHost, m: MissionRuntime, u: Unit, rule?: ArrivalRule) {
  if (!m.dest) return false;
  if (rule?.radius) return dist(u.pos, m.dest) <= rule.radius;
  return dist(u.pos, slotFor(h, u, m.dest, m.approach ?? 0)) <= O.arrivalMargin;
}

/** Members' slots around a destination: a line across the approach direction, spaced by the formation directive. */
export function slotFor(h: OperationHost, u: Unit, dest: Vec, approach: number): Vec {
  const party = eligible(members(h, u.partyId ?? '')).sort((a, b) => (a.id < b.id ? -1 : 1));
  const idx = Math.max(0, party.findIndex((x) => x.id === u.id));
  const a = approach;
  const off = (idx - (party.length - 1) / 2) * spacingOf(h, u.partyId ?? '');
  const field = h.init.field;
  return { x: clamp(dest.x - off * Math.sin(a), 0, field.w), y: clamp(dest.y + off * Math.cos(a), 0, field.h) };
}

/* ------------------------------------------------------------ transitions */

function emit(h: OperationHost, m: MissionRuntime, state: MissionState, reason?: MissionReason) {
  m.state = state;
  if (reason) m.reason = reason;
  if (state === 'completed' || state === 'failed' || state === 'aborted') m.endedAt = h.t;
  h.ev({ t: h.t, k: 'mission', party: m.partyId, mission: m.id, kind: m.kind, state, ...(reason ? { reason } : {}) } as CombatEvent);
}

function triggersMet(op: OperationState, t: number, triggers: Trigger[] | undefined) {
  return (triggers ?? []).every((tr) => tr.kind === 'elapsed' ? t >= tr.tick
    : op.missions.find((m) => m.id === tr.missionId)?.state === 'completed');
}

function activate(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime) {
  const op = h.s.op!;
  const p = op.parties[m.partyId]!;
  p.active = m.id;
  p.standing = null;
  p.free = false;
  m.activatedAt = h.t;
  const ms = eligible(members(h, m.partyId));
  if (m.kind === 'clearAdds' && m.step.wave !== 'all') {
    m.targets = h.s.units.filter((e) => e.side === 'enemy' && e.state === 'active' && enemyClassOf(h.init, e) === 'add').map((e) => e.id);
  }
  if (m.kind === 'hold' || m.kind === 'regroup') m.dest = (m.step.destination ? null : centroid(ms)) ?? m.dest;
  const dest = destinationOf(h, m);
  if (dest) m.dest = dest;
  aim(m, ms);
  // estimate: the slowest member walking straight to the destination (or to the nearest objective) from here
  const goal = m.dest ?? goalOf(h, m, ms);
  if (goal && ms.length) {
    const slowest = Math.max(...ms.map((u) => dist(u.pos, goal) / Math.max(0.1, u.speed)));
    m.expectedAt = h.t + Math.ceil((slowest * 1000) / TICK);
  }
  emit(h, m, 'mobilizing');
  if (m.kind === 'withdraw') for (const u of ms) h.startWithdraw(u);
}

function aim(m: MissionRuntime, ms: Unit[]) {
  const c = centroid(ms);
  if (m.dest && c) m.approach = Math.atan2(m.dest.y - c.y, m.dest.x - c.x);
}

/** The nearest objective of a fight mission (for the time estimate only). */
function goalOf(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime, ms: Unit[]): Vec | null {
  const pool = poolOf(h, m);
  const c = centroid(ms);
  if (!c || pool.length === 0) return null;
  return [...pool].sort((a, b) => dist(a.pos, c) - dist(b.pos, c))[0]!.pos;
}

/** Live order: the party's current mission and its queued steps are aborted; the order becomes its mission now. */
export function applyOrder(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, partyId: string, order: LiveOrder, seq: number) {
  const op = h.s.op!;
  const p = op.parties[partyId];
  if (!p) return;
  for (const id of [p.active, ...p.queue]) {
    const m = op.missions.find((x) => x.id === id);
    if (m && m.state !== 'completed' && m.state !== 'failed' && m.state !== 'aborted') emit(h, m, 'aborted', 'superseded');
  }
  p.queue = [];
  p.active = null;
  const id = `order-${seq}`;
  const step: MissionStep = { id, kind: order.kind, ...(order.destination ? { destination: order.destination } : {}),
    ...(order.reinforce ? { reinforce: order.reinforce } : {}), ...(order.arrival ? { arrival: order.arrival } : {}),
    ...(order.between ? { between: order.between } : {}) };
  const m: MissionRuntime = { id, partyId, kind: order.kind, state: 'pending', source: 'order', step };
  op.missions.push(m);
  h.ev({ t: h.t, k: 'order', party: partyId, mission: id, kind: order.kind, seq } as CombatEvent);
  activate(h, m);
}

/** Once per tick, after commands: advance every party's mission on actual battlefield state. */
export function updateOperation(h: OperationHost & { init: CombatInit & { operation: OperationInit } }) {
  const op = h.s.op!;
  for (const partyId of Object.keys(op.parties).sort()) {
    const p = op.parties[partyId]!;
    // a finished mission hands over to the next queued step whose conditions hold (possibly in the same tick)
    for (let guard = 0; guard < 8; guard++) {
      const cur = op.missions.find((m) => m.id === p.active);
      if (cur && !isOver(cur.state)) {
        advance(h, cur);
        // a running mission blocks its queue, except a persistent one whose successor waits on its own trigger
        if (!isOver(cur.state) && !PERSISTENT_MISSIONS.includes(cur.kind)) break;
      }
      const nextId = p.queue[0];
      if (!nextId) {
        if (cur && cur.state === 'completed' && !p.standing && !p.free) {
          if (cur.kind === 'move' || cur.kind === 'regroup') p.standing = cur.dest ?? centroid(eligible(members(h, partyId)));
          else p.free = true;
        }
        p.active = cur && !isOver(cur.state) ? cur.id : null;
        break;
      }
      const next = op.missions.find((m) => m.id === nextId)!;
      const prevDone = !cur || cur.state === 'completed' || (PERSISTENT_MISSIONS.includes(cur.kind) && !isOver(cur.state));
      if (cur && cur.state === 'failed') {
        // a lost party cannot carry on with its plan
        for (const id of p.queue) emit(h, op.missions.find((m) => m.id === id)!, 'aborted', 'previousFailed');
        p.queue = [];
        p.active = null;
        break;
      }
      if (!prevDone || !triggersMet(op, h.t, next.step.start)) break;
      if (cur && !isOver(cur.state)) emit(h, cur, 'completed', 'nextStep');
      p.queue.shift();
      activate(h, next);
    }
  }
}

const isOver = (s: MissionState) => s === 'completed' || s === 'failed' || s === 'aborted';

function advance(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime) {
  const all = members(h, m.partyId);
  const ms = eligible(all);
  if (ms.length === 0) {
    if (m.kind === 'withdraw') return void (all.every((u) => u.state !== 'withdrawing') && emit(h, m, 'completed', 'withdrawn'));
    if (all.some((u) => u.state === 'withdrawing')) {
      if (m.state !== 'suspended') { m.resume = m.state; emit(h, m, 'suspended', 'withdrawn'); }
      return;
    }
    // the mission was not achieved; the reason says whether the party fell or got out
    return emit(h, m, 'failed', all.every((u) => u.state === 'down') ? 'partyLost' : 'withdrawn');
  }
  if (m.state === 'suspended') emit(h, m, m.resume ?? 'mobilizing');
  switch (m.kind) {
    case 'withdraw':
      for (const u of ms) h.startWithdraw(u);
      return;
    case 'engageBoss':
    case 'clearAdds': {
      const pool = poolOf(h, m);
      if (m.kind === 'clearAdds' && pool.length === 0) return emit(h, m, 'completed', 'objectiveMet');
      if (m.kind === 'engageBoss' && pool.length === 0) {
        if (h.s.units.some((e) => e.side === 'enemy' && enemyClassOf(h.init, e) === 'boss' && e.state === 'down')) return emit(h, m, 'completed', 'objectiveMet');
        return;
      }
      if (m.state === 'mobilizing' && ms.some((u) => pool.some((e) => dist(u.pos, e.pos) <= u.reach + O.contactMargin))) {
        m.contactAt = h.t;
        emit(h, m, 'executing');
      }
      return;
    }
    case 'standbyAdds': {
      // combat-1.9: adds on the field are its work wherever they are; none: back to its post (or the boss)
      if (poolOf(h, m).length) {
        if (m.state !== 'executing') { m.contactAt = h.t; emit(h, m, 'executing', 'addsAppeared'); }
        return;
      }
      if (m.state === 'executing') emit(h, m, 'mobilizing', 'addsCleared');
      if (m.step.destination?.kind === 'relative') retarget(h, m, ms);
      if (m.dest) {
        const { arrived, required } = arrival(h, m, ms);
        m.arrived = arrived;
        m.required = required;
      }
      return;
    }
    case 'move':
    case 'regroup':
    case 'hold':
    case 'reinforce': {
      if (m.kind === 'reinforce') {
        const other = eligible(members(h, m.step.reinforce ?? ''));
        if (other.length === 0) return emit(h, m, 'failed', 'partyLost');
        // the reinforced party finished its plan: so has the reinforcement
        if (h.s.op!.parties[m.step.reinforce ?? '']?.free) return emit(h, m, 'completed', 'objectiveMet');
        retarget(h, m, ms);
      } else if (m.step.destination?.kind === 'relative') retarget(h, m, ms);
      if (!m.dest) return;
      const { arrived, required } = arrival(h, m, ms);
      m.arrived = arrived;
      m.required = required;
      if (arrived < required || m.state === 'executing') return;
      m.arrivedAt = h.t;
      if (m.kind === 'move' || m.kind === 'regroup') return emit(h, m, 'completed', 'arrived');
      return emit(h, m, 'executing', 'arrived');
    }
  }
}

/** Re-aims a moving destination; the approach direction changes only when the aim does. */
function retarget(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime, ms: Unit[]) {
  const before = m.dest;
  const d = destinationOf(h, m);
  if (!d) return;
  m.dest = d;
  if (!before || before.x !== d.x || before.y !== d.y) aim(m, ms);
}

/** Members physically inside the destination vs how many must be (downed and withdrawing members do not count). */
export function arrival(h: OperationHost, m: MissionRuntime, ms: Unit[]) {
  const required = m.step.arrival?.quorum === 'majority' ? Math.ceil(ms.length / 2) : ms.length;
  const arrived = ms.filter((u) => hasArrived(h, m, u, m.step.arrival)).length;
  return { arrived, required };
}

/** Enemies a fight mission may attack (and taunt). */
function poolOf(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, m: MissionRuntime): Unit[] {
  const live = h.s.units.filter((e) => e.side === 'enemy' && e.state === 'active');
  if (m.kind === 'engageBoss') return live.filter((e) => enemyClassOf(h.init, e) === 'boss');
  if (m.kind === 'standbyAdds') return live.filter((e) => enemyClassOf(h.init, e) === 'add');
  if (m.kind === 'clearAdds') {
    return m.targets ? live.filter((e) => m.targets!.includes(e.id)) : live.filter((e) => enemyClassOf(h.init, e) === 'add');
  }
  if (m.kind === 'reinforce') {
    const other = h.s.op!.parties[m.step.reinforce ?? ''];
    const om = h.s.op!.missions.find((x) => x.id === other?.active);
    if (om && om.kind !== 'reinforce' && om.kind !== 'move' && om.kind !== 'regroup' && om.kind !== 'withdraw') return poolOf(h, om);
    return live;
  }
  return live;
}

/**
 * The member's mission intent (pure read). The engine still decides the actual action (safety, potions, heals, taunt
 * cadence, Sword Skill choice) and executes it under every physical rule: a member in startup, post-motion, stagger
 * or a dodge is not asked at all, so an order never cancels, resets or teleports anything.
 */
export function intentFor(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, u: Unit): Intent {
  const op = h.s.op!;
  const p = op.parties[u.partyId ?? ''];
  if (!p) return { kind: 'legacy' };
  const m = op.missions.find((x) => x.id === p.active);
  if (!m || isOver(m.state)) {
    // no plan for this party, or its plan is used up after a fight mission: the legacy behaviour
    if (p.free || !op.missions.some((x) => x.partyId === u.partyId)) return { kind: 'legacy' };
    if (p.standing) return { kind: 'fight', pool: liveEnemies(h), leash: { at: p.standing, r: O.standLeash } };
    // waiting for the next step's conditions: defend where it stands
    return { kind: 'fight', pool: liveEnemies(h), leash: { at: u.pos, r: 0 } };
  }
  if (m.state === 'pending') return { kind: 'idle' };
  switch (m.kind) {
    case 'withdraw':
      return { kind: 'idle' };
    case 'engageBoss':
      return { kind: 'fight', pool: withSelfDefense(h, u, poolOf(h, m)) };
    case 'clearAdds':
      // the boss is never a fallback target of an adds mission, even when it is the nearest enemy
      return { kind: 'fight', pool: poolOf(h, m) };
    case 'move':
    case 'regroup':
      return m.dest ? { kind: 'move', to: slotFor(h, u, m.dest, m.approach ?? 0) } : { kind: 'idle' };
    case 'hold':
      if (!m.dest) return { kind: 'idle' };
      return m.state === 'executing'
        ? { kind: 'fight', pool: liveEnemies(h), leash: { at: slotFor(h, u, m.dest, m.approach ?? 0), r: O.holdLeash } }
        : { kind: 'move', to: slotFor(h, u, m.dest, m.approach ?? 0) };
    case 'reinforce':
      if (m.state !== 'executing') return m.dest ? { kind: 'move', to: slotFor(h, u, m.dest, m.approach ?? 0) } : { kind: 'idle' };
      return { kind: 'fight', pool: withSelfDefense(h, u, poolOf(h, m)) };
    case 'standbyAdds': {
      const adds = poolOf(h, m);
      if (adds.length) return { kind: 'fight', pool: adds };
      if (m.step.between === 'boss') {
        const boss = liveEnemies(h).filter((e) => enemyClassOf(h.init, e) === 'boss');
        return { kind: 'fight', pool: withSelfDefense(h, u, boss) };
      }
      if (!m.dest) return { kind: 'idle' };
      // waiting at its post: anything that comes into its reach there is fought, nothing is chased
      const at = slotFor(h, u, m.dest, m.approach ?? 0);
      return dist(u.pos, at) > O.arrivalMargin * 2 ? { kind: 'move', to: at } : { kind: 'fight', pool: liveEnemies(h), leash: { at, r: 0.5 } };
    }
  }
}

/**
 * Defence within a boss mission: an add that is attacking this party (its blow aimed at a member) and already within
 * this member's reach may be struck back. Only adds, only in reach — nobody leaves the boss to chase them.
 */
function withSelfDefense(h: OperationHost & { init: CombatInit & { operation: OperationInit } }, u: Unit, pool: Unit[]): Unit[] {
  let party: Set<string> | undefined; // rarely needed: nearly every enemy near a boss mission is the boss
  const ours = (id: string) => (party ??= new Set(members(h, u.partyId ?? '').map((x) => x.id))).has(id);
  // combat-1.6: an add this member is already fighting stays a target a little beyond reach and between its swings
  // (before, it dropped out whenever its swing ended or the member stepped back: the member turned every tick)
  const keep = (e: Unit) => h.v16 && u.flow?.aim?.target === e.id && dist(e.pos, u.pos) <= u.reach + O.contactMargin + BALANCE.combat.front.keepMargin;
  const attackers = liveEnemies(h).filter((e) => !pool.includes(e) && enemyClassOf(h.init, e) === 'add'
    && ((e.act?.target !== undefined && e.act.target !== null && ours(e.act.target) && dist(e.pos, u.pos) <= u.reach + O.contactMargin) || keep(e)));
  return attackers.length ? [...pool, ...attackers] : pool;
}

const liveEnemies = (h: OperationHost) => h.s.units.filter((e) => e.side === 'enemy' && e.state === 'active');

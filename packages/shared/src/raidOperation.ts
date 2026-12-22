import { z } from 'zod';

/**
 * Raid Operation (R1): party-level missions, separate from combat roles. A plan gives every party an ordered list of
 * mission steps; the engine runs one primary mission per party at a time and advances on real battlefield conditions
 * (objective met, actual arrival), never on elapsed time alone. Live orders replace a party's current mission through
 * the authoritative command log. See docs/RAID_OPERATION_PLAN.md §4–§7 and docs/raid/R1_MISSIONS.md.
 *
 * Three distinct concepts (never mixed):
 * - position: where a party should be (point / zone / relative sector) — this module;
 * - formation: how far apart its members stand — the existing `formation` directive;
 * - stance: a character's personal weapon style — the character's own build, not changed by raid orders.
 */

export const MISSION_KINDS = ['engageBoss', 'clearAdds', 'move', 'hold', 'reinforce', 'regroup', 'withdraw', 'standbyAdds'] as const;
export type MissionKind = typeof MISSION_KINDS[number];

export const MISSION_STATES = ['pending', 'mobilizing', 'executing', 'suspended', 'completed', 'failed', 'aborted'] as const;
export type MissionState = typeof MISSION_STATES[number];

/** Missions that never finish on their own; the next step needs an explicit trigger (or a live order). */
export const PERSISTENT_MISSIONS: readonly MissionKind[] = ['engageBoss', 'hold', 'reinforce', 'standbyAdds'];
/** Missions that need a destination (reinforce derives it from the reinforced party). */
export const DESTINATION_MISSIONS: readonly MissionKind[] = ['move', 'hold', 'standbyAdds'];

export const SECTORS = ['front', 'flankN', 'flankS', 'rear'] as const;
export type Sector = typeof SECTORS[number];

export type PositionRef =
  | { kind: 'point'; x: number; y: number }
  | { kind: 'zone'; zoneId: string }
  /** around the boss or another party; follows the reference with hysteresis */
  | { kind: 'relative'; ref: 'boss' | 'party'; partyId?: string; sector: Sector; distance: number };

/** All triggers of a step must hold (AND). */
export type Trigger =
  | { kind: 'elapsed'; tick: number }
  | { kind: 'missionComplete'; missionId: string };

export interface ArrivalRule {
  /** how many eligible (active) members must be inside the radius */
  quorum: 'all' | 'majority';
  /** metres from the destination; omitted = formation width + margin */
  radius?: number;
}

export interface MissionStep {
  id: string;
  kind: MissionKind;
  destination?: PositionRef;
  /** reinforce: the party to join */
  reinforce?: string;
  /** clearAdds: the adds present at activation ('present', default) or every add until none is left ('all') */
  wave?: 'present' | 'all';
  /**
   * standbyAdds (combat-1.9 rooms): waits at its destination for adds (a wave of guards); every add that appears is
   * its target until none is left, then it returns. Between waves it waits there ('wait', default) or fights the boss
   * ('boss').
   */
  between?: 'wait' | 'boss';
  arrival?: ArrivalRule;
  /** extra start conditions; a step also waits for the previous step of its party (unless that one is persistent) */
  start?: Trigger[];
}

export interface OperationPlan {
  version: 1;
  /** party id → ordered mission steps */
  parties: Record<string, MissionStep[]>;
}

export interface ZoneDef { id: string; nameKo: string; x: number; y: number; radius: number }

/** A live order: becomes the party's new current mission (the old one and its queued steps are aborted). */
export interface LiveOrder {
  kind: MissionKind;
  destination?: PositionRef;
  reinforce?: string;
  arrival?: ArrivalRule;
  between?: 'wait' | 'boss';
}

export const OPERATION_LIMITS = { stepsPerParty: 6, steps: 24, triggers: 4, relativeMin: 1, relativeMax: 12 } as const;

/* ------------------------------------------------------------ Floor 1 boss room (open arena, authored markers) */

/**
 * Tactical markers of the Floor 1 boss room (40 × 20 m arena). They are planning landmarks, not monster data:
 * nothing about the boss's abilities or timings is implied by them.
 */
export const FLOOR1_ZONES: readonly ZoneDef[] = [
  { id: 'entrance', nameKo: '입구', x: 5, y: 10, radius: 3 },
  { id: 'rally', nameKo: '집결지', x: 13, y: 10, radius: 3 },
  { id: 'guardLine', nameKo: '근위병 전열', x: 26, y: 10, radius: 4 },
  { id: 'bossFront', nameKo: '보스 정면', x: 30, y: 10, radius: 3 },
  { id: 'bossFlankN', nameKo: '보스 북측 측면', x: 33, y: 4, radius: 3 },
  { id: 'bossFlankS', nameKo: '보스 남측 측면', x: 33, y: 16, radius: 3 },
];

/**
 * combat-1.9: the two passages at the inner end of the boss room where guards come in (a wave at each quarter of the
 * boss's health), and where a party assigned to them can wait. Architecture, visible to everyone; added to the room's
 * markers only for battles under combat-1.9 (older battles keep their stored markers).
 */
export const FLOOR1_WAVE_ZONES: readonly ZoneDef[] = [
  { id: 'gateNorth', nameKo: '북쪽 안쪽 통로', x: 35.5, y: 3, radius: 2.5 },
  { id: 'gateSouth', nameKo: '남쪽 안쪽 통로', x: 35.5, y: 17, radius: 2.5 },
];

/** Zones per encounter. Only the boss room has authored markers so far. */
export const OPERATION_ZONES: Record<string, readonly ZoneDef[]> = { 'f1-boss': FLOOR1_ZONES };
/** Markers a paced raid (combat-1.9) adds to its room. */
export const WAVE_ZONES: Record<string, readonly ZoneDef[]> = { 'f1-boss': FLOOR1_WAVE_ZONES };

/* ------------------------------------------------------------ schemas (server input) */

const coord = z.number().finite();
export const positionRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('point'), x: coord, y: coord }),
  z.object({ kind: z.literal('zone'), zoneId: z.string().min(1).max(32) }),
  z.object({
    kind: z.literal('relative'), ref: z.enum(['boss', 'party']), partyId: z.string().min(1).max(64).optional(),
    sector: z.enum(SECTORS), distance: z.number().min(OPERATION_LIMITS.relativeMin).max(OPERATION_LIMITS.relativeMax),
  }),
]);
const arrivalSchema = z.object({ quorum: z.enum(['all', 'majority']), radius: z.number().min(1).max(10).optional() });
const triggerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('elapsed'), tick: z.number().int().min(0).max(100_000) }),
  z.object({ kind: z.literal('missionComplete'), missionId: z.string().min(1).max(40) }),
]);
export const missionStepSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/),
  kind: z.enum(MISSION_KINDS),
  destination: positionRefSchema.optional(),
  reinforce: z.string().min(1).max(64).optional(),
  wave: z.enum(['present', 'all']).optional(),
  between: z.enum(['wait', 'boss']).optional(),
  arrival: arrivalSchema.optional(),
  start: z.array(triggerSchema).max(OPERATION_LIMITS.triggers).optional(),
});
export const operationPlanSchema = z.object({
  version: z.literal(1),
  parties: z.record(z.string().min(1).max(64), z.array(missionStepSchema).max(OPERATION_LIMITS.stepsPerParty)),
});
export const liveOrderSchema = z.object({
  kind: z.enum(MISSION_KINDS),
  destination: positionRefSchema.optional(),
  reinforce: z.string().min(1).max(64).optional(),
  arrival: arrivalSchema.optional(),
  between: z.enum(['wait', 'boss']).optional(),
});
export const battleOrderSchema = z.object({
  partyId: z.string().min(1).max(64),
  order: liveOrderSchema,
  /** idempotency key: a retried request is accepted once */
  requestId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
});
export const raidPlanSchema = z.object({ plan: operationPlanSchema });

/* ------------------------------------------------------------ validation (shared by server and editor) */

export type OperationIssue =
  | { code: 'unknownParty'; partyId: string }
  | { code: 'duplicateMission'; missionId: string }
  | { code: 'tooManySteps'; partyId?: string }
  | { code: 'missingDestination'; missionId: string }
  | { code: 'unknownZone'; missionId: string; zoneId: string }
  | { code: 'outsideField'; missionId: string }
  | { code: 'badReference'; missionId: string }
  | { code: 'selfReinforce'; missionId: string }
  | { code: 'unknownTrigger'; missionId: string; ref: string }
  | { code: 'cycle'; missionId: string }
  | { code: 'unreachableStep'; missionId: string }
  | { code: 'reinforceCycle'; missionId: string };

export interface OperationContext {
  partyIds: readonly string[];
  field: { w: number; h: number };
  zones: readonly ZoneDef[];
}

/** Position references a party can be sent to (zones known, point inside the field, relative references valid). */
export function checkPosition(ref: PositionRef | undefined, ctx: OperationContext, partyId: string): 'ok' | 'unknownZone' | 'outsideField' | 'badReference' {
  if (!ref) return 'ok';
  if (ref.kind === 'point') return ref.x >= 0 && ref.y >= 0 && ref.x <= ctx.field.w && ref.y <= ctx.field.h ? 'ok' : 'outsideField';
  if (ref.kind === 'zone') return ctx.zones.some((z) => z.id === ref.zoneId) ? 'ok' : 'unknownZone';
  if (ref.ref === 'party') return ref.partyId && ref.partyId !== partyId && ctx.partyIds.includes(ref.partyId) ? 'ok' : 'badReference';
  return 'ok';
}

/** Problems with one order/step for a party (empty = valid). */
export function checkOrder(o: LiveOrder & { id?: string }, partyId: string, ctx: OperationContext): OperationIssue[] {
  const id = o.id ?? 'order';
  const out: OperationIssue[] = [];
  if (DESTINATION_MISSIONS.includes(o.kind) && !o.destination) out.push({ code: 'missingDestination', missionId: id });
  const pos = checkPosition(o.destination, ctx, partyId);
  if (pos === 'unknownZone' && o.destination?.kind === 'zone') out.push({ code: 'unknownZone', missionId: id, zoneId: o.destination.zoneId });
  else if (pos === 'outsideField') out.push({ code: 'outsideField', missionId: id });
  else if (pos === 'badReference') out.push({ code: 'badReference', missionId: id });
  if (o.kind === 'reinforce') {
    if (!o.reinforce || !ctx.partyIds.includes(o.reinforce)) out.push({ code: 'badReference', missionId: id });
    else if (o.reinforce === partyId) out.push({ code: 'selfReinforce', missionId: id });
  }
  return out;
}

/**
 * Validates a whole plan: known parties, unique ids, bounded size, valid positions, triggers referencing existing
 * missions without cycles (finite DAG), and no step that could never start (a step after a persistent mission needs
 * a trigger).
 */
export function validateOperation(plan: OperationPlan, ctx: OperationContext): OperationIssue[] {
  const out: OperationIssue[] = [];
  const steps = Object.entries(plan.parties).flatMap(([partyId, list]) => list.map((s, i) => ({ partyId, s, i, list })));
  if (steps.length > OPERATION_LIMITS.steps) out.push({ code: 'tooManySteps' });
  const ids = new Map<string, { partyId: string; i: number }>();
  for (const [partyId, list] of Object.entries(plan.parties)) {
    if (!ctx.partyIds.includes(partyId)) out.push({ code: 'unknownParty', partyId });
    if (list.length > OPERATION_LIMITS.stepsPerParty) out.push({ code: 'tooManySteps', partyId });
  }
  for (const { partyId, s, i } of steps) {
    if (ids.has(s.id)) out.push({ code: 'duplicateMission', missionId: s.id });
    else ids.set(s.id, { partyId, i });
    out.push(...checkOrder(s, partyId, ctx));
  }
  // dependencies: previous step of the same party + missionComplete triggers
  const deps = new Map<string, string[]>();
  for (const { s, i, list } of steps) {
    const d: string[] = [];
    if (i > 0) d.push(list[i - 1]!.id);
    for (const tr of s.start ?? []) {
      if (tr.kind !== 'missionComplete') continue;
      if (!ids.has(tr.missionId)) out.push({ code: 'unknownTrigger', missionId: s.id, ref: tr.missionId });
      else d.push(tr.missionId);
    }
    deps.set(s.id, d);
    if (i > 0 && PERSISTENT_MISSIONS.includes(list[i - 1]!.kind) && !(s.start?.length)) out.push({ code: 'unreachableStep', missionId: s.id });
  }
  // two parties planned to reinforce each other would chase one another
  for (const { partyId, s } of steps) {
    if (s.kind !== 'reinforce' || !s.reinforce) continue;
    if ((plan.parties[s.reinforce] ?? []).some((o) => o.kind === 'reinforce' && o.reinforce === partyId)) out.push({ code: 'reinforceCycle', missionId: s.id });
  }
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    for (const d of deps.get(id) ?? []) if (visit(d)) return true;
    state.set(id, 2);
    return false;
  };
  for (const id of deps.keys()) if (visit(id)) { out.push({ code: 'cycle', missionId: id }); break; }
  return out;
}

/**
 * The authored Floor 1 template: the first party engages the boss, the second clears the guards and then joins at
 * the boss's (current) south flank, a third (if any) holds the rally point in reserve and reinforces the first party once the second
 * has cleared the guards. Further parties also engage the boss.
 */
export function floor1Template(partyIds: readonly string[], o: { waves?: boolean } = {}): OperationPlan {
  const [a, b, c, ...rest] = partyIds;
  const parties: OperationPlan['parties'] = {};
  // one party has nobody to split the work with: it fights as before
  if (partyIds.length < 2) return { version: 1, parties };
  if (a) parties[a] = [{ id: 'a-boss', kind: 'engageBoss' }];
  // Both passage teams attack the boss between guard waves. A manual watch order can still require waiting.
  if (b && o.waves) parties[b] = [
    { id: 'b-adds', kind: 'clearAdds', wave: 'present' },
    { id: 'b-watch', kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateNorth' }, between: 'boss' },
  ];
  else if (b) parties[b] = [
    { id: 'b-adds', kind: 'clearAdds', wave: 'present' },
    { id: 'b-flank', kind: 'move', destination: { kind: 'relative', ref: 'boss', sector: 'flankS', distance: 3 }, arrival: { quorum: 'majority' } },
    { id: 'b-boss', kind: 'engageBoss' },
  ];
  if (c && o.waves) parties[c] = [{ id: 'c-boss', kind: 'engageBoss' }];
  else if (c && a) parties[c] = [
    { id: 'c-reserve', kind: 'hold', destination: { kind: 'zone', zoneId: 'rally' }, arrival: { quorum: 'majority' } },
    { id: 'c-reinforce', kind: 'reinforce', reinforce: a, start: [{ kind: 'missionComplete', missionId: 'b-adds' }] },
  ];
  rest.forEach((p, i) => {
    parties[p] = o.waves && i === 0
      ? [{ id: `x${i}-watch`, kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateSouth' }, between: 'boss' }]
      : [{ id: `x${i}-boss`, kind: 'engageBoss' }];
  });
  return { version: 1, parties };
}

/* ------------------------------------------------------------ views (server → client) */

export interface MissionView {
  id: string;
  partyId: string;
  kind: MissionKind;
  state: MissionState;
  source: 'plan' | 'order';
  /** resolved destination now (metres), when the mission has one */
  destination: { x: number; y: number } | null;
  destinationKo: string | null;
  /** members at the destination / members required (movement missions) */
  arrived: number | null;
  required: number | null;
  /** clearAdds: assigned enemies still standing (all of them are on the open field) */
  remaining: number | null;
  activatedAt: number | null;
  /** estimate made at activation; the actual ticks below are what happened */
  expectedAt: number | null;
  contactAt: number | null;
  arrivedAt: number | null;
  endedAt: number | null;
  reason: string | null;
  /** start conditions still to be met, as text */
  waitingKo: string | null;
}

export interface OrderView {
  seq: number;
  partyId: string;
  kind: MissionKind;
  atTick: number;
  issuerRole: 'raid' | 'party';
  status: 'pending' | 'applied';
  summaryKo: string;
}

export interface OperationPartyView {
  partyId: string;
  name: string;
  isMine: boolean;
  current: MissionView | null;
  missions: MissionView[];
  /** null when the viewer may order this party, else why not */
  orderLockKo: string | null;
}

export interface BattleOperationView {
  zones: ZoneDef[];
  parties: OperationPartyView[];
  orders: OrderView[];
  orderTicks: { raid: number; party: number };
}

export interface RaidOperationView {
  plan: OperationPlan;
  /** true while no leader has edited the plan (the authored template applies) */
  isDefault: boolean;
  zones: ZoneDef[];
  /** party id → null when the viewer may edit that party's missions, else why not */
  editLockKo: Record<string, string | null>;
  issues: OperationIssue[];
}

export const raidPlanStepsSchema = z.object({
  partyId: z.string().min(1).max(64),
  steps: z.array(missionStepSchema).max(OPERATION_LIMITS.stepsPerParty),
});

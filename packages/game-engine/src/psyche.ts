/**
 * Phase 12 — persistent stress, acute shock and composure.
 *
 * Pure and deterministic: no RNG, no clock. Stress (0..100) is a slow, persistent burden kept in the character's
 * familiarity JSON so it survives offline settlement, restarts and expedition boundaries; it is independent of HP.
 * A shock is judged only at a meaningful danger event (a severe blow, HP first falling low, an ally knocked out),
 * never as a per-tick roll. Composure sets how much severity a character absorbs before hesitating or panicking.
 *
 * Stress itself makes weaker in everything by a share that grows with it (A88, `strainPercent` in restRules.ts). The effects of a shock (applied by
 * hunting.ts) are behavioural:
 * - shaken: decisions are slower (fewer effective judgment points in the latency rules), Sword Skills only in a
 *   safe opening, one hesitation before the next action;
 * - panicked: the combat plan is abandoned and the character tries to flee at once;
 * - composed: the plan continues, and a composed character may *rationally* withdraw when the next blow could kill it
 *   even if its orders say to fight on.
 */
import { BALANCE } from '@aincrad/game-data';
import type { Confidence } from './knowledge.ts';

const PSY = BALANCE.psyche;
const base = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface PsycheState {
  /** 0..100 */
  stress: number;
  /** server-maintained: epoch ms since when the character has been safe in town (cleared when it leaves) */
  safeSince?: number;
}

export type PsychCondition = 'composed' | 'shaken' | 'panicked';

export const stressOf = (p: PsycheState | undefined) => p?.stress ?? 0;

export function addStress(p: PsycheState | undefined, amount: number): PsycheState {
  return { ...p, stress: clamp(stressOf(p) + amount, 0, PSY.max) };
}

/** Time safe in town (inn, training ground, idle). Physical recovery is separate: full HP alone relieves nothing. */
export function townRelief(p: PsycheState | undefined, ms: number): PsycheState {
  if (!(ms > 0)) return { ...p, stress: stressOf(p) };
  return addStress(p, -PSY.relief.townPerHour * ms / 3_600_000);
}

/** Stress now, counting the rest since the character reached town (`safeSince`). Read-only. */
export function currentStress(p: PsycheState | undefined, nowMs: number): number {
  return p?.safeSince === undefined ? stressOf(p) : stressOf(townRelief(p, nowMs - p.safeSince));
}

/** Arriving in town: rest counts from `atMs`. A character without stress keeps no psyche record. */
export function enterTown(p: PsycheState | undefined, atMs: number): PsycheState | undefined {
  return p && p.stress > 0 ? { ...p, safeSince: atMs } : p && { stress: p.stress };
}

/** Leaving town: the rest so far is applied and the clock stops. */
export function leaveTown(p: PsycheState | undefined, nowMs: number): PsycheState | undefined {
  if (!p) return p;
  return { stress: currentStress(p, nowMs) };
}

export interface ShockInput {
  /** damage of the triggering blow (0 for an ally being knocked out) */
  damage: number;
  maxHp: number;
  /** HP after the blow */
  hp: number;
  /** what the character knew about the move that hit it; undefined = never seen */
  knowledge: Confidence | undefined;
  /** the blow was an attack the character had seen coming (a visible wind-up it was not committed through) */
  anticipated: boolean;
  stress: number;
  /** party members knocked out in this encounter so far */
  alliesDown: number;
  /** a usable escape item and place */
  escapeOption: boolean;
}

export interface ShockFactors {
  damage: number;
  lowHp: number;
  surprise: number;
  knowledge: number;
  stress: number;
  allies: number;
  escape: number;
}

/** Severity of a danger event and the contribution of each factor (for explanations). */
export function shockSeverity(x: ShockInput): { severity: number; factors: ShockFactors } {
  const S = PSY.shock;
  const factors: ShockFactors = {
    damage: S.damageWeight * clamp(x.damage / x.maxHp, 0, 1),
    lowHp: S.lowHpWeight * (1 - clamp(x.hp / x.maxHp, 0, 1)) ** 2,
    surprise: !x.knowledge && !x.anticipated ? S.unknownMove : 0,
    knowledge: -(x.knowledge ? S.known[x.knowledge] : 0),
    stress: S.stressWeight * x.stress,
    allies: S.allyDownWeight * x.alliesDown,
    escape: x.escapeOption ? -S.escapeOption : 0,
  };
  const severity = Math.max(0, Object.values(factors).reduce((a, b) => a + b, 0));
  return { severity, factors };
}

export function composureTolerance(composure: number): number {
  return PSY.tolerance.base + PSY.tolerance.perComposure * (composure - base);
}

export function judgeShock(severity: number, composure: number): { condition: PsychCondition; tolerance: number } {
  const tolerance = composureTolerance(composure);
  return {
    tolerance,
    condition: severity < tolerance ? 'composed' : severity < tolerance + PSY.shakenBand ? 'shaken' : 'panicked',
  };
}

const RANK: Record<PsychCondition, number> = { composed: 0, shaken: 1, panicked: 2 };

/** A new shock can only worsen the current condition before it wears off; it never calms the character. */
export function worse(a: PsychCondition, b: PsychCondition): PsychCondition {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Stress gained from one shock. */
export function shockStress(severity: number): number {
  return PSY.gain.shock * severity / 100;
}

/**
 * Rational withdrawal: a composed character that has seen a single blow at least as large as its current HP knows the
 * next one may kill it. Uses only what it experienced in this encounter, never the monster's hidden damage roll.
 */
export function lethalRiskSeen(hp: number, largestBlowTaken: number): boolean {
  return largestBlowTaken > 0 && hp <= largestBlowTaken * PSY.rationalWithdrawHits;
}

/** Per-pass report: how the character held up. */
export interface PsycheReport {
  shocks: Record<PsychCondition, number>;
  panicFlights: number;
  panicEscapes: number;
  rationalWithdrawals: number;
  stressGained: number;
  stressRelieved: number;
  peakStress: number;
  /** the most recent shocks with their factors, for explanations (bounded) */
  recent: ShockRecord[];
}
export interface ShockRecord {
  /** encounter-local ms */
  t: number;
  bout: number;
  condition: PsychCondition;
  severity: number;
  tolerance: number;
  /** what triggered it */
  cause: 'blow' | 'lowHp' | 'allyDown';
  factors: ShockFactors;
}
export const RECENT_SHOCKS = 6;
/** Accumulate a pass into a running report (the recent list stays bounded). */
export function mergePsycheReport(a: PsycheReport | undefined, b: PsycheReport): PsycheReport {
  if (!a) return b;
  return {
    shocks: { composed: a.shocks.composed + b.shocks.composed, shaken: a.shocks.shaken + b.shocks.shaken, panicked: a.shocks.panicked + b.shocks.panicked },
    panicFlights: a.panicFlights + b.panicFlights, panicEscapes: a.panicEscapes + b.panicEscapes,
    rationalWithdrawals: a.rationalWithdrawals + b.rationalWithdrawals,
    stressGained: a.stressGained + b.stressGained, stressRelieved: a.stressRelieved + b.stressRelieved,
    peakStress: Math.max(a.peakStress, b.peakStress),
    recent: [...a.recent, ...b.recent].slice(-RECENT_SHOCKS),
  };
}

export const emptyPsycheReport = (stress = 0): PsycheReport => ({
  shocks: { composed: 0, shaken: 0, panicked: 0 }, panicFlights: 0, panicEscapes: 0, rationalWithdrawals: 0,
  stressGained: 0, stressRelieved: 0, peakStress: stress, recent: [],
});

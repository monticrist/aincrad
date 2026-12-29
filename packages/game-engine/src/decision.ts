/**
 * Phase 10 — unified character decision layer.
 *
 * One vocabulary and one set of selection rules for the player's character and every companion
 * (hired NPC, autonomous NPC, other player). Stages:
 *
 *   perceive → recall → evaluate → generate legal candidates → constrain (orders, psychology) → score → select
 *   → execute (hunting.ts) → record (`Decision`)
 *
 * This module only SELECTS. It never applies damage, moves clocks, spends supplies or reads hidden monster data.
 * It owns no randomness: where the existing rules need a latency roll (`react`), the caller passes the roll in as
 * a callback, and this module calls it at most once per branch, in the same order as the original rules, so the
 * authoritative RNG stream is unchanged. Execution legality (busy, startup, post-motion, pending skill, cooldowns)
 * is checked by the caller before a decision is asked for; a decision can never make an illegal action legal.
 */
import { CHAIN_BASIC, CHAIN_WAIT, type DoctrineMode, type HuntingPolicy, type HybridDeviation } from '@aincrad/shared';

/** Index of the deciding hunter: 0 is the character, i ≥ 1 is party companion i. */
export type DecisionActor = number;

/** Actions a decision can currently produce in field combat. */
export type DecisionAction =
  | 'basic' | 'swordSkill' | 'wait'
  | 'potion' | 'retreat' | 'crystal'
  | 'switch' | 'cover' | 'aid'
  /** Phase 13: declined a protective intervention */
  | 'decline';

/**
 * Actions named in the design (GAME_DESIGN, Phase 10) that are NOT yet chosen by the decision layer.
 * Guard, evasion and parry are still resolved as responses at impact (hunting.ts), not chosen in advance.
 * Kept explicit so that reports and UI never present them as decisions.
 */
export const PLANNED_DECISION_ACTIONS = [
  'guard', 'evade', 'parry', 'requestProtection', 'reposition', 'escape',
] as const;

/** Which part of the pipeline produced the decision. */
export type DecisionSource =
  /** a safety line from the doctrine: crystal, retreat, potion */
  | 'emergency'
  /** acute psychological shock: panic overriding the plan (Phase 12) */
  | 'psyche'
  /** an explicit timetable step (policy.chain / a companion's plan) */
  | 'timetable'
  /** disciplined relay: a reserved Switch timing */
  | 'relay'
  /** stepping in on a Switch: the next technique comes now if an opening exists */
  | 'switchEntry'
  /** a recognized enemy Sword Skill answered with a fitting technique */
  | 'reactive'
  /** an already-free action held until recognition of a visible cue completes */
  | 'recognition'
  /** a feature-driven voluntary hold through one visible attack */
  | 'observation'
  /** the automatic rotation under the Sword Skill usage rule */
  | 'doctrine'
  /** party behaviour: cover, protective or chained Switch, support aid */
  | 'party'
  /** a hybrid doctrine leaving its timetable for one action under an authorized condition */
  | 'deviation';

/** Evidence actually used by the rule that produced the decision. Never added after the fact. */
export type DecisionReason =
  | 'crystalLine' | 'retreatLine' | 'returning' | 'scoutWithdraw' | 'potionLine'
  /** alone, with more on their way than it could face (A48) */
  | 'swarmed'
  /** the last weapon is broken (A58) */
  | 'unarmed'
  | 'timetableStep' | 'timetableWait' | 'timetableBasic' | 'skillNotUnlocked' | 'skillsDisallowed'
  | 'switchedIn'
  | 'enemySkillRecognized' | 'recognitionPending' | 'noFittingCounter'
  | 'visibleAttack'
  | 'safeOpening' | 'expectedBreak' | 'windup' | 'cadence' | 'finisher' | 'restraint' | 'noOpening' | 'usageNone' | 'noTechnique'
  | 'lowHpPartner' | 'targetedPartner' | 'chainedHit' | 'woundedAlly'
  /** hybrid doctrine */
  | 'deviationInterrupt' | 'deviationDelay' | 'deviationExploit' | 'unsafeStep' | 'enemyRecovering' | 'knownBreakable'
  | 'delayLimit' | 'resumed'
  /** Phase 12: panic vs a composed, deliberate choice to survive */
  | 'panic' | 'shaken' | 'lethalRisk' | 'rationalWithdrawal'
  /** Phase 13: a member declined a protective intervention */
  | 'excessiveRisk' | 'unwilling';

/** Recognition → decision → initiation, plus the technique's own startup. Only present when the rule used it. */
export interface DecisionTiming {
  recallMs: number;
  judgmentMs: number;
  /** omitted when the rule initiates no action (a hold) */
  reactionMs?: number;
  startupMs?: number;
  /** when the response could begin (tick-quantized) */
  readyAt: number;
  /** when the visible attack lands */
  deadline: number;
}

export interface Decision {
  /** time within the bout (ms) */
  t: number;
  /** bout index within the pass (decision logs only) */
  bout?: number;
  actor: DecisionActor;
  action: DecisionAction;
  source: DecisionSource;
  reasons: readonly DecisionReason[];
  /** Sword Skill started (swordSkill) or requested by the timetable step that degraded to a basic attack */
  skillId?: string;
  /** partner of a Switch / cover / aid */
  target?: DecisionActor;
  /** position within the timetable that produced this action */
  step?: number;
  timing?: DecisionTiming;
}

/** Bounded per-pass counters: how often each source produced each action, and why. */
export interface DecisionSummary {
  bySource: Partial<Record<`${DecisionSource}:${DecisionAction}`, number>>;
  byReason: Partial<Record<DecisionReason, number>>;
}
export const emptyDecisionSummary = (): DecisionSummary => ({ bySource: {}, byReason: {} });

export function recordDecision(summary: DecisionSummary, d: Decision): void {
  const key = `${d.source}:${d.action}` as const;
  summary.bySource[key] = (summary.bySource[key] ?? 0) + 1;
  for (const r of d.reasons) summary.byReason[r] = (summary.byReason[r] ?? 0) + 1;
}

export function mergeDecisionSummary(a: DecisionSummary | undefined, b: DecisionSummary): DecisionSummary {
  const out: DecisionSummary = { bySource: { ...a?.bySource }, byReason: { ...a?.byReason } };
  for (const [k, v] of Object.entries(b.bySource) as [keyof DecisionSummary['bySource'], number][]) out.bySource[k] = (out.bySource[k] ?? 0) + v;
  for (const [k, v] of Object.entries(b.byReason) as [DecisionReason, number][]) out.byReason[k] = (out.byReason[k] ?? 0) + v;
  return out;
}

/* ------------------------------------------------------------------ emergency */

export interface EmergencyInput {
  hpPct: number;
  returning: boolean;
  /** reconnaissance: slipping away is the plan, retried after `scoutRetryAt` */
  scouting: boolean;
  scoutRetryDue: boolean;
  crystalAt: number | null;
  retreatAt: number;
  potionAt: number;
  crystals: number;
  crystalAllowed: boolean;
  potions: number;
  /** a potion's regeneration is still running */
  potionActive: boolean;
  /** a flight in this encounter has already failed: caught, it drinks before it runs again (A48) */
  caught?: boolean;
  /** alone, and others have been called in: it leaves whatever its HP (A48) */
  swarmed?: boolean;
  /** its weapon is broken and there is no other: it makes for a town whatever its HP (A58) */
  unarmed?: boolean;
  /** Panicked: use an enabled crystal or flee at once. */
  panicked?: boolean;
  /** Phase 12: composed, and a blow already taken this encounter could kill now. Acted on even against orders:
   * use an enabled crystal, otherwise drink if possible or withdraw. */
  lethalRisk?: boolean;
  /**
   * Decision latency for a crossed line (judgment, emergency response). Spends the caller's RNG.
   * Called only after a line's conditions hold, at most once per line, in crystal → retreat → potion order.
   */
  react: (emergency: boolean) => boolean;
}

export interface EmergencyDecision {
  action: 'crystal' | 'retreat' | 'potion';
  /** 'psyche' for a panic flight; otherwise a deliberate safety decision */
  source: 'emergency' | 'psyche';
  reasons: DecisionReason[];
}

/**
 * Safety lines in priority order: crystal, retreat (or a reconnaissance withdrawal), potion.
 * The caller has already checked that the character is free (not committed, not casting).
 *
 * A48: whoever crosses the retreat line runs first, as ordered. Caught, with a potion at hand, it drinks and then runs on:
 * lone hunters used to die between failed flights with potions still in the pack.
 */
export function decideEmergency(x: EmergencyInput): EmergencyDecision | null {
  const retreatLine = x.retreatAt > 0 && x.hpPct <= x.retreatAt;
  const retreat = x.returning || retreatLine || !!x.swarmed || !!x.unarmed;
  if (x.crystalAt !== null && x.crystals > 0 && x.crystalAllowed &&
      (x.hpPct <= x.crystalAt || x.panicked || x.lethalRisk) && x.react(true)) {
    if (x.hpPct <= x.crystalAt) return { action: 'crystal', source: 'emergency', reasons: ['crystalLine'] };
    return x.panicked ? { action: 'crystal', source: 'psyche', reasons: ['panic'] }
      : { action: 'crystal', source: 'emergency', reasons: ['lethalRisk'] };
  }
  // Panic is impulsive: no decision latency, no potion, no plan.
  if (x.panicked) return { action: 'retreat', source: 'psyche', reasons: ['panic'] };
  if (x.scouting && x.scoutRetryDue) return { action: 'retreat', source: 'emergency', reasons: ['scoutWithdraw'] };
  const canDrink = x.potions > 0 && !x.potionActive;
  if (retreat && x.react(true)) {
    return x.caught && canDrink && x.potionAt > 0 && x.hpPct <= x.potionAt ? { action: 'potion', source: 'emergency', reasons: ['potionLine'] }
      : { action: 'retreat', source: 'emergency', reasons: [x.returning ? 'returning' : retreatLine ? 'retreatLine' : x.unarmed ? 'unarmed' : 'swarmed'] };
  }
  if (x.potionAt > 0 && x.hpPct <= x.potionAt && canDrink && x.react(false)) {
    return { action: 'potion', source: 'emergency', reasons: ['potionLine'] };
  }
  // A deliberate choice to survive against orders. It still needs the judgment to act in time. Healing over time
  // does not stop the next blow, so a character that cannot drink now withdraws.
  const survive = !x.lethalRisk ? null : canDrink ? 'potion' : 'retreat';
  if (survive && x.react(true)) {
    return { action: survive, source: 'emergency', reasons: survive === 'potion' ? ['lethalRisk'] : ['lethalRisk', 'rationalWithdrawal'] };
  }
  return null;
}

/* ------------------------------------------------------------------ timetable */

export type TimetableResolution<T> = { skill: T } | { blocked: 'skillNotUnlocked' | 'skillsDisallowed' };

export interface TimetableStep<T> {
  /** the action this step produces */
  action: 'wait' | 'basic' | 'swordSkill';
  skill?: T;
  /** the step's raw entry ('wait', 'basic' or a Sword Skill id) */
  entry: string;
  /** position within the timetable */
  step: number;
  /** cursor after taking this step */
  next: number;
  reasons: DecisionReason[];
}

/**
 * Takes the current timetable step. The same rule for the character and companions: a 'wait' step holds,
 * a technique step starts the technique when it is available, and otherwise becomes a basic attack.
 *
 * The cursor always advances by exactly one. A step that degrades to a basic attack (technique not unlocked,
 * Sword Skills disallowed by the low-HP line) is consumed, as in the original timetable rules.
 */
export function takeTimetableStep<T>(
  chain: readonly string[], cursor: number, resolve: (id: string) => TimetableResolution<T>,
): TimetableStep<T> {
  const step = cursor % chain.length;
  const entry = chain[step]!;
  const base = { entry, step, next: cursor + 1 };
  if (entry === CHAIN_WAIT) return { ...base, action: 'wait', reasons: ['timetableStep', 'timetableWait'] };
  if (entry === CHAIN_BASIC) return { ...base, action: 'basic', reasons: ['timetableStep', 'timetableBasic'] };
  const r = resolve(entry);
  if ('skill' in r) return { ...base, action: 'swordSkill', skill: r.skill, reasons: ['timetableStep'] };
  return { ...base, action: 'basic', reasons: ['timetableStep', r.blocked] };
}

/* ------------------------------------------------------------------ automatic selection */

/** Outcome of the latency-aware reactive check for a visible enemy Sword Skill. */
export type ReactiveAssessment<T> =
  | { status: 'none' }
  /** a fitting technique exists but recognition is still underway: hold the free action until `readyAt` */
  | { status: 'recognizing'; timing: DecisionTiming }
  /** recognition complete: `skill` fits before the deadline, or nothing does */
  | { status: 'assessed'; skill?: T; timing: DecisionTiming };

/** The usage rule's verdict on a technique, with the reason it actually used. */
export interface TechniqueJudgment {
  use: boolean;
  reason: DecisionReason;
}

export interface AutomaticInput<T extends { id: string }> {
  reactive: ReactiveAssessment<T>;
  /** the technique the doctrine would use now (rotation, feature-ranked when contextual) */
  candidate?: T;
  /** set by a Switch: the next technique comes now */
  forced: boolean;
  /** the usage rule (may record restraint evidence); evaluated at most once, and only when reached */
  judge: (skill: T) => TechniqueJudgment;
  /** a voluntary observation hold (ms), evaluated only when no technique was chosen; 0 = none */
  observationHold: () => number;
}

export type AutomaticDecision<T> =
  | { action: 'wait'; source: 'recognition' | 'observation'; until?: number; ms?: number; reasons: DecisionReason[]; timing?: DecisionTiming }
  | { action: 'swordSkill'; source: 'reactive' | 'switchEntry' | 'doctrine'; skill: T; reasons: DecisionReason[]; timing?: DecisionTiming }
  | { action: 'basic'; source: 'doctrine'; reasons: DecisionReason[]; timing?: DecisionTiming };

/**
 * Automatic (non-timetable) selection, in authority order:
 * 1. hold while recognizing a visible enemy Sword Skill that a fitting technique could answer;
 * 2. a reactive counter, once recognition is complete;
 * 3. the doctrine's technique when the usage rule allows it, or immediately after a Switch;
 * 4. a voluntary observation hold through one visible attack;
 * 5. a basic attack.
 */
export function selectAutomaticAction<T extends { id: string }>(x: AutomaticInput<T>): AutomaticDecision<T> {
  const r = x.reactive;
  if (r.status === 'recognizing') {
    return { action: 'wait', source: 'recognition', until: r.timing.readyAt, reasons: ['enemySkillRecognized', 'recognitionPending'], timing: r.timing };
  }
  if (r.status === 'assessed' && r.skill) {
    return { action: 'swordSkill', source: 'reactive', skill: r.skill, reasons: ['enemySkillRecognized'], timing: r.timing };
  }
  const reactiveReasons: DecisionReason[] = r.status === 'assessed' ? ['enemySkillRecognized', 'noFittingCounter'] : [];
  const reactiveTiming = r.status === 'assessed' ? { timing: r.timing } : {};
  if (x.candidate) {
    const verdict = x.judge(x.candidate);
    if (verdict.use || x.forced) {
      return {
        action: 'swordSkill', source: x.forced && !verdict.use ? 'switchEntry' : 'doctrine', skill: x.candidate,
        reasons: [...reactiveReasons, ...(x.forced ? ['switchedIn' as const] : []), ...(verdict.use ? [verdict.reason] : [])],
        ...reactiveTiming,
      };
    }
    reactiveReasons.push(verdict.reason);
  } else reactiveReasons.push('noTechnique');
  const hold = x.observationHold();
  if (hold > 0) return { action: 'wait', source: 'observation', ms: hold, reasons: [...reactiveReasons, 'visibleAttack'], ...reactiveTiming };
  return { action: 'basic', source: 'doctrine', reasons: reactiveReasons, ...reactiveTiming };
}

/* ------------------------------------------------------------------ doctrine (Phase 11) */

/**
 * The doctrine in force. Omitted: a saved timetable means timetable priority, none means autonomous.
 * A timetable or hybrid doctrine with no timetable to follow (e.g. a species rule replaced it) is autonomous.
 */
export function effectiveDoctrine(policy: Pick<HuntingPolicy, 'doctrine' | 'chain'>): DoctrineMode {
  const planned = !!policy.chain?.length;
  if (!planned) return 'autonomous';
  return policy.doctrine ?? 'timetable';
}

/** At most this many delays of one timetable step; then the step runs as written. */
export const MAX_STEP_DELAYS = 2;

export interface DeviationInput<T> {
  /** authorized deviations; empty under timetable priority */
  allowed: ReadonlySet<HybridDeviation>;
  /** the timetable step that would run now (peeked, not consumed) */
  step: TimetableStep<T>;
  /** times this step has already been delayed */
  delays: number;
  /** a recognized enemy Sword Skill: evaluated only when 'interrupt' is authorized */
  reactive: () => ReactiveAssessment<T>;
  /** a perceived danger to the technique step (hold until, evidence), only for a technique step with 'delayDanger' */
  danger: () => { until: number; reasons: DecisionReason[]; timing?: DecisionTiming } | null;
  /** a recognized opening for a technique, only for a basic or wait step with 'exploit' */
  opening: () => { skill: T; reasons: DecisionReason[]; timing?: DecisionTiming } | null;
}

export type DeviationDecision<T> =
  /** pause: hold until `until`, then retry the same step */
  | { kind: 'hold'; until: number; reasons: DecisionReason[]; timing?: DecisionTiming }
  /** replace: one technique instead of the step; the step stays next */
  | { kind: 'replace'; skill: T; reasons: DecisionReason[]; timing?: DecisionTiming };

/**
 * Whether a hybrid doctrine leaves its timetable for this action. Order: interrupt (a recognized enemy Sword Skill),
 * delay a dangerous technique step, exploit a recognized opening. Each condition is evaluated lazily and only when
 * authorized, so an unauthorized deviation never spends evidence or recognition work.
 *
 * Rules: a deviation never consumes or advances the timetable. A hold pauses and the same step is retried; a
 * replacement runs one technique and the same step comes next. A step is delayed at most MAX_STEP_DELAYS times, then
 * runs as written. Safety lines (potion, retreat, crystal) are decided before this, under every doctrine.
 */
export function decideDeviation<T>(x: DeviationInput<T>): DeviationDecision<T> | null {
  if (!x.allowed.size) return null;
  if (x.allowed.has('interrupt')) {
    const r = x.reactive();
    if (r.status === 'recognizing') {
      return { kind: 'hold', until: r.timing.readyAt, reasons: ['deviationInterrupt', 'enemySkillRecognized', 'recognitionPending'], timing: r.timing };
    }
    if (r.status === 'assessed' && r.skill) {
      return { kind: 'replace', skill: r.skill, reasons: ['deviationInterrupt', 'enemySkillRecognized'], timing: r.timing };
    }
  }
  if (x.allowed.has('delayDanger') && x.step.action === 'swordSkill') {
    const danger = x.danger();
    if (danger) {
      if (x.delays >= MAX_STEP_DELAYS) return null;
      return { kind: 'hold', until: danger.until, reasons: ['deviationDelay', ...danger.reasons], ...(danger.timing && { timing: danger.timing }) };
    }
  }
  if (x.allowed.has('exploit') && x.step.action !== 'swordSkill') {
    const o = x.opening();
    if (o) return { kind: 'replace', skill: o.skill, reasons: ['deviationExploit', ...o.reasons], ...(o.timing && { timing: o.timing }) };
  }
  return null;
}

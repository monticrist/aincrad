import type { AbilityPractice, Attributes } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { abilityBonus } from './abilityPractice.ts';
import type { Confidence } from './knowledge.ts';
import type { Rng } from './rng.ts';

/**
 * Phase 14: the perception stages of a reactive response. Each stage reads different statuses:
 *
 *   notice    observation + dynamic vision (`accuracy`); knowing what to look for helps, intuition helps with the
 *             unknown, being shaken hurts. A wind-up that is not noticed cannot be answered.
 *   estimate  when the blow will land: anticipation + distance sense (`parrying`) and knowledge shrink the error.
 *             The estimate can be optimistic (attempt that cannot land first) or pessimistic (a missed chance).
 *
 * Recall (memory), judgment, reaction, the technique's real startup, contact and the move's real breakability are
 * the later stages (`telegraphResponse.ts`, `hunting.ts`). Rolls use a perception stream derived per encounter, so
 * the combat stream is unchanged when this layer is disabled.
 */
const P = BALANCE.statusPipeline;
const base = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type CueStage =
  | 'unnoticed' | 'noticed' | 'recognizing' | 'noFit' | 'fit' | 'attempted'
  | 'broke' | 'unbreakable' | 'clash' | 'missed' | 'cut' | 'landedFirst';

/** Every enemy Sword Skill wind-up the character could have answered, by the furthest stage it reached. */
export interface InterruptReport {
  /** opportunity frequency: enemy Sword Skill wind-ups while reactive interruption was enabled */
  cues: number;
  /** never noticed as a technique being prepared */
  unnoticed: number;
  /** noticed, but the character never had a free action before it landed (busy, staggered, in post-motion) */
  unavailable: number;
  /** recognised only when no technique could land in time (too slow to recall, judge and react) */
  late: number;
  /** recognised in time, but no permitted technique fit the estimated window */
  noFit: number;
  /** a fitting technique existed, but another action was chosen */
  declined: number;
  attempted: number;
  /** attempted: the interruption succeeded */
  broke: number;
  /** attempted: connected in time, but the move cannot be broken */
  unbreakable: number;
  /** attempted: met the blow on the same tick (a weapon clash) */
  clash: number;
  /** attempted: did not connect */
  missed: number;
  /** attempted: knocked out of the startup */
  cut: number;
  /** attempted: the estimate was optimistic and the blow landed before the technique */
  landedFirst: number;
}
export const emptyInterruptReport = (): InterruptReport => ({
  cues: 0, unnoticed: 0, unavailable: 0, late: 0, noFit: 0, declined: 0, attempted: 0,
  broke: 0, unbreakable: 0, clash: 0, missed: 0, cut: 0, landedFirst: 0,
});
export function mergeInterruptReport(a: InterruptReport | undefined, b: InterruptReport): InterruptReport {
  const out = { ...(a ?? emptyInterruptReport()) };
  for (const k of Object.keys(b) as (keyof InterruptReport)[]) out[k] += b[k];
  return out;
}
/** Final classification of a cue once it is over. */
export function tallyCue(r: InterruptReport, stage: CueStage) {
  r.cues++;
  const k: keyof InterruptReport = stage === 'noticed' ? 'unavailable' : stage === 'recognizing' ? 'late'
    : stage === 'fit' ? 'declined' : stage === 'attempted' ? 'landedFirst' : stage;
  r[k]++;
  if (['broke', 'unbreakable', 'clash', 'missed', 'cut', 'landedFirst'].includes(k)) r.attempted++;
}

/** Observation and dynamic vision, the attributes behind noticing a preparation. */
export function noticeRating(a: Attributes): number {
  return P.notice.observationShare * a.observation + (1 - P.notice.observationShare) * a.accuracy;
}
export function noticeChance(a: Attributes, confidence: Confidence | undefined, practice: AbilityPractice | undefined, shaken: boolean): number {
  if (!P.enabled) return 1;
  const known = confidence ? P.notice.known[confidence] : abilityBonus(practice, 'intuition');
  return clamp(P.notice.base + P.notice.perPoint * (noticeRating(a) - base) + known - (shaken ? P.notice.shakenPenalty : 0),
    P.notice.min, P.notice.max);
}
/** Anticipation and distance sense, the attributes behind judging when a blow arrives. */
export function estimateRating(a: Attributes): number {
  return P.estimate.anticipationShare * a.anticipation + (1 - P.estimate.anticipationShare) * a.parrying;
}
/** Standard deviation of the landing-time estimate in ms. */
export function estimateSpreadMs(a: Attributes, confidence: Confidence | undefined): number {
  if (!P.enabled) return 0;
  return P.estimate.baseMs * P.estimate.knowledge[confidence ?? 'unknown']
    * clamp(1 - P.estimate.perPoint * (estimateRating(a) - base), P.estimate.minFactor, P.estimate.maxFactor);
}
/** One perception of a wind-up: noticed or not, and the estimated landing time error (ms, + = thinks it lands later). */
export function perceiveCue(rng: Rng, a: Attributes, confidence: Confidence | undefined, practice: AbilityPractice | undefined, shaken: boolean) {
  const noticed = rng.next() < noticeChance(a, confidence, practice, shaken);
  const u = 1 - rng.next(), v = rng.next();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return { noticed, errorMs: z * estimateSpreadMs(a, confidence) };
}

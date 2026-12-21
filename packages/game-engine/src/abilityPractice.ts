import { ABILITY_MAX, type ActiveAbilityId, type AbilityPractice, type AbilityProgress } from '@aincrad/shared';

/** Tuning defaults; values are probability deltas, fractional reductions or HP reserve, as documented.
 * No effect at rating zero; whole rating points contribute with diminishing returns. */
export const ABILITY_TUNING = {
  tracking: 0.06, intuition: 0.04, disengagement: 0.06,
  analysis: 0.12, riskAssessment: 0.35, openingRecognition: 0.35,
  attackRestraint: 0.70, emergencyResponse: 0.12, resourceManagement: 0.35, navigation: 0.12, memory: 0.75, leadership: 0, tacticalPlanning: 0,
} as const satisfies Record<ActiveAbilityId, number>;
const finite = (v: number | undefined) => typeof v === 'number' && Number.isFinite(v) ? v : 0;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export function abilityRating(previous?: AbilityProgress): number {
  return clamp(finite(previous?.value), 0, ABILITY_MAX);
}
export function abilityBonus(practice: AbilityPractice | undefined, id: ActiveAbilityId): number {
  const rating = Math.floor(abilityRating(practice?.[id]));
  return ABILITY_TUNING[id] * (1 - Math.exp(-rating / 12));
}

/** Analysis improves repeated, not initial or already verified, observations. */
export function analysisBonus(practice: AbilityPractice | undefined, confidence: string | undefined): number {
  return confidence === 'observed' || confidence === 'inferred' ? abilityBonus(practice, 'analysis') : 0;
}

/** Reduce only the positive knowledge uncertainty component; never reveal another fact. */
export function openingMargin(practice: AbilityPractice | undefined, confidence: string | undefined, baseMs: number, styleMs: number): number {
  const factor = confidence === 'observed' || confidence === 'inferred' || confidence === 'verified'
    ? abilityBonus(practice, 'openingRecognition') : 0;
  return Math.max(0, baseMs * (1 - factor) + styleMs);
}

/** Only automatic balanced cadence can be vetoed; a safe opening is never vetoed. */
export function shouldRestrain(practice: AbilityPractice | undefined, mode: string, hpFraction: number, opening: boolean, cadenceDue: boolean, threatened: boolean): boolean {
  const reserve = abilityBonus(practice, 'attackRestraint');
  return reserve > 0 && mode === 'balanced' && !opening && cadenceDue && threatened && hpFraction <= reserve;
}

/** A real saving is expressed in whole simulation ticks. Keep at least one tick. */
export function potionCommitmentMs(practice: AbilityPractice | undefined, baseMs: number, tickMs: number): number {
  const saved = Math.floor(baseMs * abilityBonus(practice, 'resourceManagement') / tickMs) * tickMs;
  return Math.max(tickMs, baseMs - saved);
}

/** One settled encounter with bounded evidence. Old character JSON needs no backfill.
 * The cap constrains future gains only, never erases prior experience on lower floors. */
export function advanceAbility(previous: AbilityProgress | undefined, weight: number, challenge: number, limit: number, growthScale: number, rate = 1): AbilityProgress | undefined {
  if (!(weight > 0 && challenge > 0 && growthScale > 0) || !(rate > 0) || ![weight, challenge, limit, growthScale, rate].every(Number.isFinite)) return previous;
  const before = abilityRating(previous);
  const cap = clamp(limit * Math.min(1, challenge), 0, ABILITY_MAX);
  const volume = 0.025 * rate * Math.min(2, weight) * Math.min(1.5, challenge) * Math.min(1, growthScale);
  const next = before >= cap || cap === 0 ? before : Math.min(cap, before + (cap - before) * -Math.expm1(-volume / cap));
  return { value: next, encounters: Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(finite(previous?.encounters))) + 1) };
}

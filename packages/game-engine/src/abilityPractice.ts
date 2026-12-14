import { ABILITY_MAX, type ActiveAbilityId, type AbilityPractice, type AbilityProgress } from '@aincrad/shared';

/** Tuning defaults; all values are additive probabilities before existing simulation clamps.
 * No effect at rating zero; whole rating points contribute with diminishing returns. */
export const ABILITY_TUNING = {
  tracking: 0.06, intuition: 0.04, disengagement: 0.06,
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

/** One settled encounter with bounded evidence. Old character JSON needs no backfill.
 * The cap constrains future gains only, never erases prior experience on lower floors. */
export function advanceAbility(previous: AbilityProgress | undefined, weight: number, challenge: number, limit: number, growthScale: number): AbilityProgress | undefined {
  if (!(weight > 0 && challenge > 0 && growthScale > 0) || ![weight, challenge, limit, growthScale].every(Number.isFinite)) return previous;
  const before = abilityRating(previous);
  const cap = clamp(limit * Math.min(1, challenge), 0, ABILITY_MAX);
  const volume = 0.025 * Math.min(2, weight) * Math.min(1.5, challenge) * Math.min(1, growthScale);
  const next = before >= cap || cap === 0 ? before : Math.min(cap, before + (cap - before) * -Math.expm1(-volume / cap));
  return { value: next, encounters: Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(finite(previous?.encounters))) + 1) };
}

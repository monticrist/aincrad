import type { FeatureId, SwordSkillUsage } from '@aincrad/shared';
import { featurePreference, preferredTechnique, type PreferredSkill } from './features.ts';

/** Each candidate has already passed equipment/unlock/explicit-policy filters.
 * The caller supplies the ordinary action rule and its estimated opening; no hidden monster data here. */
export interface SituationalTechnique<T extends PreferredSkill> {
  skill: T;
  /** Available now (or in the aggressive rotation, subject to its final cadence gate). */
  allowed: boolean;
  safe: boolean;
  affinity: 'weak' | 'normal' | 'resist' | 'unknown';
  read: boolean;
}
export function chooseSituationalTechnique<T extends PreferredSkill>(
  candidates: readonly SituationalTechnique<T>[], features: readonly FeatureId[],
  mode: SwordSkillUsage, defaultId?: string, previousId?: string,
): T | undefined {
  let pool = candidates.filter(c => c.allowed);
  if (!pool.length || mode === 'none') return undefined;
  // A balanced or opportunistic fighter takes an available genuine opening before gambling on cadence.
  // Aggressive and finisher orders keep their existing semantics.
  if (mode === 'balanced' || mode === 'opportunistic') {
    const safe = pool.filter(c => c.safe);
    if (safe.length) pool = safe;
  }
  const unread = pool.filter(c => !c.read);
  if (unread.length) pool = unread;
  const nonResistant = pool.filter(c => c.affinity !== 'resist');
  if (nonResistant.length) pool = nonResistant;
  const weak = pool.filter(c => c.affinity === 'weak');
  if (weak.length) pool = weak;
  return preferredTechnique(pool.map(c=>c.skill),features,defaultId,previousId);
}

/** Explicit false is binding. Without an order, a counterattacker can choose to try a reactive technique. */
export function wantsReactiveCounter(features: readonly FeatureId[] | undefined, explicit: boolean | undefined): boolean {
  return explicit ?? !!features?.includes('counterattacker');
}

/** Whoever would rather wait for the right moment than press the attack. */
export function holdsForOpening(features: readonly FeatureId[] | undefined): boolean {
  const hold = featurePreference(features,'hold');
  const press = Math.max(featurePreference(features,'short'),featurePreference(features,'heavy'),featurePreference(features,'basic'));
  return hold>=2 && hold>=press;
}

/** A bounded, voluntary observation hold, not a dodge buff or an action reset.
 * Only an already-visible attack aimed at oneself is a reason to wait; one hold per cue.
 * Returning, fixed timelines, reserved relays, and emergency thresholds take precedence. */
export function observationHoldMs(input: {
  features: readonly FeatureId[] | undefined;
  mode: SwordSkillUsage;
  now: number;
  deadline: number;
  tickMs: number;
  visible: boolean;
  targeted: boolean;
  alreadyHeld: boolean;
  constrained: boolean;
  safeTechnique: boolean;
}): number {
  const {features,mode,now,deadline,tickMs}=input;
  if (input.constrained || input.alreadyHeld || input.safeTechnique || !input.visible || !input.targeted
      || (mode!=='balanced' && mode!=='opportunistic') || !(tickMs>0) || !(deadline>now)) return 0;
  if (!holdsForOpening(features)) return 0;
  const duration = (Math.ceil(deadline/tickMs)*tickMs+tickMs)-now;
  // Never stall through an arbitrarily long attack or repeatedly defer one cue.
  return duration>0 && duration<=5*tickMs ? duration : 0;
}

/** Candidate order only; no extra range, cover threshold, HP, or mutual-switch permission. */
export function preferPartyCandidate<T>(
  eligible: readonly T[], featuresFor:(candidate:T)=>readonly FeatureId[]|undefined, action:'cover'|'switch',
): T[] {
  return [...eligible].sort((a,b)=>featurePreference(featuresFor(b),action)-featurePreference(featuresFor(a),action));
}

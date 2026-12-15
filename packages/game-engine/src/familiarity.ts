import type { WeaponType, AbilityPractice, FeatureHistory } from '@aincrad/shared';
import type { PsycheState } from './psyche.ts';
import type { PracticePoints } from './practice.ts';
import { BALANCE, type AttackPattern, type AttackProfile, type OpposingWeapon, type SwordSkillDef } from '@aincrad/game-data';

export interface FamiliarityStat {
  /** Fractional practice survives checkpoints. Only whole rating points affect rolls. */
  value: number;
  seen: number;
}

export type FamiliarityAxis = 'use' | 'face' | 'pattern';
export interface AttackFamiliarity {
  /** Gained only when an enemy actually takes HP. Stored separately from endurance and potions. */
  regeneration?: FamiliarityStat;
  sources?: Partial<Record<AttackPattern, { basic: number; technique: number; faced: number }>>;
  weapons: Partial<Record<OpposingWeapon, { use?: FamiliarityStat; face?: FamiliarityStat }>>;
  patterns: Partial<Record<AttackPattern, FamiliarityStat>>;
  /** Sparse, stable technique IDs. An unlock alone grants zero uses. */
  swordSkills?: Record<string, FamiliarityStat>;
  /** Lifetime field gains, including fractions toward each next point. */
  practice?: PracticePoints;
  /** Independent ability experience, persisted in the existing character JSON. */
  abilityPractice?: AbilityPractice;
  featureHistory?: FeatureHistory;
  /** Phase 12: persistent stress, kept here so it survives every settlement path without a migration. */
  psyche?: PsycheState;
}

const F = BALANCE.familiarity;
const base = BALANCE.creation.baseAttribute;
const fraction = (value: number) => (value - F.min) / (F.max - F.min);
const ratingOf = (stat?: FamiliarityStat) => Math.floor(stat?.value ?? F.min);

/** Apply the fractional rating so even early hits can improve the next recovery window. */
export function regenerationEffect(stat?: FamiliarityStat) {
  const value = Math.min(F.max, Math.max(F.min, stat?.value ?? F.min));
  const factor = 1 + F.maxRegenBonus * fraction(value);
  const { free, relieved } = BALANCE.hunting.regen;
  return { value, seen: stat?.seen ?? 0, factor, free: free * factor, relieved: relieved * factor };
}

export function learnRegeneration(previous: FamiliarityStat | undefined, damage: number, challenge: number, cap: number) {
  if (!(damage > 0)) return previous;
  const value = previous?.value ?? F.min;
  const limit = Math.min(F.max, cap);
  const room = limit > value ? (limit - value) / (limit - F.min) : 0;
  const gain = F.regenPerHit * challenge * room / (1 + F.diminishingReturns * fraction(value));
  return { value: value >= limit ? value : Math.min(limit, value + gain), seen: (previous?.seen ?? 0) + 1 };
}

export function swordSkillEffect(learned: AttackFamiliarity, skill: SwordSkillDef) {
  const stat = learned.swordSkills?.[skill.id];
  const rating = ratingOf(stat);
  return {
    rating, uses: stat?.seen ?? 0,
    startupMs: Math.round(skill.startupMs * (1 - fraction(rating) * F.maxStartupReduction)),
    postMotionDelayMs: Math.round(skill.postMotionDelayMs * (1 - fraction(rating) * F.maxRecoveryReduction)),
  };
}

/** The server uses this same breakdown for the character sheet and combat. */
export function familiarityEffect(axis: FamiliarityAxis, stat: FamiliarityStat | undefined, anticipation: number) {
  const rating = ratingOf(stat);
  const factor = Math.min(F.maxAnticipationFactor, 1 + (anticipation - base) * F.bonusPerAnticipationPoint);
  return {
    rating,
    hit: fraction(rating) * F.maxHitBonus[axis],
    evade: fraction(rating) * F.maxEvadeBonus[axis] * factor,
  };
}

/** Only the weapon on the relevant side and this particular action's pattern can contribute. */
export function attackBonus(
  learned: AttackFamiliarity, attack: AttackProfile, side: 'use' | 'face', anticipation: number,
): number {
  const field = side === 'use' ? 'hit' : 'evade';
  const weapon = attack.weapon ? learned.weapons[attack.weapon]?.[side] : undefined;
  return familiarityEffect(side, weapon, anticipation)[field]
    + familiarityEffect('pattern', learned.patterns[attack.pattern], anticipation)[field];
}

type Practice =
  | { side: 'use'; attack: { weapon: WeaponType; pattern: AttackPattern }; swordSkillId?: string }
  | { side: 'face'; attack: AttackProfile };

/** Count one executed action, not individual hits in a multi-hit skill. No RNG or kill required. */
export function learnAttack(
  learned: AttackFamiliarity, practice: Practice, observation: number, challenge: number | 'training',
  fieldLimit: number = F.max,
): AttackFamiliarity {
  const rate = Math.min(F.maxLearningRate, 1 + (observation - base) * F.gainPerObservationPoint);
  const cap = challenge === 'training' ? F.trainingCap : Math.min(F.max, fieldLimit);
  const gain = rate * (challenge === 'training' ? F.gainPerTrainingBout : F.gainPerAttack * challenge);
  function advance(previous?: FamiliarityStat): FamiliarityStat {
    const value = previous?.value ?? F.min;
    const headroom = challenge === 'training' ? 1 : Math.max(0, (cap - value) / (cap - F.min));
    const delta = gain * headroom / (1 + F.diminishingReturns * fraction(value));
    return {
      value: value >= cap ? value : Math.min(cap, value + delta),
      seen: (previous?.seen ?? 0) + 1,
    };
  }
  const { side, attack: { weapon, pattern } } = practice;
  const pair = weapon ? learned.weapons[weapon] : undefined;
  const source = { basic: 0, technique: 0, faced: 0, ...learned.sources?.[pattern] };
  source[practice.side === 'face' ? 'faced' : practice.swordSkillId ? 'technique' : 'basic']++;
  const next: AttackFamiliarity = {
    ...learned,
    sources: { ...learned.sources, [pattern]: source },
    patterns: { ...learned.patterns, [pattern]: advance(learned.patterns[pattern]) },
    weapons: weapon
      ? { ...learned.weapons, [weapon]: { ...pair, [side]: advance(pair?.[side]) } }
      : learned.weapons,
  };
  if (practice.side === 'use' && practice.swordSkillId) {
    const id = practice.swordSkillId;
    next.swordSkills = { ...learned.swordSkills, [id]: advance(learned.swordSkills?.[id]) };
  }
  return next;
}

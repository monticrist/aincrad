import type { WeaponType, AbilityPractice, FeatureHistory } from '@aincrad/shared';
import type { PsycheState } from './psyche.ts';
import { attackPracticeRate } from './opponent.ts';
import type { MonsterStats } from '@aincrad/game-data';
import type { PracticePoints } from './practice.ts';
import { BALANCE, PATTERN_NAMES, type MonsterDef, type AttackPattern, type AttackProfile, type OpposingWeapon, type SwordSkillDef } from '@aincrad/game-data';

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
  /** Legacy totals remain available for reports. Only the relevant side affects rolls. */
  directions?: Partial<Record<AttackPattern, { use?: FamiliarityStat; face?: FamiliarityStat }>>;
  families?: Partial<Record<MonsterFamily, FamiliarityStat>>;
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
  return { value, targeted: F.maxTargetedRegen * fraction(Math.floor(value)), seen: stat?.seen ?? 0, factor, free: free * factor, relieved: relieved * factor };
}

export function learnRegeneration(previous: FamiliarityStat | undefined, damage: number, challenge: number, cap: number, hpBefore = 1, legacy = false) {
  if (!(damage > 0)) return previous;
  const value = previous?.value ?? F.min;
  const limit = Math.min(F.max, cap);
  const room = limit > value ? (limit - value) / (limit - F.min) : 0;
  const missing = 1 - Math.max(0, Math.min(1, hpBefore));
  const gain = F.regenPerHit * challenge * (1 + 2 * missing ** 2) * (limit === F.max && !legacy ? Math.max(0.05, room) : room) / (1 + F.diminishingReturns * fraction(value));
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

/** What a hunter has learned to read: a body plan, not a silhouette. */
export type MonsterFamily = 'beast' | 'humanoid' | 'plant' | 'insect' | 'formless';
const FAMILY: Record<MonsterDef['sprite'], MonsterFamily> = {
  beast: 'beast', goat: 'beast', canine: 'beast', bird: 'beast', humanoid: 'humanoid', plant: 'plant',
  insect: 'insect', beetle: 'insect', worm: 'insect', slime: 'formless', elemental: 'formless', cattle: 'beast', bullLord: 'beast', bullLordHurt: 'beast', boarLord: 'beast', boarLordBare: 'beast', boarLordRooted: 'beast',
};
export function monsterFamily(sprite: MonsterDef['sprite']): MonsterFamily {
  return FAMILY[sprite];
}

export function familyEvade(stat?: FamiliarityStat) {
  return F.maxFamilyEvade * fraction(ratingOf(stat));
}

export function patternStat(learned: AttackFamiliarity, pattern: AttackPattern, side: 'use' | 'face') {
  const pair = learned.directions?.[pattern];
  return pair ? pair[side] : learned.patterns[pattern];
}

/** Only the weapon on the relevant side and this particular action's pattern can contribute. */
export function attackBonus(
  learned: AttackFamiliarity, attack: AttackProfile, side: 'use' | 'face', anticipation: number, sprite?: MonsterDef['sprite'],
): number {
  const field = side === 'use' ? 'hit' : 'evade';
  const weapon = attack.weapon ? learned.weapons[attack.weapon]?.[side] : undefined;
  const family = side === 'face' && sprite ? familyEvade(learned.families?.[monsterFamily(sprite)]) : 0;
  return family + familiarityEffect(side, weapon, anticipation)[field]
    + familiarityEffect('pattern', patternStat(learned, attack.pattern, side), anticipation)[field];
}

// Freeze numerical bonuses at launch so later training cannot alter a replay.
export function combatBonuses(learned: AttackFamiliarity, anticipation: number, opponents: MonsterDef[]) {
  const hit: Partial<Record<AttackPattern, number>> = {};
  const evade: Record<string, number> = {};
  for (const pattern of Object.keys(PATTERN_NAMES) as AttackPattern[]) {
    hit[pattern] = attackBonus(learned, { pattern, weapon: null }, 'use', anticipation);
  }
  for (const m of opponents) {
    evade[m.id] = attackBonus(learned, m.attack, 'face', anticipation, m.sprite);
    for (const a of [...m.abilities, ...(m.phases ?? []).flatMap(p => p.abilities ?? [])]) {
      if (a.attack) evade[m.id + ':' + a.id] = attackBonus(learned, a.attack, 'face', anticipation, m.sprite);
    }
  }
  return { hit, evade };
}

type Practice =
  | { side: 'use'; attack: { weapon: WeaponType | null; pattern: AttackPattern }; swordSkillId?: string }
  | { side: 'face'; attack: AttackProfile };

/** Count one executed action, not individual hits in a multi-hit skill. No RNG or kill required. */
export function learnAttack(
  learned: AttackFamiliarity, practice: Practice, observation: number, challenge: number | 'training',
  fieldLimit: number = F.max, sprite?: MonsterDef['sprite'], opponent?: MonsterStats,
): AttackFamiliarity {
  const rate = Math.min(F.maxLearningRate, 1 + (observation - base) * F.gainPerObservationPoint);
  const personalDifficulty = opponent && challenge !== 'training'
    ? attackPracticeRate(opponent, practice.attack.pattern, practice.side) : challenge;
  function advance(previous?: FamiliarityStat, technique = false): FamiliarityStat {
    const cap = challenge === 'training' ? F.trainingCap : technique ? Math.min(F.max, fieldLimit) : F.max;
    const difficulty = technique && opponent && typeof challenge === 'number'
      ? attackPracticeRate(opponent, practice.attack.pattern, practice.side) * challenge : personalDifficulty;
    const gain = rate * (difficulty === 'training' ? F.gainPerTrainingBout : F.gainPerAttack * difficulty);
    const value = previous?.value ?? F.min;
    const headroom = challenge === 'training' ? 1 : Math.max(0, (cap - value) / (cap - F.min));
    const delta = gain * (cap === F.max ? Math.max(0.05, headroom) : headroom) / (1 + F.diminishingReturns * fraction(value));
    return {
      value: value >= cap ? value : Math.min(cap, value + delta),
      seen: (previous?.seen ?? 0) + 1,
    };
  }
  const { side, attack: { weapon, pattern } } = practice;
  const pair = weapon ? learned.weapons[weapon] : undefined;
  const source = { basic: 0, technique: 0, faced: 0, ...learned.sources?.[pattern] };
  source[practice.side === 'face' ? 'faced' : practice.swordSkillId ? 'technique' : 'basic']++;
  const legacy = learned.patterns[pattern];
  const prior = learned.directions?.[pattern] ?? (legacy ? { use: legacy, face: legacy } : {});
  const next: AttackFamiliarity = {
    ...learned,
    directions: { ...learned.directions, [pattern]: { ...prior, [side]: advance(prior[side]) } },
    sources: { ...learned.sources, [pattern]: source },
    patterns: { ...learned.patterns, [pattern]: advance(learned.patterns[pattern]) },
    weapons: weapon
      ? { ...learned.weapons, [weapon]: { ...pair, [side]: advance(pair?.[side]) } }
      : learned.weapons,
  };
  if (side === 'face' && sprite) {
    const family = monsterFamily(sprite);
    next.families = { ...learned.families, [family]: advance(learned.families?.[family]) };
  }
  if (practice.side === 'use' && practice.swordSkillId) {
    const id = practice.swordSkillId;
    next.swordSkills = { ...learned.swordSkills, [id]: advance(learned.swordSkills?.[id], true) };
  }
  return next;
}

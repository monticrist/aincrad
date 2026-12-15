import { BALANCE, type AttackPattern, type MonsterDef } from '@aincrad/game-data';
import type { ActiveAbilityId, AttributeKey, Attributes, DefenseStyle } from '@aincrad/shared';
import { advanceAbility } from './abilityPractice.ts';
import type { AttackFamiliarity } from './familiarity.ts';

const P = BALANCE.practice;

export function fieldLimits(floor: number) {
  const step = Math.sqrt(Math.max(0, floor - 1));
  return {
    xpSlowdown: floor,
    attributes: P.attributeLimit + P.attributePerFloor * step,
    proficiency: Math.min(BALANCE.proficiency.max, P.proficiencyLimit + P.proficiencyPerFloor * step),
    familiarity: Math.min(BALANCE.familiarity.max, P.familiarityLimit + P.familiarityPerFloor * step),
  };
}

/** Keep level packages from bypassing practice limits by staying on the first floor indefinitely. */
export function fieldGrowthScale(floor: number, level: number) {
  const gap = Math.max(0, level - floor);
  const exponent = Math.log(9) / Math.log(P.tenthGap / P.halfGap);
  return 1 / (1 + (gap / P.halfGap) ** exponent);
}

export function fieldXpScale(floor: number, level: number) {
  return level >= BALANCE.xp.maxLevel ? 0 : fieldGrowthScale(floor, level);
}

/** Same learning opportunity for a novice at any level. */
export function challengeFor(mon: MonsterDef) {
  return Math.max(0.2, Math.min(1.5, mon.atk / 12 + mon.hp / 500));
}

export type PracticePoints = Partial<Record<AttributeKey, number>>;

const reads: Record<AttackPattern, AttributeKey> = {
  thrust: 'reaction', charge: 'anticipation', slash: 'judgment', strike: 'composure',
  sweep: 'spatialAwareness', spray: 'spatialAwareness', bite: 'agility', slam: 'anticipation',
};

/** Bounded evidence per enemy. The clock and the number of hits within a technique earn nothing. */
export class FieldPractice {
  private weights: PracticePoints = {};
  private abilityWeights: Partial<Record<ActiveAbilityId, number>> = {};
  private lastSkill?: string;
  constructor(readonly monster: MonsterDef, readonly style: DefenseStyle = 'balanced') {}

  add(key: AttributeKey, weight = 1) {
    this.weights[key] = Math.min(2, (this.weights[key] ?? 0) + weight);
  }

  addAbility(key: ActiveAbilityId, weight = 1) {
    if (Number.isFinite(weight) && weight > 0) this.abilityWeights[key] = Math.min(2, (this.abilityWeights[key] ?? 0) + weight);
  }

  hit(skill?: string | null) {
    this.add('accuracy', this.style === 'balanced' ? 0.38 : 0.22); // dynamic vision
    this.add('parrying', 0.18); // contact-distance sense
    this.add('strength', this.style === 'aggressive' ? 0.5 : 0.12);
    if (skill) {
      this.add('skillExecution', 0.8);
      if (this.lastSkill && skill !== this.lastSkill) this.add('combination');
      this.lastSkill = skill;
    }
  }

  defend(pattern: AttackPattern | undefined, result: 'evade' | 'dodge' | 'guard' | 'parry' | 'hit' | 'counter', damage: number) {
    if (pattern) this.add(reads[pattern], 0.6);
    if (result === 'guard') {
      this.add('guarding', this.style === 'guard' ? 1.8 : 1); // balance, not armor
      this.add('evasion', 0.2); // body control
    }
    if (result === 'parry') {
      this.add('reaction', 1);
      this.add('accuracy', 0.5);
      this.add('parrying', 1.4); // distance sense
    }
    if (result === 'evade' || result === 'dodge') {
      this.add('evasion', this.style === 'evade' ? 1.6 : 1);
      this.add('agility', 0.4);
      this.add('reaction', 0.25);
    }
    if (damage > 0) this.add('endurance', Math.min(0.5, damage / 50));
    if (result === 'counter') this.add('composure', 0.5);
  }

  /** Mutate the simulation's private copy only. Fractions persist across settlement boundaries.
   * The limit applies to field gains, never to starting attributes or allocated points. */
  apply(attributes: Attributes, learned: AttackFamiliarity, floor: number, level = floor) {
    const challenge = challengeFor(this.monster);
    const limit = fieldLimits(floor).attributes * Math.min(1, challenge);
    for (const key of Object.keys(this.weights) as AttributeKey[]) {
      const before = learned.practice?.[key] ?? 0;
      if (before >= limit) continue;
      const volume = this.weights[key]! * P.pointsPerEncounter * challenge * fieldGrowthScale(floor, level);
      const next = before + (limit - before) * -Math.expm1(-volume / limit);
      (learned.practice ??= {})[key] = next;
      attributes[key] += Math.floor(next) - Math.floor(before);
    }
    for (const key of Object.keys(this.abilityWeights) as ActiveAbilityId[]) {
      const next = advanceAbility(learned.abilityPractice?.[key], this.abilityWeights[key]!, challenge,
        fieldLimits(floor).attributes * 3, fieldGrowthScale(floor, level));
      if (next) (learned.abilityPractice ??= {})[key] = next;
    }
  }
}

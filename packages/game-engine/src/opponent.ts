import { BALANCE, type AttackPattern, type MonsterStats } from '@aincrad/game-data';
import type { ActiveAbilityId, AttributeKey } from '@aincrad/shared';

type Trait = keyof MonsterStats;

// Evidence comes from the action. Opponent ratings only change the amount.
const stimuli = {
  strength: 'poise', agility: 'footwork', endurance: 'pressure', reaction: 'quickness',
  accuracy: 'footwork', parrying: 'precision', guarding: 'pressure', evasion: 'precision',
  skillExecution: 'poise', combination: 'quickness', judgment: 'deception', anticipation: 'deception',
  composure: 'pressure', cooperation: 'pressure', adaptability: 'poise', positioning: 'footwork',
  observation: 'deception', detection: 'deception', concealment: 'precision', spatialAwareness: 'footwork',
  tracking: 'footwork', intuition: 'deception', disengagement: 'footwork', analysis: 'deception',
  riskAssessment: 'pressure', openingRecognition: 'poise', attackRestraint: 'deception',
  emergencyResponse: 'quickness', resourceManagement: 'pressure', navigation: 'footwork',
  memory: 'deception', leadership: 'pressure', tacticalPlanning: 'deception',
} as const satisfies Record<AttributeKey | ActiveAbilityId, Trait>;

/** Resolve an authored species template once per encounter. Never mutate the catalogue. */
export function statsAtFloor(base: MonsterStats, floor: number): MonsterStats {
  const offset = (Math.min(BALANCE.xp.finalFloor, Math.max(1, Math.floor(floor))) - 1)
    * BALANCE.practice.monsterStatPerFloor;
  return {
    quickness: base.quickness + offset, footwork: base.footwork + offset,
    precision: base.precision + offset, deception: base.deception + offset,
    poise: base.poise + offset, pressure: base.pressure + offset,
  };
}

export function statRate(value: number) {
  return 0.4 + 0.1 * Math.max(1, Math.min(20, value))
    + BALANCE.practice.advancedStatRate * Math.max(0, value - 20);
}

export function proficiencyStat(stats: MonsterStats, kind: 'weaponSkill' | 'searching' | 'hiding' | 'martialArts' = 'weaponSkill') {
  if (kind === 'searching') return stats.deception;
  if (kind === 'hiding') return stats.precision;
  return (stats.footwork + stats.poise) / 2;
}

export function practiceRate(stats: MonsterStats, key: keyof typeof stimuli) {
  return statRate(stats[stimuli[key]]);
}

const incoming = {
  thrust: ['quickness', 'precision'], slash: ['precision', 'deception'],
  strike: ['pressure', 'quickness'], sweep: ['footwork', 'precision'],
  charge: ['footwork', 'pressure'], spray: ['deception', 'precision'],
  bite: ['quickness', 'footwork'], slam: ['pressure', 'deception'],
} as const satisfies Record<AttackPattern, readonly [Trait, Trait]>;

export function attackPracticeRate(stats: MonsterStats, pattern: AttackPattern, side: 'face' | 'use') {
  // Landing one's own attacks trains against movement and stability.
  if (side === 'use') return statRate(proficiencyStat(stats));
  const [a, b] = incoming[pattern];
  return statRate((stats[a] + stats[b]) / 2);
}

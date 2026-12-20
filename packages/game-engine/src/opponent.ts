import type { AttackPattern, MonsterStats } from '@aincrad/game-data';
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

function rate(value: number) {
  return 0.4 + 0.1 * Math.max(1, Math.min(20, value));
}

export function practiceRate(stats: MonsterStats, key: keyof typeof stimuli) {
  return rate(stats[stimuli[key]]);
}

const incoming = {
  thrust: ['quickness', 'precision'], slash: ['precision', 'deception'],
  strike: ['pressure', 'quickness'], sweep: ['footwork', 'precision'],
  charge: ['footwork', 'pressure'], spray: ['deception', 'precision'],
  bite: ['quickness', 'footwork'], slam: ['pressure', 'deception'],
} as const satisfies Record<AttackPattern, readonly [Trait, Trait]>;

export function attackPracticeRate(stats: MonsterStats, pattern: AttackPattern, side: 'face' | 'use') {
  // Landing one's own attacks trains against movement and stability.
  if (side === 'use') return rate((stats.footwork + stats.poise) / 2);
  const [a, b] = incoming[pattern];
  return rate((stats[a] + stats[b]) / 2);
}

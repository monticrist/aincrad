import type { AttributeKey, GrowthArchetype, WeaponType } from '@aincrad/shared';

/** Attribute pools for growth packages. Each pool has ≥3 attributes (primary + 2 secondaries). */
export const ARCHETYPE_POOLS: Record<GrowthArchetype, readonly AttributeKey[]> = {
  offensive: ['strength', 'accuracy', 'skillExecution', 'combination', 'agility'],
  defensive: ['endurance', 'guarding', 'parrying', 'composure', 'spatialAwareness'],
  cooperative: ['cooperation', 'spatialAwareness', 'reaction', 'adaptability', 'combination'],
  technical: ['skillExecution', 'accuracy', 'parrying', 'combination', 'evasion'],
  mobility: ['agility', 'evasion', 'reaction', 'spatialAwareness', 'guarding'],
  mental: ['judgment', 'anticipation', 'composure', 'adaptability', 'cooperation'],
  exploration: ['observation', 'detection', 'concealment', 'spatialAwareness', 'judgment'],
};

/** Starting attribute bias by weapon (sum of bonuses is equal across weapons: +6). */
export const WEAPON_BIAS: Record<WeaponType, Partial<Record<AttributeKey, number>>> = {
  oneHandedSword: { strength: 2, skillExecution: 2, guarding: 1, parrying: 1 },
  rapier: { accuracy: 2, agility: 2, evasion: 1, skillExecution: 1 },
  dagger: { agility: 2, combination: 2, concealment: 1, evasion: 1 },
  mace: { strength: 3, guarding: 2, endurance: 1 },
  spear: { spatialAwareness: 3, strength: 2, reaction: 1 },
  greatsword: { strength: 3, guarding: 1, endurance: 2 },
  scythe: { spatialAwareness: 3, combination: 2, agility: 1 },
  battleAxe: { strength: 3, accuracy: 2, endurance: 1 },
  curvedSword: { agility: 2, evasion: 2, cooperation: 2 },
  katana: { reaction: 2, parrying: 2, skillExecution: 2 },
};

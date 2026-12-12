export const WEAPON_TYPES = ['oneHandedSword', 'rapier', 'dagger', 'mace', 'spear'] as const;
export type WeaponType = (typeof WEAPON_TYPES)[number];

export const RISK_LEVELS = ['safeZone', 'low', 'uncertain', 'high', 'immediate'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const ACTIVITY_TYPES = ['training'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const CHARACTER_STATUSES = ['alive', 'dead'] as const;
export type CharacterStatus = (typeof CHARACTER_STATUSES)[number];

export const FLOOR_STATES = ['locked', 'open_unexplored', 'frontier', 'boss_discovered', 'boss_defeated'] as const;
export type FloorState = (typeof FLOOR_STATES)[number];

export const KNOWLEDGE_CONFIDENCE = ['observed', 'inferred', 'verified'] as const;
export type KnowledgeConfidence = (typeof KNOWLEDGE_CONFIDENCE)[number];

export const GROWTH_ARCHETYPES = [
  'offensive', 'defensive', 'cooperative', 'technical', 'mobility', 'mental', 'exploration',
] as const;
export type GrowthArchetype = (typeof GROWTH_ARCHETYPES)[number];

export const WEAPON_TYPES = ['oneHandedSword', 'rapier', 'dagger', 'mace', 'spear', 'greatsword', 'scythe', 'battleAxe', 'curvedSword', 'katana'] as const;
export type WeaponType = (typeof WEAPON_TYPES)[number];

export const RISK_LEVELS = ['safeZone', 'low', 'uncertain', 'high', 'immediate'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const ACTIVITY_TYPES = ['training', 'hunting'] as const;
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
/** Ways of fighting, one of which is chosen every few levels (A67). */
export const WAY_IDS = ['again', 'heavy', 'finish', 'lead', 'riposte', 'slip', 'reread', 'stand', 'opening', 'sweep', 'rush', 'link'] as const;
export type WayId = (typeof WAY_IDS)[number];
/** What can have its moment in a fight: a way of fighting, or the fists of somebody who has learnt to use them (A69). */
export type MomentId = WayId | 'martialArts';
/** Those that strike a blow of their own beside the usual order of attacks; it belongs to no attack that is under way. */
export const WAY_ECHOES: readonly MomentId[] = ['again', 'riposte', 'link', 'martialArts'];

/** Sword Skill usage, from never to whenever possible (hunting policy). */
export const SWORD_SKILL_USAGES = ['none', 'finisher', 'opportunistic', 'balanced', 'aggressive'] as const;
export const LOW_HP_SWORD_SKILL_USAGES = ['same', 'opportunistic', 'none'] as const;
export const SWORD_SKILL_WEIGHTS = ['never', 'sometimes', 'often'] as const;
export const DEFENSE_STYLES = ['evade', 'balanced', 'guard', 'aggressive'] as const;
/** Party hunting: whether this hunter calls a Switch after its Sword Skill connects, and steps in for others (A30). */
export const SWITCH_MODES = ['off', 'receive', 'mutual'] as const;
/** a technique chain step: a Sword Skill id, or a basic attack */
export const CHAIN_BASIC = 'basic';
/** a hold step in the timeline: no attack, ready stance (better evasion) to line up with the enemy's cycle */
export const CHAIN_WAIT = 'wait';
export const CHAIN_MAX = 6;
/** How strictly a character follows its timetable (Phase 11). Omitted: 'timetable' with a chain, else 'autonomous'. */
export const DOCTRINE_MODES = ['timetable', 'hybrid', 'autonomous'] as const;
/**
 * Conditions under which a hybrid doctrine may leave the timetable for one action. Emergency recovery, retreat and the
 * existing Switch / cover rules apply under every doctrine and are not listed here.
 */
export const HYBRID_DEVIATIONS = ['interrupt', 'exploit', 'delayDanger'] as const;
/** party opening slots (A32): when each hunter makes its first move and its turn in the Switch rotation */
export const POSITION_IDS = ['vanguard', 'pivot', 'flank', 'rear', 'anchor'] as const;
export type PositionId = (typeof POSITION_IDS)[number];
export const ENGAGE_RULES = ['all', 'avoidStrong', 'weakOnly', 'scout'] as const;
export const REST_RULES = ['none', 'mid', 'full'] as const;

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
/**
 * How a move comes at whoever fights the creature in the field, where that asks for an answer of its own (A86). A move has one
 * manner at most, and none asks for quick fingers: what changes is what one should have prepared. Whoever knows the move and
 * fights in the one way that answers it, on guard against what is to be met (`isToMeet`) and light on its feet against a grip,
 * can rely on that; against `late`, `aloft` and `bristle` it is the knowing itself that helps. The creatures of the first floor ask
 * how a blow is met, those of the second when a Sword Skill is used (A89): `lurk`, `grow` and `flight` are answered by how often, and
 * when, one reaches for them. Numbers: `BALANCE.hunting.manner`.
 * - `flurry`: light blows in a row, each to be got out of the way of by itself; a guard that is up stays up. Stopping one of them
 *   stops the rest.
 * - `grip`: the first blow takes hold. Whoever gets out of its way is free of the others; whoever does not cannot, until it is
 *   shaken off.
 * - `wide`: sweeps the very place one would step aside to. It is to be met, not avoided.
 * - `late`: comes later than it looks. Whoever does not know that yet moves too early.
 * - `aloft`: out of reach until it comes down, and wide open once it has.
 * - `bristle`: covered while it gets ready, when the others are open, and wide open once it is over.
 * - `thrown`: caught on a weapon it flies back at whoever threw it.
 * - `past`: runs on past whoever gets out of its way, and has its side to them until it has turned round. Met on a guard it just stops.
 * - `lurk`: lies in wait for whoever it is after to be bound by a Sword Skill, and springs at once when they are. Otherwise it comes
 *   late, and plain to see.
 * - `grow`: harder each time it is done in a fight. Broken off, it has to begin again.
 * - `flight`: badly hurt, it makes off, and nothing is left of it. Breaking it off holds it.
 * - `feign`: what should have killed it has not. It lies as if dead, and is gone once whoever believes that has lowered the weapon.
 */
export const MOVE_MANNERS = ['flurry', 'grip', 'wide', 'late', 'aloft', 'bristle', 'thrown', 'past', 'lurk', 'grow', 'flight', 'feign'] as const;
export type MoveManner = (typeof MOVE_MANNERS)[number];
/** Those that are better met on a guard than got out of the way of. */
export const isToMeet = (m: MoveManner | undefined): boolean => m === 'flurry' || m === 'wide' || m === 'thrown';
/**
 * How a foe's attack looks on the stage: its kind, or the manner it comes in where that has a motion of its own (A86). None is called
 * as an ability is: whoever reads the record of a fight finds nothing there that they have not made out.
 */
export type FoeMotion = 'thrust' | 'slash' | 'strike' | 'sweep' | 'rush' | 'spray' | 'bite' | 'slam' | 'call' | 'drum' | 'wrap' | 'whirl' | 'hold' | 'plunge' | 'quills' | 'throw' | 'snap'
  | 'runby' | 'pounce' | 'roll' | 'bound' | 'topple' | 'drop' | 'kick' | 'cling' | 'burst' | 'bide';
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

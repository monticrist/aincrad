/**
 * Client-safe subset of game data. The web app may import ONLY this entry point.
 * Monsters, hunting areas, drop tables and item catalogues stay server-side and reach the client
 * through API views filtered by the account's knowledge (see apps/server/src/services/hunting.ts).
 */
export * from './skills.ts';
export * from './skillSpace.ts';
export * from './styles.ts';
export * from './ways.ts';
export * from './archetypes.ts';
export { BALANCE, fieldPackRange } from './balance.ts';
export { gearLevel } from './gear.ts';
export * from './tactics.ts';
export { PATTERN_NAMES, BASIC_PATTERNS, basicMixLabel, playerAttack, swordSkillPattern, affinityBand, type AttackPattern } from './attacks.ts';
export * from './life.ts';
export * from './enhance.ts';

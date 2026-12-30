/**
 * Client-safe engine exports: pure presentation helpers with no dependency on hidden game data.
 * The web app may import ONLY this entry point from the engine.
 */
export * from './attributes.ts';
export { attributeBand } from './band.ts';
export * from './timing.ts';
export { responseLatency } from './telegraphResponse.ts';
export { handlingMultiplier, selfCareMultiplier } from './statusRules.ts';
export * from './restRules.ts';
export * from './attitude.ts';
export { isWayLevel, nextWayLevel, wayLevelOf } from './ways.ts';
export { closestMoment, type ClosestMoment, type RecordedBout } from './closest.ts';
/** combat-1.7 attack trajectories: the shared path definition the telegraph renderer draws (pure maths, nothing hidden) */
export * from './trajectory.ts';
export { repairLine } from './weapon.ts';

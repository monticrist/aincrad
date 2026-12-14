/**
 * Client-safe engine exports: pure presentation helpers with no dependency on hidden game data.
 * The web app may import ONLY this entry point from the engine.
 */
export * from './attributes.ts';
export { attributeBand } from './band.ts';
export * from './timing.ts';

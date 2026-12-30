import { BALANCE } from '@aincrad/game-data/public';

/**
 * Martial arts (A69): fists and feet for whoever has learnt to use them, in hunts and raids alike. Without the skill in a slot
 * nothing of it happens: a weapon that breaks leaves bare hands that are good for nothing (A58), and no blow follows a technique.
 */
const { martial: M, bareHands } = BALANCE.weapon;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const between = ([from, to]: readonly number[], proficiency: number) => from! + (to! - from!) * clamp(proficiency / BALANCE.proficiency.max, 0, 1);

/** What bare hands can do; `proficiency` undefined: somebody who never learnt it. */
export const handsOf = (proficiency: number | undefined) => (proficiency === undefined ? { atk: bareHands.atk, intervalMs: bareHands.intervalMs, strengthScale: bareHands.strengthScale }
  : { atk: between(M.atk, proficiency), intervalMs: M.intervalMs, strengthScale: M.strengthScale });
/** The blow that follows one's own Sword Skill, against an ordinary one with the weapon in hand. */
export const followingBlow = (proficiency: number): number => between(M.power, proficiency);
export const FIST_EVERY_MS = M.everyMs;

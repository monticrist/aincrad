import { BALANCE } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';

/**
 * Meeting a blow with a weapon: shared by the boss signature parry (bossCombat.ts), the cooperative defensive clash
 * (guardClash.ts) and the hunting adapter. No engine state; real attributes and weapon characteristics only.
 */
const B = BALANCE.combat.boss;
const BASE = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How well a weapon type can meet a heavy blow. */
export function weaponParry(u: { weaponType?: string }): number {
  return B.parry.weapon[u.weaponType ?? ''] ?? 0;
}

/** Strength, balance (guarding) and distance sense (parrying) behind meeting a heavy blow. */
export function heavyParryRating(a: Attributes | undefined): number {
  if (!a) return 1;
  const w = B.parry.rating;
  const over = w.strength * (a.strength - BASE) + w.balance * (a.guarding - BASE) + w.distance * (a.parrying - BASE);
  return clamp(1 + B.parry.perPoint * over, B.parry.ratingMin, B.parry.ratingMax);
}

/** Half-width of the release window (ms): timing sense (combination) and reflex (reaction). */
export function parryWindowMs(a: Attributes | undefined): number {
  if (!a) return B.parry.windowMs;
  return clamp(B.parry.windowMs + B.parry.windowPerTiming * (a.combination - BASE) + B.parry.windowPerReflex * (a.reaction - BASE),
    B.parry.windowMin, B.parry.windowMax);
}


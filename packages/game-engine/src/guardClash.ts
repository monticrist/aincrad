import { BALANCE } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';
import { heavyParryRating, weaponParry } from './bossCombat.ts';
import { poiseProfile, skillImpactOf } from './impact.ts';

/**
 * R1.6b Phase C: cooperative defensive clash (rules combat-1.4). Several members meet one ordinary blow with
 * Sword Skills converging on its contact. Distinct from the boss signature parry (a stance against an authored
 * pattern that opens the counter window): a guard clash mitigates a blow; it never opens a major stagger.
 * The spatial engine resolves it in `Sim.guardClashes`; the hunting bout timeline uses these primitives too.
 */
export const GUARD_RULES_VERSION = 'combat-1.4';

const G = BALANCE.combat.guardClash;
const BASE = BALANCE.creation.baseAttribute;

/** What one member's technique adds to meeting a blow: weapon, body (strength, balance, distance sense), technique impact, timing. */
export function guardContribution(u: { weaponType?: string; attributes?: Attributes }, skill: { id: string; power: number; hits?: number; effect?: { kind: string } }, quality: number): number {
  return weaponParry(u as never) * heavyParryRating(u.attributes) * skillImpactOf(skill) * quality;
}

/** How much meeting a blow takes: its power and the class of the body behind it. */
export function guardWeight(e: { monsterId?: string | null; boss?: unknown }, power: number): number {
  const cls = poiseProfile(e.monsterId ?? null, Boolean(e.boss)).cls;
  return (G.weight[cls] ?? G.weight.ordinary!) * power;
}

/** How far off a member reads a visible wind-up's contact (ms, ±): timing sense (combination) and observation. */
export function guardReadErrMs(a: Attributes | undefined): number {
  if (!a) return G.readErrMs;
  return Math.max(G.readErrMin, G.readErrMs + G.readErrPerPoint * ((a.combination - BASE) + (a.observation - BASE)) / 2);
}

import { GROWTH_ARCHETYPES, WAY_IDS, type WayId, type Attributes, type AttributeKey, type GrowthPackage } from '@aincrad/shared';
import { ARCHETYPE_POOLS, BALANCE } from '@aincrad/game-data';
import type { Rng } from './rng.ts';

function packageValue(deltas: Partial<Record<AttributeKey, number>>): number {
  return Object.values(deltas).reduce((s: number, v) => s + (v ?? 0) * BALANCE.growth.attributeWeight, 0);
}

/**
 * Three growth packages from three distinct archetypes. Each has two +1 attributes,
 * so all three have identical growth value but push the build in different directions.
 */
export function generateGrowthOptions(rng: Rng): GrowthPackage[] {
  const archetypes = rng.sample(GROWTH_ARCHETYPES, 3);
  return archetypes.map((archetype) => {
    const pool = ARCHETYPE_POOLS[archetype];
    const [primary, ...secondaries] = rng.sample(pool, 1 + BALANCE.growth.secondaryCount);
    const deltas: Partial<Record<AttributeKey, number>> = { [primary as AttributeKey]: BALANCE.growth.primaryPoints };
    for (const s of secondaries) deltas[s] = (deltas[s] ?? 0) + BALANCE.growth.secondaryPoints;
    return { archetype, deltas, value: packageValue(deltas) };
  });
}

/** The order in which the ways of fighting come to somebody at one choice (A67); `wayOffer` picks from it. */
export const wayOrder = (rng: Rng): WayId[] => rng.sample(WAY_IDS, WAY_IDS.length);

export function applyGrowth(attrs: Attributes, pkg: GrowthPackage): Attributes {
  const next = { ...attrs };
  for (const [k, v] of Object.entries(pkg.deltas)) next[k === 'positioning' ? 'spatialAwareness' : k as AttributeKey] += v ?? 0;
  return next;
}

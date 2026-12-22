import { BALANCE } from './balance.ts';

/* ------------------------------------------------------------ levels of a floor */

function campaignFloor(floor: number) {
  return Math.min(BALANCE.xp.finalFloor, Math.max(1, Math.floor(floor)));
}

/** Fractional late-game thresholds keep improving XP even between cap changes. */
export function fieldReference(floor: number) {
  const f = campaignFloor(floor);
  const { lateFloor, lateReference, finalFloor, finalReference } = BALANCE.xp;
  if (f <= lateFloor) return 1 + Math.round((f - 1) * (lateReference - 1) / (lateFloor - 1));
  return lateReference + (f - lateFloor) * (finalReference - lateReference) / (finalFloor - lateFloor);
}

/** Bound rewards at their source, even when the character is visiting an earlier floor. */
export function fieldLevelCap(floor: number) {
  const f = campaignFloor(floor);
  const { firstFloorCap, midFloor, midCap, lateFloor, lateCap, finalFloor, maxLevel } = BALANCE.xp;
  if (f <= midFloor) return firstFloorCap + Math.round((f - 1) * (midCap - firstFloorCap) / (midFloor - 1));
  if (f <= lateFloor) return midCap + Math.round((f - midFloor) * (lateCap - midCap) / (lateFloor - midFloor));
  return lateCap + Math.floor((f - lateFloor) * (maxLevel - lateCap) / (finalFloor - lateFloor));
}

/* ------------------------------------------------------------ equipment by floor (A42) */

const G = BALANCE.gear;
/** Floors above the first, and for what a workshop makes, its lead over the shop of the same floor. */
const steps = (floor: number, crafted: boolean) => floor - 1 + (crafted ? G.craftedLead : 0);

/** Attack of a floor's weapons, as a multiple of the first floor's iron ones. */
export const weaponTier = (floor: number, crafted = false) => 1 + G.weaponPerFloor * steps(floor, crafted);
/** Defence of a floor's armour. */
export const armorTier = (floor: number, crafted = false) => Math.round(G.firstArmor + G.armorPerFloor * steps(floor, crafted));
/** The level it takes to put a floor's equipment on: always within reach on that floor. */
export const gearLevel = (kind: 'weapon' | 'armor', floor: number) =>
  floor <= 1 ? G.firstLevel[kind] : Math.round(fieldReference(floor)) + G.levelAboveReference;

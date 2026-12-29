import { BALANCE } from '@aincrad/game-data/public';

const W = BALANCE.weapon;

/** A58: the durability at or under which a hunter goes home for a repair; 0 = it hunts on until the weapon breaks. */
export const repairLine = (p: { repairAt?: number }): number => p.repairAt ?? W.repairAt;

/** One contact per attack, including multi-hit skills. The last point still protects this swing. */
export function weaponImpact(holder: { weaponDurability?: number; bare?: boolean }, clash: boolean): number {
  if (holder.bare) return clash ? W.clashDamage : 1;
  const before = holder.weaponDurability ?? W.maxDurability;
  if (clash) holder.weaponDurability = Math.max(0, before - W.clashWear);
  return (before > 0 ? 1 : W.wornDamage) * (clash ? W.clashDamage : 1);
}

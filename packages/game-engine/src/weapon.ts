import { BALANCE } from '@aincrad/game-data';

const W = BALANCE.weapon;

/** One contact per attack, including multi-hit skills. The last point still protects this swing. */
export function weaponImpact(holder: { weaponDurability?: number }, clash: boolean): number {
  const before = holder.weaponDurability ?? W.maxDurability;
  if (clash) holder.weaponDurability = Math.max(0, before - W.clashWear);
  return (before > 0 ? 1 : W.wornDamage) * (clash ? W.clashDamage : 1);
}

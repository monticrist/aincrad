import { BALANCE, fieldLevelCap, fieldReference } from '@aincrad/game-data';

export { fieldLevelCap, fieldReference };

export function xpForNext(level: number): number {
  return Math.round(BALANCE.xp.base * Math.pow(level, BALANCE.xp.exponent));
}

export interface XpResult {
  level: number;
  xp: number;
  /** each level reached, ascending (e.g. [2, 3]) */
  levelsGained: number[];
}

/** Adds XP, carrying excess across multiple levels. Attributes are NOT changed here (growth is a player choice). */
export function applyXp(level: number, xp: number, gained: number): XpResult {
  if (gained < 0) throw new Error('negative xp');
  let lv = level;
  let cur = xp + gained;
  const levelsGained: number[] = [];
  while (lv < BALANCE.xp.maxLevel && cur >= xpForNext(lv)) {
    cur -= xpForNext(lv);
    lv += 1;
    levelsGained.push(lv);
  }
  return { level: Math.min(lv, BALANCE.xp.maxLevel), xp: lv >= BALANCE.xp.maxLevel ? 0 : cur, levelsGained };
}

/** Scale authored kill XP with the cost of a level. Bound carries of low-level guests.
 * Quests are fixed one-off rewards, never multiplied. */
export function killXpMultiplier(floor: number, level: number, enemyLevel: number) {
  const bar = BALANCE.xp.rewardBar;
  const target = Math.min(fieldReference(floor), level, Math.max(1, enemyLevel));
  return 1 + (xpForNext(target) - xpForNext(1)) / xpForNext(bar);
}

export function applyFloorXp(floor: number, level: number, xp: number, gained: number) {
  if (!Number.isSafeInteger(gained) || gained < 0) throw new RangeError('Invalid XP reward');
  if (level >= BALANCE.xp.maxLevel) return { ...applyXp(level, xp, 0), credited: 0 };
  const cap = fieldLevelCap(floor);
  if (level >= cap) return { level, xp, levelsGained: [] as number[], credited: 0 };
  let remaining = -xp;
  for (let lv = level; lv < cap && remaining < gained; lv++) remaining += xpForNext(lv);
  const credited = Math.min(gained, Math.max(0, remaining));
  return { ...applyXp(level, xp, credited), credited };
}

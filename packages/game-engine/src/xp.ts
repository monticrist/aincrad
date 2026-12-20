import { BALANCE } from '@aincrad/game-data';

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

/** Baseline for diminishing returns, independent of the safety ceiling. */
export function fieldReference(floor: number) {
  const { finalFloor, finalReference } = BALANCE.xp;
  const step = Math.min(finalFloor, Math.max(1, Math.floor(floor))) - 1;
  return 1 + Math.round(step * (finalReference - 1) / (finalFloor - 1));
}

/** Scale authored kill XP with the cost of a level. Bound carries of low-level guests.
 * Quests are fixed one-off rewards, never multiplied. */
export function killXpMultiplier(floor: number, level: number, enemyLevel: number) {
  const bar = BALANCE.xp.rewardBar;
  const target = Math.min(fieldReference(floor), level, Math.max(1, enemyLevel));
  return 1 + (xpForNext(target) - xpForNext(1)) / xpForNext(bar);
}

/** Bound rewards at their source, even when the character is visiting an earlier floor. */
export function fieldLevelCap(floor: number) {
  const { maxLevel, firstFloorCap, finalFloor } = BALANCE.xp;
  const step = Math.min(finalFloor, Math.max(1, Math.floor(floor))) - 1;
  return firstFloorCap + Math.round(step * (maxLevel - firstFloorCap) / (finalFloor - 1));
}

export function applyFloorXp(floor: number, level: number, xp: number, gained: number) {
  if (!Number.isSafeInteger(gained) || gained < 0) throw new RangeError('Invalid XP reward');
  const cap = fieldLevelCap(floor);
  if (level >= cap) return { level, xp, levelsGained: [] as number[], credited: 0 };
  let remaining = -xp;
  for (let lv = level; lv < cap && remaining < gained; lv++) remaining += xpForNext(lv);
  const credited = Math.min(gained, Math.max(0, remaining));
  return { ...applyXp(level, xp, credited), credited };
}

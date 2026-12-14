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

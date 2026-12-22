import { BALANCE } from '@aincrad/game-data';
import type { Unit } from './combat.ts';

/**
 * Going for the Last Attack (A38, combat-1.9, opt-in per fighter: `seeksLast`). A player's own choice for its own
 * character, never a companion's: once the boss is visibly almost beaten it stays in past its own safety line, and
 * keeps its technique for the blow that ends it. It gains no damage, speed or luck. What it gives up is safety and the
 * techniques it holds back; what decides the race is what the character can do: how much it survives, how hard its
 * best technique lands, how often one is ready.
 */
const L = BALANCE.combat.calibration.lastAttack;

type Boss = Pick<Unit, 'hp' | 'maxHp'>;

/** The boss's health bar is in its last stretch and this fighter wants the end of it. */
export function goesForLast(u: Unit, boss: Boss): boolean {
  return u.seeksLast === true && boss.hp <= boss.maxHp * L.below;
}

/** It knows its own strongest blow on this boss (one it has landed): a few of those away, it holds its technique. */
export function holdsForLast(u: Unit, boss: Boss): boolean {
  const best = u.flow?.bestBlow;
  return best !== undefined && goesForLast(u, boss) && boss.hp > best && boss.hp <= best * L.holdBlows;
}

/** One of its own best blows would end it: it strikes at once, without waiting for an opening. */
export function strikesForLast(u: Unit, boss: Boss): boolean {
  const best = u.flow?.bestBlow;
  return best !== undefined && goesForLast(u, boss) && boss.hp <= best;
}

/** Remembers the strongest Sword Skill this fighter has landed on the boss. */
export function noteOwnBlow(u: Unit, dmg: number) {
  if (u.seeksLast) (u.flow ??= {}).bestBlow = Math.max(u.flow?.bestBlow ?? 0, dmg);
}

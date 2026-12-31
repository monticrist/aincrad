import { BALANCE, BOSS_BASICS, BOSS_PATTERNS, getMonster } from '@aincrad/game-data';
import { monsterCombatant } from './combat.ts';

/**
 * What one blow of a floor boss takes from somebody who neither guards nor gets out of the way, on average and at the boss's own
 * strength at the beginning of the fight. `armor`: the defence of what one wears. Null for an attack that does no such thing.
 */
export function plainBlow(monsterId: string, attackId: string, armor: number): number | null {
  const mon = getMonster(monsterId), swing = BOSS_BASICS[monsterId];
  if (!mon) return null;
  const pattern = BOSS_PATTERNS[monsterId]?.find((p) => p.id === attackId), way = pattern?.trajectory;
  const power = way ? way.calibratedPower ?? way.power : pattern?.power ?? (swing?.id === attackId ? swing.power : mon.abilities.find((a) => a.id === attackId && a.attack)?.power);
  if (power === undefined) return null;
  return Math.max(1, Math.round(monsterCombatant(mon, 'boss', { x: 0, y: 0 }, {}).atk * power - armor - BALANCE.hunting.baseDef));
}
/** Every attack of a boss that has an id one can know it by. */
export const bossAttackIds = (monsterId: string): string[] =>
  [...new Set([...(BOSS_BASICS[monsterId] ? [BOSS_BASICS[monsterId]!.id] : []), ...(getMonster(monsterId)?.abilities ?? []).filter((a) => a.attack).map((a) => a.id), ...(BOSS_PATTERNS[monsterId] ?? []).map((p) => p.id)])];

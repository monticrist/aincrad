import { BALANCE, monsterRole, type AttackPattern, type MonsterDef } from '@aincrad/game-data';

/** Freeze the numeric response in new battle snapshots, including the pattern modifiers. */
export interface MonsterDefense {
  mobility: number;
  exposure: Partial<Record<AttackPattern, number>>;
}

export function monsterDefense(mon: MonsterDef, floor: number): MonsterDefense | undefined {
  if (mon.boss) return undefined; // boss movement and phase rules remain authored
  const role = monsterRole(mon.role);
  const advance = Math.max(0, Math.min(BALANCE.xp.finalFloor, floor) - 1);
  const rating = 0.55 * mon.stats.quickness + 0.45 * mon.stats.footwork;
  // Input is the unscaled species template. Floor adds at most 25%, preserving specialisation.
  const mobility = role.mobility * (0.02 + 0.12 * rating / (rating + 12)) * (1 + advance / 400);
  return { mobility, exposure: { ...role.exposure } };
}

export function sidestep(defense: MonsterDefense, pattern?: AttackPattern,
  agility: number = BALANCE.creation.baseAttribute, committed = false) {
  if (committed) return 0;
  const coverage = pattern ? defense.exposure[pattern] ?? 1 : 1;
  const pursuit = 1 - 0.35 * Math.tanh((agility - BALANCE.creation.baseAttribute) / 15);
  return Math.min(0.12, defense.mobility * coverage * pursuit);
}

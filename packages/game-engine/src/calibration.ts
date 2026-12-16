import { BALANCE } from '@aincrad/game-data';
import type { Unit } from './combat.ts';
import { heavyParryRating, weaponParry } from './parryRules.ts';

/**
 * combat-1.9 — Illfang damage calibration and mandatory frontline rotation.
 *
 * A successful defence turns a catastrophic heavy blow into survivable damage and an opening; it does not erase it.
 * Calibrated against a level-3 defender's first full-momentum contact with Illfang's designated heavy attack:
 * full clash ≈30 % of max HP, partial 40–50 %, ordinary guard ≈60 %, failed clash and unprotected ≈90 %, exposed
 * (startup or post-motion) lethal. These are reference targets: damage still comes from the attack's power, momentum,
 * contact order, armour, weapon and clash contribution, never from a percentage of HP.
 *
 * Defenders rotate from what they have actually been losing (their own heavy contacts), not from the clock.
 * Raid regeneration has no relieved bonus; potions are finite and slow.
 */
export const CALIBRATION_RULES_VERSION = 'combat-1.9';

const K = BALANCE.combat.calibration;
const BASE = BALANCE.creation.baseAttribute;
const over = (u: Unit, k: string) => ((u.attributes as Record<string, number> | undefined)?.[k] ?? BASE) - BASE;

/** Damage multiplier (before armour) of an ordinary guard against a heavy swing. */
export function guardMult(u: Unit): number {
  return 1 - Math.min(K.guard.max, K.guard.reduction * weaponParry(u) * heavyParryRating(u.attributes) * (u.role === 'tank' ? 1 + BALANCE.combat.boss.parry.tankBonus : 1));
}

/** Damage after a clash of this outcome (`closeness` 0 barely partial … 1 nearly full), armour subtracted. */
export function clashDamage(base: number, def: number, outcome: 'clashFull' | 'clashPartial' | 'clashFailed', closeness = 0): number {
  if (outcome === 'clashFull') return base * K.clash.fullResidual - def * 0.5;
  if (outcome === 'clashPartial') return base * (K.clash.partialMax - (K.clash.partialMax - K.clash.partialMin) * closeness) - def;
  return base * K.clash.failed - def;
}

/** A defender notes what a heavy blow actually cost it (its own experience; nothing it could not feel). */
export function noteHeavyBlow(u: Unit, dmg: number) {
  const f = (u.flow ??= {});
  const loss = dmg / Math.max(1, u.maxHp);
  f.heavyLoss = f.heavyLoss === undefined ? loss : f.heavyLoss + K.endurance.weight * (loss - f.heavyLoss);
  f.heavyBlows = (f.heavyBlows ?? 0) + 1;
}

/** What it expects the next heavy blow to cost (fraction of max HP). */
export function expectedHeavyLoss(u: Unit): number {
  return u.flow?.heavyLoss ?? K.endurance.prior;
}

/** What would be left that it still accepts standing in front with: composure lowers it, a nervous fighter wants more. */
export function enduranceMargin(u: Unit): number {
  return Math.max(K.endurance.marginMin, K.endurance.margin + K.endurance.marginPerPoint * over(u, 'composure'));
}

/**
 * Whether a front defender should hand over before the next heavy blow: `seek` when what it expects to have left is
 * under its margin (it leaves if someone can take over), `must` when the next blow would likely leave it at death's door.
 */
export function enduranceCall(u: Unit, hpFrac: number): 'stay' | 'seek' | 'must' {
  const left = hpFrac - expectedHeavyLoss(u);
  if (left < K.endurance.mustLeave) return 'must';
  if (left < enduranceMargin(u)) return 'seek';
  return 'stay';
}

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

/**
 * Any blow of the boss it took, by the attack it saw (a pattern, or `basic`): a running mean per attack. The rotation
 * weighs the worst of them, so a spin or a leap it has learned to fear counts as much as the designated heavy swing.
 */
export function noteBlow(u: Unit, attack: string, dmg: number) {
  const f = (u.flow ??= {});
  const loss = dmg / Math.max(1, u.maxHp);
  const m = (f.blowLoss ??= {});
  const prev = m[attack];
  m[attack] = prev === undefined ? loss : prev + K.endurance.weight * (loss - prev);
}

/** What it expects the next heavy blow to cost (fraction of max HP). */
export function expectedHeavyLoss(u: Unit): number {
  return u.flow?.heavyLoss ?? K.endurance.prior;
}

/** What it expects the worst blow the boss may throw at it next to cost: the heavy swing, or anything worse it met. */
export function expectedBlowLoss(u: Unit): number {
  return Math.max(expectedHeavyLoss(u), ...Object.values(u.flow?.blowLoss ?? {}));
}

/** What would be left that it still accepts standing in front with: composure lowers it, a nervous fighter wants more. */
export function enduranceMargin(u: Unit): number {
  return Math.max(K.endurance.marginMin, K.endurance.margin + K.endurance.marginPerPoint * over(u, 'composure'));
}

/**
 * What a heavy swing it fails to meet would cost it: the worst undefended heavy blow it has taken, else the raid's
 * reading of the swing (`failPrior` × how well the boss is known; nothing when the swing is unknown).
 */
export function failLossOf(u: Unit, knowledge: number): number {
  return u.flow?.heavyFail ?? K.endurance.failPrior * knowledge;
}

/** Note an undefended (or failed) heavy blow: the worst one it took is what it fears. */
export function noteHeavyFail(u: Unit, dmg: number) {
  const f = (u.flow ??= {});
  f.heavyFail = Math.max(f.heavyFail ?? 0, dmg / Math.max(1, u.maxHp));
}

/**
 * A striker steps back when a blow it has actually taken from the boss would likely finish it (no prior: a striker
 * that has not been struck yet does not guess).
 */
/**
 * How much more a blow caught mid-technique weighs for this fighter (≥ 1): what such a blow would cost it (its
 * expectation of the boss's blows × the counter multiplier) against the health it has left. A fighter for whom it would
 * be a large share of what is left spends its techniques where no blow can reach (the break after a Switch).
 */
export function counterStakes(u: Unit): number {
  const loss = expectedBlowLoss(u) * BALANCE.hunting.counterHitMult * (1 + K.endurance.spread);
  const share = loss / Math.max(0.05, u.hp / u.maxHp);
  return 1 + K.counterStakes.weight * Math.min(K.counterStakes.max, Math.max(0, share - K.counterStakes.from));
}

export function strikerMustStepBack(u: Unit, hpFrac: number): boolean {
  const worst = Math.max(0, ...Object.values(u.flow?.blowLoss ?? {}));
  // a striker (or support) has nobody to hand the boss to and nothing to meet a blow with: it Switches out while one
  // more blow like the worst it has taken would still leave it its margin, not only when that blow would finish it
  return worst > 0 && hpFrac - worst * (1 + K.endurance.spread) < enduranceMargin(u);
}

/**
 * Whether a front defender should hand over before the next heavy blow: `seek` when what it expects to have left is
 * under its margin (it leaves if someone can take over), `must` when the next blow would likely leave it at death's door.
 */
export function enduranceCall(u: Unit, hpFrac: number, failLoss = 0): 'stay' | 'seek' | 'must' {
  // the worst blow it expects, at the top of the swing's spread (a blow is not always the average one)
  const left = hpFrac - expectedBlowLoss(u) * (1 + K.endurance.spread);
  if (left < K.endurance.mustLeave) return 'must';
  if (left < enduranceMargin(u)) return 'seek';
  // Switch discipline: a swing it fails to meet would leave it too low to come back from
  if (failLoss > 0 && hpFrac - failLoss < enduranceMargin(u)) return 'seek';
  return 'stay';
}

import { ATTRIBUTE_KEYS, type Attributes, type WeaponType } from '@aincrad/shared';
import { BALANCE, WEAPON_BIAS } from '@aincrad/game-data';
import type { Rng } from './rng.ts';

/**
 * Starting attributes: base value, sum-preserving jitter (pairs of +1/−1), then weapon bias.
 * Every starting character therefore has the same attribute total.
 */
export function startingAttributes(weapon: WeaponType, rng: Rng): Attributes {
  const attrs = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute])) as Attributes;
  const pairs = 4;
  for (let i = 0; i < pairs; i++) {
    const [up, down] = rng.sample(ATTRIBUTE_KEYS.filter(k => k !== 'positioning'), 2) as [keyof Attributes, keyof Attributes];
    attrs[up] += BALANCE.creation.jitter;
    attrs[down] -= BALANCE.creation.jitter;
  }
  for (const [k, v] of Object.entries(WEAPON_BIAS[weapon])) {
    attrs[k as keyof Attributes] += v ?? 0;
  }
  return attrs;
}

export function attributeTotal(a: Attributes): number {
  return ATTRIBUTE_KEYS.reduce((s, k) => s + a[k], 0);
}

/** Keep the Lv.3 raid baseline. Endurance affects both starting HP and earned HP. */
export function maxHpFor(level: number, attrs: Attributes): number {
  const h = BALANCE.hp;
  const advanced = Math.max(0, level - h.rampStart);
  const earned = h.introPerLevel * Math.max(0, Math.min(level, h.rampStart) - 3)
    + h.perAdvancedLevel * advanced ** 2 / (advanced + h.ramp);
  const factor = 1 + h.enduranceShare * (attrs.endurance - BALANCE.creation.baseAttribute);
  return h.base + h.perEndurance * attrs.endurance + Math.round(earned * factor);
}

export function skillSlotsFor(level: number): number {
  let slots = 0;
  for (const [lv, total] of BALANCE.skillSlots.thresholds) {
    if (level >= lv) slots = total;
  }
  return slots;
}

/** Display band index 0..4 for an attribute value (UI only; engine uses raw values). */
export { attributeBand } from './band.ts';

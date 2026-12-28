import { describe, expect, it } from 'vitest';
import { WEAPON_TYPES, type WeaponType } from '@aincrad/shared';
import {
  BALANCE, FORGE_LINES, ITEMS, MATERIAL_LABELS, enhanceGrowth, enhancePlan, enhanceResult, enhanceStep, enhanceTries, enhanceable, enhancedWeapon, getItem,
  shopWeapon, weaponTier, WEAPON_NEED, type EnhanceLine,
} from '../src/index.ts';

const E = BALANCE.enhance;
const FLOORS = Object.keys(BALANCE.gear.price).map(Number);
const weapons = Object.values(ITEMS).filter((i) => i.weapon);
const LINES = Object.keys(E.line) as EnhanceLine[];

describe('enhancing weapons (A51)', () => {
  /** the next weapon of the same kind: what the next floor's shop sells for a bought one, what its smiths make for a made one */
  const iron = (type: WeaponType) => shopWeapon(type, 1)!.weapon!.atk;
  const nextOf = (type: WeaponType, floor: number, crafted: boolean) => Math.round(iron(type) * weaponTier(floor + 1, crafted));

  it('leaves every weapon behind the next one of its kind, however often it takes', () => {
    for (const def of weapons) {
      const e = enhanceable(def)!, type = def.weapon!.type;
      expect(enhanceStep(def), def.id).toBeGreaterThan(0);
      const full = enhancedWeapon(def, enhanceTries(e.line));
      // a town's own weapon is quicker or slower than the common one: what counts then is what a blow does for its time
      expect(full.atk / (def.line?.pace ?? 1), def.id).toBeLessThan(e.line === 'starter' ? iron(type) : nextOf(type, e.floor, e.line === 'crafted'));
      expect(full).toEqual({ ...def.weapon, atk: full.atk });
      expect(enhancedWeapon(def, 0)).toBe(def.weapon);
    }
    expect(enhanceable(getItem('leatherCoat'))).toBeNull();
    expect(enhanceable(getItem('koboldScrap'))).toBeNull();
  });

  it('is worth its Col: a made blade passes what the next floor sells by +6, and falls behind the shop after that', () => {
    for (const def of weapons.filter((d) => enhanceable(d)!.line === 'crafted')) {
      const { floor } = enhanceable(def)!, type = def.weapon!.type;
      expect(def.weapon!.atk, def.id).toBeLessThan(nextOf(type, floor, false));
      expect(enhancedWeapon(def, 6).atk, def.id).toBeGreaterThanOrEqual(nextOf(type, floor, false));
      expect(enhancedWeapon(def, enhanceTries('crafted')).atk, def.id).toBeLessThan(nextOf(type, floor + 1, false));
    }
  });

  it('a made weapon bears more than a bought one, and stays ahead of it at every level', () => {
    expect(enhanceable(getItem('smallSword'))!.line).toBe('starter');
    expect(enhanceable(getItem('ironSword'))!.line).toBe('shop');
    expect(enhanceable(getItem('annealSword'))!.line).toBe('crafted');
    for (const type of WEAPON_TYPES) for (const floor of FLOORS.slice(1)) {
      const shop = shopWeapon(type, floor)!, line = FORGE_LINES.find((l) => l.floor === floor)!;
      const made = weapons.find((d) => d.id.startsWith(line.key) && d.weapon!.type === type)!;
      for (let level = 0; level <= enhanceTries('shop'); level++) expect(enhancedWeapon(made, level).atk).toBeGreaterThan(enhancedWeapon(shop, level).atk);
    }
  });

  it('each level costs more, asks for more smithing and is less likely than the one before', () => {
    for (const line of LINES) for (const floor of line === 'starter' ? [1] : FLOORS) {
      const plans = Array.from({ length: enhanceTries(line) }, (_, level) => enhancePlan({ line, floor, level, used: level }, WEAPON_NEED[floor]! + 30 * level)!);
      plans.forEach((p, i) => {
        expect(p.step).toBe(i + 1);
        expect(p.need).toBeLessThanOrEqual(BALANCE.proficiency.max);
        for (const id of Object.keys(p.inputs)) expect(MATERIAL_LABELS[id], id).toBeTruthy();
        if (!i) return;
        expect(p.col).toBeGreaterThan(plans[i - 1]!.col);
        expect(p.need).toBeGreaterThan(plans[i - 1]!.need);
        expect(p.chance).toBeLessThan(plans[i - 1]!.chance);
        // a try is never a losing bet on average: what is won outweighs the level that may be lost
        expect(p.chance).toBeGreaterThanOrEqual(0.5);
      });
      if (floor > 1) expect(plans[0]!.col).toBeGreaterThan(enhancePlan({ line, floor: floor - 1, level: 0, used: 0 }, 1000)!.col);
    }
  });

  it('skill and more material help, never to certainty', () => {
    const at = (prof: number | null, extra = false) => enhancePlan({ line: 'crafted', floor: 1, level: 5, used: 5 }, prof, extra)!;
    const need = at(0).need;
    expect(at(need).chance).toBe(E.chance[5]);
    expect(at(need + 50).chance).toBeCloseTo(E.chance[5]! + 0.05);
    expect(at(1000).chance).toBeCloseTo(E.chance[5]! + E.skillMax);
    expect(at(1000, true).chance).toBeCloseTo(E.chance[5]! + E.skillMax + E.extra);
    expect(at(need, true).inputs).toEqual({ koboldScrap: at(need).inputs.koboldScrap! * 2 });
    expect(at(need, true).col).toBe(at(need).col);
    for (let level = 0; level < 8; level++) {
      expect(enhancePlan({ line: 'crafted', floor: 1, level, used: level }, 1000, true)!.chance).toBeLessThanOrEqual(E.maxChance);
    }
  });

  it('the smith in town takes the first levels only, for more, and no better than the bare chance', () => {
    for (const floor of FLOORS) for (let level = 0; level < enhanceTries('shop'); level++) {
      const town = enhancePlan({ line: 'shop', floor, level, used: level }, null), own = enhancePlan({ line: 'shop', floor, level, used: level }, 1000)!;
      if (level >= E.town.upTo) { expect(town).toBeNull(); continue; }
      expect(town!.col).toBeGreaterThan(own.col);
      expect(town!.chance).toBeLessThanOrEqual(own.chance);
      expect(town!.drops).toBe(false);
    }
  });

  it('spends a try either way, and a miss costs a level only where it says so', () => {
    const plan = (level: number, used = level) => enhancePlan({ line: 'crafted', floor: 1, level, used }, 1000)!;
    expect(enhanceResult(2, plan(2), 0)).toEqual({ level: 3, ok: true });
    expect(enhanceResult(2, plan(2), 0.9999)).toEqual({ level: 2, ok: false });
    expect(plan(E.dropsFrom - 2).drops).toBe(false);
    expect(plan(E.dropsFrom - 1).drops).toBe(true);
    expect(enhanceResult(5, plan(5), 0.9999)).toEqual({ level: 4, ok: false });
    // exactly the chance shown: a roll at it misses, one just below takes
    expect(enhanceResult(5, plan(5), plan(5).chance).ok).toBe(false);
    expect(enhanceResult(5, plan(5), plan(5).chance - 1e-9).ok).toBe(true);
    for (const line of LINES) expect(enhancePlan({ line, floor: 1, level: 0, used: enhanceTries(line) }, 1000)).toBeNull();
  });

  it('teaches less than making the weapon would, and less to a master', () => {
    const p = enhancePlan({ line: 'shop', floor: 1, level: 0, used: 0 }, 0)!;
    const novice = enhanceGrowth(0, p), master = enhanceGrowth(600, p) - 600;
    expect(novice).toBeGreaterThan(0);
    expect(master).toBeLessThan(novice);
    expect(enhanceGrowth(1000, p)).toBe(1000);
  });
});

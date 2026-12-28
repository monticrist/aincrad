import { describe, expect, it } from 'vitest';
import { WEAPON_TYPES } from '@aincrad/shared';
import {
  BALANCE, ENCOUNTERS, HUNTING_AREAS, ITEMS, MONSTERS, MONSTER_DEARER, NPC_ADVENTURERS, RECIPES, STARTER_KIT, STARTER_WEAPON,
  armorTier, fieldLevelCap, gearLevel, getItem, shopStock, shopWeapon, weaponTier,
} from '../src/index.ts';

/** Floors with something of their own to wear. */
const FLOORS = Object.keys(BALANCE.gear.price).map(Number);
const lineOf = (floor: number) => shopStock(floor).map((id) => getItem(id)!).filter((i) => i.gear?.floor === floor && i.gear.level > 1);

describe('equipment by floor (A42)', () => {
  it('every floor with fields sells its own weapon of every type and its own armour, and nothing to wear from another floor', () => {
    expect(new Set(Object.values(HUNTING_AREAS).map((a) => a.floor))).toEqual(new Set(FLOORS));
    for (const e of ENCOUNTERS.filter((x) => x.boss)) expect(FLOORS).toContain(e.floor);
    for (const floor of FLOORS) {
      const line = lineOf(floor);
      expect(line.flatMap((i) => i.weapon?.type ?? []).sort()).toEqual([...WEAPON_TYPES].sort());
      expect(line.filter((i) => i.armor)).toHaveLength(1);
      for (const i of line) expect(i.buy).toBe(BALANCE.gear.price[floor]![i.weapon ? 'weapon' : 'armor']);
      expect(shopStock(floor).every((id) => (getItem(id)!.gear?.floor ?? floor) === floor)).toBe(true);
      expect(shopStock(floor)).toEqual(expect.arrayContaining(['healingPotion', 'teleportCrystal']));
    }
  });

  it('monsters of a floor above carry more, and its gear never costs more hours for it than the climb is worth', () => {
    const { price, monsterCol } = BALANCE.gear;
    const middle = (floor: number) => (monsterCol[floor]![0] + monsterCol[floor]![1]) / 2;
    for (const floor of FLOORS.slice(1)) {
      const own = Object.values(MONSTERS).filter((m) => m.nativeFloor === floor);
      expect(own.length).toBeGreaterThan(0);
      for (const m of own.filter((x) => !x.boss && !x.named)) expect(m.col, m.id).toEqual(monsterCol[floor]!.map((n) => Math.round(n * (MONSTER_DEARER[m.id] ?? 1))));

      if (floor === 2) continue;
      expect(middle(floor)).toBeGreaterThan(middle(floor - 1) * 1.2);
      // prices rise no faster than pay does, give or take a fifth
      expect((price[floor]!.weapon / price[floor - 1]!.weapon) / (middle(floor) / middle(floor - 1))).toBeLessThan(1.2);
    }
  });

  it('a floor above is always worth the climb: more attack, more defence, a higher price and level', () => {
    for (const floor of FLOORS.slice(1)) {
      for (const type of WEAPON_TYPES) {
        const now = shopWeapon(type, floor)!, before = shopWeapon(type, floor - 1)!;
        expect(now.weapon!.atk).toBeGreaterThan(before.weapon!.atk);
        // a floor's line changes how hard a weapon hits, never how it is handled
        expect(now.weapon).toEqual({ ...before.weapon, atk: now.weapon!.atk });
        expect(now.buy!).toBeGreaterThan(before.buy!);
        expect(now.gear!.level).toBeGreaterThan(before.gear!.level);
      }
      expect(armorTier(floor)).toBeGreaterThan(armorTier(floor - 1));
      expect(weaponTier(floor)).toBeGreaterThan(weaponTier(floor - 1));
    }
  });

  it('can always be worn on its own floor, and never much before it', () => {
    for (let floor = 1; floor <= BALANCE.xp.finalFloor; floor++) {
      for (const kind of ['weapon', 'armor'] as const) {
        expect(gearLevel(kind, floor)).toBeLessThanOrEqual(fieldLevelCap(floor));
        expect(gearLevel(kind, floor + 1)).toBeGreaterThanOrEqual(gearLevel(kind, floor));
      }
    }
    for (const i of Object.values(ITEMS)) expect(Boolean(i.gear)).toBe(Boolean(i.weapon || i.armor));
  });

  it('a workshop outdoes the shop of its floor with materials of that floor, and the next floor outdoes it', () => {
    const from = (id: string) => Math.min(...Object.values(MONSTERS).filter((m) => m.drops.some((d) => d.itemId === id)).map((m) => m.nativeFloor ?? 1));
    const made = RECIPES.filter((r) => r.gear);
    for (const floor of FLOORS) expect(made.filter((r) => r.gear!.floor === floor)).toHaveLength(WEAPON_TYPES.length + 1);
    for (const r of made) {
      const { floor } = r.gear!, item = getItem(r.output)!;
      expect(item.gear).toEqual(r.gear);
      const sources = Object.keys(r.inputs).map(from);
      expect(Math.max(...sources)).toBe(floor);
      if (floor === 1) continue; // the first floor's forge makes what its shop sells, the needle what a beginner can wear
      const power = item.weapon?.atk ?? item.armor!.def;
      const shop = (f: number) => (item.weapon ? shopWeapon(item.weapon.type, f)?.weapon!.atk : armorTier(f))!;
      expect(power).toBeGreaterThan(shop(floor));
      if (FLOORS.includes(floor + 1)) expect(power).toBeLessThan(shop(floor + 1));
    }
  });

  it('newcomers and hired adventurers can wear what they come with', () => {
    for (const id of [...Object.values(STARTER_WEAPON), STARTER_KIT.armor]) expect(getItem(id)!.gear!.level).toBe(1);
    for (const n of NPC_ADVENTURERS) for (const id of [n.item, n.armor]) expect(getItem(id)!.gear!.level).toBeLessThanOrEqual(n.level);
  });
});

describe('making and selling', () => {
  it('a workshop turns out equipment to wear, not Col: an hour of it earns less than an hour in the field', () => {
    for (const r of RECIPES.filter((x) => x.gear)) {
      const worth = Object.entries(r.inputs).reduce((sum, [id, n]) => sum + getItem(id)!.sell * n, 0);
      // the poorest hour a lone hunter of level 5 has is about 150 Col (docs/FIRST_FLOOR_FIELD.md)
      expect(((getItem(r.output)!.sell - worth) * 60) / r.minutes, r.id).toBeLessThan(150);
    }
  });
});

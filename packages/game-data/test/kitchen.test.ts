import { describe, expect, it } from 'vitest';
import { BALANCE, FLOORS, gardenBeds, getItem, growMinutes, HUNTING_AREAS, ITEMS, MATERIAL_LABELS, MEALS, MONSTERS, QUESTS, RECIPES, shopStock, SOURCE_PEOPLE } from '../src/index.ts';

const COOKING = RECIPES.filter((r) => r.skill === 'cooking'), CROPS = RECIPES.filter((r) => r.grow);
const sells = (goods: Record<string, number>) => Object.entries(goods).reduce((n, [id, q]) => n + ITEMS[id]!.sell * q, 0);
const relief = (id: string) => MEALS.find((m) => m.id === id)?.relief;

describe('food (A52)', () => {
  it('is never a way to make Col: no dish sells for more than what went into it', () => {
    for (const r of COOKING) expect(ITEMS[r.output]!.sell * r.quantity, r.id).toBeLessThanOrEqual(sells(r.inputs));
    for (const r of CROPS) expect(ITEMS[r.output]!.sell * r.quantity, r.id).toBeLessThan(r.grow!.col);
    for (const r of RECIPES.filter((x) => x.home && x.skill === 'fishing')) {
      // bait pays in fish: it saves time against the same catch without it
      const plain = RECIPES.filter((x) => x.skill === 'fishing' && !x.home && x.output === r.output && x.need <= r.need).map((x) => x.quantity / x.minutes);
      expect(r.quantity / r.minutes, r.id).toBeGreaterThan(Math.max(0, ...plain));
    }
    const bread = ITEMS.blackBread!;
    expect(bread.sell).toBeLessThan(bread.buy!);
    // baked at home a loaf costs less than the baker's
    expect(BALANCE.garden.crops.rye.col / BALANCE.garden.crops.rye.bears * 2 / 3).toBeLessThan(bread.buy!);
  });

  it('calms and does nothing else; what heals stays a potion', () => {
    for (const m of MEALS) {
      expect(ITEMS[m.id]!.kind).toBe('consumable');
      expect(m.relief).toBeGreaterThan(0);
      expect(COOKING.some((r) => r.output === m.id), m.id).toBe(true);
    }
    // spread with cream the same loaf is another meal
    expect(relief('creamBread')).toBeGreaterThanOrEqual(3 * relief('blackBread')!);
    // more skill, more relief for a dish
    expect(relief('dawnPot')).toBe(Math.max(...MEALS.map((m) => m.relief)));
  });

  it('is made of what monsters leave behind on every floor that has something to eat', () => {
    const dropped = (floor: number) => new Set(Object.values(HUNTING_AREAS).filter((a) => a.floor === floor)
      .flatMap((a) => a.spawns.flatMap((s) => MONSTERS[s.monsterId]!.drops.map((d) => d.itemId))));
    for (const floor of [1, 2, 4]) expect(COOKING.filter((r) => Object.keys(r.inputs).some((id) => dropped(floor).has(id))).length, `floor ${floor}`).toBeGreaterThanOrEqual(2);
    for (const r of COOKING.filter((x) => x.floor)) {
      expect(Object.keys(r.inputs).some((id) => dropped(r.floor!).has(id)), r.id).toBe(true);
      expect(Object.keys(r.inputs).some((id) => dropped(1).has(id) && !dropped(r.floor!).has(id)), r.id).toBe(false);
    }
  });

  it('can be cooked and grown from what one can get, and is labelled', () => {
    for (const r of [...COOKING, ...CROPS]) for (const id of [...Object.keys(r.inputs), r.output]) {
      expect(getItem(id), id).toBeDefined();
      if (r.inputs[id] || r.grow) expect(MATERIAL_LABELS[id]).toBe(getItem(id)!.nameKo);
    }
    for (const floor of Object.keys(FLOORS).map(Number)) expect(shopStock(floor)).toContain('blackBread');
    // the cream comes from a story and an errand on the first floor, and out of one's own churn from the second
    expect(QUESTS.find((q) => q.id === 'f1-cream')!.endings!.every((e) => e.reward.items!.cream && e.reward.items!.creamBread)).toBe(true);
    for (const who of SOURCE_PEOPLE) for (const r of COOKING) expect(r.name.includes(who)).toBe(false);
  });
});

describe('the garden (A52)', () => {
  it('gives more beds and shorter waits to a practised hand', () => {
    expect(gardenBeds(0)).toBe(2);
    let last = 0;
    for (let prof = 0; prof <= 1000; prof += 50) { expect(gardenBeds(prof)).toBeGreaterThanOrEqual(last); last = gardenBeds(prof); }
    for (const r of CROPS) {
      expect(growMinutes(r.grow!.hours, 1000)).toBeLessThan(growMinutes(r.grow!.hours, 0));
      expect(growMinutes(r.grow!.hours, 0)).toBeLessThan(r.grow!.hours * 60);
      // a night away brings any crop home
      expect(growMinutes(r.grow!.hours, r.need)).toBeLessThanOrEqual(9 * 60);
    }
  });
});

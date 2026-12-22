import { expect, it } from 'vitest';
import { HUNTING_AREAS, ITEMS, MAP_TERRAIN, MONSTERS, armorTier, gearLevel, shopWeapon } from '@aincrad/game-data';
import { simulateHunting, type HuntingPolicy } from '../src/index.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

it('links every upper field spawn to its habitat, materials and traversable map data', () => {
  const seen = new Set<string>();
  for (const a of Object.values(HUNTING_AREAS).filter(a => a.floor > 1 && a.floor <= 5)) {
    expect(a.map).toHaveLength(5);
    for (const row of a.map) {
      expect(row).toHaveLength(8);
      for (const tile of row) expect(MAP_TERRAIN).toContain(tile);
    }
    for (const tile of ['C','D','E']) expect(a.map.join('')).toContain(tile);
    if (a.trail) expect(area(a.trail.from).floor).toBe(a.floor);
    for (const { monsterId, weight } of a.spawns) {
      const m = MONSTERS[monsterId]!;
      expect(weight).toBeGreaterThan(0);
      expect(m.nativeFloor).toBe(a.floor);
      expect(m.boss).toBeFalsy();
      for (const drop of m.drops) expect(ITEMS[drop.itemId]?.kind).toBe('material');
      seen.add(monsterId);
    }
  }
  expect(seen.size).toBe(16);
});

/** `seed`: a fight in which the ability is actually used. */
function compare(id: string, defenseStyle: HuntingPolicy['defenseStyle'], seed = 2) {
  const field = Object.values(HUNTING_AREAS).find(a => a.spawns.some(s => s.monsterId === id))!;
  const ab = MONSTERS[id]!.abilities[0]!.id;
  function run(confidence: 'observed' | 'inferred') {
    // in the gear of the monster's own floor
    const s = makeState({ level: gearLevel('weapon', field.floor), weapon: shopWeapon('rapier', field.floor)!.id, armorDef: armorTier(field.floor) });
    s.knowledge = { ['monster:' + id + ':ability:' + ab]: confidence };
    const r = simulateHunting(s, { ...field, spawns: [{ monsterId: id, weight: 1 }], encounterChance: 1, surroundChance: 0 },
      { ...NO_POLICY, defenseStyle }, 1, seed, { traceBouts: 1 });
    const events = r.trace[0]!.ev;
    const hits = events.flatMap(e => e.k === 'mon' && e.ab === ab ? [e.dmg] : []);
    return { hits, col: r.col, time: events.find(e => e.k === 'kill')!.t };
  }
  return { before: run('observed'), after: run('inferred') };
}

it('disables the spinneret with a learned thrust', () => {
  const { before, after } = compare('thicketSpider', 'balanced', 10);
  expect(before.hits.length).toBeGreaterThan(0);
  expect(after.hits).toHaveLength(0);
});
it('reduces foam damage with a learned evasion response', () => {
  const { before, after } = compare('scuttleCrab', 'evade', 3);
  expect(before.hits[0]).toBeGreaterThan(0);
  expect(after.hits[0]).toBe(Math.round(before.hits[0]! / 2));
});
it('protects the reward and avoids the trap when holding ground', () => {
  const thief = compare('slyShrewman', 'guard');
  expect(thief.before.col).toBeLessThan(thief.after.col);
  const ghost = compare('mournfulWraith', 'guard');
  expect(ghost.before.time).toBeGreaterThan(ghost.after.time);
});

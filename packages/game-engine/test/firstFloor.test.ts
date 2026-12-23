import { it, expect } from 'vitest';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { npcAlly, simulateHunting, type HuntingPolicy } from '../src/index.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

const fruit = 'monster:littleNepenthes:ability:fruit';
const flower = 'monster:littleNepenthes:ability:flower';
const grove = { ...area('f1-nepent-grove'), spawns: [{ monsterId: 'littleNepenthes', weight: 1 }], encounterChance: 1, surroundChance: 0 };

function run(seed: number, fruitResponse: HuntingPolicy['fruitResponse'], informed = true) {
  const s = makeState({ level: 10, weapon: 'ironMace', armorDef: 40, prof: 150 });
  if (informed) s.knowledge = { [fruit]: 'observed' };
  return simulateHunting(s, grove, { ...NO_POLICY, fruitResponse }, 1, seed, { traceBouts: 1 });
}

it('ruptures only once on a broad hit, including a lethal blow, and respects knowledge', () => {
  const r = run(8, 'normal');
  expect(r.observations[fruit]).toBe(1);
  expect(r.largestPack).toBe(3);
  expect(r.trace[0]!.ev.filter(e => (e.k === 'hit' || e.k === 'ally') && e.swarm === 2)).toHaveLength(1);
  expect(r.trace[0]!.ev.filter(e => e.k === 'enc' && e.continuing)).toHaveLength(2);
  expect(run(8, 'precise', false).largestPack).toBe(3);
  expect(run(8, 'precise').largestPack).toBe(0);
  expect(run(2, 'avoid').trace[0]!.ev.some(e => e.k === 'avoid' && e.ok)).toBe(true);
});

it('aims past the fruit by itself once it is known, unless told otherwise', () => {
  expect(run(8, undefined).largestPack).toBe(0);
  expect(run(8, undefined, false).largestPack).toBe(3);
});

it('makes off when a burst fruit calls in more than there are hunters, unless told to strike on or to look for groups', () => {
  const mates = ['npc-tank-1', 'npc-support-1'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!));
  const left = (policy: Partial<HuntingPolicy>, party = false) => {
    let burst = 0, fled = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const s = { ...makeState({ level: 10, weapon: 'ironMace', armorDef: 40, prof: 150 }), ...(party && { party: { role: 'striker' as const, leader: true, allies: structuredClone(mates) } }) };
      const { ev } = simulateHunting(s, grove, { ...NO_POLICY, ...policy }, 1, seed, { traceBouts: 1 }).trace[0]!;
      if (!ev.some((e) => 'swarm' in e && e.swarm)) continue;
      burst++;
      if (ev.some((e) => e.k === 'flee')) fled++;
    }
    return { burst, fled };
  };
  const alone = left({});
  expect(alone.burst).toBeGreaterThan(5);
  expect(alone.fled).toBeGreaterThan(alone.burst * 0.7);
  for (const stands of [left({ fruitResponse: 'normal' }), left({ groupSearch: 'packs' }), left({}, true)]) {
    expect(stands.burst).toBeGreaterThan(5);
    expect(stands.fled).toBe(0);
  }
});

it('reserves ovules for flowering plants and preserves the variant during offline settlement', () => {
  expect(run(10, 'normal').drops.nepenthesOvule).toBeGreaterThan(0);
  for (let seed = 1; seed <= 60; seed++) {
    const result = run(seed, 'normal');
    if (!result.observations[flower]) expect(result.drops.nepenthesOvule).toBeUndefined();
    if (result.largestPack > 1) expect(result.observations[fruit]).toBeGreaterThan(0);
  }
  const s = makeState({ level: 10, weapon: 'ironMace', armorDef: 40, prof: 150 });
  s.knowledgeCounts = {};
  const all = simulateHunting(s, grove, NO_POLICY, 6, 10);
  const first = simulateHunting(s, grove, NO_POLICY, 3, 10);
  const rest = simulateHunting(first.state, grove, NO_POLICY, 3, first.rngState);
  expect(rest.state).toEqual(all.state);
  expect(rest.rngState).toBe(all.rngState);
});

it('area scouting discovers distinct map cells and the two trails have separate spawn tables', () => {
  const s = makeState({ level: 10, armorDef: 50 });
  const r = simulateHunting(s, area('f1-west-field'), { ...NO_POLICY, engage: 'scout', scoutFocus: 'area' }, 12, 104);
  expect(r.fragments.filter(k => /^map:f1-west-field:\d+\.\d+$/.test(k)).length).toBeGreaterThanOrEqual(3);
  for (const id of ['f1-wind-grassland', 'f1-nepent-grove']) {
    const field = area(id);
    expect(field.spawns.reduce((sum, p) => sum + p.weight, 0)).toBeCloseTo(1);
    for (const spawn of field.spawns) {
      const fight = simulateHunting(s, { ...field, encounterChance: 1, spawns: [{ ...spawn, weight: 1 }] }, NO_POLICY, 1, 77);
      expect(fight.observations['monster:' + spawn.monsterId + ':sighted']).toBeGreaterThan(0);
    }
  }
});

it('lets an informed cautious hunter spot a canopy ambush', () => {
  const field = { ...area('f1-nepent-grove'), spawns: [{ monsterId: 'forestWasp', weight: 1 }], encounterChance: 1, surroundChance: 0 };
  function ambushes(known: boolean, groupSearch: 'cautious' | 'normal') {
    const state = makeState({ level: 6, armorDef: 40 });
    if (known) state.knowledge = { 'monster:forestWasp:sighted': 'observed' };
    let ambush = 0;
    for (let i = 1; i <= 64; i++) {
      const r = simulateHunting(state, field, { ...NO_POLICY, groupSearch }, 1, i * 7919, { traceBouts: 1 });
      const first = r.trace[0]!.ev.find(e => e.k === 'enc');
      if (first?.amb) ambush++;
    }
    return ambush;
  }
  expect(ambushes(true, 'cautious')).toBeLessThan(ambushes(false, 'cautious'));
  expect(ambushes(true, 'normal')).toBe(ambushes(false, 'normal'));
});

import { describe, expect, it } from 'vitest';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { DEFAULT_POLICY, GUARD_RULES_VERSION, HUNT_RULES_VERSION, Rng, huntRules, npcAlly, simulateHunting, startingAttributes, type HuntState } from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const team = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!));
const hunt = (seed: number, size: number, rules?: string, areaId = 'f1-labyrinth-outskirts') => {
  const s: HuntState = makeState({ attrs: startingAttributes('oneHandedSword', new Rng(seed * 937)), level: 8 });
  if (size > 1) s.party = { role: 'striker', allies: team.slice(0, size - 1) };
  if (rules) s.combatRules = rules;
  return simulateHunting(s, { ...area(areaId), encounterChance: 1 }, DEFAULT_POLICY, 1, seed * 15485863, { traceBouts: 1 });
};

describe('R1.6b Phase D: the hunting bout timeline on the shared combat foundations', () => {
  it('hunts started before combat-1.4 keep their own rules (no shared counters, no change)', () => {
    const a = hunt(3, 4), b = hunt(3, 4);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.poiseBreaks).toBeUndefined();
    expect(a.guardClashes).toBeUndefined();
  });

  it('a hunt that starts now gets the rules the tests below are about, and reports what they did', () => {
    expect(huntRules()).toEqual({ combatRules: HUNT_RULES_VERSION });
    const a = hunt(3, 4, huntRules().combatRules);
    expect(a.poiseBreaks).toBeGreaterThan(0);
    expect(a.state.combatRules).toBe(HUNT_RULES_VERSION);
    // one that is under way on the rules before keeps them to the end
    expect(hunt(3, 4, GUARD_RULES_VERSION).state.combatRules).toBe(GUARD_RULES_VERSION);
  });

  it('wind-ups break only through a broken poise; Sword Skills no longer break every breakable wind-up', () => {
    let breaks = 0, poise = 0, own = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = hunt(seed, 4, HUNT_RULES_VERSION);
      breaks += r.breaks;
      poise += r.poiseBreaks ?? 0;
      own += hunt(seed, 4).breaks;
    }
    expect(poise).toBeGreaterThan(0);
    expect(breaks).toBeLessThanOrEqual(poise);
    expect(own).toBeGreaterThan(0);
  });

  it('Switch still happens without the monster being stunned for it', () => {
    let switches = 0;
    for (let seed = 1; seed <= 20; seed++) switches += hunt(seed, 6, HUNT_RULES_VERSION).switches;
    expect(switches).toBeGreaterThan(20);
  });

  it('hunters meet blows together (several members at a time, sometimes), sharing what is left', () => {
    let clashes = 0, members = 0, mitigated = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = hunt(seed, 6, HUNT_RULES_VERSION);
      clashes += r.guardClashes ?? 0;
      members += r.guardMembers ?? 0;
      mitigated += r.guardMitigated ?? 0;
    }
    expect(clashes).toBeGreaterThan(10);
    expect(members).toBeGreaterThan(clashes);
    expect(mitigated).toBeGreaterThan(0);
  });

  it('engagement room comes from the monster body and weapons: six hunters fit around a field monster', () => {
    let waits = 0;
    for (let seed = 1; seed <= 10; seed++) waits += hunt(seed, 6, HUNT_RULES_VERSION, 'f1-west-field').roomWaits ?? 0;
    expect(waits).toBe(0);
  });

  it('keeps the full NPC party involved through successive targets in the west field', () => {
    for (const seed of [1, 3, 7, 11]) {
      const r = hunt(seed, 6, HUNT_RULES_VERSION, 'f1-west-field');
      const attacks = r.trace[0]!.ev.filter(e => e.k === 'ally');
      expect(new Set(attacks.map(e => e.i))).toEqual(new Set([1, 2, 3, 4, 5]));
      expect(attacks.every(e => e.m >= 0 && e.m <= 1)).toBe(true);
    }
  });

  it('is deterministic', () => {
    expect(JSON.stringify(hunt(7, 6, HUNT_RULES_VERSION))).toBe(JSON.stringify(hunt(7, 6, HUNT_RULES_VERSION)));
  });
});

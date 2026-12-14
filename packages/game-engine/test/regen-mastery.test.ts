import { describe, expect, it } from 'vitest';
import { BASIC_MIX, basicAttack, playerAttack } from '@aincrad/game-data';
import { battlePractice, learnRegeneration, regenerationEffect, simulateHunting } from '../src/index.ts';
import { runCombat } from '../src/combat.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

describe('natural recovery practice', () => {
  it('improves both rates on damage only, tapers at the floor limit and keeps a higher rating', () => {
    expect(learnRegeneration(undefined, 0, 1, 10)).toBeUndefined();
    let stat = learnRegeneration(undefined, 1, 1, 10)!;
    expect(stat.seen).toBe(1);
    expect(regenerationEffect(stat).free).toBeGreaterThan(regenerationEffect().free);
    expect(regenerationEffect(stat).relieved).toBeGreaterThan(regenerationEffect().relieved);
    for (let i = 0; i < 2500; i++) stat = learnRegeneration(stat, 1, 1, 10)!;
    expect(stat.value).toBeGreaterThan(9);
    expect(stat.value).toBeLessThanOrEqual(10);
    expect(learnRegeneration({ value: 15, seen: 0 }, 5, 1, 10)).toEqual({ value: 15, seen: 1 });
  });

  it('counts front and flank damage but excludes dodges and exertion, with or without playback', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 1 };
    let hits = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = makeState({ armorDef: 15 });
      const r = simulateHunting(s, field, NO_POLICY, 1, seed, { traceBouts: 1 });
      const incoming = r.trace[0]!.ev.filter(e => (e.k === 'mon' || e.k === 'flank') && e.dmg > 0 && !e.tgt);
      hits += incoming.length;
      expect(r.state.familiarity.regeneration?.seen ?? 0).toBe(incoming.length);
      expect(simulateHunting(s, field, NO_POLICY, 1, seed).state).toEqual(r.state);
    }
    expect(hits).toBeGreaterThan(20);
  });

  it('can regenerate more than two full bars without leaving the field', () => {
    const s = makeState({ armorDef: 80, prof: 220, weapon: 'ironSword', potions: 0 });
    const r = simulateHunting(s, { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 },
      { ...NO_POLICY, potionAt: 50, rest: 'full' }, 200, 15);
    expect(r.regeneration).toBeGreaterThan(2 * s.maxHp);
    expect(r.boutsUsed).toBe(200);
    expect(r.state.phase).toBe('hunting');
    expect(r.stopReason).toBeNull();
  });
});

describe('attack pattern practice', () => {
  it('maps each basic probability band and keeps skill-specific overrides independent', () => {
    for (const weapon of Object.keys(BASIC_MIX) as (keyof typeof BASIC_MIX)[]) {
      const draws = Array.from({ length: 100 }, (_, i) => basicAttack(weapon, (i + 0.5) / 100).pattern);
      expect(BASIC_MIX[weapon].reduce((sum, [, p]) => sum + p, 0)).toBe(100);
      for (const [pattern, weight] of BASIC_MIX[weapon]) expect(draws.filter(p => p === pattern)).toHaveLength(weight);
    }
    expect(playerAttack('oneHandedSword', 'slant').pattern).toBe('slash');
    expect(playerAttack('oneHandedSword', 'rageSpike').pattern).toBe('thrust');
    expect(playerAttack('oneHandedSword', 'horizontalSquare').pattern).toBe('sweep');
  });

  it('uses the recorded attack, and settles exactly the wounds sustained by the tactical participant', () => {
    const init = party('f1-e3', { seed: 91, npcs: [], retreatAt: 0 });
    const r = runCombat(init, []);
    const s = makeState();
    const { familiarity } = battlePractice(r.state, r.events, 'p1', 1, s.attributes, s.familiarity, s.weaponSkill!);
    const damage = r.events.filter(e => e.k === 'hit' && e.target === 'p1' && e.dmg > 0);
    expect(damage.length).toBeGreaterThan(0);
    expect(familiarity.regeneration?.seen).toBe(damage.length);
    expect(familiarity.regeneration).toEqual(r.state.units.find(u => u.id === 'p1')!.regeneration);
    for (const e of r.events) {
      if (e.k !== 'prep' || e.u !== 'p1' || !['attack', 'skill'].includes(e.act)) continue;
      expect(e.pattern).toBeDefined();
      expect(familiarity.sources![e.pattern!]![e.skill ? 'technique' : 'basic']).toBeGreaterThan(0);
    }
  });
});

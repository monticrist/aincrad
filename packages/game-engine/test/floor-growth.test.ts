import { describe, expect, it } from 'vitest';
import { BALANCE, MONSTERS, playerAttack } from '@aincrad/game-data';
import {
  applyFloorXp, DEFAULT_POLICY, simulateHunting, baseDamage, combatBonuses, attackBonus, awardPractice, battlePractice, fieldLimits, fieldXpScale, gainFieldProficiency,
  learnAttack, learnRegeneration, maxHpFor, practiceBudget, regenerationEffect, runCombat, simulateTraining,
  unlockedSwordSkills, xpForNext,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

describe('floor progression', () => {
  it('reaches 100 only at the summit and never carries overflow into the next floor', () => {
    let previous = fieldLimits(1);
    expect(previous.levelCap).toBe(6);
    for (let floor = 1; floor <= 100; floor++) {
      const now = fieldLimits(floor);
      expect([0, 1]).toContain(now.levelCap - previous.levelCap);
      if (floor > 1) {
        expect(now.proficiency).toBeGreaterThan(previous.proficiency);
        expect(now.familiarity).toBeGreaterThan(previous.familiarity);
      }
      if (floor < 100) expect(now.levelCap).toBeLessThan(100);
      const result = applyFloorXp(floor, 1, 0, 1e10);
      expect(result.level).toBe(now.levelCap);
      expect(result.xp).toBe(0);
      expect(result.levelsGained.length).toBe(now.levelCap - 1);
      expect(fieldXpScale(floor, now.levelCap)).toBe(0);
      previous = now;
    }
    expect(previous).toMatchObject({ levelCap: 100, proficiency: 1000, familiarity: 20 });
    expect(applyFloorXp(1, 5, xpForNext(5) - 2, 500)).toEqual({ level: 6, xp: 0, levelsGained: [6], credited: 2 });
    expect(applyFloorXp(1, 44, 72, 500)).toEqual({ level: 44, xp: 72, levelsGained: [], credited: 0 });
  });

  it('ties HP to sustained progression without replacing endurance', () => {
    const { attributes, weapon } = makeState();
    expect(baseDamage(weapon, attributes, 1000)).toBeGreaterThan(baseDamage(weapon, attributes, 700) * 1.03);
    expect(maxHpFor(78, attributes)).toBeGreaterThan(14000);
    expect(maxHpFor(78, attributes)).toBeGreaterThan(maxHpFor(48, attributes) + 6000);
    expect(maxHpFor(78, { ...attributes, endurance: attributes.endurance + 1 }) - maxHpFor(78, attributes)).toBe(6);
  });

  it('protects earned points, counts whole practice only, and opens one slot on level-up', () => {
    const { attributes, familiarity } = makeState();
    const old = attributes.reaction;
    familiarity.practice = { accuracy: 4.2, endurance: 4.3, reaction: 0.99 };
    awardPractice(attributes, familiarity, 1, 'reaction', 1.01);
    expect(attributes.reaction).toBe(old);
    awardPractice(attributes, familiarity, 2, 'reaction', 1.01);
    expect(attributes.reaction).toBe(old + 1);
    expect(practiceBudget(familiarity, 2)).toEqual({ used: 9, cap: 9 });
    awardPractice(attributes, familiarity, 1, 'reaction', 2);
    expect(familiarity.practice.reaction).toBe(1); // over-cap remainder cannot be banked
  });

  it('trains reaction in sparring only and unlocks spear techniques independently', () => {
    const initial = { ...makeState(), skill: { id: 'spear', proficiency: 79.99, recent: {} } };
    const solo = simulateTraining(initial, 800, 77);
    const duel = simulateTraining({ ...initial, opponentWeapon: 'rapier' }, 800, 77);
    expect(duel.attributes.reaction).toBe(solo.attributes.reaction + 1);
    expect(duel.attributes.parrying).toBe(initial.attributes.parrying + 1);
    expect(initial.familiarity.practice).toBeUndefined();
    expect(solo.unlocks.map(s => s.swordSkillId)).toContain('spearSweep');
    expect(unlockedSwordSkills('spear', 200).map(s => s.id)).toContain('spearCharge');
    expect(solo.level).toBe(BALANCE.training.xpLevelCap);
    expect(gainFieldProficiency(100, { current: 999.99999, base: 100, challenge: 1, aptitude: 1,
      recent: {}, context: 'field' }).proficiency).toBe(1000);
  });

  it('separates using thrust from responding to charges, sharing only family experience', () => {
    let learned = makeState().familiarity;
    const thrust = playerAttack('spear');
    const charge = { pattern: 'charge', weapon: null } as const;
    for (let i = 0; i < 200; i++) {
      learned = learnAttack(learned, { side: 'use', attack: thrust }, 8, 1);
      learned = learnAttack(learned, { side: 'face', attack: charge }, 8, 1, 10, 'beast');
    }
    expect(attackBonus(learned, playerAttack('rapier'), 'use', 8)).toBeGreaterThan(0);
    expect(attackBonus(learned, thrust, 'face', 8)).toBe(0);
    expect(attackBonus(learned, charge, 'use', 8)).toBe(0);
    expect(attackBonus(learned, charge, 'face', 8)).toBeGreaterThan(0);
    expect(attackBonus(learned, thrust, 'face', 8, 'canine')).toBeGreaterThan(0);
    expect(attackBonus(learned, thrust, 'face', 8, 'plant')).toBe(0);
    const snapshot = combatBonuses(learned, 8, [MONSTERS.frenzyBoar!]);
    expect(snapshot.hit.thrust).toBeGreaterThan(0);
    expect(snapshot.evade.frenzyBoar).toBeGreaterThan(0);
  });

  it('uses defense knowledge only on the studied target, even at the level cap', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
    const state = makeState({ level: 6, weapon: 'ironSpear', prof: 80 });
    const hit = (id: string, confidence: 'observed' | 'inferred' | 'verified') => {
      const knowledge = { ['monster:' + id + ':defense']: confidence };
      const result = simulateHunting({ ...state, knowledge }, field, DEFAULT_POLICY, 1, 1, { traceBouts: 1 });
      expect(result.xpGained).toBe(0);
      const first = result.trace.flatMap(b => b.ev).find(e => e.k === 'hit');
      if (!first) throw new Error('expected a landed strike');
      return first.dmg;
    };
    const unknown = hit('forestWolf', 'verified');
    expect(hit('frenzyBoar', 'observed')).toBe(unknown);
    expect(hit('frenzyBoar', 'inferred')).toBeGreaterThan(unknown);
    expect(hit('frenzyBoar', 'verified')).toBeGreaterThan(hit('frenzyBoar', 'inferred'));
  });

  it('uses pre-hit health and settles the live battle rating exactly once', () => {
    expect(learnRegeneration(undefined, 0, 1, 10, 0.1)).toBeUndefined();
    expect(learnRegeneration(undefined, 1, 1, 10, 0.1)!.value)
      .toBeGreaterThan(learnRegeneration(undefined, 1, 1, 10, 1)!.value);
    expect(regenerationEffect({ value: 20, seen: 1 }).targeted).toBeCloseTo(0.00414);
    const init = party('f1-e3', { seed: 91, npcs: [], retreatAt: 0 });
    init.growthVersion = 2;
    const r = runCombat(init, []);
    const s = makeState();
    const result = battlePractice(r.state, r.events, 'p1', 1, s.attributes, s.familiarity, s.weaponSkill!, 2);
    expect(result.familiarity.regeneration?.seen).toBeGreaterThan(0);
    expect(result.familiarity.regeneration).toEqual(r.state.units.find(u => u.id === 'p1')!.regeneration);
  });
});

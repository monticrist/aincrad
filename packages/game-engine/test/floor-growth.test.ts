import { describe, expect, it } from 'vitest';
import { BALANCE, MONSTERS, playerAttack } from '@aincrad/game-data';
import {
  killXpMultiplier, skillSlotsFor, fieldMonster, applyFloorXp, DEFAULT_POLICY, simulateHunting, baseDamage, combatBonuses, attackBonus, awardPractice, battlePractice, fieldLimits, fieldXpScale, gainFieldProficiency,
  learnAttack, learnRegeneration, maxHpFor, practiceBudget, regenerationEffect, runCombat, simulateTraining,
  unlockedSwordSkills, xpForNext,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

describe('floor progression', () => {
  it('keeps room for overlevelling and never carries overflow into the next floor', () => {
    let previous = fieldLimits(1);
    expect(previous.levelCap).toBe(12);
    for (let floor = 1; floor <= 100; floor++) {
      const now = fieldLimits(floor);
      expect(now.levelCap - now.xpSlowdown).toBeGreaterThan(9);
      expect(fieldXpScale(floor, now.xpSlowdown + 5)).toBeCloseTo(0.5);
      if (floor > 1) {
        expect(now.levelCap).toBeGreaterThanOrEqual(previous.levelCap);
        expect(now.xpSlowdown).toBeGreaterThan(previous.xpSlowdown);
        expect(now.proficiency).toBe(1000);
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
    expect(applyFloorXp(1, 11, xpForNext(11) - 2, 500)).toEqual({ level: 12, xp: 0, levelsGained: [12], credited: 2 });
    expect(applyFloorXp(1, 44, 72, 500)).toEqual({ level: 44, xp: 72, levelsGained: [], credited: 0 });
  });

  it('reserves the last four levels for late progression, including the final XP point', () => {
    expect([75, 81, 82, 87, 88, 93, 94, 99, 100].map(f => fieldLimits(f).levelCap))
      .toEqual([96, 96, 97, 97, 98, 98, 99, 99, 100]);
    expect(fieldXpScale(81, 95)).toBeGreaterThan(fieldXpScale(75, 95));
    expect(applyFloorXp(100, 99, xpForNext(99) - 1, 500)).toEqual({ level: 100, xp: 0, credited: 1, levelsGained: [100] });
    expect(applyFloorXp(100, 100, 123, 500)).toEqual({ level: 100, xp: 0, credited: 0, levelsGained: [] });
  });

  it('ties HP to sustained progression without replacing endurance', () => {
    const { attributes, weapon } = makeState();
    expect(baseDamage(weapon, attributes, 1000)).toBeGreaterThan(baseDamage(weapon, attributes, 700) * 1.03);
    expect(maxHpFor(3, attributes)).toBe(200 + 6 * attributes.endurance);
    expect(maxHpFor(78, attributes)).toBeGreaterThan(maxHpFor(48, attributes) + 4000);
    for (let lv = 4; lv <= 100; lv++) expect(maxHpFor(lv, attributes)).toBeGreaterThan(maxHpFor(lv - 1, attributes));
    expect(maxHpFor(96, { ...attributes, endurance: attributes.endurance + 10 })).toBeGreaterThan(maxHpFor(96, attributes) * 1.08);
  });

  it('supports Lv.96, twelve slots and full mastery before the summit', () => {
    expect(applyFloorXp(75, 95, 0, xpForNext(95)).level).toBe(96);
    expect(skillSlotsFor(96)).toBe(12);
    const hit = (level: number, current: number) => gainFieldProficiency(level, {
      current, base: 0.9, challenge: 1.5, aptitude: 1, recent: {}, context: 'hunt',
    });
    expect(hit(75, 999.999).proficiency).toBe(1000);
    expect(hit(99, 990).gained).toBe(hit(100, 990).gained);
    expect(hit(1, 850).gained).toBeLessThan(hit(75, 850).gained / 100);
    expect(hit(1, 1000).proficiency).toBe(1000);
    expect(unlockedSwordSkills('oneHandedSword', 1000)).toHaveLength(12);
  });

  it('preserves monster levels and limits XP boosts for low-level guests', () => {
    const field = area('f1-west-field');
    expect(fieldMonster(field, MONSTERS.ruinKoboldTrooper!, 0.5).level).toBe(6);
    expect(killXpMultiplier(1, 6, 6)).toBe(1);
    expect(killXpMultiplier(75, 1, 84)).toBe(1);
    expect(killXpMultiplier(75, 96, 1)).toBe(1);
    expect(killXpMultiplier(75, 96, 84)).toBeGreaterThan(100);
    expect(() => applyFloorXp(1, 1, 0, -1)).toThrow();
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
    const state = makeState({ level: 12, weapon: 'ironSpear', prof: 80 });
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

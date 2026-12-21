import { describe, expect, it } from 'vitest';
import { getMonster } from '@aincrad/game-data';
import {
  applyXp, xpForNext, fieldMonster, baseDamage, battlePractice, practiceRate, attackPracticeRate, proficiencyStat, gainFieldProficiency, DEFAULT_POLICY, FieldPractice, fieldLimits, fieldGrowthScale, fieldXpScale, learnAttack,
  runCombat, simulateHunting, type AttackFamiliarity, type DefenseStyle,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

const boar = getMonster('frenzyBoar')!;
const west = area('f1-west-field');
const hunt = (level: number, prof: number, style: DefenseStyle = 'balanced', floor = 1, seed = 1) =>
  simulateHunting(makeState({ level, prof }), { ...west, floor, encounterChance: 1, surroundChance: 0 }, { ...DEFAULT_POLICY, defenseStyle: style, swordSkillId: 'slant' }, 1, seed);

describe('mastery and encounter-specific practice', () => {
  it('gradually slows field XP, with a higher threshold upstairs', () => {
    expect(fieldXpScale(1, 1)).toBe(1);
    expect(fieldXpScale(1, 6)).toBe(0.5);
    expect(fieldGrowthScale(1, 6)).toBe(0.5);
    expect(fieldGrowthScale(1, 11)).toBeCloseTo(0.1);
    expect(fieldXpScale(2, 6)).toBeGreaterThan(0.5);
    expect(fieldXpScale(1, 12)).toBeLessThan(0.1);
    expect(fieldXpScale(100, 100)).toBe(0);
    expect(applyXp(99, 0, 1e8)).toEqual({ level: 100, xp: 0, levelsGained: [100] });
    expect(fieldMonster(west, boar, 0).level).toBeCloseTo(0.95);
    expect(fieldMonster({ ...west, floor: 80 }, boar, 1).level).toBeCloseTo(1.05);
  });

  it('level raises HP without direct damage scaling or a level-up heal', () => {
    const a = simulateHunting({ ...makeState(), xp: xpForNext(1) - 1 }, { ...west, encounterChance: 1, surroundChance: 0 },
      { ...DEFAULT_POLICY, defenseStyle: 'balanced', swordSkillId: 'slant' }, 1, 1);
    const b = hunt(1, 0);
    expect(a.levelsGained.length).toBeGreaterThan(0);
    expect(a.state.hp).toBe(b.state.hp);
    expect(a.state.maxHp).toBe(b.state.maxHp);
    expect(a.damageTaken).toBe(b.damageTaken);
    expect(a.kills).toEqual(b.kills);
    const older = hunt(5, 0);
    expect(older.state.maxHp).toBeGreaterThan(a.state.maxHp);
    expect(older.damageTaken).toBe(a.damageTaken);
    expect(a.state.weaponSkill!.proficiency).toBeGreaterThan(older.state.weaponSkill!.proficiency);
    const s = makeState();
    const attack = (p: number) => baseDamage(s.weapon, s.attributes, p);
    expect(attack(100)).toBeGreaterThan(attack(0));
    expect(attack(100) - attack(0)).toBeGreaterThan(attack(300) - attack(200));
  });

  it('learns only the patterns actually faced and the habits actually used', () => {
    const result = (style: DefenseStyle) => {
      const sum: Record<string, number> = {};
      for (let seed = 1; seed <= 64; seed++) {
        const stats = hunt(5, 0, style, 1, seed).state.familiarity.practice!;
        for (const [key, value] of Object.entries(stats)) sum[key] = (sum[key] ?? 0) + value;
      }
      return sum;
    };
    const guard = result('guard');
    const evade = result('evade');
    const aggressive = result('aggressive');
    expect(guard.guarding!).toBeGreaterThan(evade.guarding ?? 0);
    expect(evade.evasion!).toBeGreaterThan(guard.evasion ?? 0);
    expect(aggressive.strength!).toBeGreaterThan(guard.strength!);
    expect(guard.reaction).toBeGreaterThan(0);
    expect(guard.anticipation).toBeGreaterThan(0);
    expect(guard.positioning).toBeUndefined(); // retired storage key
    const plant = { ...west, spawns: [{ monsterId: 'littleNepenthes', weight: 1 }] };
    const r = simulateHunting(makeState({ armorDef: 4 }), plant, DEFAULT_POLICY, 60, 9);
    expect(r.state.familiarity.practice!.spatialAwareness).toBeGreaterThan(0);
    expect(r.state.familiarity.practice!.positioning).toBeUndefined();
  });

  it('a scouting order for this species teaches observation, with no free technique or party credit', () => {
    const p = { ...DEFAULT_POLICY, monsterRules: [{ monsterId: boar.id, mode: 'scout' as const }] };
    const player = makeState();
    player.knowledge = { 'monster:frenzyBoar:sighted': 'observed' };
    const state = simulateHunting(player, west, p, 50, 21).state;
    const stats = state.familiarity.practice!;
    expect(stats.observation).toBeGreaterThan(0);
    expect(stats.concealment).toBeGreaterThan(0);
    expect(stats.skillExecution).toBeUndefined();
    expect(stats.cooperation).toBeUndefined();
    expect(state.familiarity.swordSkills).toBeUndefined();
  });

  it('caps evidence per opponent and awards whole points exactly once on crossing', () => {
    const s = makeState();
    const old = s.attributes.strength;
    const p = new FieldPractice(boar);
    for (let i = 0; i < 1000; i++) p.add('strength');
    s.familiarity.practice = { strength: 0.999 };
    p.apply(s.attributes, s.familiarity, 1);
    const points = s.familiarity.practice.strength!;
    expect(points).toBeGreaterThan(1);
    expect(points).toBeLessThan(1.01);
    expect(s.attributes.strength).toBe(old + 1);
    p.apply(s.attributes, s.familiarity, 1);
    expect(s.attributes.strength).toBe(old + 1);
    for (let i = 0; i < 20000; i++) p.apply(s.attributes, s.familiarity, 1);
    const near = s.familiarity.practice.strength!;
    expect(near).toBeCloseTo(fieldLimits(1).attributes * practiceRate(boar.stats, 'strength'), 6);
    expect(s.attributes.strength).toBe(old + Math.floor(near));
    p.apply(s.attributes, s.familiarity, 2);
    const higher = s.familiarity.practice.strength!;
    expect(higher).toBeGreaterThan(near);
    p.apply(s.attributes, s.familiarity, 1);
    expect(s.familiarity.practice.strength).toBe(higher);
  });

  it('keeps reflex and thrust defense trainable on floor one with no avatar budget left', () => {
    const run = (enemyLevel: number, floor: number, level: number, stats = boar.stats) => {
      const s = makeState({ level });
      const m = { ...boar, stats, level: enemyLevel, atk: enemyLevel * 7, hp: enemyLevel * 50 };
      const p = new FieldPractice(m);
      const prior = { value: 12, seen: 100 };
      s.familiarity.practice = { reaction: 5.9999, endurance: 4, strength: 4 };
      s.familiarity.directions = { thrust: { face: prior } };
      p.defend('thrust', 'parry', 0);
      p.add('strength');
      p.addAbility('memory');
      const initial = s.attributes.reaction;
      p.apply(s.attributes, s.familiarity, floor, level);
      const f = learnAttack(s.familiarity, { side: 'face', attack: { pattern: 'thrust', weapon: 'spear' } },
        8, fieldGrowthScale(floor, level), fieldLimits(floor).familiarity, m.sprite, m.stats);
      expect(f.directions!.thrust!.use).toBeUndefined();
      expect(f.directions!.charge).toBeUndefined();
      expect(s.attributes.reaction).toBe(initial + 1);
      return { reaction: f.practice!.reaction!, defense: f.directions!.thrust!.face!.value,
        memory: f.abilityPractice!.memory!.value, strength: f.practice!.strength! };
    };
    const low = run(1, 1, 1);
    expect(low.strength).toBe(4);
    expect(low.defense).toBeGreaterThan(12);
    const veteran = run(1, 1, 100);
    expect(veteran.strength).toBeGreaterThan(low.strength); // Only the veteran has avatar points left.
    const moved = run(1, 75, 100);
    const inflated = run(84, 75, 100);
    const fast = run(1, 1, 1, { ...boar.stats, quickness: 18 });
    expect(fast.reaction).toBeGreaterThan(low.reaction);
    expect(fast.defense).toBeGreaterThan(low.defense);
    expect(fast.memory).toBe(low.memory);
    const deceptive = run(1, 1, 1, { ...boar.stats, deception: 18 });
    expect(deceptive.memory).toBeGreaterThan(low.memory);
    expect(deceptive.reaction).toBe(low.reaction);
    for (const key of ['reaction', 'defense', 'memory'] as const) {
      expect(veteran[key]).toBe(low[key]);
      expect(moved[key]).toBe(low[key]);
      expect(inflated[key]).toBe(low[key]);
    }
  });

  it('distinguishes opponents of equal level and the action actually practiced', () => {
    const a = getMonster('ruinKoboldTrooper')!;
    const b = getMonster('ruinKoboldSentinel')!;
    expect(a.level).toBe(b.level);
    expect(practiceRate(a.stats, 'guarding')).toBeGreaterThan(practiceRate(b.stats, 'guarding'));
    expect(practiceRate(a.stats, 'reaction')).toBeLessThan(practiceRate(b.stats, 'reaction'));
    expect(attackPracticeRate(a.stats, 'thrust', 'face')).toBeLessThan(attackPracticeRate(b.stats, 'thrust', 'face'));
    expect(attackPracticeRate(a.stats, 'slam', 'face')).toBeGreaterThan(attackPracticeRate(b.stats, 'slam', 'face'));
    const s = makeState();
    const p = new FieldPractice(b);
    p.hit();
    p.apply(s.attributes, s.familiarity, 1);
    expect(s.familiarity.practice!.reaction).toBeUndefined();
  });

  it('rewards stronger floor variants through their stats, including above 20', () => {
    const original = { ...boar.stats };
    let last = [0, 0, 0];
    for (let floor = 1; floor <= 100; floor++) {
      const m = fieldMonster({ ...west, floor }, boar, 0.5);
      const gain = gainFieldProficiency(proficiencyStat(m.stats), {
        current: 500, base: 0.9, challenge: 1, recent: {}, context: 'test', aptitude: 1,
      });
      const now = [practiceRate(m.stats, 'reaction'), attackPracticeRate(m.stats, 'thrust', 'face'), gain.gained];
      now.forEach((value, i) => expect(value).toBeGreaterThan(last[i]!));
      last = now;
    }
    expect(boar.stats).toEqual(original);
    expect(hunt(1, 100, 'balanced', 75).state.weaponSkill!.proficiency)
      .toBeGreaterThan(hunt(1, 100, 'balanced', 1).state.weaponSkill!.proficiency);
  });

  it('slows weapon practice against weak opponents and preserves technique limits', () => {
    const prof = (start: number, floor = 1) => hunt(5, start, 'balanced', floor).state.weaponSkill!.proficiency;
    expect(prof(299)).toBeGreaterThan(299);
    expect(prof(299)).toBeLessThan(300);
    expect(prof(299) - 299).toBeLessThan(prof(0) / 10);
    expect(prof(330)).toBeGreaterThan(330);
    expect(prof(330, 2)).toBeGreaterThan(330);
    const learned: AttackFamiliarity = { patterns: {}, weapons: {}, swordSkills: { slant: { value: 11, seen: 5 } } };
    const train = (floor: number) => learnAttack(learned, { side: 'use', attack: { weapon: 'oneHandedSword', pattern: 'slash' },
      swordSkillId: 'slant' }, 8, 1, fieldLimits(floor).familiarity);
    expect(train(1).swordSkills!.slant).toEqual({ value: 11, seen: 6 });
    expect(train(2).swordSkills!.slant!.value).toBeGreaterThan(11);
  });

  it('credits tactical events to the actor once, independently of replay', () => {
    const r = runCombat(party('f1-e1'), []);
    const s = makeState();
    const settle = () => battlePractice(r.state, r.events, 'p1', 1, s.attributes, s.familiarity, s.weaponSkill!);
    const x = settle();
    expect(x).toEqual(settle());
    expect(s.familiarity.practice).toBeUndefined();
    expect(x.familiarity.practice!.accuracy).toBeGreaterThan(0);
    expect(x.skill?.proficiency).toBeGreaterThan(0);
    expect(s.weaponSkill?.proficiency).toBe(0);
    const uses = r.events.filter((e) => e.k === 'prep' && e.u === 'p1' && (e.act === 'skill' || e.act === 'attack'));
    expect(x.familiarity.weapons.oneHandedSword?.use?.seen).toBe(uses.length);
  });

  it('uses level differences only when replaying a pre-0.4 combat snapshot', () => {
    const init = party('f1-e1', { seed: 18 });
    const changed = structuredClone(init);
    for (const u of changed.combatants) if (u.side === 'ally') u.level += 10;
    expect(runCombat(changed, []).events).toEqual(runCombat(init, []).events);
    const rulesVersion = 'combat-0.3';
    expect(runCombat({ ...changed, rulesVersion }, []).events)
      .not.toEqual(runCombat({ ...init, rulesVersion }, []).events);
  });
});

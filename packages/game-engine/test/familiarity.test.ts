import { describe, expect, it } from 'vitest';
import { BALANCE, MONSTERS, getSwordSkill, playerAttack } from '@aincrad/game-data';
import {
  attackBonus, DEFAULT_POLICY, familiarityEffect, learnAttack, simulateHunting, simulateTraining,
  swordSkillEffect, type AttackFamiliarity,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const empty: AttackFamiliarity = { patterns: {}, weapons: {} };
const attrs = { ...makeState().attributes, observation: 8, anticipation: 8 };
const practice = {
  level: 1, xp: 0, attributes: attrs, familiarity: empty,
  skill: { id: 'rapier', proficiency: 0, recent: {} },
};
const cap = BALANCE.familiarity.trainingCap;
const expert = { value: BALANCE.familiarity.max, seen: 2000 };

describe('weapon skills and individual Sword Skills', () => {
  const sword = {
    ...practice, skill: { id: 'oneHandedSword', proficiency: 500, recent: {} },
    swordSkillId: 'slant',
  };
  const move = (id: string) => getSwordSkill(id)!;


  it('tracks one use per cast with one shared parent and independent technique ratings', () => {
    const f = simulateTraining(sword, 120, 1).familiarity;
    const slant = swordSkillEffect(f, move('slant'));
    expect(slant).toMatchObject({ uses: 120, rating: cap });
    expect(slant.startupMs).toBeLessThan(move('slant').startupMs);
    expect(slant.postMotionDelayMs).toBeLessThan(move('slant').postMotionDelayMs);
    expect(swordSkillEffect(f, move('vertical'))).toMatchObject({ uses: 0, rating: 1, startupMs: 570, postMotionDelayMs: 1010 });
    const second = simulateTraining({ ...sword, familiarity: f, opponentWeapon: 'oneHandedSword' }, 6, 1);
    const third = simulateTraining({ ...sword, familiarity: second.familiarity, swordSkillId: 'horizontalSquare' }, 7, 1).familiarity;
    expect(third.swordSkills?.horizontalSquare?.seen).toBe(7);
    expect(third.swordSkills?.slant).toEqual({ seen: 126, value: cap });
    expect(third.weapons.oneHandedSword?.use?.seen).toBe(133);
    expect(f.swordSkills?.slant?.seen).toBe(120);
  });

  it('counts the selected pattern and refuses unavailable moves', () => {
    const f = simulateTraining({ ...sword, swordSkillId: 'rageSpike' }, 10, 5).familiarity;
    expect(f.patterns.thrust?.seen).toBe(10);
    expect(f.patterns.slash).toBeUndefined();
    expect(simulateTraining({ ...sword, swordSkillId: undefined }, 12, 5).familiarity.swordSkills).toBeUndefined();
    for (const id of ['linear', 'vorpalStrike', 'unknown']) {
      expect(() => simulateTraining({ ...sword, swordSkillId: id }, 1, 5)).toThrow();
    }
  });

  it('credits only the chosen move in the field, through checkpoints, regardless of new unlocks', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
    // Start immediately below the real unlock boundary; the purpose here is
    // selection across an unlock and checkpoint, not a specific rate per bout.
    const state = makeState({ level: 4, prof: 79.75, weapon: 'ironSword' });
    expect(state.weaponSkill!.proficiency).toBeLessThan(80);
    const policy = { ...DEFAULT_POLICY, swordSkills: 'aggressive' as const, swordSkillId: 'slant' };
    const run = simulateHunting(state, field, policy, 30, 13);
    const first = simulateHunting(state, field, policy, 2, 13);
    const second = simulateHunting(first.state, field, policy, 28, first.rngState);
    expect(second.state).toEqual(run.state);
    const f = run.state.familiarity;
    expect(run.state.weaponSkill!.proficiency).toBeGreaterThan(80);
    expect(Object.keys(f.swordSkills!)).toEqual(['slant']);
    expect(f.swordSkills!.slant!.seen).toBeGreaterThan(0);
    expect(f.weapons.oneHandedSword!.use!.seen).toBeGreaterThan(f.swordSkills!.slant!.seen);
    const normal = simulateHunting({ ...state, weaponSkill: null }, field, policy, 30, 13);
    expect(normal.state.familiarity.swordSkills).toBeUndefined();
    expect(normal.state.familiarity.weapons.oneHandedSword!.use!.seen).toBeGreaterThan(0);
    const mismatched = simulateHunting({ ...state, weaponSkill: { ...state.weaponSkill!, id: 'rapier' } }, field, policy, 30, 13);
    expect(mismatched.state).toEqual(normal.state);
  });

  it('only prior mastery of the actual technique changes its exposure in combat', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1 };
    const state = makeState({ prof: 79 });
    const policy = { ...DEFAULT_POLICY, swordSkills: 'aggressive' as const, swordSkillId: 'slant' };
    let differences = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const run = (id: string) => simulateHunting({
        ...state, familiarity: { ...empty, swordSkills: id ? { [id]: expert } : {} },
      }, field, policy, 1, seed);
      const base = run('');
      const same = run('slant');
      const other = run('vertical');
      expect([other.rngState, other.damageTaken]).toEqual([base.rngState, base.damageTaken]);
      if (same.damageTaken < base.damageTaken) differences++;
    }
    expect(differences).toBeGreaterThan(0);
  });
});

describe('combat understanding', () => {
  it('solo practice teaches use and the action, never how to face the same weapon', () => {
    const f = simulateTraining(practice, 120, 5).familiarity;
    expect(f.weapons.rapier).toEqual({ use: { value: cap, seen: 120 } });
    expect(f.patterns.thrust).toEqual({ value: cap, seen: 120 });
    expect(f.patterns.slash).toBeUndefined();
    expect(empty).toEqual({ patterns: {}, weapons: {} });
    const otherThrust = attackBonus(f, playerAttack('spear'), 'use', 8);
    expect(otherThrust).toBeGreaterThan(0);
    expect(attackBonus(f, playerAttack('rapier'), 'use', 8)).toBeGreaterThan(otherThrust);
    expect(attackBonus(f, playerAttack('oneHandedSword'), 'use', 8)).toBe(0);
    expect(attackBonus(f, playerAttack('rapier'), 'face', 8)).toBe(attackBonus(f, playerAttack('spear'), 'face', 8));
  });

  it('sparring trains the opposite side without granting its use or skill proficiency', () => {
    const solo = simulateTraining(practice, 60, 77);
    const duel = simulateTraining({ ...practice, opponentWeapon: 'oneHandedSword' }, 60, 77);
    expect(duel.proficiency).toBe(solo.proficiency);
    expect(duel.rngState).toBe(solo.rngState);
    const f = duel.familiarity;
    expect(f.weapons.oneHandedSword?.face?.seen).toBe(60);
    expect(f.weapons.oneHandedSword?.use).toBeUndefined();
    expect(f.patterns.slash?.seen).toBe(60);
    expect(f.patterns.thrust?.seen).toBe(60);
    const mirrored = simulateTraining({ ...practice, opponentWeapon: 'rapier' }, 1, 77).familiarity;
    expect(mirrored.weapons.rapier?.face?.seen).toBe(1);
    expect(mirrored.weapons.rapier?.use?.seen).toBe(1);
    expect(mirrored.patterns.thrust?.seen).toBe(2);
  });

  it('shares only matching experience across new monster types and changed moves', () => {
    const boar = MONSTERS.frenzyBoar!;
    const wolf = MONSTERS.forestWolf!;
    const f: AttackFamiliarity = { patterns: { thrust: expert }, weapons: { fangs: { face: expert } } };
    const both = attackBonus(f, boar.attack, 'face', 8);
    const teeth = attackBonus(f, wolf.attack, 'face', 8);
    const thrust = attackBonus(f, playerAttack('spear'), 'face', 8);
    expect(teeth).toBeGreaterThan(0);
    expect(thrust).toBeGreaterThan(0);
    expect(both).toBeCloseTo(teeth + thrust);
    expect(attackBonus(f, boar.abilities[0]!.attack!, 'face', 8)).toBe(teeth);
    expect(attackBonus(f, playerAttack('spear', 'spearSweep'), 'face', 8)).toBe(0);
    expect(attackBonus(f, MONSTERS.ruinKoboldTrooper!.attack, 'face', 8)).toBe(0);
    expect(attackBonus(f, boar.attack, 'face', 16)).toBeGreaterThan(both);
  });

  it('uses actual actions, respects unarmed specials, and does not train on empty travel', () => {
    const spit = MONSTERS.littleNepenthes!.abilities[0]!.attack!;
    const f = learnAttack(empty, { side: 'face', attack: spit }, 8, 1);
    expect(f.weapons).toEqual({});
    expect(f.patterns.spray?.seen).toBe(1);
    const field = area('f1-west-field');
    const noFight = simulateHunting(makeState(), { ...field, encounterChance: 0 }, DEFAULT_POLICY, 40, 44);
    const { psyche, ...combat } = noFight.state.familiarity;
    expect(combat).toEqual(empty);
    // Time in the field still wears on the character (Phase 12), and nothing else does.
    expect(psyche!.stress).toBeCloseTo(40 * BALANCE.psyche.gain.perFieldBout, 6);
    const hunt = simulateHunting(makeState({ level: 6 }), field, DEFAULT_POLICY, 60, 11);
    const learned = hunt.state.familiarity;
    expect(learned.weapons.fangs?.face?.seen).toBeGreaterThan(0);
    const sources = Object.values(learned.sources!);
    expect(learned.weapons.fangs?.face?.seen).toBe(sources.reduce((n, v) => n + v.faced, 0));
    expect(learned.weapons.oneHandedSword?.use?.seen).toBe(sources.reduce((n, v) => n + v.basic + v.technique, 0));
    for (const [pattern, counts] of Object.entries(learned.sources!)) {
      expect(learned.patterns[pattern as keyof typeof learned.patterns]?.seen).toBe(counts.faced + counts.basic + counts.technique);
    }
    expect(learned.weapons.oneHandedSword?.face).toBeUndefined();
  });

  it('uses observation, diminishes returns and preserves high ratings in the training ground', () => {
    const action = { side: 'use', attack: playerAttack('rapier') } as const;
    const low = learnAttack(empty, action, 8, 1);
    const fast = learnAttack(empty, action, 14, 1);
    expect(fast.patterns.thrust!.value).toBeGreaterThan(low.patterns.thrust!.value);
    const next = learnAttack(low, action, 8, 1);
    expect(next.patterns.thrust!.value - low.patterns.thrust!.value).toBeLessThan(low.patterns.thrust!.value - 1);
    const mastery = { weapons: { rapier: { use: expert } }, patterns: { thrust: expert } };
    const trained = simulateTraining({ ...practice, familiarity: mastery }, 30, 4);
    expect(trained.familiarity.patterns.thrust?.value).toBe(expert.value);
    expect(learnAttack(mastery, action, 20, 1.5).weapons.rapier?.use?.value).toBe(expert.value);
    expect(familiarityEffect('pattern', low.patterns.thrust, 8)).toEqual({ rating: 1, hit: 0, evade: 0 });
  });

  it('changes actual combat rolls, but unrelated experience changes no combat outcome', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1 };
    const novice = makeState();
    const matched = { ...novice, familiarity: { weapons: { fangs: { face: expert } }, patterns: { thrust: expert } } };
    const unrelated = { ...novice, familiarity: { weapons: { axe: { face: expert } }, patterns: { spray: expert } } };
    let saved = 0;
    for (let seed = 0; seed < 100; seed++) {
      const a = simulateHunting(novice, field, DEFAULT_POLICY, 1, seed);
      const b = simulateHunting(matched, field, DEFAULT_POLICY, 1, seed);
      const c = simulateHunting(unrelated, field, DEFAULT_POLICY, 1, seed);
      expect([c.rngState, c.damageTaken, c.predictedEvades]).toEqual([a.rngState, a.damageTaken, a.predictedEvades]);
      if (b.predictedEvades && b.damageTaken < a.damageTaken) saved++;
    }
    expect(saved).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from 'vitest';
import { ATTRIBUTE_KEYS, WEAPON_TYPES } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import {
  ATTRIBUTE_EFFECTS, Rng, applyGrowth, applyXp, attributeTotal, deriveSeed, gainProficiency,
  generateGrowthOptions, maxHpFor, simulateTraining, skillSlotsFor, startingAttributes, xpForNext,
} from '../src/index.ts';

describe('rng', () => {
  it('is deterministic and resumable from persisted state', () => {
    const a = new Rng(42);
    const seq1 = [a.next(), a.next()];
    const saved = a.state;
    const third = a.next();
    const b = new Rng(42);
    expect([b.next(), b.next()]).toEqual(seq1);
    expect(new Rng(saved).next()).toBe(third);
  });
  it('derives distinct sub-seeds', () => {
    expect(deriveSeed(1, 2)).not.toBe(deriveSeed(1, 3));
  });
});

describe('xp', () => {
  it('carries excess xp across multiple levels', () => {
    const big = xpForNext(1) + xpForNext(2) + 7;
    const r = applyXp(1, 0, big);
    expect(r.level).toBe(3);
    expect(r.levelsGained).toEqual([2, 3]);
    expect(r.xp).toBe(7);
  });
});

describe('character creation', () => {
  it('gives every weapon the same attribute total', () => {
    const totals = WEAPON_TYPES.map((w) => attributeTotal(startingAttributes(w, new Rng(7))));
    expect(new Set(totals).size).toBe(1);
  });
  it('max HP consumes endurance', () => {
    const a = startingAttributes('mace', new Rng(1));
    expect(maxHpFor(1, { ...a, endurance: a.endurance + 5 })).toBeGreaterThan(maxHpFor(1, a));
  });
  it('slots grow with level', () => {
    expect(skillSlotsFor(1)).toBe(2);
    expect(skillSlotsFor(6)).toBe(3);
  });
});

describe('growth packages', () => {
  it('produces three distinct archetypes with equal value', () => {
    for (let seed = 0; seed < 200; seed++) {
      const opts = generateGrowthOptions(new Rng(seed));
      expect(opts).toHaveLength(3);
      expect(new Set(opts.map((o) => o.archetype)).size).toBe(3);
      expect(new Set(opts.map((o) => o.value)).size).toBe(1);
    }
  });
  it('is reproducible from the same seed (no regeneration drift)', () => {
    expect(generateGrowthOptions(new Rng(99))).toEqual(generateGrowthOptions(new Rng(99)));
  });
  it('applies exactly the chosen deltas', () => {
    const a = startingAttributes('rapier', new Rng(3));
    const [pkg] = generateGrowthOptions(new Rng(5));
    const b = applyGrowth(a, pkg!);
    expect(attributeTotal(b) - attributeTotal(a)).toBe(pkg!.value);
  });
});

describe('proficiency', () => {
  const base = { base: 3, challenge: 1, cap: 1000, aptitude: 1, context: 'x', recent: {} };
  it('has diminishing returns as proficiency rises', () => {
    const low = gainProficiency({ ...base, current: 10 }).gained;
    const high = gainProficiency({ ...base, current: 800 }).gained;
    expect(high).toBeLessThan(low * 0.2);
  });
  it('penalises repeating the same context', () => {
    let recent = {};
    const first = gainProficiency({ ...base, current: 100, recent }).gained;
    for (let i = 0; i < 40; i++) recent = gainProficiency({ ...base, current: 100, recent }).recent;
    const repeated = gainProficiency({ ...base, current: 100, recent }).gained;
    const fresh = gainProficiency({ ...base, current: 100, recent, context: 'y' }).gained;
    expect(repeated).toBeLessThan(first * 0.7);
    expect(fresh).toBeCloseTo(first, 5);
  });
  it('respects contextual caps', () => {
    const r = gainProficiency({ ...base, current: 149.9, cap: 150, base: 100 });
    expect(r.proficiency).toBe(150);
    expect(gainProficiency({ ...base, current: 150, cap: 150 }).gained).toBe(0);
  });
});

describe('training simulation', () => {
  const attrs = startingAttributes('oneHandedSword', new Rng(11));
  const state = { level: 1, xp: 0, attributes: attrs, familiarity: { patterns: {}, weapons: {} }, skill: { id: 'oneHandedSword', proficiency: 0, recent: {} } };
  it('is deterministic: one pass of N bouts equals two passes of N/2', () => {
    const whole = simulateTraining(state, 200, 1234);
    const h1 = simulateTraining(state, 100, 1234);
    const h2 = simulateTraining(
      { ...state, level: h1.level, xp: h1.xp, familiarity: h1.familiarity, skill: { ...state.skill, proficiency: h1.proficiency, recent: h1.recent } },
      100, h1.rngState,
    );
    expect(h2.level).toBe(whole.level);
    expect(h2.xp).toBe(whole.xp);
    expect(h2.familiarity).toEqual(whole.familiarity);
    expect(h2.proficiency).toBeCloseTo(whole.proficiency, 9);
    expect(h2.rngState).toBe(whole.rngState);
  });
  it('stops granting XP at the training cap and proficiency at the dummy cap', () => {
    const r = simulateTraining(state, 20000, 1);
    expect(r.level).toBe(BALANCE.training.xpLevelCap);
    expect(r.xpCapped).toBe(true);
    expect(r.proficiency).toBeLessThanOrEqual(BALANCE.training.proficiencyCap);
  });
  it('reports sword skill unlocks', () => {
    const r = simulateTraining(state, 3000, 1);
    expect(r.unlocks.map((u) => u.swordSkillId)).toContain('vertical');
  });
});

describe('attribute contract', () => {
  it('every attribute has at least one simulation consumer', () => {
    for (const k of ATTRIBUTE_KEYS) expect(ATTRIBUTE_EFFECTS[k].length).toBeGreaterThan(0);
  });
});

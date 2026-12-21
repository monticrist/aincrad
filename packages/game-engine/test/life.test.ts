import { describe, expect, it } from 'vitest';
import { LIFE, MATERIAL_LABELS, MEALS, RECIPES, getItem, getSkill, lifeGrowth, lifePercent } from '@aincrad/game-data';
import { simulateHunting } from '../src/index.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

describe('workshop progression', () => {
  it('has valid materials, equipment and a starter path for every discipline', () => {
    expect(new Set(RECIPES.map(r => r.id)).size).toBe(RECIPES.length);
    for (const s of LIFE) {
      expect(getSkill(s.id)?.kind).toBe('life');
      expect(lifePercent(s.id)).toBe(0);
      expect(lifePercent(s.id, 0)).toBe(s.min);
      expect(lifePercent(s.id, 1000)).toBe(s.max);
      expect(RECIPES.some(r => r.skill === s.id && !r.need)).toBe(true);
      if (s.proof) expect(getItem(s.proof)?.stackable).toBe(true);
    }
    for (const r of RECIPES) {
      for (const id of Object.keys(r.inputs)) {
        expect(getItem(id)?.stackable).toBe(true);
        expect(MATERIAL_LABELS[id]).toBe(getItem(id)?.nameKo);
      }
      expect(getItem(r.output)).toBeDefined();
      expect(lifeGrowth(r.need, r, 24)).toBe(lifeGrowth(lifeGrowth(r.need, r, 7), r, 17));
      expect(lifeGrowth(999.99, r, 24)).toBe(1000);
    }
    for (const meal of MEALS) expect(RECIPES.some(r => r.output === meal.id)).toBe(true);
  });

  it('changes prolonged field stress only with cooking actually equipped', () => {
    const field = { ...area('f1-west-field'), encounterChance: 0 };
    const state = makeState({});
    const run = (life: typeof state.life) => simulateHunting({ ...state, life }, field, NO_POLICY, 10, 11).psyche.stressGained;
    expect(run({})).toBe(run(undefined));
    expect(run({ cooking: 0 })).toBeCloseTo(run({}) * 0.85);
    expect(run({ cooking: 1000 })).toBeCloseTo(run({}) * 0.65);
  });
});

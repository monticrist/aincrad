import { describe, expect, it } from 'vitest';
import { ABILITY_CATALOG, ACTIVE_ABILITY_IDS, ATTRIBUTE_KEYS } from '@aincrad/shared';
import { abilityBonus, advanceAbility } from '../src/abilityPractice.ts';
import { DEFAULT_POLICY, simulateHunting } from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

describe('expanded character abilities', () => {
  it('preserves all original IDs and exactly one display row per ability', () => {
    const all = ABILITY_CATALOG.flatMap(g => g.abilities);
    expect(ABILITY_CATALOG).toHaveLength(9);
    expect(all).toHaveLength(72);
    expect(new Set(all.map(a => a.id)).size).toBe(72);
    expect(all.filter(a => a.kind === 'attribute').map(a => a.id).sort()).toEqual([...ATTRIBUTE_KEYS].sort());
    expect(all.filter(a => a.kind === 'utility').map(a => a.id).sort()).toEqual(['hiding', 'searching']);
    expect(all.filter(a => a.kind === 'active').map(a => a.id).sort()).toEqual([...ACTIVE_ABILITY_IDS].sort());
    expect(all.filter(a => a.kind === 'planned')).toHaveLength(47);
  });
  it('is bounded, monotonic and compatible with an absent mastery record', () => {
    expect(abilityBonus(undefined, 'tracking')).toBe(0);
    expect(advanceAbility(undefined, 0, 1, 10, 1)).toBeUndefined();
    const novice = advanceAbility(undefined, 1, 1, 10, 1)!;
    expect(novice.value).toBeGreaterThan(0);
    expect(novice.encounters).toBe(1);
    const near = advanceAbility({ value: 9.9, encounters: 3 }, 1, 1, 10, 1)!;
    expect(near.value - 9.9).toBeLessThan(novice.value);
    expect(advanceAbility({ value: 20, encounters: 2 }, 1, 1, 10, 1)?.value).toBe(20);
    expect(abilityBonus({ tracking: { value: 50, encounters: 20 } }, 'tracking')).toBeLessThan(0.06);
    expect(abilityBonus({ tracking: { value: 10, encounters: 20 } }, 'tracking')).toBeGreaterThan(0);
  });
  it('trains tracking and intuition through actual scouting, not replay generation', () => {
    const initial = makeState();
    const west = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
    const policy = { ...DEFAULT_POLICY, engage: 'scout' as const, scoutFocus: 'monster' as const };
    const a = simulateHunting(initial, west, policy, 12, 21);
    const b = simulateHunting(initial, west, policy, 12, 21, { traceBouts: 12 });
    expect(a.state.familiarity.abilityPractice).toEqual(b.state.familiarity.abilityPractice);
    expect(a.state.familiarity.abilityPractice?.tracking?.value).toBeGreaterThan(0);
    expect(a.state.familiarity.abilityPractice?.intuition?.value).toBeGreaterThan(0);
    expect(initial.familiarity.abilityPractice).toBeUndefined();
    const regular = simulateHunting(makeState(), west, DEFAULT_POLICY, 1, 21);
    expect(regular.state.familiarity.abilityPractice?.tracking).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { ABILITY_CATALOG, ACTIVE_ABILITY_IDS, ATTRIBUTE_KEYS } from '@aincrad/shared';
import { abilityBonus, advanceAbility, analysisBonus, openingMargin, potionCommitmentMs, shouldRestrain } from '../src/abilityPractice.ts';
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
    expect(all.filter(a => a.kind === 'planned')).toHaveLength(40);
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
  it('limits knowledge and tactical improvements to supported contexts', () => {
    const master = { analysis: { value: 50, encounters: 1 }, openingRecognition: { value: 50, encounters: 1 },
      attackRestraint: { value: 50, encounters: 1 }, resourceManagement: { value: 50, encounters: 1 } };
    expect(analysisBonus(master, undefined)).toBe(0);
    expect(analysisBonus(master, 'verified')).toBe(0);
    expect(analysisBonus(master, 'observed')).toBeGreaterThan(0);
    expect(openingMargin(master, undefined, 400, -100)).toBe(300);
    expect(openingMargin(master, 'inferred', 400, -100)).toBeLessThan(300);
    expect(shouldRestrain(master, 'balanced', 0.45, false, true, true)).toBe(true);
    expect(shouldRestrain(undefined, 'balanced', 0.45, false, true, true)).toBe(false);
    expect(shouldRestrain(master, 'aggressive', 0.45, false, true, true)).toBe(false);
    expect(shouldRestrain(master, 'balanced', 0.45, true, true, true)).toBe(false);
    expect(shouldRestrain(master, 'balanced', 0.45, false, true, false)).toBe(false);
    expect(potionCommitmentMs(undefined, 1500, 250)).toBe(1500);
    expect(potionCommitmentMs(master, 1500, 250)).toBe(1000);
  });
  it('credits actual area surveying, never passive waiting or monster-only scouting', () => {
    const initial = makeState();
    const west = { ...area('f1-west-field'), encounterChance: 0 };
    const policy = { ...DEFAULT_POLICY, engage: 'scout' as const, scoutFocus: 'area' as const };
    const a = simulateHunting(initial, west, policy, 20, 21);
    const b = simulateHunting(initial, west, policy, 20, 21, { traceBouts: 20 });
    expect(a.state.familiarity.abilityPractice?.navigation?.value).toBeGreaterThan(0);
    expect(a.state.familiarity.abilityPractice).toEqual(b.state.familiarity.abilityPractice);
    const tracking = simulateHunting(initial, west, { ...policy, scoutFocus: 'monster' }, 20, 21);
    expect(tracking.state.familiarity.abilityPractice?.navigation).toBeUndefined();
    const regular = simulateHunting(initial, west, DEFAULT_POLICY, 20, 21);
    expect(regular.state.familiarity.abilityPractice?.navigation).toBeUndefined();
    expect(initial.familiarity.abilityPractice).toBeUndefined();
  });
  it('trains risk assessment only under a cautious search policy with actual surround risk', () => {
    const west = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0.01 };
    const initial = makeState();
    const a = simulateHunting(initial, west, { ...DEFAULT_POLICY, groupSearch: 'cautious' }, 1, 21);
    const b = simulateHunting(initial, west, DEFAULT_POLICY, 1, 21);
    expect(a.state.familiarity.abilityPractice?.riskAssessment?.value).toBeGreaterThan(0);
    expect(b.state.familiarity.abilityPractice?.riskAssessment).toBeUndefined();
  });
});

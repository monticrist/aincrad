import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, confidenceFor, factKind, simulateHunting, tradedObservations } from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

describe('knowledge fragments', () => {
  it('classifies fragment ids and earns confidence by repeated observation', () => {
    expect(factKind('map:f1-west-field:visited')).toBe('visited');
    expect(factKind('map:f1-west-field:3.2')).toBe('cell');
    expect(factKind('monster:frenzyBoar:ability:charge')).toBe('ability');
    expect(factKind('monster:koboldLord:phase:weapon')).toBe('phase');
    expect(factKind('monster:frenzyBoar:nonsense')).toBeNull();
    expect(confidenceFor('monster:frenzyBoar:interval', 1)).toBe('observed');
    expect(confidenceFor('monster:frenzyBoar:interval', 3)).toBe('inferred');
    expect(confidenceFor('monster:frenzyBoar:interval', 12)).toBe('verified');
  });

  it('caps traded knowledge below verified (heard, not seen)', () => {
    expect(tradedObservations('monster:frenzyBoar:interval', 50)).toBe(11);
    expect(confidenceFor('monster:frenzyBoar:interval', tradedObservations('monster:frenzyBoar:interval', 50))).toBe('inferred');
    expect(tradedObservations('monster:frenzyBoar:interval', 2)).toBe(2);
  });

  it('hunting explores map cells and records monster facts with counts', () => {
    const r = simulateHunting(makeState({ level: 3, potions: 5 }), { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 }, DEFAULT_POLICY, 5, 9);
    const scout = (focus: 'area' | 'monster') => simulateHunting(makeState({ armorDef: 25 }), area('f1-west-field'),
      { ...DEFAULT_POLICY, engage: 'scout', scoutFocus: focus }, 240, 9);
    const map = scout('area');
    const tracking = scout('monster');
    const cells = (f: typeof r) => f.fragments.filter(id => factKind(id) === 'cell');
    expect(cells(map).length).toBeGreaterThan(10);
    expect(cells(tracking)).toHaveLength(0);
    expect(tracking.observations['monster:frenzyBoar:interval']).toBeGreaterThan(map.observations['monster:frenzyBoar:interval'] ?? 0);
    const ids = Object.keys(r.observations);
    for (const f of ['sighted', 'habitat:f1-west-field', 'attack', 'interval', 'defense']) {
      expect(r.observations[`monster:frenzyBoar:${f}`]).toBeGreaterThan(0);
    }
    expect(r.observations['monster:frenzyBoar:defense']).toBe(r.kills.frenzyBoar);
    // every fragment observed appears in the unique list too
    expect(new Set(r.fragments)).toEqual(new Set(ids));
  });

  it('knowing the recovery window finds more openings for Sword Skills', () => {
    const uses = (knowledge: Record<string, 'verified'> | undefined) => {
      let n = 0;
      for (let s = 0; s < 30; s++) {
        const st = { ...makeState({ level: 6, potions: 5, prof: 100 }), knowledge };
        const r = simulateHunting(st, area('f1-labyrinth-outskirts'), { ...DEFAULT_POLICY, swordSkills: 'opportunistic' }, 40, s, { traceBouts: 40 });
        n += r.trace.flatMap((b) => b.ev).filter((e) => (e.k === 'hit' || e.k === 'miss') && e.ss).length;
      }
      return n;
    };
    expect(uses({ 'monster:ruinKoboldTrooper:interval': 'verified' })).toBeGreaterThan(uses(undefined) * 1.1);
  });
});

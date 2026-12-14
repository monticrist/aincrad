import { describe, expect, it } from 'vitest';
import { runCombat } from '../src/combat.ts';
import { raid } from './combat.helpers.ts';

describe('floor boss (M5)', () => {
  it('phases fire once each, in order: reinforcements, then the weapon change with a leap that lands on the target', () => {
    const r = runCombat(raid('f1-boss', 3, { seed: 3, level: 9 }), [], 3000);
    const phases = r.events.filter((e) => e.k === 'phase');
    expect(phases.map((e) => e.k === 'phase' && e.phase)).toEqual(['guards', 'weapon']);
    const guardsAt = phases[0]!.t;
    expect(r.events.filter((e) => e.k === 'summon' && e.t === guardsAt)).toHaveLength(2);
    const boss = r.state.units.find((u) => u.monsterId === 'koboldLord')!;
    expect(boss.abilities.map((a) => a.id)).toEqual(['lordLeap']);
    const leaps = r.events.filter((e) => e.k === 'telegraph' && e.ability === 'lordLeap');
    for (const l of leaps) if (l.k === 'telegraph') expect(l.t).toBeGreaterThan(phases[1]!.t);
    expect(r.state.observations['monster:koboldLord:phase:weapon']).toBe(1);
  });

  it('a single party cannot carry the boss; a three-party raid usually wins', () => {
    let solo = 0;
    let three = 0;
    for (let seed = 1; seed <= 6; seed++) {
      if (runCombat(raid('f1-boss', 1, { seed, level: 9 }), [], 3000).state.outcome === 'won') solo++;
      if (runCombat(raid('f1-boss', 3, { seed, level: 9 }), [], 3000).state.outcome === 'won') three++;
    }
    expect(solo).toBe(0);
    expect(three).toBeGreaterThanOrEqual(5);
  });

  it('a raid-scope command reaches every party after the transition', () => {
    const init = raid('f1-boss', 2, { seed: 1, level: 9 });
    const r = runCombat(init, [{ atTick: 5, seq: 1, issuerAccountId: 'x', scope: { kind: 'raid' }, category: 'formation', directiveId: 'spread' }], 200);
    expect(r.state.tactics.A!.formation).toBe('spread');
    expect(r.state.tactics.B!.formation).toBe('spread');
  });
});

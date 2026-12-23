import { describe, expect, it } from 'vitest';
import { CALIBRATION_RULES_VERSION } from '../src/calibration.ts';
import { COMBAT_RULES_VERSION, copyCombat, initCombat, stepCombat, type CombatInit, type CombatState } from '../src/combat.ts';
import { bossRaid, PARTY6, type BossTrial } from './boss.helpers.ts';
import { party } from './combat.helpers.ts';

/** Every record and list to be found in `value`. */
function recordsOf(value: unknown, found = new Set<object>()): Set<object> {
  if (typeof value !== 'object' || value === null || found.has(value)) return found;
  found.add(value);
  for (const part of Object.values(value)) recordsOf(part, found);
  return found;
}
/** Whoever writes to a frozen record gets an error (every module is strict code). */
const freeze = (records: Iterable<object>) => { for (const part of records) Object.freeze(part); };

/** A raid whose boss is about to call its first guards. */
function raid(rules: BossTrial['rules'], parties = 2): CombatInit {
  const init = bossRaid({ parties, npcs: PARTY6, seed: 11, rules });
  for (const c of init.combatants) if (c.monsterId === 'koboldLord') c.hp = Math.round(c.maxHp * 0.76);
  return init;
}
const RULES = ['combat-1.0', 'combat-1.1', 'combat-1.2', 'combat-1.3', 'combat-1.4', 'combat-1.5', 'combat-1.6', 'combat-1.7', 'combat-1.8', 'combat-1.9'] as const;
const BATTLES: [string, () => CombatInit][] = [
  [COMBAT_RULES_VERSION, () => party('f1-boss', { seed: 3 })],
  ...RULES.map((rules): [string, () => CombatInit] => [rules, () => raid(rules)]),
];

describe('a copy of a battle', () => {
  it.each(BATTLES)('goes on just as the battle would, and neither notices the other (%s)', (_, set) => {
    const init = set(), state = initCombat(init);
    stepCombat(init, state, [], 300);
    const before = JSON.stringify(state);
    const copy = copyCombat(state);
    expect(copy).toEqual(state);
    const events = stepCombat(init, copy, [], 700);
    expect(events.length).toBeGreaterThan(20);
    expect(JSON.stringify(state)).toBe(before);
    expect(stepCombat(init, state, [], 700)).toEqual(events);
    expect(state).toEqual(copy);
  });

  it.each(BATTLES)('shares with it only what no battle ever writes to (%s)', (_, set) => {
    const init = set(), plain = initCombat(init);
    let state: CombatState = initCombat(init), shared = 0;
    for (let t = 100; t <= 800; t += 100) {
      stepCombat(init, state, [], t);
      const copy = copyCombat(state), own = recordsOf(copy);
      const both = [...recordsOf(state)].filter((part) => own.has(part));
      freeze(both);
      shared = Math.max(shared, both.length);
      state = copy;
    }
    expect(shared).toBeGreaterThan(init.combatants.length);
    stepCombat(init, plain, [], 800);
    expect(state).toEqual(plain);
  });
});

describe('a battle being fought', () => {
  it('never writes to what it was set out with', () => {
    const init = raid(CALIBRATION_RULES_VERSION), kept = structuredClone(init);
    freeze(recordsOf(init));
    const orders = [
      { atTick: 40, seq: 1, issuerAccountId: 'a', scope: { kind: 'raid' as const }, category: 'offense' as const, directiveId: 'focus' },
      { atTick: 200, seq: 2, issuerAccountId: 'a', scope: { kind: 'party' as const, partyId: 'A' }, category: 'defense' as const, directiveId: 'counter' },
    ];
    const frozen = initCombat(init), plain = initCombat(kept);
    expect(stepCombat(init, frozen, orders, 700)).toEqual(stepCombat(kept, plain, orders, 700));
    expect(frozen).toEqual(plain);
  });

  // Not a matter of taste: reading a field of a fighter costs several times as much once fighters come in more than a few
  // builds, and a full raid reads them some hundred thousand times a tick.
  it('keeps all its fighters records of one and the same build, those that are called in too', () => {
    const init = raid(CALIBRATION_RULES_VERSION), state = initCombat(init);
    const build = Object.keys(state.units[0]!), first = state.units.length;
    for (let t = 50; t <= 900; t += 50) {
      stepCombat(init, state, [], t);
      for (const u of state.units) expect(Object.keys(u), `${u.id} at ${t}`).toEqual(build);
      for (const u of copyCombat(state).units) expect(Object.keys(u), `the copy of ${u.id} at ${t}`).toEqual(build);
    }
    expect(state.units.length).toBeGreaterThan(first);
    // enough was going on to have added a field, had one been left out
    for (const field of ['cue', 'regeneration', 'poise', 'attention', 'flow'] as const) expect(state.units.some((u) => u[field] !== undefined), field).toBe(true);
  });
});

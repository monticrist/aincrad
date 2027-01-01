import { describe, expect, it } from 'vitest';
import { HUNTING_AREAS, NPC_ADVENTURERS, STYLES } from '@aincrad/game-data';
import type { FeatureId } from '@aincrad/shared';
import { GUARD_RULES_VERSION, STARTING_POLICY, npcAlly, simulateHunting, type HuntState, type HuntingPolicy } from '../src/index.ts';
import type { Confidence } from '../src/knowledge.ts';
import { liveState } from './hunting-helpers.ts';

/**
 * What 'hunt-2' changed about openings and the Switch (A50). `before`: the same hunt on the rules until then. Both by what a fight
 * cost in nerves in those days: what it costs since 'hunt-4' (A87) is looked at in rest.test.ts.
 */
const RUINS = 'f1-labyrinth-outskirts', WEST = 'f1-west-field';
const before = (s: HuntState): HuntState => ({ ...s, combatRules: GUARD_RULES_VERSION });
const hunter = (o: { features?: FeatureId[]; interval?: Confidence; weapon?: string } = {}): HuntState => ({
  ...liveState({ level: 5, prof: 120, weapon: o.weapon ?? 'ironSword', armorDef: 3, potions: 5 }),
  combatRules: 'hunt-3',
  ...(o.features && { features: o.features }),
  ...(o.interval && { told: Object.fromEntries(['ruinKoboldTrooper', 'frenzyBoar', 'dustElemental'].map((id) => [`monster:${id}:interval`, o.interval!])) }),
});

/** What all this was written against: the two grounds with those who lived there then. Others have joined them since (A86). */
const GROUND = {
  [WEST]: { ...HUNTING_AREAS[WEST]!, spawns: [
    { monsterId: 'frenzyBoar', weight: 0.75, with: [{ monsterId: 'greenWorm', chance: 0.25 }] },
    { monsterId: 'greenWorm', weight: 0.25, with: [{ monsterId: 'frenzyBoar', chance: 0.35 }] },
  ] },
  [RUINS]: { ...HUNTING_AREAS[RUINS]!, spawns: [
    { monsterId: 'ruinKoboldTrooper', weight: 0.75, with: [{ monsterId: 'koboldSlinger', chance: 0.45 }] },
    { monsterId: 'koboldSlinger', weight: 0.25, with: [{ monsterId: 'ruinKoboldTrooper', chance: 0.6 }] },
  ] },
};

/** many short hunts of the same hunter, summed */
function sum(state: HuntState, areaId: string, policy: Partial<HuntingPolicy> = {}, n = 60, bouts = 120) {
  const s = { kills: 0, xp: 0, deaths: 0, uses: 0, bouts: 0 };
  for (let i = 1; i <= n; i++) {
    const r = simulateHunting(state, GROUND[areaId]!, { ...STARTING_POLICY, ...policy }, bouts, i * 7919);
    s.kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    s.xp += r.xpGained; s.bouts += r.boutsUsed; s.deaths += +(r.outcome === 'dead');
    for (const [id, a] of Object.entries(r.attackStats)) if (id) s.uses += a.uses;
  }
  return { ...s, rate: s.kills / s.bouts };
}

describe('hunt-2: the wind-up is an opening', () => {
  it('"openings only" uses techniques with a sword and a rapier, and with the slow mace once the enemy\'s rhythm is known', () => {
    const uses = (weapon: string, interval?: Confidence) => sum(hunter({ weapon, interval }), RUINS, { swordSkills: 'opportunistic' }, 30).uses;
    for (const weapon of ['ironSword', 'ironRapier']) expect(uses(weapon)).toBeGreaterThan(10);
    // It takes longer to swing than a common wind-up lasts: only whoever sees that coming is in time.
    expect(uses('ironMace', 'inferred')).toBeGreaterThan(10);
  });

  it('is no trap for a light weapon: a stab that cannot stop the blow is not thrown into it', () => {
    const exposed = (swordSkills: HuntingPolicy['swordSkills']) => {
      let uses = 0, countered = 0;
      for (let i = 1; i <= 40; i++) for (const [id, a] of Object.entries(simulateHunting(hunter({ weapon: 'ironDagger' }), GROUND[RUINS]!,
        { ...STARTING_POLICY, swordSkills }, 120, i * 7919).attackStats)) if (id) { uses += a.uses; countered += a.countered; }
      return countered / uses;
    };
    expect(exposed('opportunistic')).toBeLessThan(exposed('aggressive') * 0.25);
  });

  it('whoever would rather wait no longer falls behind for it', () => {
    for (const areaId of [WEST, RUINS]) {
      const patient = hunter({ features: ['analyst'] });
      const now = sum(patient, areaId), then = sum(before(patient), areaId), plain = sum(hunter(), areaId);
      expect(now.rate).toBeGreaterThan(then.rate * 1.1);
      expect(now.rate).toBeGreaterThan(plain.rate * 0.85);
    }
  });

  it('knowing how often the enemy strikes makes the waiting worth more', () => {
    const blind = sum(hunter({ features: ['analyst'] }), RUINS), told = sum(hunter({ features: ['analyst'], interval: 'inferred' }), RUINS);
    expect(told.uses).toBeGreaterThan(blind.uses * 1.5);
    expect(told.rate).toBeGreaterThan(blind.rate);
  });

  it('leaves everybody else exactly as they were: alone, "balanced", without such a trait', () => {
    for (const interval of [undefined, 'verified'] as const) for (let seed = 1; seed <= 12; seed++) {
      const s = hunter({ interval }), run = (x: HuntState) => simulateHunting(x, GROUND[RUINS]!, STARTING_POLICY, 60, seed * 31, { traceBouts: 60 });
      const now = run(s), then = run(before(s));
      expect({ ...now, state: { ...now.state, combatRules: '' } }).toEqual({ ...then, state: { ...then.state, combatRules: '' } });
    }
  });

  it('does not depend on how the hunt is settled', () => {
    const team = { role: 'striker' as const, leader: true, allies: ['npc-tank-1', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((x) => x.id === id)!)) };
    for (const s of [hunter({ features: ['opportunist'], interval: 'verified' }), { ...hunter({ features: ['analyst'] }), party: team }]) for (let seed = 1; seed <= 5; seed++) {
      const policy = { ...STARTING_POLICY, tempo: 'disciplined' as const };
      const whole = simulateHunting(s, GROUND[RUINS]!, policy, 40, seed);
      let state = s, rng = seed, xp = 0, left = 40;
      while (left > 0) {
        const r = simulateHunting(state, GROUND[RUINS]!, policy, Math.min(left, 7), rng);
        state = r.state; rng = r.rngState; xp += r.xpGained; left -= r.boutsUsed;
        if (r.outcome !== 'continue') break;
      }
      expect(xp).toBe(whole.xpGained);
      expect(rng).toBe(whole.rngState);
      expect(state).toEqual(whole.state);
    }
  });
});

describe('hunt-2: the Switch', () => {
  const pair = (combatRules: string | undefined, seed: number, tempo: HuntingPolicy['tempo'] = 'disciplined') => {
    const ally = { ...npcAlly(NPC_ADVENTURERS.find((x) => x.id === 'npc-striker-2')!), chain: ['slant'] };
    const s = { ...hunter(), ...(combatRules && { combatRules }), party: { role: 'striker' as const, leader: true, allies: [ally] } };
    return simulateHunting(s, { ...GROUND[RUINS]!, encounterChance: 1, surroundChance: 0 }, { ...STARTING_POLICY, tempo, chain: ['slant'] }, 12, seed, { traceBouts: 12 });
  };

  it('a prepared second technique rocks the enemy again, though it has only just been staggered', () => {
    const total = (rules?: string) => { let breaks = 0, linked = 0; for (let i = 1; i <= 60; i++) { const r = pair(rules, i * 97); breaks += r.poiseBreaks ?? 0; linked += r.linkedHits; } return { breaks, linked }; };
    const now = total(), then = total(GUARD_RULES_VERSION);
    expect(now.linked).toBeGreaterThan(50);
    expect(now.breaks).toBeGreaterThan(then.breaks * 1.2);
  });

  it('relieves the first of the post-motion where the two keep time together, and only there', () => {
    // from a prepared Switch to the next thing its caller does
    const free = (rules: string | undefined, tempo: HuntingPolicy['tempo']) => {
      let ms = 0, n = 0;
      for (let i = 1; i <= 80; i++) for (const { ev } of pair(rules, i * 97, tempo).trace) for (const [k, e] of ev.entries()) {
        if (e.k !== 'switch' || !e.prepared) continue;
        const next = ev.slice(k + 1).find((x) => (e.from === 0 ? x.k === 'act' : x.k === 'ally' && x.i === e.from));
        if (next) { ms += next.t - e.t; n++; }
      }
      expect(n).toBeGreaterThan(100);
      return ms / n;
    };
    expect(free(undefined, 'disciplined')).toBeLessThan(free(GUARD_RULES_VERSION, 'disciplined') - 200);
    // each for themselves it stays a quarter of a second: all of it had six hunters die twice as often
    expect(Math.abs(free(undefined, 'efficient') - free(GUARD_RULES_VERSION, 'efficient'))).toBeLessThan(100);
  });

  it('the styles made to hold the enemy up on the way out do so', () => {
    // One and the same fight, with and without what the style does there, up to the enemy's first blow after a technique of this
    // hunter has handed over. Stepping in front of a companion is a Switch too, but none that the style has a part in.
    const style = STYLES.find((s) => s.id === 'maceStun') as { switchOut?: { stagger?: number } }, out = style.switchOut, held = out!.stagger!;
    const ally = { ...npcAlly(NPC_ADVENTURERS.find((x) => x.id === 'npc-striker-2')!), chain: ['slant'] };
    const s: HuntState = { ...hunter({ weapon: 'ironMace' }), party: { role: 'striker', leader: true, allies: [ally] } };
    const first = (seed: number, switchOut: typeof out) => {
      style.switchOut = switchOut;
      const r = simulateHunting(s, { ...GROUND[RUINS]!, encounterChance: 1, surroundChance: 0 },
        { ...STARTING_POLICY, style: 'maceStun', tempo: 'disciplined', chain: ['maceShatter'] }, 12, seed, { traceBouts: 12 });
      for (const [bout, { ev }] of r.trace.entries()) for (const [k, e] of ev.entries()) {
        if (e.k !== 'switch' || e.from !== 0 || e.cover) continue;
        const next = ev.slice(k + 1).find((x) => x.k === 'mon' || x.k === 'kill');
        return { at: `${bout}:${e.t}`, blow: next?.k === 'mon' ? next.t : null };
      }
      return null;
    };
    let later = 0, n = 0;
    try {
      for (let i = 1; i <= 200; i++) {
        const now = first(i * 97, out), plain = first(i * 97, undefined);
        expect(now?.at).toBe(plain?.at);
        if (now?.blow == null || plain?.blow == null) continue;
        later += now.blow - plain.blow; n++;
      }
    } finally { style.switchOut = out; }
    expect(n).toBeGreaterThan(30);
    expect(later / n).toBeGreaterThan(held * 0.75);
  });
});

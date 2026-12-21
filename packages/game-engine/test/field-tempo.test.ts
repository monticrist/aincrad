import { describe, expect, it } from 'vitest';
import { BALANCE, fieldInterval, getMonster, getNpc } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting, type HuntingPolicy } from '../src/index.ts';
import { GUARD_RULES_VERSION } from '../src/guardClash.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

const H = BALANCE.hunting;
function hunt(offsetMs: number, duo: boolean, relay: boolean, seed: number) {
  const monsterId = duo ? 'ruinKoboldTrooper' : 'frenzyBoar';
  const state = makeState({ potions: 0 });
  state.combatRules = GUARD_RULES_VERSION;
  state.knowledge = { [`monster:${monsterId}:sighted`]: 'verified' };
  if (duo) state.party = { role: 'striker', leader: true, allies: [
    { ...npcAlly(getNpc('npc-tank-1')!), chain: ['slant'], switch: 'mutual', position: 'pivot', delayMs: 0 },
  ] };
  const policy: HuntingPolicy = { ...DEFAULT_POLICY, ...NO_POLICY, swordSkills: 'aggressive',
    switch: relay ? 'mutual' : 'off', tempo: 'disciplined', groupSearch: 'cautious',
    monsterRules: [{ monsterId, timetables: { 1: { when: 'default', offsetMs, chain: ['slant'] } } }] };
  return simulateHunting(state, { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0,
    spawns: [{ monsterId, weight: 1 }] }, policy, 1, seed, { traceBouts: 1 });
}
describe('live field tempo', () => {
  it('lets a timed sword skill catch preparation, independent of the first and impact ticks', () => {
    expect(fieldInterval(getMonster('frenzyBoar')!)).toBeLessThan(makeState().weapon.intervalMs);
    let clean = 0, immediate = 0;
    for (let i = 0; i < 50; i++) {
      for (const offset of [0, 500]) {
        const result = hunt(offset, false, false, i * 7919 + 13);
        const events = result.trace[0]!.ev;
        expect(events.filter(e => e.k === 'hit' && e.ss && e.punish)).toHaveLength(result.windowHits);
        const hit = events.find(e => e.k === 'hit');
        if (events[0]?.k !== 'enc' || events[0].amb || !hit) continue;
        if (hit.punish && hit.ss) {
          // After a miss, the first connected blow may answer a later tell.
          const wind = events.slice(0, events.indexOf(hit)).reverse().find(e => e.k === 'wind')!;
          expect(hit.punish).toBe(H.punish.technique);
          expect(hit.t).toBeGreaterThan(wind.t);
          expect(hit.t).toBeLessThan(wind.t + wind.w);
        }
        const kill = events.find(e => e.k === 'kill');
        if (kill && !events.some(e => e.k === 'mon' && e.t <= kill.t && e.dmg))
          offset ? clean++ : immediate++;
      }
    }
    expect(clean).toBeGreaterThan(immediate + 10);
  });
  it('rewards connected prepared handovers and caps stacked damage', () => {
    let links = 0;
    for (let i = 0; i < 24; i++) {
      const seed = i * 7919 + 13;
      expect(hunt(0, true, false, seed).linkedHits).toBe(0);
      const result = hunt(0, true, true, seed);
      const linked = result.trace[0]!.ev.filter(e => (e.k === 'hit' || e.k === 'ally') && e.relay);
      expect(linked).toHaveLength(result.linkedHits);
      for (const e of linked) if (e.k === 'hit' || e.k === 'ally') {
        expect(e.ss).toBeTruthy();
        expect(e.relay).toBeGreaterThanOrEqual(H.switch.relayPower);
        expect(e.relay).toBeLessThanOrEqual(H.punish.combinedCap);
      }
      links += linked.length;
    }
    expect(links).toBeGreaterThan(0);
  });
});

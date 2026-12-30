import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, getMonster, getNpc } from '@aincrad/game-data';
import type { HuntingPolicy } from '@aincrad/shared';
import {
  ATTITUDES, STARTING_POLICY, attitudeOf, chiefOf, fieldMonster, goesFurther, npcAlly, riskWith, seeksDeath, simulateHunting, withAttitude, type HuntResult, type HuntState,
} from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

const west = HUNTING_AREAS['f1-west-field']!, forest = HUNTING_AREAS['f1-horunka-forest']!, NIGHT = 960;
const rough = withAttitude(STARTING_POLICY, 'rough');
const party = () => ({ role: 'striker' as const, leader: true, allies: ['npc-support-1', 'npc-tank-1'].map((id) => npcAlly(getNpc(id)!)) });
const felled = (r: HuntResult) => Object.values(r.chiefs ?? {}).reduce((a, b) => a + b, 0);
const nights = (state: () => HuntState, policy: HuntingPolicy, area = west, n = 8) =>
  Array.from({ length: n }, (_, i) => simulateHunting(state(), area, policy, NIGHT, 100 + i, { traceBouts: NIGHT }));
/** where somebody stood up to a leader, with the bout it was in */
const met = (rs: HuntResult[]) => rs.flatMap((r) => r.trace.flatMap((b) => b.ev.flatMap((e, i) => (e.k === 'enc' && e.chief ? [{ e, after: b.ev.slice(i), bout: b }] : []))));

describe('leaders of their kind (A63)', () => {
  it('are met by nobody who is not looking for them, and leave such a hunt as it always was', () => {
    for (const crew of [undefined, party()]) for (const seed of [3, 77]) {
      const start = { ...liveState({ potions: 10 }), ...(crew && { party: crew }) };
      const as = (chiefs?: boolean) => simulateHunting(structuredClone(start), west, { ...STARTING_POLICY, ...(chiefs !== undefined && { chiefs }) }, 240, seed, { traceBouts: 240 });
      expect(as(false)).toEqual(as());
      expect(met([as()])).toEqual([]);
      expect(as().chiefs).toBeUndefined();
    }
  });

  it('are found by whoever does, stand above their kind and are worth it to every hunter', () => {
    const boar = getMonster('frenzyBoar')!, plain = fieldMonster(west, boar, 1);
    const alone = chiefOf(west, boar, 1), three = chiefOf(west, boar, 3);
    expect(alone.hp).toBeGreaterThan(plain.hp * 1.5);
    expect(three.hp).toBeGreaterThan(alone.hp);
    expect(alone.level).toBe(plain.level + BALANCE.hunting.chief.levels);
    expect(three.xp).toBe(alone.xp * 3);
    const rs = nights(() => liveState({ potions: 30 }), rough), seen = met(rs);
    expect(seen.length).toBeGreaterThan(8);
    expect(rs.reduce((n, r) => n + felled(r), 0)).toBeGreaterThan(4);
    // beaten, one of them brings what a good many of its kind do
    const kill = seen.map((x) => x.after.find((e) => e.k === 'kill')).filter((e) => e !== undefined);
    const usual = rs.flatMap((r) => r.trace.flatMap((b) => (b.ev.some((e) => e.k === 'enc' && e.chief) ? [] : b.ev.flatMap((e) => (e.k === 'kill' ? [e.xp] : [])))));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(kill.map((e) => (e.k === 'kill' ? e.xp : 0)))).toBeGreaterThan(10 * mean(usual));
  });

  it('are faced alone by a lone hunter, and by a party with their following, who are no leaders', () => {
    for (const { e } of met(nights(() => liveState({ potions: 30 }), rough))) expect(e).toMatchObject({ pack: 1 });
    const rs = nights(() => ({ ...liveState({ potions: 30 }), party: party() }), rough), seen = met(rs);
    expect(seen.length).toBeGreaterThan(8);
    for (const { e, after } of seen) {
      expect(e.pack).toBe(3);
      expect(e.others).toHaveLength(2);
      expect(after.filter((x) => x.k === 'enc' && x.continuing && x.chief)).toEqual([]);
    }
  });

  it('are not taken on hurt or without a potion, nor is one of a kind that is to be left alone', () => {
    for (const { bout } of met(nights(() => liveState({ potions: 30 }), rough))) {
      const first = bout.ev.findIndex((e) => e.k === 'enc' && e.chief), before = bout.ev.slice(0, first).findLast((e) => e.k === 'regen' && e.i === 0);
      expect((before?.k === 'regen' ? before.h : bout.h0) / bout.maxHp * 100).toBeGreaterThanOrEqual(BALANCE.hunting.chief.fitHp);
    }
    expect(met(nights(() => liveState({ potions: 0 }), rough))).toEqual([]);
    const known = { 'monster:forestWolf:sighted': 'observed' as const };
    const shy = { ...rough, monsterRules: [{ monsterId: 'forestWolf', mode: 'avoid' as const }] };
    const kinds = new Set(met(nights(() => ({ ...liveState({ level: 5, prof: 120, potions: 40, weapon: 'ironSword' }), knowledge: known }), shy, forest)).map((x) => x.e.mon));
    expect(kinds.size).toBeGreaterThan(0);
    expect(kinds.has('forestWolf')).toBe(false);
  });

  it('come out the same however the hunt is settled', () => {
    const start = () => ({ ...liveState({ potions: 20 }), party: party() });
    const whole = simulateHunting(start(), west, rough, 480, 9);
    let state: HuntState = start(), rng = 9, sum = 0;
    for (const n of [7, 200, 1, 272]) {
      const r = simulateHunting(state, west, rough, n, rng);
      ({ state, rngState: rng } = r);
      sum += felled(r);
    }
    expect(sum).toBe(felled(whole));
    expect(state.hp).toBe(whole.state.hp);
  });
});

describe('the three ways to go out (A63)', () => {
  it('begin with the one a new character has', () => {
    expect(attitudeOf(STARTING_POLICY)).toBe('normal');
    for (const id of ATTITUDES) expect(attitudeOf(withAttitude(STARTING_POLICY, id))).toBe(id);
  });
  it('set their own lines and leave everything else as the player has it', () => {
    const mine: HuntingPolicy = {
      ...STARTING_POLICY, rest: 'full', restAt: undefined, swordSkills: 'finisher', defenseStyle: 'guard', recoverIn: 'town', repairAt: 35, spareWeapons: false, chain: ['basic'],
      monsterRules: [{ monsterId: 'frenzyBoar', mode: 'evade' }],
    };
    const to = withAttitude(mine, 'careful');
    expect(to).toMatchObject({ swordSkills: 'finisher', defenseStyle: 'guard', recoverIn: 'town', repairAt: 35, spareWeapons: false, chain: ['basic'], monsterRules: mine.monsterRules });
    expect(to).not.toHaveProperty('rest');
    expect(attitudeOf(to)).toBe('careful');
    expect(attitudeOf(mine)).toBeNull();
    expect(attitudeOf({ ...to, retreatAt: to.retreatAt + 5 })).toBeNull();
  });
  it('never make a ground look safer, and say so where one looks for trouble', () => {
    for (const r of ['safeZone', 'low', 'uncertain', 'high', 'immediate'] as const) for (const id of ['careful', 'normal'] as const) expect(riskWith(r, withAttitude(STARTING_POLICY, id), 1)).toBe(r);
    expect(riskWith('low', rough, 1)).toBe('uncertain');
    expect(riskWith('uncertain', rough, 6)).toBe('high');
    expect(riskWith('high', rough, 1)).toBe('high');
    expect(riskWith('low', { ...rough, engage: 'scout' }, 1)).toBe('low');
    const packs = { ...STARTING_POLICY, groupSearch: 'packs' as const };
    expect([1, 2].map((n) => riskWith('low', packs, n))).toEqual(['immediate', 'low']);
    expect(seeksDeath({ ...packs, engage: 'scout' }, 1)).toBe(false);
    expect(goesFurther('low', STARTING_POLICY, rough, 1)).toBe(true);
    expect(goesFurther('low', rough, STARTING_POLICY, 1)).toBe(false);
    expect(goesFurther('high', STARTING_POLICY, rough, 1)).toBe(false);
  });
  it('keep to what the page says of a lone hunter who looks for groups: nobody lasts an hour', () => {
    const packs = { ...STARTING_POLICY, groupSearch: 'packs' as const };
    const ends = Array.from({ length: 24 }, (_, i) => simulateHunting(liveState({ potions: 3 }), west, packs, 240, i + 1).outcome);
    expect(ends.filter((x) => x === 'dead').length).toBe(24);
  });
});

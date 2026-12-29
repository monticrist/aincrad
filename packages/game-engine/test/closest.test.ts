import { describe, expect, it } from 'vitest';
import { HUNTING_AREAS, getNpc } from '@aincrad/game-data';
import { STARTING_POLICY, closestMoment, npcAlly, simulateHunting, type HuntResult, type TraceBout } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

const west = HUNTING_AREAS['f1-west-field']!, NIGHT = 480;
const mates = () => ['npc-support-1', 'npc-tank-1'].map((id) => npcAlly(getNpc(id)!));
const party = () => ({ role: 'striker' as const, leader: true, allies: mates() });
/** what a pass leaves behind, but for what was written down about it */
const outcome = ({ trace: _, closest: __, ...r }: HuntResult) => r;
const bout = (b: Partial<TraceBout>): TraceBout => ({ i: 0, phase: 'hunting', dur: 9000, h0: 200, maxHp: 200, ev: [], ...b });
const enc = { t: 0, k: 'enc', mon: 'frenzyBoar', amb: false } as const;

describe('the moment nearest to a death (A62)', () => {
  it('is where a blow left the character with the least', () => {
    const b = bout({ ev: [enc, { t: 1000, k: 'mon', res: 'hit', dmg: 60, ab: null, h: 140 }, { t: 2000, k: 'flank', side: 1, dmg: 90, h: 50 }, { t: 3000, k: 'heal', h: 140 }, { t: 4000, k: 'mon', res: 'hit', dmg: 20, ab: null, h: 120 }] });
    expect(closestMoment(b)).toEqual({ t: 2000, who: 0, low: 0.25, peril: 0.75 });
  });
  it('says nothing of a bout in which nobody was hurt, however little HP one went into it with', () => {
    expect(closestMoment(bout({ h0: 20, ev: [enc, { t: 1000, k: 'mon', res: 'evade', dmg: 0, ab: null, h: 20 }] }))).toBeNull();
    expect(closestMoment(bout({}))).toBeNull();
  });
  it('counts what a companion went through, for less than what oneself did', () => {
    const them = [{ nameKo: '미오', role: 'support' as const, kind: 'npc' as const, maxHp: 100, hp: 100, style: '', position: 'back' as never }];
    const hurt = (h: number, ah: number) => closestMoment(bout({ party: them, ev: [enc, { t: 1000, k: 'mon', res: 'hit', dmg: 10, ab: null, h }, { t: 2000, k: 'mon', res: 'hit', dmg: 10, ab: null, h, tgt: 1, ah }] }))!;
    expect(hurt(120, 10)).toMatchObject({ who: 1, low: 0.1, t: 2000 });
    expect(hurt(60, 20)).toMatchObject({ who: 0, low: 0.3, t: 1000 });
  });
  it('puts a crystal above the same HP without one, and a death above everything', () => {
    const low = { t: 1000, k: 'mon' as const, res: 'hit' as const, dmg: 60, ab: null, h: 4 };
    const plain = closestMoment(bout({ ev: [enc, low] }))!, crystal = closestMoment(bout({ ev: [enc, low, { t: 1500, k: 'crystal', done: false }, { t: 3500, k: 'crystal', done: true }] }))!;
    const death = closestMoment(bout({ ev: [enc, { ...low, h: 0 }, { t: 1000, k: 'dead' }] }))!;
    expect(crystal).toMatchObject({ t: 1000, low: plain.low });
    expect(crystal.peril).toBeGreaterThan(plain.peril);
    expect(death.peril).toBeGreaterThan(crystal.peril);
    expect(closestMoment(bout({ h0: 50, ev: [{ t: 700, k: 'crystal', done: true }] }))).toMatchObject({ who: 0, low: 0.25, t: 700 });
  });

  it('is picked out of a whole night without changing anything of it', () => {
    for (const crew of [undefined, party()]) {
      const start = { ...liveState({ potions: 10 }), ...(crew && { party: crew }) };
      const plain = simulateHunting(start, west, STARTING_POLICY, NIGHT, 77), told = simulateHunting(start, west, STARTING_POLICY, NIGHT, 77, { closest: true });
      const all = simulateHunting(start, west, STARTING_POLICY, NIGHT, 77, { traceBouts: NIGHT });
      expect(outcome(told)).toEqual(outcome(plain));
      expect(plain.closest).toBeUndefined();
      expect(told.trace).toEqual([]);
      const worst = Math.max(...all.trace.map((b) => closestMoment(b)?.peril ?? 0));
      expect(told.closest!.peril).toBe(worst);
      expect(told.closest!.bout).toEqual(all.trace.find((b) => closestMoment(b)?.peril === worst));
      expect(told.closest!.weapon).toBe(start.weapon.type);
    }
  });
  it('is the last bout of whoever dies', () => {
    const start = { ...liveState({ potions: 0 }), hp: 30 };
    const r = Array.from({ length: 60 }, (_, i) => simulateHunting(start, west, { ...STARTING_POLICY, potionAt: 0, disengageAt: 0, retreatAt: 0, restAt: 0, crystalAt: null }, NIGHT, i + 1, { closest: true })).find((x) => x.outcome === 'dead')!;
    expect(r.closest!.bout.i).toBe(r.boutsUsed - 1);
    expect(r.closest!.bout.ev.some((e) => e.k === 'dead')).toBe(true);
    expect(closestMoment(r.closest!.bout)!.t).toBe(r.deathMs);
  });
});

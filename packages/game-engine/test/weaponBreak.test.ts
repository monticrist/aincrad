import { BALANCE, ITEMS, getItem } from '@aincrad/game-data';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POLICY, STARTING_POLICY, baseDamage, decideEmergency, initCombat, simulateHunting, stepCombat,
  type Hand, type HuntState, type HuntingPolicy, type SpareWeapon,
} from '../src/index.ts';
import { party } from './combat.helpers.ts';
import { area, liveState } from './hunting-helpers.ts';

/** A58: a weapon whose durability is used up is gone. */
const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
/** goes on whatever happens to it, except for what its weapon tells it */
const STUBBORN: HuntingPolicy = { ...DEFAULT_POLICY, retreatAt: 0, disengageAt: 0, crystalAt: null, breakAt: null, repairAt: 0, chain: ['slant', 'basic'] };
const hero = (over: Partial<HuntState> = {}): HuntState => ({
  ...liveState({ level: 8, prof: 120, weapon: 'ironSword', armorDef: 6, potions: 10 }), carried: { id: 'old', itemId: 'ironSword' }, weaponDurability: 1, ...over,
});
const spare = (itemId: string, over: Partial<SpareWeapon> = {}): SpareWeapon => ({ id: `spare-${itemId}`, itemId, stats: ITEMS[itemId]!.weapon!, durability: 100, skill: null, ...over });
const events = (r: ReturnType<typeof simulateHunting>) => r.trace.flatMap((b) => b.ev);
/** the first hunt in which the weapon breaks */
const breaking = (state: HuntState, policy = STUBBORN, bouts = 40) => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = simulateHunting(state, field, policy, bouts, seed, { traceBouts: bouts });
    if (r.broken.length) return r;
  }
  throw new Error('no weapon broke');
};

describe('a weapon that breaks on a hunt', () => {
  it('is gone at once, and another one from the pack goes on', () => {
    const next = spare('smallSword'), r = breaking(hero({ spares: [next] }), STUBBORN, 12);
    expect(r.broken[0]).toEqual({ weapon: { id: 'old', itemId: 'ironSword' }, next: { id: next.id, itemId: 'smallSword' } });
    expect(r.state).toMatchObject({ carried: { id: next.id }, weapon: next.stats, spares: [], phase: 'hunting' });
    expect(r.state.bare).toBeUndefined();
    const ev = events(r), at = ev.findIndex((e) => e.k === 'broke');
    expect(ev[at]).toMatchObject({ weapon: 'ironSword', next: 'smallSword' });
    // the blow that used it up still counted as a clash, with nothing left afterwards
    expect(ev.slice(0, at).findLast((e) => e.k === 'clash' && !e.i)).toMatchObject({ durability: 0 });
    // drawing takes a moment
    const after = ev.slice(at + 1).find((e) => (e.k === 'act' && !e.i) || e.k === 'enc');
    if (after?.k === 'act') expect(after.t - ev[at]!.t).toBeGreaterThanOrEqual(BALANCE.weapon.drawMs);
  });

  it('keeps what was learnt with it when the next one is of another kind', () => {
    const dagger = { id: 'dagger', proficiency: 40, recent: {} };
    const r = breaking(hero({ spares: [spare('ironDagger', { skill: dagger })] }));
    expect(r.state.weaponSkill?.id).toBe('dagger');
    expect(r.state.laidAside?.oneHandedSword?.proficiency).toBeGreaterThanOrEqual(120);
    const same = breaking(hero({ spares: [spare('smallSword')] }));
    expect(same.state.weaponSkill?.id).toBe('oneHandedSword');
    expect(same.state.weaponSkill!.proficiency).toBeGreaterThanOrEqual(120);
  });

  it('leaves bare hands when there is no other, or none may be used, and the character makes for a town', () => {
    for (const [state, policy] of [[hero(), STUBBORN], [hero({ spares: [spare('smallSword')] }), { ...STUBBORN, spareWeapons: false }]] as const) {
      const r = breaking(state, policy);
      expect(r.broken[0]!.next).toBeNull();
      expect(r.state.bare).toBe(true);
      expect(r.state.carried).toBeUndefined();
      expect(r.outcome === 'dead' ? 'returning' : r.outcome === 'continue' ? r.state.phase : 'returning').toBe('returning');
      if (r.outcome !== 'dead') expect(r.stopReason).toBe('unarmed');
    }
  });

  it('gives bare hands nothing of the item: no damage of it, no Sword Skills, no parry, no wear', () => {
    let blows = 0;
    // on the way home already: whatever jumps out there has to be shaken off with bare hands
    for (let seed = 1; seed <= 120; seed++) {
      const bare = hero({ bare: true, phase: 'returning', returnLeft: 8, carried: undefined, weaponDurability: undefined, weapon: { type: 'oneHandedSword', ...BALANCE.weapon.bareHands } });
      const r = simulateHunting(bare, field, STUBBORN, 4, seed, { traceBouts: 4 }), ev = events(r);
      expect(ev.some((e) => (e.k === 'act' && !e.i && e.a === 'skill') || (e.k === 'mon' && e.res === 'parry') || e.k === 'clash')).toBe(false);
      for (const e of ev) if (e.k === 'hit') { blows++; expect(e.ss).toBeNull(); expect(e.pattern).toBe('strike'); }
      expect(r.state.weaponDurability).toBeUndefined();
    }
    const hands = { type: 'oneHandedSword' as const, ...BALANCE.weapon.bareHands };
    expect(baseDamage(hands, hero().attributes)).toBeLessThan(baseDamage(getItem('shortDagger')!.weapon!, hero().attributes) / 2);
    expect(blows).toBeGreaterThan(0);
  });

  it('does not depend on how often the hunt is settled', () => {
    const start = hero({ weaponDurability: 2, spares: [spare('smallSword', { durability: 3 }), spare('ironDagger')] });
    for (let seed = 1; seed <= 6; seed++) {
      const whole = simulateHunting(start, field, STUBBORN, 30, seed);
      let cut = simulateHunting(start, field, STUBBORN, 1, seed);
      const broken = [...cut.broken];
      for (let i = 1; i < 30 && cut.outcome === 'continue'; i++) {
        cut = simulateHunting(cut.state, field, STUBBORN, 1, cut.rngState);
        broken.push(...cut.broken);
      }
      expect(broken).toEqual(whole.broken);
      expect(cut.state).toEqual(whole.state);
    }
  });

  it('changes nothing as long as the weapon holds', () => {
    for (const areaId of ['f1-west-field', 'f1-labyrinth-outskirts']) for (let seed = 1; seed <= 15; seed++) {
      const s = hero({ level: 5, weaponDurability: 100, spares: [spare('smallSword')] });
      const run = (combatRules: string) => simulateHunting({ ...s, combatRules }, area(areaId), STARTING_POLICY, 60, seed * 31, { traceBouts: 60 });
      const now = run('hunt-3'), then = run('hunt-2');
      expect(now.broken).toEqual([]);
      expect({ ...now, state: { ...now.state, combatRules: '' } }).toEqual({ ...then, state: { ...then.state, combatRules: '' } });
    }
  });

  it('stays an affair of new hunts: one under way keeps its worn-out weapon', () => {
    for (const combatRules of ['hunt-2', 'combat-1.4', undefined]) for (let seed = 1; seed <= 10; seed++) {
      const r = simulateHunting(hero({ combatRules, spares: [spare('smallSword')] }), field, STUBBORN, 20, seed);
      expect(r.broken).toEqual([]);
      expect(r.state.carried).toEqual({ id: 'old', itemId: 'ironSword' });
    }
  });
});

describe('going home for a repair', () => {
  it('happens at the line of the policy, whatever the HP, and by default at 20', () => {
    for (const [repairAt, line] of [[60, 60], [undefined, BALANCE.weapon.repairAt]] as const) {
      const r = simulateHunting(hero({ weaponDurability: line + 2 }), field, { ...STUBBORN, repairAt }, 400, 7);
      expect(r.stopReason).toBe('worn');
      expect(r.state.weaponDurability).toBeLessThanOrEqual(line);
      expect(r.broken).toEqual([]);
    }
    const never = simulateHunting(hero({ weaponDurability: 30 }), field, STUBBORN, 20, 7);
    expect(never.stopReason).not.toBe('worn');
  });

  it('counts at once when the line is raised under way', () => {
    const r = simulateHunting(hero({ weaponDurability: 50 }), field, { ...STARTING_POLICY, repairAt: 70 }, 1, 3);
    expect(r.state.phase).toBe('returning');
    expect(r.stopReason).toBe('worn');
  });
});

it('an unarmed hunter runs from a fight at full HP, and drinks only when caught', () => {
  const calm = {
    hpPct: 100, returning: false, scouting: false, scoutRetryDue: false, crystalAt: null, retreatAt: 25, potionAt: 50, crystals: 0, crystalAllowed: true,
    potions: 2, potionActive: false, react: () => true,
  };
  expect(decideEmergency(calm)).toBeNull();
  expect(decideEmergency({ ...calm, unarmed: true })).toEqual({ action: 'retreat', source: 'emergency', reasons: ['unarmed'] });
  expect(decideEmergency({ ...calm, unarmed: true, hpPct: 45, caught: true })?.action).toBe('potion');
});

describe('a weapon that breaks in a battle', () => {
  const bare: Hand = { bare: true, atk: 5, intervalMs: 1400, reach: 1.1, parry: 0, pattern: 'strike', skills: [] };
  const clash = (hands?: Hand[]) => {
    const init = party('f1-e3', { npcs: [] });
    init.combatants = init.combatants.slice(0, 2);
    Object.assign(init.combatants[0]!, { hands, weaponId: 'old', weaponDurability: 1 });
    const state = initCombat(init), [me, foe] = state.units;
    for (const u of state.units) Object.assign(u, { hp: 1000, maxHp: 1000, atk: 100, def: 0, evade: 0, parry: 0, guard: 0, affinity: {}, pos: { x: 5, y: 8 } });
    me!.act = { kind: 'attack', phase: 'prep', until: 0, target: foe!.id };
    foe!.act = { kind: 'attack', phase: 'prep', until: 0, target: me!.id };
    return { me: me!, events: stepCombat(init, state, [], 1) };
  };
  it('is gone, and the next in hand is fought with', () => {
    const next: Hand = { ...bare, bare: undefined, weaponId: 'new', weaponDurability: 80, weaponType: 'dagger', atk: 40 };
    const { me, events } = clash([next, bare]);
    expect(events.find((e) => e.k === 'broke')).toMatchObject({ u: me.id, spare: true });
    expect(me).toMatchObject({ weaponId: 'new', weaponDurability: 80, weaponType: 'dagger', atk: 40, brokenWeapons: ['old'], hands: [bare] });
  });
  it('leaves bare hands without techniques', () => {
    const { me, events } = clash([bare]);
    expect(events.find((e) => e.k === 'broke')).toMatchObject({ spare: false });
    expect(me).toMatchObject({ bare: true, atk: 5, skills: [], parry: 0, brokenWeapons: ['old'] });
    expect(me.weaponId).toBeUndefined();
  });
  it('only wears out in battles recorded before', () => {
    const { me, events } = clash();
    expect(events.some((e) => e.k === 'broke')).toBe(false);
    expect(me).toMatchObject({ weaponId: 'old', weaponDurability: 0 });
  });
});

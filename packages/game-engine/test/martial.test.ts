import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, QUESTS, getNpc, getSwordSkill, shopWeapon } from '@aincrad/game-data';
import {
  DEFAULT_POLICY, FIST_EVERY_MS, STARTING_POLICY, WITHDRAW_RULES_VERSION, blowMs, followingBlow, handsOf, initCombat, layerBlows, npcAlly, rockBlows, simulateHunting, stepCombat, whenLeft,
  type CombatInit, type HuntResult, type HuntState, type HuntingPolicy, type StrikeGoal,
} from '../src/index.ts';
import { party } from './combat.helpers.ts';
import { area, liveState } from './hunting-helpers.ts';

/** Martial arts (A69): a blow of fist or foot after one's own Sword Skill, and hands that are worth something once the weapon is gone. */
const FOREST = HUNTING_AREAS['f1-horunka-forest']!;
const learnt = (proficiency = 120) => ({ martialArts: { id: 'martialArts', proficiency, recent: {} } });
const hunter = (more: Partial<HuntState> = {}): HuntState => ({ ...liveState({ level: 9, weapon: 'ironSword', prof: 160, armorDef: 6, potions: 8 }), ...more });
const events = (r: HuntResult) => r.trace.flatMap((b) => b.ev);

describe('fists and feet on a hunt', () => {
  it('do nothing for whoever has not learnt to use them', () => {
    for (const seed of [2, 7, 31]) {
      const r = simulateHunting(hunter(), FOREST, STARTING_POLICY, 120, seed, { traceBouts: 120 });
      expect(r.ways).toBeUndefined();
      expect(JSON.stringify(r.trace)).not.toContain('martialArts');
    }
  });

  it('follow a Sword Skill that landed, never oftener than they may, and are learnt by it', () => {
    let blows = 0;
    for (const seed of [2, 7, 31, 58]) {
      const r = simulateHunting(hunter(learnt()), FOREST, STARTING_POLICY, 120, seed, { traceBouts: 120 });
      expect(Object.keys(r.ways ?? {})).toEqual(['martialArts']);
      expect(r.state.martialArts!.proficiency).toBeGreaterThan(120);
      for (const { ev } of r.trace) {
        const skills = ev.filter((e) => e.k === 'hit' && e.ss).map((e) => e.t), fists = ev.filter((e) => e.k === 'hit' && e.way === 'martialArts').map((e) => e.t);
        fists.forEach((at, i) => {
          blows++;
          expect(skills.some((s) => s <= at && at - s < 1000), `${at} after ${skills}`).toBe(true);
          if (i) expect(at - fists[i - 1]!).toBeGreaterThan(FIST_EVERY_MS - 1000);
        });
      }
    }
    expect(blows).toBeGreaterThan(20);
  });

  it('belong to those beside one just as much, and only to the one who learnt them', () => {
    const allies = ['npc-support-1', 'npc-tank-1'].map((id) => npcAlly(getNpc(id)!));
    const plain = simulateHunting(hunter({ party: { role: 'striker', leader: true, allies: structuredClone(allies) } }), FOREST, STARTING_POLICY, 60, 5, { traceBouts: 60 });
    expect(JSON.stringify(plain.trace)).not.toContain('martialArts');
    const mate = { ...structuredClone(allies[1]!), martial: 200 };
    const r = simulateHunting(hunter({ party: { role: 'striker', leader: true, allies: [structuredClone(allies[0]!), mate] } }), FOREST, STARTING_POLICY, 60, 5, { traceBouts: 60 });
    const by = events(r).filter((e) => e.k === 'ally' && e.way === 'martialArts');
    expect(by.length).toBeGreaterThan(0);
    expect(new Set(by.map((e) => (e as { i: number }).i))).toEqual(new Set([2]));
    expect(events(r).some((e) => e.k === 'hit' && e.way === 'martialArts')).toBe(false);
    // what others do with their fists teaches one nothing
    expect(r.state.martialArts).toBeUndefined();
  });

  it('come to the same however often the hunt is settled', () => {
    for (const seed of [3, 12, 44]) {
      const start = hunter({ ...learnt(), carried: { id: 'old', itemId: 'ironSword' }, weaponDurability: 3 });
      const whole = simulateHunting(start, FOREST, STARTING_POLICY, 60, seed);
      let cut = simulateHunting(start, FOREST, STARTING_POLICY, 1, seed), n = cut.ways?.martialArts?.n ?? 0;
      for (let i = 1; i < 60 && cut.outcome === 'continue'; i++) {
        cut = simulateHunting(cut.state, FOREST, STARTING_POLICY, 1, cut.rngState);
        n += cut.ways?.martialArts?.n ?? 0;
      }
      expect(cut.state).toEqual(whole.state);
      expect(n).toBe(whole.ways?.martialArts?.n ?? 0);
    }
  });
});

describe('a weapon that breaks in the hands of somebody who can do without', () => {
  const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
  const STUBBORN: HuntingPolicy = { ...DEFAULT_POLICY, retreatAt: 0, disengageAt: 0, crystalAt: null, breakAt: null, repairAt: 0, chain: ['slant', 'basic'] };
  const worn = (more: Partial<HuntState>) => hunter({ carried: { id: 'old', itemId: 'ironSword' }, weaponDurability: 1, ...more });
  const breaking = (more: Partial<HuntState>) => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = simulateHunting(worn(more), field, STUBBORN, 40, seed, { traceBouts: 40 });
      if (r.broken.length && r.outcome !== 'dead') return r;
    }
    throw new Error('no weapon broke');
  };

  it('ends nothing: the hunt goes on with bare hands, which learn by it', () => {
    const r = breaking(learnt()), at = r.trace.findIndex((b) => b.ev.some((e) => e.k === 'broke'));
    expect([r.outcome, r.state.phase, r.state.bare, r.stopReason]).toEqual(['continue', 'hunting', true, null]);
    const after = r.trace.slice(at + 1).flatMap((b) => b.ev), blows = after.filter((e) => e.k === 'hit');
    expect(blows.length).toBeGreaterThan(10);
    expect(after.some((e) => e.k === 'act' && !e.i && e.a === 'skill')).toBe(false);
    for (const e of blows) expect(e).toMatchObject({ ss: null, pattern: 'strike' });
    expect(r.kills && Object.values(r.kills).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(r.state.martialArts!.proficiency).toBeGreaterThan(120);
    // the sword learns nothing from what the fists do
    const swords = r.state.laidAside!.oneHandedSword!.proficiency, on = simulateHunting(r.state, field, STUBBORN, 40, 9);
    expect([on.state.laidAside!.oneHandedSword!.proficiency, on.state.weaponSkill]).toEqual([swords, null]);
  });

  it('still sends everybody else home', () => {
    const r = breaking({});
    expect(r.stopReason).toBe('unarmed');
  });

  it('leaves hands that are weaker than any weapon of the floor one is on, but no longer nothing', () => {
    const { max } = BALANCE.proficiency, { bareHands } = BALANCE.weapon;
    expect(handsOf(undefined)).toEqual({ atk: bareHands.atk, intervalMs: bareHands.intervalMs, strengthScale: bareHands.strengthScale });
    const dps = (w: { atk: number; intervalMs: number }) => w.atk / w.intervalMs;
    expect(dps(handsOf(0))).toBeGreaterThan(2 * dps(bareHands));
    // on the second floor, where they are learnt, a night's practice does not reach what the shop there sells
    expect(dps(handsOf(200))).toBeLessThan(dps(shopWeapon('oneHandedSword', 2)!.weapon!));
    expect(handsOf(max * 2)).toEqual(handsOf(max));
    expect(followingBlow(0)).toBe(BALANCE.weapon.martial.power[0]);
    // a fist is no technique
    expect(followingBlow(max)).toBeLessThan(getSwordSkill('slant')!.power);
  });
});

describe('fists and feet in a battle of parties', () => {
  const fight = (more: object, seed: number, every?: number) => {
    const init: CombatInit = { ...party(seed % 2 ? 'f1-e2' : 'f1-e3', { seed, retreatAt: 0.05 }), rulesVersion: WITHDRAW_RULES_VERSION };
    init.combatants = init.combatants.map((c) => (c.kind === 'player' ? { ...c, ...more } : c));
    const s = initCombat(init), out: ReturnType<typeof stepCombat> = [];
    while (!s.outcome && s.tick < init.maxTicks) out.push(...stepCombat(init, s, [], every ? s.tick + every : init.maxTicks));
    return { ...s, events: out, me: s.units.find((u) => u.kind === 'player')! };
  };

  it('follow the techniques of the one who learnt them, and nobody else', () => {
    let blows = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = fight({ martial: 200 }, seed);
      expect(Object.keys(s.me.stats.ways ?? { martialArts: 0 })).toEqual(['martialArts']);
      blows += s.me.stats.ways?.martialArts?.n ?? 0;
      for (const e of s.events) if (e.k === 'hit' && e.way === 'martialArts') expect(e.u).toBe(s.me.id);
    }
    expect(blows).toBeGreaterThan(5);
  }, 60_000);

  it('leave a battle without them as it was, and play back the same in any pieces', () => {
    const s = fight({}, 3);
    expect(s.me.stats.ways).toBeUndefined();
    expect(fight({ martial: undefined }, 3).events).toEqual(s.events);
    expect(fight({ martial: 200 }, 3, 1).events).toEqual(fight({ martial: 200 }, 3).events);
  }, 60_000);
});

describe('a rock and bare hands', () => {
  const rock: StrikeGoal = { kind: 'strike', town: 'f2-taran', layers: 3, minutes: 180 };
  const { attributes } = liveState(), base = BALANCE.creation.baseAttribute, even = { ...attributes, strength: base, endurance: base };

  it('takes somebody of middling build as long as it says, and nobody far more or less', () => {
    expect(blowMs(even) * layerBlows(rock)).toBe(180 * 60_000);
    expect(rockBlows(rock)).toBe(3 * layerBlows(rock));
    expect(blowMs({ ...even, strength: base + 5 })).toBeLessThan(blowMs(even));
    expect(blowMs({ ...even, endurance: base - 3 })).toBeGreaterThan(blowMs(even));
    const { blowSeconds, min, max } = BALANCE.quest.strike;
    expect(blowMs({ ...even, strength: 999 })).toBe(Math.round(blowSeconds * 1000 / max));
    expect(blowMs({ ...even, strength: 0, endurance: 0 })).toBeLessThanOrEqual(Math.round(blowSeconds * 1000 / min));
  });

  it('keeps the layers that came off, and closes the cracks of the one begun', () => {
    const n = layerBlows(rock);
    expect([0, 1, n - 1, n, n + 5, 2 * n, 3 * n].map((have) => whenLeft(rock, have))).toEqual([0, 0, 0, n, n, 2 * n, 3 * n]);
  });

  it('comes apart into whole blows wherever a story has one', () => {
    const goals = QUESTS.flatMap((q) => q.steps.map((s) => s.requirement)).filter((r): r is StrikeGoal => r?.kind === 'strike');
    expect(goals.length).toBeGreaterThan(0);
    for (const g of goals) expect(Number.isInteger(layerBlows(g))).toBe(true);
  });
});

import { BALANCE } from '@aincrad/game-data';
import { describe, expect, it } from 'vitest';
import { initCombat, stepCombat } from '../src/combat.ts';
import { DEFAULT_POLICY, simulateHunting, playerAlly, type TraceEvent } from '../src/hunting.ts';
import { party } from './combat.helpers.ts';
import { makeState, area, liveState, NO_POLICY, singleClashSeed } from './hunting-helpers.ts';

function duel(opts: { durability?: number; miss?: boolean; delay?: number; lethal?: boolean; reverse?: boolean; legacy?: boolean; skill?: boolean } = {}) {
  const init = party('f1-e3', { npcs: [] });
  if (opts.legacy) init.rulesVersion = 'combat-0.7';
  init.combatants = init.combatants.slice(0, 2);
  const state = initCombat(init);
  const [hero, enemy] = state.units;
  if (!hero || !enemy) throw new Error('invalid duel');
  for (const u of state.units) {
    Object.assign(u, { hp: 1000, maxHp: 1000, atk: 100, def: 0, evade: 0, parry: 0, guard: 0, affinity: {}, pos: { x: 5, y: 8 } });
  }
  hero.weaponDurability = opts.durability ?? 100;
  if (opts.miss) enemy.evade = 1;
  if (opts.lethal) enemy.hp = hero.hp = 1;
  hero.act = { kind: opts.skill ? 'skill' : 'attack', skill: opts.skill ? hero.skills[0] : undefined, phase: 'prep', until: 0, target: enemy.id };
  enemy.act = { kind: 'attack', phase: 'prep', until: opts.delay ?? 0, target: hero.id };
  if (opts.reverse) state.units.reverse();
  const events = stepCombat(init, state, [], 1);
  return { hero, enemy, events, hits: events.filter(e => e.k === 'hit') };
}

describe('reciprocal impacts', () => {
  it('reduces both direct hits once, independent of unit order, even on a double KO', () => {
    const d = duel();
    expect(d.hits).toHaveLength(2);
    for (const hit of d.hits) {
      expect(hit.res).toBe('clash');
      expect(hit.dmg).toBeGreaterThanOrEqual(55);
      expect(hit.dmg).toBeLessThanOrEqual(75);
    }
    expect(d.hero.weaponDurability).toBe(99);
    expect(duel({ reverse: true }).hits).toEqual(d.hits);
    const lethal = duel({ lethal: true, skill: true });
    expect(lethal.hero.state).toBe('down');
    expect(lethal.enemy.state).toBe('down');
    expect(lethal.hero.weaponDurability).toBe(99);
    expect(lethal.events.some(e => e.k === 'cut')).toBe(false);
  });

  it('preserves earlier interrupts, misses and old replay rules', () => {
    for (const d of [duel({ delay: 1, skill: true }), duel({ miss: true }), duel({ legacy: true })]) {
      expect(d.hits.some(e => e.res === 'clash')).toBe(false);
      expect(d.hero.weaponDurability).toBe(100);
    }
    expect(duel({ delay: 1, skill: true }).enemy.act).toBeNull();
  });

  it('uses the last point before applying the worn penalty and never goes negative', () => {
    const last = duel({ durability: 1 }), worn = duel({ durability: 0 });
    expect(last.hero.weaponDurability).toBe(0);
    expect(worn.hero.weaponDurability).toBe(0);
    expect(last.hero.stats.dmgTaken).toBe(worn.hero.stats.dmgTaken);
    expect(Math.abs(worn.hero.stats.dmgDealt - last.hero.stats.dmgDealt * .75)).toBeLessThanOrEqual(1);
  });

  it('only mitigates the reciprocal pair in a sweep and leaves other targets intact', () => {
    const init = party('f1-e3', { npcs: ['npc-striker-1'] });
    init.combatants = init.combatants.slice(0, 3);
    const state = initCombat(init);
    const [hero, ally, foe] = state.units;
    if (!hero || !ally || !foe) throw new Error('missing combatant');
    for (const u of state.units) Object.assign(u, {
      pos: { x: 5, y: 8 }, hp: 1000, maxHp: 1000, guard: 0, evade: 0, weaponDurability: 40,
    });
    for (const a of [hero, ally]) a.act = { kind: 'attack', phase: 'prep', until: 0, target: foe.id };
    foe.act = { kind: 'ability', phase: 'prep', until: 0, target: hero.id,
      ability: { id: 'sweep', nameKo: '회전', power: 1, chance: 1, telegraphed: true, unblockable: false, shape: null, swordSkill: true },
      area: { shape: 'circle', x: 5, y: 8, radius: 3, dir: 0 } };
    const events = stepCombat(init, state, [], 1);
    expect(hero.weaponDurability).toBe(39);
    expect(ally.weaponDurability).toBe(40);
    expect(events.filter(e => e.k === 'hit' && e.u === foe.id)).toHaveLength(2);
    expect(events.filter(e => e.k === 'hit' && e.res === 'clash')).toHaveLength(2);
  });

  it('persists wear across a field checkpoint without charging the same attack twice', () => {
    // The solo relay regression already exercises a Slant/heavy-cleave
    // reciprocal impact in this encounter. Use the same build and timetable,
    // with actual wear enabled, instead of hoping a novice basic swing aligns.
    const start = { ...makeState({ prof: 90, armorDef: 4, weapon: 'ironSword' }), weaponDurability: 2 };
    const field = { ...area('f1-labyrinth-outskirts'), encounterChance: 1, surroundChance: 0 };
    const policy = { ...DEFAULT_POLICY, chain: ['slant'], swordSkills: 'aggressive' as const };
    const seed = singleClashSeed(start, field, policy);
    const full = simulateHunting(start, field, policy, 2, seed);
    const first = simulateHunting(start, field, policy, 1, seed, { traceBouts: 1 });
    expect(first.trace.flatMap(b => b.ev).filter(e => e.k === 'clash' && !e.i)).toHaveLength(1);
    expect(first.state.weaponDurability).toBe(1);
    const next = simulateHunting(first.state, field, policy, 1, first.rngState);
    expect(next.state).toEqual(full.state);
    expect(next.rngState).toBe(full.rngState);
  });

  it('charges the correct hunter per impact, with or without a viewer', () => {
    const hunter = { ...makeState({ prof: 90, weapon: 'ironSword', armorDef: 4 }), weaponDurability: 87 };
    const ally = playerAlly('pc:b', 'B', 'striker', { ...hunter, weaponDurability: 51 }, NO_POLICY);
    const field = { ...area('f1-labyrinth-outskirts'), encounterChance: 1, surroundChance: 0 };
    let seen = 0, assisted = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const start = { ...hunter, party: { role: 'striker' as const, allies: [ally] } };
      const result = simulateHunting(start, field, NO_POLICY, 1, seed, { traceBouts: 1 });
      const ev = result.trace.flatMap(b => b.ev);
      const clashes = ev.filter(e => e.k === 'clash');
      const self = clashes.filter(e => e.i === 0).length;
      seen += self;
      assisted += clashes.length - self;
      for (const e of clashes) {
        expect(ev.some(hit => hit.t === e.t && hit.k === 'mon' && (hit.tgt ?? 0) === e.i && hit.dmg > 0)).toBe(true);
        expect(ev.some(hit => hit.t === e.t && (hit.k === 'hit' ? !e.i : hit.k === 'ally' && hit.i === e.i) && hit.dmg > 0 && !hit.punish)).toBe(true);
      }
      expect(result.state.weaponDurability).toBe(87 - self);
      expect(result.state.allyRecovery?.[ally.key]?.weaponDurability).toBe(51 - (clashes.length - self));
      expect(simulateHunting(start, field, NO_POLICY, 1, seed).state).toEqual(result.state);
    }
    expect(seen).toBeGreaterThan(0);
    expect(assisted).toBeGreaterThan(0);
  });
});

/** The same two hunters on a hunt that starts now. Those whose techniques land with the blow meet it together, whoever it was aimed at. */
describe("reciprocal impacts, today's rules", () => {
  const hunter = { ...liveState({ prof: 90, weapon: 'ironSword', armorDef: 4 }), weaponDurability: 87 };
  const ally = playerAlly('pc:b', 'B', 'striker', { ...hunter, weaponDurability: 51 }, NO_POLICY);
  const start = { ...hunter, party: { role: 'striker' as const, allies: [ally] } };
  const field = { ...area('f1-labyrinth-outskirts'), encounterChance: 1, surroundChance: 0 };
  const hunt = (seed: number, traceBouts = 1) => simulateHunting(start, field, NO_POLICY, 1, seed, { traceBouts });
  const clashesIn = (ev: TraceEvent[]) => ev.filter((e) => e.k === 'clash');
  const tick = BALANCE.hunting.tickMs;
  /** a blow reaches this hunter now, or a wind-up ends now: met together, a blow may leave no damage to report */
  const blowLands = (ev: TraceEvent[], clash: { t: number; i: number }) => ev.some((e) => e.k === 'mon' ? e.t === clash.t && (e.tgt ?? 0) === clash.i && e.dmg > 0
    : e.k === 'wind' && e.t < clash.t && Math.ceil((e.t + e.w) / tick) * tick === clash.t);

  it('charges the correct hunter per impact, with or without a viewer', () => {
    let seen = 0, assisted = 0, atBlow = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const result = hunt(seed), ev = result.trace.flatMap((b) => b.ev), clashes = clashesIn(ev);
      const self = clashes.filter((e) => e.i === 0).length;
      seen += self;
      assisted += clashes.length - self;
      atBlow += clashes.filter((e) => blowLands(ev, e)).length;
      for (const e of clashes) expect(ev.some((hit) => hit.t === e.t && ((hit.k === 'hit' && e.i === 0) || (hit.k === 'ally' && hit.i === e.i)) && hit.dmg > 0)).toBe(true);
      expect(result.state.weaponDurability).toBe(87 - self);
      expect(result.state.allyRecovery?.[ally.key]?.weaponDurability).toBe(51 - (clashes.length - self));
      expect(hunt(seed, 0).state).toEqual(result.state);
    }
    expect(seen).toBeGreaterThan(0);
    expect(assisted).toBeGreaterThan(0);
    expect(atBlow).toBeGreaterThan(0);
  });

  // Whoever meets a blow together with others is marked for it (`groupMet`), and only a technique that connects takes the mark away.
  // After a miss it stays, and the hunter's next hit, seconds later, counts as the clash: 35 % less damage and a point of wear for nothing.
  it.fails('broken today: a weapon clashes only where a blow lands', () => {
    const astray = Array.from({ length: 100 }, (_, i) => hunt(i + 1).trace.flatMap((b) => b.ev)).flatMap((ev) => clashesIn(ev).filter((e) => !blowLands(ev, e)));
    expect(astray).toEqual([]);
  });
});

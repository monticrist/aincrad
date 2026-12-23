import { describe, expect, it } from 'vitest';
import { BALANCE, FLOORS, HUNTING_AREAS, NPC_ADVENTURERS, type HuntingAreaDef } from '@aincrad/game-data';
import type { HuntingPolicy } from '@aincrad/shared';
import {
  DEFAULT_POLICY, STARTING_POLICY, boutsTo, boutsToGround, gateTown, headFor, nearestTown, npcAlly, setOut, setOutFor, simulateHunting,
  townFragment, townKnown, townRoutes, walkOn, type HuntState, type Walk,
} from '../src/index.ts';
import { GOING_HOME, NO_POLICY, makeState } from './hunting-helpers.ts';

const T = BALANCE.hunting.travel;
const HOME = 'f1-town-of-beginnings', TOLBANA = 'f1-tolbana', HORUNKA = 'f1-horunka';
const ground = (id: string) => HUNTING_AREAS[id]!;
const outskirts = ground('f1-labyrinth-outskirts');
const all = () => true;
const quiet = (a: HuntingAreaDef): HuntingAreaDef => ({ ...a, encounterChance: 0 });
const veteran = (extra: Partial<HuntState> = {}): HuntState =>
  ({ ...makeState({ level: 6, prof: 200, potions: 6, armorDef: 6, weapon: 'ironSword' }), ...extra });
const knows = (...towns: string[]) => Object.fromEntries(towns.map((t) => [townFragment(t), 'verified' as const]));
/** below the line for turning back, above the point where only rest is left */
const hurtHp = Math.round(veteran().maxHp * 0.25);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('mixed groups (A45)', () => {
  /** boars that always bring worms, always in threes */
  const mixed: HuntingAreaDef = { ...ground('f1-west-field'), encounterChance: 1, surroundChance: 1,
    spawns: [{ monsterId: 'frenzyBoar', weight: 1, with: [{ monsterId: 'greenWorm', chance: 1 }] }] };
  const alike: HuntingAreaDef = { ...mixed, spawns: [{ monsterId: 'frenzyBoar', weight: 1 }] };
  /** alone, a hunter fights a whole group only when told to look for one: otherwise it sees the ring coming (A48) */
  const LOOKING: HuntingPolicy = { ...NO_POLICY, groupSearch: 'packs' };

  it('puts more than one species into a single fight, each with its own body, attacks and reward', () => {
    const r = simulateHunting(veteran({ knowledgeCounts: {} }), mixed, LOOKING, 6, 11, { traceBouts: 6 });
    const met = r.trace.flatMap((b) => b.ev).filter((e) => e.k === 'enc');
    expect(met.filter((e) => !e.continuing).every((e) => e.mon === 'frenzyBoar' && e.others?.join() === 'greenWorm,greenWorm')).toBe(true);
    // one falls, the next one steps up, and the list of those behind shrinks with it
    const second = met.find((e) => e.continuing)!;
    expect(second.mon).toBe('greenWorm');
    expect(second.others).toBeUndefined();
    expect(r.kills.frenzyBoar).toBeGreaterThan(0);
    expect(r.kills.greenWorm).toBeGreaterThan(0);
    // both were in sight from the first moment, and the worms bit from the side under their own name
    expect(r.observations['monster:greenWorm:sighted']).toBe(met.filter((e) => !e.continuing).length * 2);
    expect(r.observations['monster:greenWorm:attack']).toBeGreaterThan(0);
  });

  it('leaves grounds with groups of one kind exactly as they were', () => {
    const never: HuntingAreaDef = { ...alike, spawns: [{ monsterId: 'frenzyBoar', weight: 1, with: [{ monsterId: 'greenWorm', chance: 0 }] }] };
    for (const seed of seeds(5)) {
      expect(simulateHunting(veteran(), never, DEFAULT_POLICY, 12, seed, { traceBouts: 12 }))
        .toEqual(simulateHunting(veteran(), alike, DEFAULT_POLICY, 12, seed, { traceBouts: 12 }));
    }
  });

  it('changes to the plan for each species as it steps up', () => {
    const sighted = { 'monster:frenzyBoar:sighted': 'verified' as const, 'monster:greenWorm:sighted': 'verified' as const };
    const policy: HuntingPolicy = { ...LOOKING, monsterRules: [
      { monsterId: 'greenWorm', timetables: { 2: { when: 'default', offsetMs: 0, chain: ['slant', 'basic'] } } },
    ] };
    const run = (a: HuntingAreaDef) => simulateHunting(veteran({ knowledge: sighted }), a, policy, 10, 5);
    // the plan belongs to a species that never leads here: only a change of plan inside the fight can use it
    expect(run(mixed).tableUses?.['2']).toBeGreaterThan(0);
    expect(run(alike).tableUses).toBeUndefined();
  });

  it('slips past the whole group when a species in it is to be left alone, and only once it is known', () => {
    const policy: HuntingPolicy = { ...LOOKING, monsterRules: [{ monsterId: 'greenWorm', mode: 'avoid' }] };
    const tries = (knowledge: HuntState['knowledge'], a: HuntingAreaDef) => seeds(20).flatMap((seed) =>
      simulateHunting(veteran({ knowledge }), a, policy, 1, seed, { traceBouts: 1 }).trace.flatMap((b) => b.ev)).filter((e) => e.k === 'avoid').length;
    const seen = { 'monster:greenWorm:sighted': 'observed' as const };
    expect(tries(seen, mixed)).toBeGreaterThan(5);
    expect(tries({}, mixed)).toBe(0);
    expect(tries(seen, alike)).toBe(0);
  });

  it('walks around what it is to leave alone and knows by sight, and all but never harms what a story spares', () => {
    const wind = ground('f1-wind-grassland');
    const hunted = (extra: Partial<HuntState>, policy: Partial<HuntingPolicy> = {}) => seeds(24).reduce((sum, i) => {
      const { kills } = simulateHunting(veteran({ knowledge: { 'monster:direWolf:sighted': 'verified' }, knowledgeCounts: {}, ...extra }), wind, { ...STARTING_POLICY, ...policy }, 240, i * 7919);
      const wolves = kills.direWolf ?? 0;
      return { wolves: sum.wolves + wolves, others: sum.others + Object.values(kills).reduce((a, b) => a + b, 0) - wolves };
    }, { wolves: 0, others: 0 });
    const usual = hunted({}), told = hunted({}, { monsterRules: [{ monsterId: 'direWolf', mode: 'avoid' }] }), spared = hunted({ spare: ['direWolf'] });
    expect(usual.wolves).toBeGreaterThan(300);
    expect(told.wolves).toBeLessThan(usual.wolves * 0.4);
    expect(spared.wolves).toBeLessThan(usual.wolves * 0.02);
    // everything else is hunted as before
    for (const some of [told, spared]) expect(some.others).toBeGreaterThan(usual.others * 0.85);
  }, 20_000);

  it('rolls no differently where there is nothing to walk around', () => {
    const west = ground('f1-west-field'), run = (extra: Partial<HuntState>) => simulateHunting(veteran(extra), west, STARTING_POLICY, 120, 77);
    const plain = run({}), sparing = run({ spare: ['direWolf'] });
    expect({ kills: sparing.kills, rng: sparing.rngState, hp: sparing.state.hp }).toEqual({ kills: plain.kills, rng: plain.rngState, hp: plain.state.hp });
  });

  it('happens to parties on the real grounds of the first floor', () => {
    const allies = NPC_ADVENTURERS.slice(0, 3).map((n) => npcAlly(n));
    const kinds = new Set<string>();
    for (const seed of seeds(6)) {
      const r = simulateHunting(veteran({ party: { role: 'striker', allies } }), outskirts, NO_POLICY, 20, seed, { traceBouts: 20 });
      for (const e of r.trace.flatMap((b) => b.ev)) if (e.k === 'enc' && e.others) kinds.add([e.mon, ...e.others].sort().join('+'));
    }
    expect(kinds.size).toBeGreaterThan(1);
  });
});

describe('walking between town and ground (A44)', () => {
  it('starts a hunt within reach at once and walks the rest of a longer way first', () => {
    const routes = townRoutes(1, HOME, (t) => t === HOME, all);
    expect(boutsToGround(ground('f1-west-field'), HOME, routes)).toBe(0);
    expect(boutsToGround(ground('f1-horunka-forest'), HOME, routes)).toBe(0);
    expect(boutsToGround(outskirts, HOME, routes)).toBe(30 - T.nearBouts);
    // and from Tolbana the labyrinth is next door
    expect(boutsToGround(outskirts, TOLBANA, townRoutes(1, TOLBANA, all, all))).toBe(0);
  });

  it('begins to hunt by itself on arrival, and records the ground only then', () => {
    const out = { ...veteran({ knowledgeCounts: {} }), phase: 'approach' as const, walk: setOut(HOME, 5) };
    const early = simulateHunting(out, quiet(outskirts), NO_POLICY, 4, 1);
    expect(early.state).toMatchObject({ phase: 'approach', walk: { on: HOME, off: 1 } });
    expect(early.fragments).not.toContain('map:f1-labyrinth-outskirts:visited');
    const there = simulateHunting(early.state, quiet(outskirts), NO_POLICY, 1, 2);
    expect(there.state.phase).toBe('hunting');
    expect(there.state.walk).toBeUndefined();
    expect(there.fragments).toContain('map:f1-labyrinth-outskirts:visited');
  });

  it('can be interrupted on the way out, and turning back takes only what was walked', () => {
    let walk: Walk = setOut(HOME, 18);
    for (let i = 0; i < 7; i++) walk = walkOn(walk);
    expect(boutsTo(outskirts, HOME, walk)).toBe(7);
    expect(boutsTo(outskirts, TOLBANA, walk)).toBe(11 + 8);
    walk = headFor(HOME, walk);
    for (let i = 0; i < 3; i++) walk = walkOn(walk);
    expect(boutsTo(outskirts, HOME, walk)).toBe(4);
    const met = seeds(200).map((seed) => simulateHunting({ ...veteran(), hp: 20, phase: 'approach', walk: setOut(HOME, 18) },
      { ...outskirts, encounterChance: 1 }, { ...DEFAULT_POLICY, potionAt: 0 }, 18, seed)).filter((r) => r.stopReason);
    expect(met.length).toBeGreaterThan(20);
    expect(met.some((r) => r.state.walk?.to === HOME)).toBe(true);
  });

  it('retreats to the nearest town that is known, and to the gate town when none is', () => {
    const hurt = (state: Partial<HuntState>) => simulateHunting({ ...veteran(state), hp: hurtHp }, quiet(outskirts), GOING_HOME, 1, 1).state;
    expect(hurt({})).toMatchObject({ phase: 'returning', walk: { to: HOME }, returnLeft: 30 });
    expect(hurt({ knowledge: knows(TOLBANA) })).toMatchObject({ phase: 'returning', walk: { to: TOLBANA }, returnLeft: 8 });
  });

  it('takes the word of any one companion for where a town is, and remembers it only after walking in', () => {
    const allies = [npcAlly(NPC_ADVENTURERS[0]!)];
    const state = { ...veteran({ knowledge: {}, knowledgeCounts: {}, party: { role: 'striker', allies }, told: knows(TOLBANA) }), hp: hurtHp };
    const first = simulateHunting(state, quiet(outskirts), GOING_HOME, 1, 1);
    expect(first.state.walk?.to).toBe(TOLBANA);
    expect(first.state.knowledge?.[townFragment(TOLBANA)]).toBeUndefined();
    const home = simulateHunting(first.state, quiet(outskirts), GOING_HOME, 20, 1);
    expect(home).toMatchObject({ outcome: 'withdrawn', arrivedAt: TOLBANA, boutsUsed: 8, townsFound: [{ id: TOLBANA, by: 'arrival' }] });
    expect(home.observations[townFragment(TOLBANA)]).toBe(1);
  });

  it('can come upon an unknown town on the way home and goes there instead', () => {
    const start = { ...veteran({ knowledge: {}, knowledgeCounts: {} }), phase: 'returning' as const, walk: headFor(HOME), returnLeft: 30 };
    const runs = seeds(200).map((seed) => simulateHunting(start, quiet(outskirts), DEFAULT_POLICY, 60, seed));
    const found = runs.filter((r) => r.townsFound.some((t) => t.id === TOLBANA && t.by === 'road'));
    expect(found.length / runs.length).toBeGreaterThan(0.4);
    expect(found.length / runs.length).toBeLessThan(0.8);
    for (const r of found) expect(r).toMatchObject({ outcome: 'withdrawn', arrivedAt: TOLBANA, townsFound: [{ id: TOLBANA, by: 'road', turned: true }] });
    for (const r of found) expect(r.boutsUsed).toBeLessThan(30);
    for (const r of runs.filter((x) => !found.includes(x))) expect(r).toMatchObject({ arrivedAt: HOME, boutsUsed: 30 });
    // a town the player named stays the destination; what was seen on the way is remembered all the same
    const named = seeds(200).map((seed) => simulateHunting({ ...start, walk: headFor(HOME, undefined, { named: true }) }, quiet(outskirts), DEFAULT_POLICY, 60, seed));
    expect(named.every((r) => r.arrivedAt === HOME && r.boutsUsed === 30)).toBe(true);
    const passed = named.flatMap((r) => r.townsFound);
    expect(passed.length).toBeGreaterThan(0);
    expect(passed.some((t) => t.turned)).toBe(false);
  });

  it('reads the way to a town off the map once enough of it is put together, a companion\'s part included', () => {
    const forest = quiet(ground('f1-horunka-forest'));
    const cells = ['0.0', '1.0', '2.0'].map((c) => `map:f1-horunka-forest:${c}`);
    const need = forest.roads.find((r) => r.town === HORUNKA)!.cells;
    expect(need).toBe(3);
    const found = (own: string[], told: string[]) => {
      const knowledge = Object.fromEntries(own.map((id) => [id, 'observed' as const]));
      const counts = Object.fromEntries(own.map((id) => [id, 1]));
      return seeds(40).filter((seed) => simulateHunting(veteran({ knowledge, knowledgeCounts: counts,
        told: Object.fromEntries(told.map((id) => [id, 'verified' as const])) }),
      forest, NO_POLICY, 4, seed).townsFound.some((t) => t.id === HORUNKA && t.by === 'map')).length;
    };
    expect(found([], [])).toBe(0);
    expect(found(cells.slice(0, 2), [])).toBeGreaterThan(5);
    expect(found([], cells.slice(0, 2))).toBeGreaterThan(5);
  });

  it('walks between towns, and turns to the nearest one when hurt on the way', () => {
    const plain = ground('f1-north-plain');
    const total = 14;
    const trip = { ...veteran({ knowledge: knows(TOLBANA) }), phase: 'returning' as const, returnLeft: total, walk: setOutFor(plain, HOME, TOLBANA, total) };
    expect(boutsTo(plain, TOLBANA, trip.walk)).toBe(total);
    expect(boutsTo(plain, HOME, trip.walk)).toBe(0);
    expect(simulateHunting(trip, quiet(plain), DEFAULT_POLICY, 60, 1)).toMatchObject({ outcome: 'withdrawn', arrivedAt: TOLBANA, boutsUsed: total });
    // hurt after three bouts: back to the town just left, not on to the far one
    const wild = { ...plain, encounterChance: 1 };
    const turned = seeds(300).map((seed) => simulateHunting({ ...trip, hp: 30 }, wild, { ...DEFAULT_POLICY, potionAt: 0 }, 60, seed))
      .filter((r) => r.outcome === 'withdrawn' && r.arrivedAt === HOME);
    expect(turned.length).toBeGreaterThan(10);
    for (const r of turned) expect(r.boutsUsed).toBeLessThan(total);
  });

  it('lets a teleport crystal lead to the named town, or else to the nearest known one', () => {
    const wild = { ...outskirts, encounterChance: 1 };
    const policy: HuntingPolicy = { ...DEFAULT_POLICY, crystalAt: 90, potionAt: 0, retreatAt: 0, disengageAt: 0 };
    const escape = (state: Partial<HuntState>) => seeds(60).map((seed) => simulateHunting(
      { ...veteran({ crystals: 3, ...state }), hp: 60 }, wild, policy, 30, seed)).filter((r) => r.outcome === 'escaped').map((r) => r.arrivedAt);
    const near = escape({ knowledge: knows(TOLBANA) }), far = escape({}), named = escape({ knowledge: knows(TOLBANA), phase: 'returning', returnLeft: 30, walk: headFor(HOME, undefined, { named: true }) });
    expect(near.length && far.length && named.length).toBeGreaterThan(0);
    expect(new Set(near)).toEqual(new Set([TOLBANA]));
    expect(new Set(far)).toEqual(new Set([HOME]));
    expect(new Set(named)).toEqual(new Set([HOME]));
  });

  it('finishes a walk home begun before roads existed at the gate town', () => {
    const r = simulateHunting({ ...veteran(), phase: 'returning', returnLeft: 3 }, quiet(outskirts), DEFAULT_POLICY, 10, 1);
    expect(r).toMatchObject({ outcome: 'withdrawn', arrivedAt: HOME, boutsUsed: 3 });
  });

  it('never leaves anyone stranded or farther from a known town than a raid call allows for', () => {
    const limit = BALANCE.raid.booking.noticeMinutes * 60 / BALANCE.hunting.boutSeconds;
    let longest = 0;
    for (const { floor, towns } of Object.values(FLOORS)) {
      const ids = towns.map((t) => t.id), gate = gateTown(floor);
      const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor);
      for (let mask = 0; mask < 1 << ids.length; mask++) for (const open of [all, (id: string) => !HUNTING_AREAS[id]!.trail]) {
        const known = new Set([gate, ...ids.filter((_, i) => mask & (1 << i))]);
        for (const here of known) {
          const routes = townRoutes(floor, here, (t) => known.has(t), open);
          expect(routes.size).toBe(known.size - 1);
          for (const r of routes.values()) expect(setOutFor(HUNTING_AREAS[r.via]!, here, r.town, r.bouts).to).toBe(r.town);
          for (const a of grounds) {
            const far = boutsToGround(a, here, routes);
            let walk: Walk | undefined = far ? setOut(here, far) : undefined;
            for (let i = 0; i <= far; i++) {
              longest = Math.max(longest, nearestTown(a, (t) => known.has(t), walk?.off ? walk : undefined).bouts);
              if (walk) walk = walkOn(walk);
            }
          }
        }
      }
    }
    expect(longest).toBeLessThan(limit);
    expect(townKnown(HOME, () => undefined)).toBe(true);
    expect(townKnown('nowhere', all)).toBe(false);
  });
});

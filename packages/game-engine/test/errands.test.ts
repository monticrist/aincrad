import { describe, expect, it } from 'vitest';
import {
  BALANCE, ERRANDS, ERRAND_LOTS, FLOORS, HUNTING_AREAS, ITEMS, MONSTERS, NPC_ADVENTURERS, QUESTS, RECIPES, SOURCE_PEOPLE, getErrand,
  type ErrandDef, type ErrandPay,
} from '@aincrad/game-data';
import {
  CAMP_FOOD, STARTING_POLICY, confidenceFor, errandFragment, factKind, filledAt, lotsIn, manyLots, npcAlly, payFor, simulateHunting, visitAfter, visitsMade,
  type HuntDeed, type HuntState, type Pack,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const BOUT = BALANCE.hunting.boutSeconds * 1000;
const FLOOR_1 = ERRANDS.filter((e) => e.floor === 1);
/** everything that walks about on a floor, also as somebody's company */
const living = (floor: number) => new Set(Object.values(HUNTING_AREAS).filter((a) => a.floor === floor)
  .flatMap((a) => a.spawns.flatMap((s) => [s.monsterId, ...(s.with ?? []).map((w) => w.monsterId)])));
const dropped = (floor: number) => new Set([...living(floor)].flatMap((id) => MONSTERS[id]!.drops.map((d) => d.itemId)));
const sold = (wants: Pack) => Object.entries(wants).reduce((n, [id, k]) => n + k * ITEMS[id]!.sell, 0);
/** to whoever makes use of it: what the shop sells at its price, meals at what it pays for them */
const worth = ({ col = 0, items = {} }: ErrandPay) => Object.entries(items).reduce((n, [id, k]) => n + k * (ITEMS[id]!.buy ?? ITEMS[id]!.sell), col);
const spoken = (e: ErrandDef) => e.visits.flatMap((v) => [v.asksKo, v.thanksKo]);

describe('the errands of floor 1 (A49)', () => {
  it('are asked for in every town, each of them its own', () => {
    expect(new Set(ERRANDS.map((e) => e.id)).size).toBe(ERRANDS.length);
    expect(ERRANDS.map((e) => e.id).sort()).toEqual(Object.keys(ERRAND_LOTS).sort());
    for (const town of FLOORS[1]!.towns) expect(FLOOR_1.filter((e) => e.giver.town === town.id).length, town.id).toBeGreaterThanOrEqual(2);
    for (const e of ERRANDS) {
      expect(e.id.startsWith(`f${e.floor}-`), e.id).toBe(true);
      expect(FLOORS[e.floor]!.towns.some((t) => t.id === e.giver.town), e.id).toBe(true);
      expect(getErrand(e.id)).toBe(e);
      // an errand and a story are never taken for each other
      expect(QUESTS.some((q) => q.id === e.id || q.nameKo === e.nameKo), e.id).toBe(false);
    }
    // nobody asks for what somebody else is after
    const wanted = ERRANDS.flatMap((e) => Object.keys(e.wants));
    expect(new Set(wanted).size).toBe(wanted.length);
  });

  it('leave no material of the floor that is good for nothing but the shop', () => {
    const made = new Set(RECIPES.flatMap((r) => Object.keys(r.inputs)));
    const told = new Set(QUESTS.flatMap((q) => [q.lead?.itemId, ...q.steps.flatMap((s) => [s.requirement, ...(s.branches ?? []).map((b) => b.requirement)]).map((r) => (r?.kind === 'deliver' ? r.itemId : undefined))]));
    const asked = new Set(FLOOR_1.flatMap((e) => Object.keys(e.wants)));
    const materials = [...dropped(1)].filter((id) => ITEMS[id]!.kind === 'material');
    expect(materials.length).toBeGreaterThanOrEqual(15);
    for (const id of materials) expect(made.has(id) || told.has(id) || asked.has(id), id).toBe(true);
    // and what they ask for is the rest: no story or workshop is left short by it
    for (const id of asked) {
      expect(materials, id).toContain(id);
      expect(made.has(id) || told.has(id), id).toBe(false);
      // a camp would eat it up behind one's back
      expect(CAMP_FOOD.has(id), id).toBe(false);
    }
  });

  it('are worth a little more than the shop, and never a living', () => {
    const { least, most } = BALANCE.errand.worth;
    expect(least).toBeGreaterThan(1);
    for (const e of ERRANDS) {
      const rate = worth(e.gives) / sold(e.wants);
      expect(rate, e.id).toBeGreaterThanOrEqual(least);
      expect(rate, e.id).toBeLessThanOrEqual(most);
      // Col and goods, nothing that makes anybody stronger: what is asked for can be bought
      expect(Object.keys(e.gives).filter((k) => k !== 'col' && k !== 'items'), e.id).toEqual([]);
      for (const id of Object.keys(e.gives.items ?? {})) expect(ITEMS[id]!.kind, id).toBe('consumable');
      // nothing one is given is asked for by somebody else
      for (const id of Object.keys(e.gives.items ?? {})) expect(ERRANDS.some((o) => o.wants[id]), id).toBe(false);
    }
    // in every town one of them is repaid in Col alone, and one of them otherwise
    for (const town of FLOORS[1]!.towns) {
      const goods = FLOOR_1.filter((e) => e.giver.town === town.id).map((e) => Boolean(e.gives.items));
      expect(goods, town.id).toContain(true);
      expect(goods, town.id).toContain(false);
    }
  });

  it('are spoken by people: nobody of the source works, no creature the reader may not have met', () => {
    const creatures = Object.values(MONSTERS).map((m) => m.nameKo);
    for (const e of ERRANDS) {
      expect(e.visits.length, e.id).toBeGreaterThanOrEqual(3);
      expect(e.nameKo.length, e.id).toBeLessThanOrEqual(14);
      expect(e.traceKo.length, e.id).toBeLessThanOrEqual(70);
      for (const text of [e.nameKo, e.giver.nameKo, e.traceKo, ...spoken(e)]) {
        for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(text.includes(who), `${e.id}: ${who}`).toBe(false);
        for (const name of creatures) expect(text.includes(name), `${e.id}: ${name}`).toBe(false);
        // particles are written for the word before them
        expect(/[가-힣](이\(가\)|을\(를\)|은\(는\)|와\(과\))/.test(text), text).toBe(false);
        // speech is set in the marks the stories use, and every one of them is closed
        expect(/["']/.test(text), text).toBe(false);
        expect(text.split('“').length, text).toBe(text.split('”').length);
      }
      for (const text of spoken(e)) { expect(text.length, `${e.id}: ${text}`).toBeGreaterThan(25); expect(text.length, `${e.id}: ${text}`).toBeLessThanOrEqual(200); }
      expect(SOURCE_PEOPLE.some((who) => e.giver.nameKo.endsWith(who)), e.id).toBe(false);
      expect(new Set(spoken(e)).size, e.id).toBe(spoken(e).length);
      expect(e.canon, e.id).toBe(false);
    }
  });
});

describe('an errand is counted in the pack (A49)', () => {
  const wants = { cord: 4, horn: 1 };
  const hunt = (deeds: HuntDeed[], from = 0) => ({ deeds, from, boutMs: BOUT });

  it('by full lots, of everything that is asked for', () => {
    expect(lotsIn(wants, {})).toBe(0);
    expect(lotsIn(wants, { cord: 12 })).toBe(0);
    expect(lotsIn(wants, { cord: 11, horn: 9 })).toBe(2);
    expect(manyLots(wants, 3)).toEqual({ cord: 12, horn: 3 });
    expect(payFor({ gives: { col: 65, items: { soup: 2 } } }, 3)).toEqual({ col: 195, items: { soup: 6 } });
    expect(payFor({ gives: { items: { crystal: 1 } } }, 2)).toEqual({ items: { crystal: 2 } });
  });

  it('is full at the end of the bout that brought the last piece', () => {
    const deeds: HuntDeed[] = [{ bout: 0, ground: true }, { bout: 2, ground: true, drops: { cord: 3 } }, { bout: 5, ground: true, drops: { cord: 1, meat: 2 } }, { bout: 9, drops: { cord: 5 } }];
    expect(filledAt({ cord: 4 }, {}, hunt(deeds))).toBe(6 * BOUT);
    expect(filledAt({ cord: 4 }, { cord: 1 }, hunt(deeds, 1000))).toBe(1000 + 3 * BOUT);
    expect(filledAt({ cord: 4, horn: 1 }, {}, hunt(deeds))).toBeNull();
    // a lot that lay there already is no news
    expect(filledAt({ cord: 4 }, { cord: 4 }, hunt(deeds))).toBeNull();
  });

  it('has something new to say for a few visits, and then stays with the last', () => {
    const e = { visits: ['one', 'two', 'three'].map((asksKo) => ({ asksKo, thanksKo: '' })) };
    let made = 0;
    const heard = Array.from({ length: 6 }, () => { const { asksKo } = visitAfter(e, made); made = visitsMade(e, made); return asksKo; });
    expect(heard).toEqual(['one', 'two', 'three', 'three', 'three', 'three']);
    // it is no tally: nobody can tell afterwards how often one came
    expect(made).toBe(3);
  });

  it('is known for good once it has been heard of', () => {
    expect(factKind(errandFragment('f1-thread'))).toBe('heard');
    expect(confidenceFor(errandFragment('f1-thread'), 1)).toBe('verified');
    expect(factKind('errand:f1-thread')).toBeNull();
    expect(factKind('errand:f1-thread:done')).toBeNull();
  });
});

describe('what a hunt brings home for errands (A49)', () => {
  const strong = (party?: HuntState['party']): HuntState => ({
    ...makeState({ level: 8, weapon: 'ironSword', armorDef: 8, potions: 60, prof: 200, attrs: { strength: 14, agility: 14, endurance: 14, vitality: 14 } }), ...(party && { party }),
  });
  const wind = area('f1-wind-grassland');
  const picked = (deeds: readonly HuntDeed[]) => deeds.reduce<Record<string, number>>((all, d) => { for (const [id, n] of Object.entries(d.drops ?? {})) all[id] = (all[id] ?? 0) + n; return all; }, {});

  it('lists everything that went into the pack, alone or as one of a party', () => {
    for (const party of [undefined, { role: 'striker' as const, allies: NPC_ADVENTURERS.slice(0, 2).map((n) => npcAlly(n)) }]) {
      const r = simulateHunting(strong(party), wind, STARTING_POLICY, 480, 11, { deeds: true });
      expect(Object.keys(r.drops).length).toBeGreaterThan(1);
      expect(picked(r.deeds!)).toEqual(r.drops);
    }
    // what is caught at a camp goes into the same pack
    const west = HUNTING_AREAS['f1-west-field']!;
    const water = Object.fromEntries(west.map.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'W' ? [[`map:${west.id}:${x}.${y}`, 'verified' as const]] : []))));
    const angler = simulateHunting({ ...strong(), life: { fishing: 100 }, knowledge: water, knowledgeCounts: {}, familiarity: { patterns: {}, weapons: {}, psyche: { stress: 55 } } },
      west, STARTING_POLICY, 240, 5, { deeds: true });
    expect(angler.camp.caught.riverTrout).toBeGreaterThan(0);
    expect(picked(angler.deeds!)).toEqual(angler.drops);
  });

  it('is full at the same moment, and told of once, however the hunt is cut into parts', () => {
    const errands = ERRANDS.filter((e) => ['f1-blankets', 'f1-soles', 'f1-quills'].includes(e.id));
    const bouts = 720;
    const settle = (size: number) => {
      const told: Record<string, number[]> = {}, pack: Record<string, number> = {};
      let state = strong(), rng = 7;
      for (let at = 0; at < bouts; at += size) {
        const r = simulateHunting(state, wind, STARTING_POLICY, Math.min(size, bouts - at), rng, { deeds: true });
        for (const e of errands) {
          const full = filledAt(e.wants, pack, { deeds: r.deeds!, from: at * BOUT, boutMs: BOUT });
          if (full !== null) (told[e.id] ??= []).push(full);
        }
        for (const [id, n] of Object.entries(r.drops)) pack[id] = (pack[id] ?? 0) + n;
        ({ state, rngState: rng } = r);
        if (r.outcome !== 'continue') throw new Error('this one was meant to stay out');
      }
      return { told, pack };
    };
    const whole = settle(bouts);
    // stings and fangs are what this ground has; nobody finds feathers here
    expect(Object.keys(whole.told).sort()).toEqual(['f1-blankets', 'f1-soles']);
    for (const times of Object.values(whole.told)) expect(times).toHaveLength(1);
    for (const size of [1, 7, 240]) expect(settle(size), String(size)).toEqual(whole);
  });
});

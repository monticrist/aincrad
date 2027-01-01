import { describe, expect, it } from 'vitest';
import { WAY_IDS, type WayId } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, WAYS, getNpc, getWay } from '@aincrad/game-data';
import {
  Rng, STARTING_POLICY, WITHDRAW_RULES_VERSION, addWays, grownBy, initCombat, isWayLevel, learningBy, learningOf, maxHpFor, nextWayLevel, npcAlly, simulateHunting, simulateTraining,
  stepCombat, wayLevelOf, wayOffer, wayOrder, xpForNext, type CombatInit, type HuntResult, type HuntState, type WayReport,
} from '../src/index.ts';
import { party } from './combat.helpers.ts';
import { liveState } from './hunting-helpers.ts';

/** Ways of fighting (A67): every few levels one is chosen, for good; what it trains grows by itself until the next. */
const W = BALANCE.ways;

describe('which way is offered when', () => {
  it('comes at the second level and every third from there, and rules the levels in between', () => {
    expect(Array.from({ length: 9 }, (_, i) => i + 1).filter(isWayLevel)).toEqual([2, 5, 8]);
    expect([1, 2, 3, 4, 5, 7, 8].map(wayLevelOf)).toEqual([null, 2, 2, 2, 5, 5, 8]);
    expect([1, 2, 4, 5].map(nextWayLevel)).toEqual([2, 5, 5, 8]);
    const last = W.first + (W.most - 1) * W.every;
    expect([nextWayLevel(last - 1), nextWayLevel(last), wayLevelOf(last + W.every)]).toEqual([last, null, null]);
  });

  it('offers three of different kinds, never one that is known or works against one that is', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const order = wayOrder(new Rng(seed)), owned: WayId[] = [];
      expect([...order].sort()).toEqual([...WAY_IDS].sort());
      for (let i = 0; i < W.most; i++) {
        const offer = wayOffer(order, owned);
        expect(offer).toHaveLength(W.offer);
        if (!i) expect(new Set(offer.map((id) => getWay(id)!.kind)).size).toBe(3);
        for (const id of offer) {
          expect(owned).not.toContain(id);
          expect(owned.map((o) => getWay(o)!.against)).not.toContain(id);
        }
        owned.push(offer[seed % W.offer]!);
      }
    }
  });

  it('is as much growth whichever way is chosen', () => {
    for (const way of WAYS) expect(new Set(way.trains).size).toBe(2);
    const { attributes } = liveState(), way = learningOf('riposte', 5);
    expect(learningBy([{ id: 'heavy', level: 2 }, { id: 'riposte', level: 5 }])).toEqual(way);
    expect(learningBy([])).toBeUndefined();
    const grown = grownBy(attributes, [6, 7, 8, 9], way);
    // the eighth level belongs to the next choice
    expect(grown).toEqual({ ...attributes, parrying: attributes.parrying + 2, guarding: attributes.guarding + 2 });
    expect(grownBy(attributes, [6, 7], undefined)).toBe(attributes);
  });
});

const crew = () => ({ role: 'striker' as const, leader: true, allies: ['npc-support-1', 'npc-tank-1', 'npc-striker-1'].map((id) => npcAlly(getNpc(id)!)) });
const hunter = (ways?: WayId[], more: Partial<HuntState> = {}): HuntState => ({ ...liveState({ level: 6, weapon: 'ironSword', prof: 120, armorDef: 3, potions: 8 }), ...(ways && { ways }), ...more });
/** a hunt, begun anew whenever it ends */
function hunt(start: () => HuntState, areaId: string, bouts: number, every = bouts, seed = 11) {
  let state = start(), rng = seed, ways: WayReport = {}, dealt = 0, xp = 0;
  const trace: HuntResult['trace'] = [];
  for (let done = 0; done < bouts;) {
    const r = simulateHunting(state, HUNTING_AREAS[areaId]!, STARTING_POLICY, Math.min(every, bouts - done), rng, { traceBouts: every });
    done += r.boutsUsed; rng = r.rngState; xp += r.xpGained; dealt += Object.values(r.attackStats).reduce((n, s) => n + s.dmg, 0);
    ways = addWays(ways, r.ways); trace.push(...r.trace);
    state = r.outcome === 'continue' ? r.state : start();
  }
  return { ways, dealt, xp, trace, rng };
}

describe('ways of fighting on a hunt', () => {
  it.each(WAY_IDS.map((id) => [id]))('%s has its moments, in the report and in the scenes', (id) => {
    const at = (withCrew: boolean) => hunt(() => hunter([id], withCrew ? { party: crew() } : {}), 'f1-horunka-forest', 720);
    const alone = at(false), beside = at(true);
    expect((alone.ways[id]?.n ?? 0) + (beside.ways[id]?.n ?? 0)).toBeGreaterThan(5);
    expect(Object.keys({ ...alone.ways, ...beside.ways })).toEqual([id]);
    // footing lost and blows read are no blows of one's own, and are told by other events
    if (['heavy', 'reread', 'stand'].includes(id)) return;
    const shown = [...alone.trace, ...beside.trace].flatMap((b) => b.ev).filter((e) => 'way' in e && e.way === id && !('i' in e && e.i));
    expect(shown.length).toBeGreaterThan(5);
  }, 60_000);

  it('do nothing for whoever has none, and roll no dice', () => {
    for (const mates of [undefined, crew()]) for (const seed of [3, 44]) {
      const as = (ways?: WayId[]) => simulateHunting(hunter(ways, mates && { party: structuredClone(mates) }), HUNTING_AREAS['f1-horunka-forest']!, STARTING_POLICY, 240, seed, { traceBouts: 240 });
      const none = as(), empty = as([]);
      expect(none.ways).toBeUndefined();
      expect({ ...empty, state: { ...empty.state, ways: undefined } }).toEqual({ ...none, state: { ...none.state, ways: undefined } });
    }
  });

  it('come to the same however often the hunt is settled', () => {
    const start = () => ({ ...hunter(['again', 'slip', 'rush', 'sweep']), party: crew(), learning: learningOf('sweep', 5) });
    const whole = hunt(start, 'f1-horunka-forest', 240);
    for (const every of [1, 20]) {
      const cut = hunt(start, 'f1-horunka-forest', 240, every);
      expect([cut.rng, cut.xp, cut.ways && Object.fromEntries(Object.entries(cut.ways).map(([k, v]) => [k, v.n]))])
        .toEqual([whole.rng, whole.xp, Object.fromEntries(Object.entries(whole.ways).map(([k, v]) => [k, v.n]))]);
    }
  }, 60_000);

  it('goes on training by itself, at the moment a level is reached', () => {
    const start = { ...hunter(['heavy']), level: 5, xp: xpForNext(5) - 100, learning: learningOf('heavy', 5) };
    const r = simulateHunting({ ...start, party: crew() }, HUNTING_AREAS['f1-horunka-forest']!, STARTING_POLICY, 1440, 16);
    expect(r.levelsGained[0]).toBe(6);
    const mine = r.levelsGained.filter((lv) => lv < 8).length;
    // practice may add to it, nothing takes from it
    expect(r.state.attributes.endurance).toBeGreaterThanOrEqual(start.attributes.endurance + mine);
    expect(r.state.attributes.strength).toBeGreaterThanOrEqual(start.attributes.strength + mine);
    expect(r.state.maxHp).toBe(maxHpFor(r.state.level, r.state.attributes));
    expect(simulateHunting({ ...start, learning: undefined, party: crew() }, HUNTING_AREAS['f1-horunka-forest']!, STARTING_POLICY, 1440, 16).state.attributes.endurance).toBeLessThan(r.state.attributes.endurance);
  });

  it('is trained in the training ground as well, however the hours are cut', () => {
    const at = { level: 2, xp: 0, attributes: hunter().attributes, familiarity: { patterns: {}, weapons: {} }, learning: learningOf('finish', 2), skill: { id: 'oneHandedSword', proficiency: 0, recent: {} } };
    const whole = simulateTraining(at, 400, 9);
    expect(whole.levelsGained.length).toBeGreaterThan(0);
    const mine = whole.levelsGained.filter((lv) => lv < 5).length;
    expect(whole.attributes.strength).toBe(at.attributes.strength + mine);
    let state: Parameters<typeof simulateTraining>[0] = at, rng = 9, last = whole;
    for (let i = 0; i < 40; i++) { last = simulateTraining(state, 10, rng); rng = last.rngState; state = { ...state, ...last, skill: { ...state.skill, proficiency: last.proficiency, recent: last.recent } }; }
    expect([last.level, last.xp, last.attributes, last.proficiency]).toEqual([whole.level, whole.xp, whole.attributes, whole.proficiency]);
  });
});

describe('ways of fighting in a battle of parties', () => {
  const fight = (ways: WayId[] | undefined, seed: number, every?: number): ReturnType<typeof initCombat> & { events: ReturnType<typeof stepCombat> } => {
    const init: CombatInit = { ...party(seed % 2 ? 'f1-e2' : 'f1-e3', { seed, retreatAt: 0.05 }), rulesVersion: WITHDRAW_RULES_VERSION };
    if (ways) init.combatants = init.combatants.map((c) => (c.kind === 'player' ? { ...c, ways } : c));
    const s = initCombat(init), events: ReturnType<typeof stepCombat> = [];
    while (!s.outcome && s.tick < init.maxTicks) events.push(...stepCombat(init, s, [], every ? s.tick + every : init.maxTicks));
    return { ...s, events };
  };
  const me = (s: ReturnType<typeof fight>) => s.units.find((u) => u.kind === 'player')!;

  it('have their moments there too, and only theirs', () => {
    const seeds = [1, 2, 3, 4, 5, 6], seen: Partial<Record<WayId, number>> = {};
    for (const id of WAY_IDS) for (const seed of seeds) {
      const s = fight([id], seed), got = me(s).stats.ways ?? {};
      expect(Object.keys(got).filter((k) => k !== id)).toEqual([]);
      seen[id] = (seen[id] ?? 0) + (got[id]?.n ?? 0);
      for (const u of s.units) if (u.kind !== 'player') expect(u.stats.ways).toBeUndefined();
    }
    expect(WAY_IDS.filter((id) => !seen[id]), JSON.stringify(seen)).toEqual([]);
  }, 60_000);

  it('leave a battle nobody brings one to as it was, and play back the same in any pieces', () => {
    expect(me(fight(undefined, 3)).stats.ways).toBeUndefined();
    expect(fight([], 3).events).toEqual(fight(undefined, 3).events);
    const all: WayId[] = ['again', 'riposte', 'link', 'sweep', 'rush'];
    const whole = fight(all, 3), cut = fight(all, 3, 1);
    expect(whole.events.some((e) => e.k === 'hit' && e.way)).toBe(true);
    expect(cut.events).toEqual(whole.events);
  }, 60_000);
});

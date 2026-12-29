import { describe, expect, it } from 'vitest';
import { BALANCE, FLOORS, HUNTING_AREAS, INCIDENTS, ITEMS, MONSTERS, SOURCE_PEOPLE, STARTER_WEAPON, enhancedWeapon, getItem, groundLine, incident, shopStock, shopWeapon, townLine, townWeapons } from '@aincrad/game-data';
import { WEAPON_TYPES } from '@aincrad/shared';
import {
  bountyOn, groundMood, groundNow, incidentDone, incidentKey, incidentThanks, nextWorldState, supplyPrice, townMood, traderShelf, worldNews, worldStepAt, worldStepOfDay, worldStepStart,
  type WorldState,
} from '../src/index.ts';

const W = BALANCE.world, HOUR = 3_600_000;
/** a floor left to itself, or with so many kills made by players on every ground in every step */
function run(floor: number, steps: number, kills: (areaId: string, s: WorldState) => number = () => 0, hunters = 0, from = 1000) {
  const out: WorldState[] = [nextWorldState(floor, from, null)];
  for (let i = 1; i < steps; i++) {
    const state = out[i - 1]!;
    out.push(nextWorldState(floor, from + i, { state, hunters, kills: Object.fromEntries(Object.keys(state.pressure).map((id) => [id, kills(id, state)])) }));
  }
  return out;
}

describe('the world goes on by itself (A55)', () => {
  it('takes a step at the same hours of every day in Korea', () => {
    const midnight = Date.parse('2026-12-29T00:00:00+09:00'), step = worldStepAt(midnight);
    expect(worldStepStart(step)).toBe(midnight);
    expect(worldStepAt(midnight - 1)).toBe(step - 1);
    expect([0, 6, 12, 18].map((h) => worldStepOfDay(worldStepAt(midnight + h * HOUR)))).toEqual([0, 1, 2, 3]);
  });

  it('comes to the same whoever works it out, and begins quietly', () => {
    expect(run(1, 30)).toEqual(run(1, 30));
    for (const floor of Object.keys(FLOORS).map(Number)) for (let s = 0; s < 40; s++) {
      const first = nextWorldState(floor, s, null);
      expect(Object.keys(first.pressure).every((id) => groundMood(first, id) === 'calm')).toBe(true);
      expect([first.going, first.after]).toEqual([[], []]);
    }
  });

  it('is never still, and never all in flames', () => {
    for (const floor of [1, 2, 3, 5]) {
      const s = run(floor, 400), ids = Object.keys(s[0]!.pressure);
      const share = (mood: string) => s.reduce((n, x) => n + ids.filter((id) => groundMood(x, id) === mood).length, 0) / (s.length * ids.length);
      for (const mood of ['calm', 'stir', 'swarm']) expect(share(mood), `${floor} ${mood}`).toBeGreaterThan(0.1);
      expect(share('swarm'), String(floor)).toBeLessThan(0.45);
      // hardly a step without something to tell
      const told = s.slice(1).filter((x, i) => worldNews(floor, x, s[i]!).length > 0).length / (s.length - 1);
      expect(told, String(floor)).toBeGreaterThan(floor < 3 ? 0.95 : 0.8);
    }
  });

  it('answers to the hunting of players: what is hunted calms down', () => {
    const calm = (kills: number) => run(1, 200, (id) => (id === 'f1-west-field' ? kills : 0)).reduce((n, s) => n + s.pressure['f1-west-field']!, 0) / 200;
    expect(calm(W.pressure.hunterKills)).toBeLessThan(calm(0) - 15);
    expect(calm(2000)).toBeLessThan(W.pressure.stir);
    // other grounds go their own way
    expect(run(1, 60, (id) => (id === 'f1-west-field' ? 2000 : 0)).at(-1)!.pressure['f1-east-pass']).toBeTypeOf('number');
  });

  it('has troubles that end well or badly, and more often well when somebody lends a hand', () => {
    const ends = (kills: number, hunters: number) => {
      const s = run(1, 600, (id, x) => (x.going.some((g) => incident(g.id)!.areaId === id) ? kills : 0), hunters);
      const seen = new Map(s.flatMap((x) => x.after.map((a) => [incidentKey(a), a.won] as const)));
      return { n: seen.size, won: [...seen.values()].filter(Boolean).length / seen.size };
    };
    const alone = ends(0, 0), one = ends(150, 1), many = ends(900, 20);
    expect(alone.n).toBeGreaterThan(150);
    // hired hands alone manage now and then, or a floor with few players on it would be in distress for good; help is what turns it
    expect(alone.won).toBeGreaterThan(0.1);
    expect(alone.won).toBeLessThan(0.35);
    expect(one.won).toBeGreaterThan(0.75);
    expect(many.won).toBeGreaterThan(0.5);
  });

  it('lets every trouble have its turn, on a ground of its own, and what follows does follow', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      const s = run(floor, 900, () => 100);
      const all = INCIDENTS.filter((i) => i.floor === floor);
      expect(new Set(s.flatMap((x) => x.going.map((g) => g.id))).size).toBe(all.length);
      for (const x of s) {
        const at = x.going.map((g) => incident(g.id)!.areaId);
        expect(new Set(at).size).toBe(at.length);
        expect(at.length).toBeLessThanOrEqual(floor === 1 ? 2 : 1);
        for (const g of x.going) { expect(g.left).toBeGreaterThan(0); expect(g.left).toBeLessThanOrEqual(incident(g.id)!.steps); }
      }
    }
    // and it goes on so: the last months bring as many of them as the first
    for (const floor of [1, 2, 3, 4, 5]) {
      const s = run(floor, 900), begun = (from: number) => s.slice(from, from + 300).reduce((n, x) => n + x.going.filter((g) => g.left === incident(g.id)!.steps).length, 0);
      expect(begun(600), String(floor)).toBeGreaterThan(begun(0) * 0.7);
    }
    const s = run(1, 900);
    const lost = s.findIndex((x) => x.after.some((a) => a.id === 'f1-boar-drive' && !a.won));
    expect(lost).toBeGreaterThan(0);
    expect(s.slice(lost, lost + 14).some((x) => x.going.some((g) => g.id === 'f1-empty-stalls'))).toBe(true);
  });

  it('counts what everybody does towards a trouble as time passes', () => {
    const g = { id: 'f1-boar-drive', since: 1, left: 2, need: 340, hired: 200, done: 0 };
    expect(incidentDone(g, { kills: 0, part: 0 })).toBe(0);
    expect(incidentDone(g, { kills: 30, part: 0.5 })).toBe(80);
    expect(incidentDone({ ...g, left: 1, done: 90 }, { kills: 10, part: 1 })).toBe(300);
    expect(incidentDone({ ...g, left: 1, done: 900 }, { kills: 10, part: 1 })).toBe(340);
  });

  it('sends the trader round, but not into a town where things are bad', () => {
    const s = run(1, 300);
    expect(new Set(s.map((x) => x.trader.town)).size).toBe(FLOORS[1]!.towns.length + (s[0]!.trader.town === null ? 1 : 0));
    const kept = s.filter((x) => x.trader.kept);
    expect(kept.length).toBeGreaterThan(5);
    for (const x of kept) expect(townMood(x, x.trader.kept!)).toBe('dire');
    // where there is one town it comes and goes; every floor has had more since A60, so one is left with its first here
    const floor = FLOORS[4]!, towns = floor.towns;
    floor.towns = towns.slice(0, 1);
    const one = run(4, 100).map((x) => x.trader.town);
    floor.towns = towns;
    expect(one).toContain(null);
    expect(one).toContain('f4-rovia');
  });
});

describe('what the world does to a hunt and a purse (A55)', () => {
  it('leaves a quiet ground as it was measured, and pays for the crowded ones', () => {
    for (const a of Object.values(HUNTING_AREAS)) {
      expect(groundNow(a, 'calm')).toBe(a);
      const swarm = groundNow(a, 'swarm');
      expect(swarm.encounterChance).toBeGreaterThan(a.encounterChance);
      expect({ ...swarm, encounterChance: 0 }).toEqual({ ...a, encounterChance: 0 });
    }
  });
  it('pays the same bounty however a hunt is settled', () => {
    expect(bountyOn(1000, 'calm')).toEqual({ col: 0, rest: 0 });
    for (const mood of ['stir', 'swarm'] as const) {
      const parts = [7, 0, 13, 1, 1, 90, 3, 885];
      let rest = 0, col = 0;
      for (const p of parts) { const b = bountyOn(p, mood, rest); col += b.col; rest = b.rest; }
      expect({ col, rest }).toEqual(bountyOn(1000, mood));
      expect(col).toBe(1000 * W.ground[mood].bounty);
    }
  });
  it('thanks whoever was there, by what they did and only up to a point', () => {
    for (const d of INCIDENTS) {
      expect(incidentThanks(d, W.incident.thanks.from - 1)).toBeNull();
      const little = incidentThanks(d, 40)!, much = incidentThanks(d, 160)!;
      expect(much.col).toBeGreaterThan(3 * little.col);
      expect(incidentThanks(d, 5000)).toEqual(much);
      // about an hour or two of hunting, never a living
      expect(much.col).toBeLessThan(BALANCE.gear.price[d.floor]!.weapon);
    }
  });
  it('makes nothing that can be bought to be sold again', () => {
    for (const item of Object.values(ITEMS)) if (item.buy && shopStock(1).includes(item.id)) expect(supplyPrice(item.buy, 'easy')).toBeGreaterThan(item.sell);
    for (let step = 0; step < 60; step++) for (const { itemId, price } of traderShelf(1, step)) expect(price, itemId).toBeGreaterThan(getItem(itemId)!.sell);
  });
  it('has the trader carry other things every time', () => {
    const shelves = Array.from({ length: 12 }, (_, i) => traderShelf(2, i).map((x) => x.itemId).join());
    expect(new Set(shelves).size).toBeGreaterThan(8);
    for (const { itemId } of traderShelf(4, 7)) expect(getItem(itemId)!.gear?.floor ?? 4).toBe(4);
  });
});

describe('the smiths of single towns (A56)', () => {
  const dps = (id: string) => { const w = getItem(id)!.weapon!; return w.atk / w.intervalMs; };
  it('fill the way to the iron blade, for every weapon', () => {
    for (const town of ['f1-horunka', 'f1-razel', 'f1-medai']) for (const type of WEAPON_TYPES) {
      const id = townWeapons(town).find((x) => getItem(x)!.weapon!.type === type)!, item = getItem(id)!;
      expect(item.gear).toEqual({ floor: 1, level: 3 });
      expect(dps(id), id).toBeGreaterThan(dps(STARTER_WEAPON[type]) * 1.03);
      expect(dps(id), id).toBeLessThan(dps(shopWeapon(type, 1)!.id) * 1.02);
      expect(item.buy!).toBeLessThan(shopWeapon(type, 1)!.buy! / 2);
      // however well it is enhanced, the iron blade replaces it
      expect(enhancedWeapon(item, 4).atk, id).toBeLessThanOrEqual(shopWeapon(type, 1)!.weapon!.atk * item.line!.pace + 0.01);
    }
  });
  it('offer another hand on the floor’s level, not a better one', () => {
    for (const town of ['f1-reed-ferry', 'f1-lamp-dell', 'f2-marome', 'f2-taran', 'f3-kiln-hollow', 'f3-dessel']) for (const id of townWeapons(town)) {
      const common = shopWeapon(getItem(id)!.weapon!.type, getItem(id)!.gear!.floor)!;
      expect(dps(id) / dps(common.id), id).toBeGreaterThan(0.94);
      expect(dps(id) / dps(common.id), id).toBeLessThan(1.08);
    }
    // each town its own, and none of them in the common shop
    for (const floor of [1, 2, 3, 4, 5]) for (const t of FLOORS[floor]!.towns) for (const id of townWeapons(t.id)) expect(shopStock(floor)).not.toContain(id);
  });
});

describe('the words of the world', () => {
  const lines = [
    ...INCIDENTS.flatMap((d) => [d.nameKo, d.startKo, d.laterKo, d.won.textKo, d.lost.textKo]),
    ...Object.keys(HUNTING_AREAS).flatMap((id) => [groundLine(id, 'swarm'), groundLine(id, 'calm'), groundLine(id, 'stir')]),
    ...Object.values(FLOORS).flatMap((f) => f.towns.flatMap((t) => [townLine(t.id, 'easy'), townLine(t.id, 'uneasy'), townLine(t.id, 'dire')])),
  ];
  it('name nobody of the source works and no creature, and are read in one breath', () => {
    const creatures = Object.values(MONSTERS).map((m) => m.nameKo);
    for (const line of lines) {
      for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(line.includes(who), line).toBe(false);
      for (const name of creatures) expect(line.includes(name), line).toBe(false);
      expect(line.length, line).toBeLessThanOrEqual(70);
      expect(/["']|[가-힣](이\(가\)|을\(를\)|은\(는\))/.test(line), line).toBe(false);
    }
  });
  it('belong to places that are there', () => {
    expect(new Set(INCIDENTS.map((d) => d.id)).size).toBe(INCIDENTS.length);
    for (const d of INCIDENTS) {
      expect(HUNTING_AREAS[d.areaId]!.floor, d.id).toBe(d.floor);
      expect(FLOORS[d.floor]!.towns.some((t) => t.id === d.town), d.id).toBe(true);
      // whoever can hear of the trouble can get there: the town has a road to it
      expect(HUNTING_AREAS[d.areaId]!.roads.some((r) => r.town === d.town), d.id).toBe(true);
      for (const then of [d.won.then, d.lost.then]) if (then) expect(incident(then)!.floor, d.id).toBe(d.floor);
    }
    // on the floors that are played, every ground gets its turn
    for (const a of Object.values(HUNTING_AREAS)) if (a.floor <= 3) expect(INCIDENTS.some((d) => d.areaId === a.id), a.id).toBe(true);
  });
});

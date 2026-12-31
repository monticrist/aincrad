import { describe, expect, it } from 'vitest';
import { BALANCE, FLOORS, HUNTING_AREAS, INCIDENTS, MONSTERS, SOURCE_PEOPLE, TOWN_WORKS, getTownWork } from '@aincrad/game-data';
import type { HuntingPolicy } from '@aincrad/shared';
import {
  STARTING_POLICY, boutsTo, groundWith, mended, nextWorldState, raidFee, simulateHunting, townRoutes, workMost, workNeed, workOwn, workWay, worksOnGround, type WorkStanding, type WorldState,
} from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/** The works of a town (A85): what they cost, who decides how they are done, and what they do to a floor. */
const W = BALANCE.world.work, ROAD = getTownWork('f1-gate-road')!;
const stand = (work: string, way: string): WorkStanding[] => [{ work, way }];

describe('the works of the towns', () => {
  it('are written for towns and grounds of their own floor, and name nobody and nothing one may not know', () => {
    const towns = Object.values(FLOORS).flatMap((f) => f.towns.map((t) => ({ floor: f.floor, id: t.id, nameKo: t.nameKo.replace(/ 마을$/, '') })));
    for (const w of TOWN_WORKS) {
      const own = towns.find((t) => t.id === w.town)!;
      expect(own.floor, w.id).toBe(w.floor);
      expect(new Set(w.ways.map((x) => x.id)).size).toBe(2);
      expect(new Set(w.ways.map((x) => x.does.kind)).size, w.id).toBe(2);
      for (const { does } of w.ways) if ('grounds' in does) {
        expect(does.grounds.length).toBeGreaterThan(0);
        for (const id of does.grounds) {
          expect(HUNTING_AREAS[id]?.floor, id).toBe(w.floor);
          // a road can only be mended where there is one
          if (does.kind === 'road') expect(HUNTING_AREAS[id]!.roads.some((r) => r.town === w.town), `${w.id} ${id}`).toBe(true);
        }
      }
      const said = [w.nameKo, w.needKo, w.againKo, ...w.ways.flatMap((x) => [x.nameKo, x.textKo, x.doneKo])].join(' ');
      for (const t of towns) if (t.id !== w.town) expect(said.includes(t.nameKo), `${w.id} ${t.nameKo}`).toBe(false);
      for (const a of Object.values(HUNTING_AREAS)) expect(said.includes(a.nameKo), `${w.id} ${a.nameKo}`).toBe(false);
      for (const m of Object.values(MONSTERS)) expect(said.includes(m.nameKo), `${w.id} ${m.nameKo}`).toBe(false);
      for (const p of SOURCE_PEOPLE) expect(said.includes(p), `${w.id} ${p}`).toBe(false);
    }
    expect(new Set([...TOWN_WORKS.map((w) => w.nameKo), ...INCIDENTS.map((i) => i.nameKo)]).size).toBe(TOWN_WORKS.length + INCIDENTS.length);
    expect(new Set(TOWN_WORKS.map((w) => w.floor)).size).toBe(Object.keys(FLOORS).length);
  });

  it('cost what falls to each who is about, less to keep up than to build, and the town gets there by itself some day', () => {
    const one = workNeed(ROAD, 1, 1);
    expect(one).toBe(W.cost[ROAD.size]);
    expect(workNeed(ROAD, 1, 6)).toBe(6 * one);
    expect(workNeed(ROAD, 1, 0)).toBe(one);
    expect(workNeed(ROAD, 1, 10_000)).toBe(workNeed(ROAD, 1, W.people));
    expect(workNeed(ROAD, 2, 6)).toBeLessThan(6 * one);
    expect(workOwn(one, 100, 100)).toBe(0);
    expect(workOwn(one, 100, 90)).toBe(0);
    expect(workOwn(one, 100, 101)).toBe(Math.floor(one * W.own));
    expect(workOwn(one, 100, 100 + Math.ceil(1 / W.own))).toBe(one);
    // alone one may pay it all; among many nobody can do it for the rest
    expect(workMost(one, 1)).toBe(one);
    expect(workMost(6 * one, 6)).toBe(W.most * one);
  });

  it('are done the way most voices want, whatever was given with them', () => {
    const [a, b] = ROAD.ways.map((w) => w.id) as [string, string];
    expect(workWay(ROAD, [a, b, b])).toBe(b);
    expect(workWay(ROAD, [])).toBe(a);
    expect(workWay(ROAD, [], b)).toBe(b);
    // a tie: as before, or as whoever spoke first
    expect(workWay(ROAD, [b, a])).toBe(b);
    expect(workWay(ROAD, [b, a], a)).toBe(a);
  });

  it('shorten the walks between a town and its grounds, both ways and between towns', () => {
    const far = HUNTING_AREAS['f1-horunka-forest']!, on = stand('f1-gate-road', 'paving'), near = mended(far, on);
    expect(boutsTo(near, ROAD.town)).toBe(Math.round(boutsTo(far, ROAD.town)! * W.does.road));
    expect(boutsTo(near, 'f1-horunka')).toBe(boutsTo(far, 'f1-horunka'));
    // whoever is on a road while it is mended is never further along than it is long
    expect(boutsTo(near, ROAD.town, { on: ROAD.town, off: boutsTo(far, ROAD.town)! })).toBe(0);
    const walks = (works: WorkStanding[]) => townRoutes(1, ROAD.town, () => true, () => true, (a) => mended(a, works));
    const before = walks([]), after = walks(on);
    for (const [town, r] of before) expect(after.get(town)!.bouts, town).toBeLessThanOrEqual(r.bouts);
    const all = (r: typeof before) => [...r.values()].reduce((n, x) => n + x.bouts, 0);
    expect(all(after)).toBeLessThan(all(before));
    expect(mended(far, stand('f1-gate-road', 'lamps'))).toBe(far);
  });

  it('let whoever camps there rest better, and make nobody stronger', () => {
    const forest = HUNTING_AREAS['f1-horunka-forest']!;
    expect(groundWith(forest, stand('f1-forest-rest', 'hut'))).toEqual({ ...forest, shade: true });
    expect(groundWith(forest, stand('f1-forest-rest', 'bells'))).toEqual({ ...forest, guarded: true });
    expect(groundWith(forest, [])).toEqual(forest);
    expect(worksOnGround('f1-horunka-forest', stand('f1-forest-rest', 'bells')).map((w) => w.look)).toEqual(['bells']);
    // the same hours in the same wood: a camp there is found less often
    const policy: HuntingPolicy = { ...STARTING_POLICY, retreatAt: 40 };
    const found = (guarded: boolean) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((n, seed) => {
      const { camp } = simulateHunting(liveState({ level: 6, potions: 60, prof: 300 }), { ...forest, ...(guarded && { guarded: true as const }) }, policy, 1200, seed);
      return { found: n.found + camp.found, rested: n.rested + camp.rested + camp.settled };
    }, { found: 0, rested: 0 });
    const open = found(false), kept = found(true);
    expect(open.rested).toBeGreaterThan(100);
    expect(kept.found / kept.rested).toBeLessThan(0.8 * open.found / open.rested);
  });

  it('keep grounds from filling up and draw the trader, and change nothing where none stand', () => {
    const run = (works: WorkStanding[]) => {
      const out: WorldState[] = [nextWorldState(1, 5000, null, works)];
      for (let i = 1; i < 600; i++) out.push(nextWorldState(1, 5000 + i, { state: out[i - 1]!, kills: {}, hunters: 0 }, works));
      return out;
    };
    const mean = (s: WorldState[], id: string) => s.reduce((n, x) => n + x.pressure[id]!, 0) / s.length, at = (s: WorldState[], town: string) => s.filter((x) => x.trader.town === town).length;
    const none = run([]), lamps = run(stand('f1-gate-road', 'lamps')), wagon = run(stand('f1-cliff-bridge', 'wagon'));
    expect(mean(lamps, 'f1-west-field')).toBeLessThan(mean(none, 'f1-west-field') - 10);
    expect(at(wagon, 'f1-medai')).toBeGreaterThan(1.5 * at(none, 'f1-medai'));
    expect(none.every((s) => s.works === undefined)).toBe(true);
    expect(lamps.every((s) => s.works?.length === 1)).toBe(true);
  });

  it('pay a part of what hired hands ask for a raid', () => {
    expect(raidFee(1000, [])).toBe(1000);
    expect(raidFee(1000, stand('f1-front-store', 'camp'))).toBe(1000);
    expect(raidFee(1000, stand('f1-front-store', 'store'))).toBe(1000 * (1 - W.does.raid));
    expect(raidFee(0, stand('f1-front-store', 'store'))).toBe(0);
  });
});

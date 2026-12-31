import { BALANCE, getTownWork, type HuntingAreaDef, type TownWorkDef, type WorkEffect, type WorkWay } from '@aincrad/game-data';

/**
 * The works of a town (A85, docs/WORLD.md §9). Pure: what one costs, what the town puts together by itself, which way is taken,
 * and what those that stand do to a floor. When one stands is counted in steps of the world, so that everybody who hunts in a
 * step finds the same ground, whoever is settled first.
 */
const W = BALANCE.world.work;

/** A work that stands: which one, and the way it was done. */
export interface WorkStanding { work: string; way: string }

/** What has to come together: by how many are about when the collecting begins. The first time it is built, afterwards kept up. */
export function workNeed(def: TownWorkDef, round: number, people: number): number {
  const each = W.cost[def.size] * W.floors[def.floor - 1]! * (round > 1 ? W.upkeep : 1);
  return Math.round(each * Math.min(W.people, Math.max(1, people)) / 50) * 50;
}
/** What the town has put together by itself in the steps since the collecting began. */
export const workOwn = (need: number, since: number, step: number): number => Math.min(need, Math.floor(need * W.own * Math.max(0, step - since)));
/** What one person may give in one round: a few times what falls to one, so that nobody does it all for the others. */
export const workMost = (need: number, people: number): number => Math.min(need, Math.ceil(need * W.most / Math.max(1, people)));

/**
 * The way taken: each voice counts once, whatever was given with it. A tie stays with the way it was done before, then with the
 * voice that was raised first; without any voice it is done as before, or as the town would.
 */
export function workWay(def: TownWorkDef, voices: readonly string[], before?: string): string {
  const [a, b] = def.ways.map((w) => w.id) as [string, string], n = (id: string) => voices.filter((v) => v === id).length;
  if (n(a) !== n(b)) return n(a) > n(b) ? a : b;
  return before ?? voices[0] ?? a;
}

const effects = (stand: readonly WorkStanding[]): { town: string; does: WorkEffect }[] => stand.flatMap((s) => {
  const def = getTownWork(s.work), does = def?.ways.find((w) => w.id === s.way)?.does;
  return does ? [{ town: def.town, does }] : [];
});
const on = (stand: readonly WorkStanding[], kind: 'road' | 'shade' | 'guard' | 'watch', areaId: string) =>
  effects(stand).filter(({ does }) => does.kind === kind && 'grounds' in does && does.grounds.includes(areaId));

/** The roads of a ground, those that were mended shorter. */
export function mended(area: HuntingAreaDef, stand: readonly WorkStanding[]): HuntingAreaDef {
  const towns = on(stand, 'road', area.id).map((e) => e.town);
  if (!towns.length) return area;
  return { ...area, roads: area.roads.map((r) => (towns.includes(r.town) ? { ...r, bouts: Math.max(1, Math.round(r.bouts * W.does.road)) } : r)) };
}
/** The ground with all that stands on it. */
export function groundWith(area: HuntingAreaDef, stand: readonly WorkStanding[]): HuntingAreaDef {
  const a = mended(area, stand);
  return { ...a, ...(on(stand, 'shade', a.id).length && { shade: true as const }), ...(on(stand, 'guard', a.id).length && { guarded: true as const }) };
}
/** What stands out on a ground, for whoever hunts there to see. */
export const worksOnGround = (areaId: string, stand: readonly WorkStanding[]): WorkWay[] => stand.flatMap((s) => {
  const way = getTownWork(s.work)?.ways.find((w) => w.id === s.way);
  return way && 'grounds' in way.does && way.does.grounds.includes(areaId) ? [way] : [];
});
/** Grounds somebody keeps an eye on, and towns the trader is drawn to: what they mean to the next step of the world. */
export function workWatch(stand: readonly WorkStanding[]): { watched: string[]; traders: string[] } {
  const all = effects(stand);
  return {
    watched: all.flatMap(({ does }) => (does.kind === 'watch' ? does.grounds : [])),
    traders: all.flatMap(({ town, does }) => (does.kind === 'trader' ? [town] : [])),
  };
}
/** What a leader pays of what hired hands ask for a raid. */
export const raidFee = (fee: number, stand: readonly WorkStanding[]): number =>
  (effects(stand).some(({ does }) => does.kind === 'raid') ? Math.ceil(fee * (1 - W.does.raid)) : fee);

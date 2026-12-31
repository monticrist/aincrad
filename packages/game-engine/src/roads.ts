import { BALANCE, FLOORS, HUNTING_AREAS, type HuntingAreaDef } from '@aincrad/game-data';
import { townFragment } from './knowledge.ts';

/**
 * Walking on a floor (A44). Every hunting ground has roads to one or more towns, measured in bouts from its middle.
 * A character stands in a town, hunts in the middle of a ground, or walks on one of its roads. Pure geometry: nothing here
 * draws a random number or knows what the character knows; callers pass that in.
 */

const T = BALANCE.hunting.travel;

export interface Walk {
  /** the town whose road this is, and how far from the middle of the ground (bouts) */
  on: string;
  off: number;
  /** heading for this town; absent on the way out to the hunting ground */
  to?: string;
  /** the player named that town, so nothing met on the way changes it */
  named?: true;
  /** a walk between two towns, not the way home from a hunt */
  trip?: true;
  /**
   * The town left behind on setting out, and its distance from the middle as walked: its near surroundings are crossed at
   * once, so this is shorter than the road (below zero: the walk began past the middle). Turning back takes what was walked.
   */
  from?: { town: string; bouts: number };
}

/** The gate town: the floor's teleport gate stands there, and everybody knows it. */
export const gateTown = (floor: number): string => FLOORS[floor]!.towns[0]!.id;

export function getTown(id: string) {
  for (const f of Object.values(FLOORS)) {
    const town = f.towns.find((x) => x.id === id);
    if (town) return { ...town, floor: f.floor };
  }
  return undefined;
}

/** Whether somebody whose facts `known` reads knows the way to this town. */
export const townKnown = (townId: string, known: (fragment: string) => unknown): boolean => {
  const town = getTown(townId);
  return !!town && (gateTown(town.floor) === townId || !!known(townFragment(townId)));
};

const roadTo = (area: HuntingAreaDef, town: string, walk?: Walk): number | undefined =>
  walk?.from?.town === town ? walk.from.bouts : area.roads.find((r) => r.town === town)?.bouts;

/** Bouts from where the character is (no walk: the middle of the ground) to a town, or null without a road there. */
export function boutsTo(area: HuntingAreaDef, town: string, walk?: Walk): number | null {
  const length = roadTo(area, town, walk);
  if (length === undefined) return null;
  if (!walk) return length;
  // a road that was mended while somebody walked it may end sooner than they are along (A85)
  return walk.on === town ? Math.max(0, length - walk.off) : walk.off + length;
}

/** Every town that can be reached from here, nearest first. */
export function townsAround(area: HuntingAreaDef, walk?: Walk): { town: string; bouts: number }[] {
  const ids = new Set(area.roads.map((r) => r.town));
  if (walk?.from) ids.add(walk.from.town);
  return [...ids].map((town) => ({ town, bouts: boutsTo(area, town, walk)! })).sort((a, b) => a.bouts - b.bouts);
}

/** Where a retreat goes: the nearest town that is known. The gate town always is, and so is the town just left. */
export function nearestTown(area: HuntingAreaDef, knows: (town: string) => boolean, walk?: Walk): { town: string; bouts: number } {
  return townsAround(area, walk).find((x) => x.town === walk?.from?.town || knows(x.town))
    ?? { town: gateTown(area.floor), bouts: boutsTo(area, gateTown(area.floor), walk) ?? 1 };
}

/** Turn towards a town from wherever the character is. */
export function headFor(town: string, walk?: Walk, mark: Pick<Walk, 'named' | 'trip'> = {}): Walk {
  return { on: walk?.on ?? town, off: walk?.off ?? 0, ...(walk?.from && { from: walk.from }), to: town, ...mark };
}

/** One bout of walking. */
export function walkOn(walk: Walk): Walk {
  if (walk.to === walk.on) return { ...walk, off: walk.off + 1 };
  const off = walk.off - 1;
  return off <= 0 && walk.to ? { ...walk, on: walk.to, off: 0 } : { ...walk, off: Math.max(0, off) };
}

/** The walk out to a hunting ground that lies `bouts` beyond the reach of the town left. */
export const setOut = (from: string, bouts: number): Walk => ({ on: from, off: bouts, from: { town: from, bouts } });

/** A walk of `bouts` from one town to another, whose last stretch crosses `area`. */
export function setOutFor(area: HuntingAreaDef, from: string, to: string, bouts: number): Walk {
  const lead = bouts - roadTo(area, to)!;
  return { on: lead > 0 ? from : to, off: Math.abs(lead), to, named: true, trip: true, from: { town: from, bouts: lead } };
}

/** How long the way home takes: a sure sense of place saves one bout. */
export const homeBouts = (bouts: number, awareness: number): number =>
  Math.max(1, bouts - (awareness >= T.surefootedAwareness ? 1 : 0));

/* -------------------------------------------------------- between towns */

export interface TownRoute {
  town: string;
  bouts: number;
  /** the ground the last stretch crosses; what lives there is what one meets */
  via: string;
}

const areasOf = (floor: number) => Object.values(HUNTING_AREAS).filter((a) => a.floor === floor);
const legBouts = (a: number, b: number) => Math.max(T.minLegBouts, a + b - T.nearBouts);

/**
 * The shortest walks from a town to every other known town, over ground that is open to the walker. Whoever knows a town
 * can always walk between it and the gate town, even over ground a companion once opened: nobody is ever stranded.
 */
export function townRoutes(
  floor: number, here: string, knows: (town: string) => boolean, open: (areaId: string) => boolean,
  /** the ground as its roads are now (A85) */ asNow: (area: HuntingAreaDef) => HuntingAreaDef = (a) => a,
): Map<string, TownRoute> {
  const areas = areasOf(floor).map(asNow), gate = gateTown(floor);
  const towns = FLOORS[floor]!.towns.map((x) => x.id).filter((id) => id === here || id === gate || knows(id));
  const legs = new Map<string, { bouts: number; via: string }>();
  const join = (a: string, b: string, via: HuntingAreaDef) => {
    const [x, y] = [boutsTo(via, a), boutsTo(via, b)];
    if (x === null || y === null) return;
    const bouts = legBouts(x, y);
    for (const key of [`${a}>${b}`, `${b}>${a}`]) {
      const best = legs.get(key);
      if (!best || bouts < best.bouts) legs.set(key, { bouts, via: via.id });
    }
  };
  for (const area of areas) {
    if (open(area.id)) towns.forEach((a, i) => towns.slice(i + 1).forEach((b) => join(a, b, area)));
  }
  for (const id of towns) {
    if (id !== gate && !legs.has(`${gate}>${id}`)) for (const area of areas) join(gate, id, area);
  }
  const routes = new Map<string, TownRoute>([[here, { town: here, bouts: 0, via: '' }]]);
  const settled = new Set<string>();
  while (settled.size < routes.size) {
    const next = [...routes.values()].filter((r) => !settled.has(r.town)).sort((a, b) => a.bouts - b.bouts)[0]!;
    settled.add(next.town);
    for (const id of towns) {
      const leg = legs.get(`${next.town}>${id}`);
      const known = routes.get(id);
      if (leg && !settled.has(id) && (!known || next.bouts + leg.bouts < known.bouts)) routes.set(id, { town: id, bouts: next.bouts + leg.bouts, via: leg.via });
    }
  }
  routes.delete(here);
  return routes;
}

/** The walk from a town to a hunting ground before the hunt can start (0: it lies within reach). */
export function boutsToGround(area: HuntingAreaDef, here: string, routes: Map<string, TownRoute>): number {
  return Math.min(...area.roads.flatMap((r) => {
    const walked = r.town === here ? 0 : routes.get(r.town)?.bouts;
    return walked === undefined ? [] : [walked + Math.max(0, r.bouts - T.nearBouts)];
  }));
}

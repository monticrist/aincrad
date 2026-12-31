import {
  BALANCE, FLOORS, HUNTING_AREAS, INCIDENTS, MEALS, MONSTERS, groundLine, incident, roadWeapons, getItem, townLine,
  type BeastStage, type FieldBeastDef, type GroundMood, type HuntingAreaDef, type IncidentDef, type TownMood,
} from '@aincrad/game-data';
import { Rng } from './rng.ts';
import { workWatch, type WorkStanding } from './works.ts';

/**
 * The world goes on by itself (A55, docs/WORLD.md). It is worked out a step at a time, by floor: from how things stood, from what
 * everybody hunted meanwhile, and from a draw that belongs to the floor and the step. Pure: who asks, and when, changes nothing.
 */
const W = BALANCE.world, HOUR = 3_600_000;

export const worldStepAt = (at: number): number => Math.floor((at + W.utcOffsetHours * HOUR) / (W.stepHours * HOUR));
/** when a step begins (ms) */
export const worldStepStart = (step: number): number => step * W.stepHours * HOUR - W.utcOffsetHours * HOUR;
/** which step of the day it is: 0 is the one from midnight */
export const worldStepOfDay = (step: number): number => { const n = 24 / W.stepHours; return ((step % n) + n) % n; };

/** A trouble that is going on. */
export interface Going {
  id: string;
  /** the step it began with; with the id, which one of its kind it is */
  since: number;
  /** steps to go, this one included */
  left: number;
  need: number;
  /** what hired hands will have done by the end, evenly */
  hired: number;
  /** what players did in the steps before this one */
  done: number;
}
/** What a trouble left behind, for as long as it is felt. */
export interface Aftermath {
  id: string; since: number; won: boolean; left: number;
  /** what players did about it, of all that was asked */
  helped: number; need: number;
}

export interface WorldState {
  /** how full each ground is, 0 to 100 */
  pressure: Record<string, number>;
  going: Going[];
  after: Aftermath[];
  /** troubles that were here last, latest first; and those that follow from how one ended */
  recent: string[];
  coming: string[];
  /** the trader: the town it stands in (null: none of them), and the one it could not get to */
  trader: { town: string | null; kept?: string };
  /** what the towns have standing (A85); absent: nothing yet */
  works?: readonly WorkStanding[];
}

export const incidentKey = (g: Pick<Going, 'id' | 'since'>): string => `${g.id}@${g.since}`;
const groundsOf = (floor: number): HuntingAreaDef[] => Object.values(HUNTING_AREAS).filter((a) => a.floor === floor);
const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
const lasts = (g: Pick<Going, 'id'>) => incident(g.id)!.steps;

/** What everybody has done about a trouble by a moment of the running step (`part`: 0 to 1 of it). */
export function incidentDone(g: Going, now: { kills: number; part: number }): number {
  const passed = lasts(g) - g.left + Math.min(1, Math.max(0, now.part));
  return Math.min(g.need, g.done + now.kills + Math.floor(g.hired * passed / lasts(g)));
}

export const groundMood = (s: WorldState, areaId: string): GroundMood => {
  const p = s.pressure[areaId] ?? 0;
  return p >= W.pressure.swarm ? 'swarm' : p >= W.pressure.stir ? 'stir' : 'calm';
};

/** A town minds the grounds nearest to it, all of them together; a trouble of its own weighs more, and so does how one ended. */
export function townMood(s: WorldState, town: string): TownMood {
  const own = (i: { id: string }) => incident(i.id)?.town === town;
  const end = s.after.find(own);
  if (end) return end.won ? 'easy' : 'dire';
  const near = Object.keys(s.pressure).filter((id) => HUNTING_AREAS[id] && nearestRoad(HUNTING_AREAS[id]!) === town);
  const mean = near.reduce((n, id) => n + s.pressure[id]!, 0) / (near.length || 1);
  return mean >= W.pressure.swarm ? 'dire' : mean >= W.pressure.stir || s.going.some(own) ? 'uneasy' : 'easy';
}
const nearestRoad = (a: HuntingAreaDef) => [...a.roads].sort((x, y) => x.bouts - y.bouts)[0]!.town;

/**
 * The state of a floor in `step`. `last`: how it stood in the step before, with the kills everybody made there by ground, those of
 * earlier steps that were only heard of in it, and how many are out hunting on the floor. Without a step before it, the world begins, and it begins quietly.
 * `works`: what the towns have standing in this step (A85).
 */
export function nextWorldState(floor: number, step: number, last: { state: WorldState; kills: Readonly<Record<string, number>>; late?: Readonly<Record<string, number>>; hunters: number } | null, works: readonly WorkStanding[] = []): WorldState {
  const rng = new Rng((floor * 7_368_787) ^ Math.imul(step, 2_654_435_761)), P = W.pressure, I = W.incident;
  const grounds = groundsOf(floor), towns = FLOORS[floor]!.towns.map((t) => t.id), { watched, traders } = workWatch(works);
  const pressure: Record<string, number> = {};
  for (const { id } of grounds) {
    const was = last?.state.pressure[id];
    if (was === undefined) { pressure[id] = rng.int(P.start[0]!, P.start[1]!); continue; }
    let p = was + rng.int(P.rises[0]!, P.rises[1]!) - rng.int(P.hired[0]!, P.hired[1]!);
    const mustered = rng.next() < P.muster.chance;
    if (mustered && was >= P.swarm) p -= P.muster.takes;
    if (watched.includes(id)) p -= W.work.does.watch;
    pressure[id] = clamp(p - Math.min(P.atMost, P.perHunter * ((last!.kills[id] ?? 0) + (last!.late?.[id] ?? 0)) / P.hunterKills));
  }
  const s: WorldState = { pressure, going: [], after: [], recent: last?.state.recent ?? [], coming: last?.state.coming ?? [], trader: { town: null }, ...(works.length && { works }) };
  for (const a of last?.state.after ?? []) if (a.left > 1) s.after.push({ ...a, left: a.left - 1 });
  for (const g of last?.state.going ?? []) {
    const def = incident(g.id);
    if (!def) continue;
    const kills = last!.kills[def.areaId] ?? 0;
    const won = incidentDone(g, { kills, part: 1 }) >= g.need;
    if (!won && g.left > 1) { s.going.push({ ...g, left: g.left - 1, done: g.done + kills }); continue; }
    s.after.push({ id: g.id, since: g.since, won, left: I.felt, helped: g.done + kills, need: g.need });
    pressure[def.areaId] = won ? Math.min(pressure[def.areaId]!, I.won) : Math.max(pressure[def.areaId]!, I.lost);
    const then = (won ? def.won : def.lost).then;
    if (then) s.coming = [...s.coming, then];
    s.recent = [g.id, ...s.recent].slice(0, Math.floor(I.remembered * INCIDENTS.filter((d) => d.floor === floor).length));
  }
  // one at a time, so that they do not all end together; nothing begins in the first step of the world
  const size = grounds.length > I.atOnce.grounds ? 'wide' : 'other';
  if (last && s.going.length < I.atOnce[size]) {
    const free = (d: IncidentDef) => !s.going.some((g) => g.id === d.id || incident(g.id)!.areaId === d.areaId) && !s.after.some((a) => incident(a.id)!.areaId === d.areaId);
    const follow = s.coming.map((id) => incident(id)!).find(free);
    const open = INCIDENTS.filter((d) => d.floor === floor && free(d) && !s.recent.includes(d.id));
    const begins = rng.next() < I.begins[size];
    const def = follow ?? (begins && open.length ? rng.pick(open) : undefined);
    if (def) {
      const need = Math.round(I.kills * def.steps * Math.max(1, last.hunters) ** I.perHunters / 10) * 10;
      const share = I.hired[0]! + rng.next() * (I.hired[1]! - I.hired[0]!);
      s.going.push({ id: def.id, since: step, left: def.steps, need, hired: Math.round(need * share), done: 0 });
      s.coming = s.coming.filter((id) => id !== def.id);
      pressure[def.areaId] = Math.max(pressure[def.areaId]!, I.starts);
    }
  }
  // the trader goes on to another town, unless things are bad there; where there is only one, it comes and goes
  const at = last?.state.trader.town ?? null;
  const ways = towns.filter((t) => t !== at);
  const drawn = traders.filter((t) => t !== at), pulled = drawn.length > 0 && rng.next() < W.work.does.trader;
  const wants = pulled ? rng.pick(drawn) : ways.length && (towns.length > 1 || rng.next() < 0.6) ? rng.pick(ways) : null;
  s.trader = wants && townMood(s, wants) === 'dire' ? { town: at, kept: wants } : { town: wants };
  return s;
}

/* ------------------------------------------------------------ what it does */

/** What a creature of this ground carries on average, as a hunt pays it out. */
export function carriedCol(area: HuntingAreaDef): number {
  const all = area.spawns.reduce((n, s) => n + s.weight, 0);
  return BALANCE.hunting.lootScale * area.spawns.reduce((n, s) => { const [a, b] = MONSTERS[s.monsterId]!.col; return n + s.weight * (a + b) / 2; }, 0) / all;
}
/**
 * What the towns add to the Col a hunt brought in there. `rest`: hundredths left over from before, so that it comes to the same
 * however the hunt is settled.
 */
export function bountyOn(col: number, mood: GroundMood, rest = 0): { col: number; rest: number } {
  const all = col * Math.round(W.ground[mood].bounty * 100) + rest;
  return { col: Math.floor(all / 100), rest: all % 100 };
}

/** The ground as a hunt finds it. */
export const groundNow = (area: HuntingAreaDef, mood: GroundMood): HuntingAreaDef =>
  (W.ground[mood].met === 1 ? area : { ...area, encounterChance: Math.min(0.95, area.encounterChance * W.ground[mood].met) });

/** Thanks for so many kills in a trouble that ended well: Col, and something for the road. Null: hardly there. */
export function incidentThanks(def: IncidentDef, kills: number): { col: number; items: Record<string, number> } | null {
  const T = W.incident.thanks;
  if (kills < T.from) return null;
  return { col: Math.round(Math.min(T.upTo, kills) * T.share * carriedCol(HUNTING_AREAS[def.areaId]!)), items: { healingPotion: T.potions } };
}

/* ------------------------------------------------------------ the great beasts of the field (A76) */

/** The ground a beast is on in a step of the world. */
export const beastGround = (b: FieldBeastDef, step: number): string => { const n = b.grounds.length; return b.grounds[((step % n) + n) % n]!; };
/** Which part of its life so many wounds have brought it to, and how many it has of that one. Null: they have brought it down. */
export function beastStage(b: FieldBeastDef, wounds: number): { stage: BeastStage; index: number; have: number } | null {
  let have = wounds;
  for (const [index, stage] of b.stages.entries()) {
    if (have < stage.wounds) return { stage, index, have };
    have -= stage.wounds;
  }
  return null;
}
/** Which of its kind is about in a step, and since which step: those before it fell in these, the first of them first. The last of them while its ground still rests. */
export function beastRound(b: FieldBeastDef, fell: readonly number[], step: number): { round: number; since: number } {
  let round = 1, since = -Infinity;
  for (const f of fell) {
    if (step < f + W.beast.rest[b.floor - 1]!) break;
    round++;
    since = f + W.beast.rest[b.floor - 1]!;
  }
  return { round, since };
}
/** What whoever wounded it is thanked with once it has fallen. */
export function beastThanks(b: FieldBeastDef, wounds: number): { col: number; items: Record<string, number> } {
  const T = W.beast;
  return { col: Math.min(T.upTo, wounds) * T.perWound[b.floor - 1]!, items: { teleportCrystal: T.crystals } };
}

export interface ShelfItem { itemId: string; price: number }
/** What the trader has with it in this step: half the kinds of weapon, and a few dishes. */
export function traderShelf(floor: number, step: number): ShelfItem[] {
  const rng = new Rng(Math.imul(step, 1_597_334_677) ^ (floor * 97)), weapons = roadWeapons(floor);
  return [
    ...rng.sample(weapons, Math.ceil(weapons.length / 2)).map((itemId) => ({ itemId, price: getItem(itemId)!.buy! })),
    ...rng.sample(MEALS.filter((m) => m.id !== 'blackBread').slice(0, 9), W.caravan.dishes).map((m) => ({ itemId: m.id, price: m.relief * W.caravan.dishPerRelief })),
  ];
}
/** The price of what keeps one alive, in a town of this mood. */
export const supplyPrice = (price: number, mood: TownMood): number => Math.round(price * W.prices[mood]);

/* ------------------------------------------------------------ what is told of it */

export type NewsTone = 'good' | 'bad' | 'plain';
/** One line of news. It is told only to whoever knows the places it is about. */
export interface WorldNews { kind: 'incident' | 'ground' | 'town' | 'trader'; tone: NewsTone; textKo: string; town?: string; areaId?: string }

/** What a step brought, against the one before: what weighs most comes first. */
export function worldNews(floor: number, now: WorldState, before: WorldState | null): WorldNews[] {
  const out: WorldNews[] = [];
  const fresh = (a: Aftermath) => !before?.after.some((b) => incidentKey(b) === incidentKey(a));
  for (const a of now.after.filter(fresh)) {
    const d = incident(a.id)!;
    out.push({ kind: 'incident', tone: a.won ? 'good' : 'bad', textKo: (a.won ? d.won : d.lost).textKo, town: d.town, areaId: d.areaId });
  }
  for (const g of now.going) {
    const d = incident(g.id)!, begins = g.left === d.steps;
    if (begins || g.left === 1) out.push({ kind: 'incident', tone: 'bad', textKo: begins ? d.startKo : d.laterKo, town: d.town, areaId: d.areaId });
  }
  const troubled = new Set([...now.after, ...now.going].map((x) => incident(x.id)!.areaId));
  for (const { id } of groundsOf(floor)) {
    if (troubled.has(id) || !before) continue;
    const is = groundMood(now, id), was = groundMood(before, id);
    if (is !== was && is !== 'stir') out.push({ kind: 'ground', tone: is === 'swarm' ? 'bad' : 'good', textKo: groundLine(id, is), areaId: id });
  }
  const { town, kept } = now.trader;
  if (kept) out.push({ kind: 'trader', tone: 'bad', textKo: '', town: kept });
  else if (town && town !== before?.trader.town) out.push({ kind: 'trader', tone: 'plain', textKo: '', town });
  for (const { id } of FLOORS[floor]!.towns) {
    const is = townMood(now, id);
    if (before && is !== townMood(before, id)) out.push({ kind: 'town', tone: is === 'easy' ? 'good' : is === 'dire' ? 'bad' : 'plain', textKo: townLine(id, is), town: id });
  }
  return out;
}

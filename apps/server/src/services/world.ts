import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, max, ne, sql } from 'drizzle-orm';
import { BALANCE, HUNTING_AREAS, getItem, incident, shopStock, townWeapons } from '@aincrad/game-data';
import {
  bountyOn, getTown, groundMood, incidentDone, incidentKey, incidentThanks, nextWorldState, supplyPrice, townMood, traderShelf, worldNews, worldStepAt, worldStepStart,
  type Aftermath, type Going, type WorldNews, type WorldState,
} from '@aincrad/game-engine';
import { ko, type GroundNowView, type IncidentView, type ShopItemView, type ThanksView, type TownNowView, type WorldNewsResponse, type WorldNewsView, type WorldView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characters, worldDeeds, worldFloors, worldSteps, worldThanks } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { beastNews, beastView, gratefulTown, soughtGrounds, thankedFor, thanksDue } from './beasts.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent, audit } from './events.ts';
import { assertInTown, itemInfo, itemName } from './inventory.ts';
import { grant, standingIn } from './quests.ts';
import { reachFrom, sharedFacts, townOf, type Whereabouts } from './towns.ts';
import { beginWorks, turnWorks, workGlance, workMarks, workNews } from './works.ts';

/**
 * The world that goes on by itself (A55, docs/WORLD.md). The engine works out each step; here it is written down, once, when
 * the step before it is over (activity.ts, `keepWorld`). What players do is added up as their hunts are settled.
 */
const W = BALANCE.world, T = ko.world;

/* ------------------------------------------------------------ keeping it */

/** How a floor stood in a step. Null: it was not written, and nothing was going on. */
export async function worldIn(db: Db | Tx, floor: number, step: number): Promise<WorldState | null> {
  const [row] = await db.select({ state: worldSteps.state }).from(worldSteps).where(and(eq(worldSteps.floor, floor), eq(worldSteps.step, step)));
  return row?.state ?? null;
}

/** Notes what a character hunted in `step`, of which the world hears in `heard`: the same one, unless that is over by now. */
export async function addDeeds(tx: Tx, characterId: string, areaId: string, kills: number, step: number, heard: number) {
  if (!kills) return;
  const fresh = step >= heard;
  await tx.insert(worldDeeds).values({ characterId, step: heard, areaId, kills: fresh ? kills : 0, late: fresh ? 0 : kills }).onConflictDoUpdate({
    target: [worldDeeds.characterId, worldDeeds.step, worldDeeds.areaId],
    set: { kills: sql`${worldDeeds.kills} + excluded.kills`, late: sql`${worldDeeds.late} + excluded.late` },
  });
}

/** Every open floor with the last step written for it. */
async function lastSteps(db: Db) {
  const [open, last] = await Promise.all([
    db.select({ floor: worldFloors.floor }).from(worldFloors).where(ne(worldFloors.state, 'locked')),
    db.select({ floor: worldSteps.floor, step: max(worldSteps.step) }).from(worldSteps).groupBy(worldSteps.floor),
  ]);
  return open.map(({ floor }) => ({ floor, step: last.find((l) => l.floor === floor)?.step ?? null }));
}

/** The grounds where what is hunted now is everybody's business: those with trouble going on, and those where somebody goes after a great beast. */
export async function troubledGrounds(db: Db, now: Date): Promise<string[]> {
  const step = worldStepAt(now.getTime()), rows = await db.select({ state: worldSteps.state }).from(worldSteps).where(eq(worldSteps.step, step));
  return [...new Set([...rows.flatMap((r) => r.state.going.map((g) => incident(g.id)!.areaId)), ...await soughtGrounds(db, step)])];
}

/**
 * Closes the steps that are over and writes the ones that follow. `settle` brings the hunts on some grounds up to a moment.
 * Two servers may do this at once: the first to write a step decides it.
 */
export async function takeSteps(db: Db, now: Date, settle: (areas: string[], end: Date) => Promise<void>): Promise<number> {
  const to = worldStepAt(now.getTime());
  let taken = 0;
  for (const { floor, step: last } of await lastSteps(db)) {
    if (last === null) {
      await db.insert(worldSteps).values({ floor, step: to, state: nextWorldState(floor, to, null) }).onConflictDoNothing();
      await beginWorks(db, floor, to, now);
      taken++;
      continue;
    }
    const from = Math.max(last, to - W.catchUp);
    let state = last < to ? (await worldIn(db, floor, last))! : null;
    for (let step = from; state && step < to; step++) {
      const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor).map((a) => a.id);
      const troubled = [...new Set([...state.going.map((g) => incident(g.id)!.areaId), ...await soughtGrounds(db, step, floor)])];
      // after a silence longer than is worked out, that trouble is long over
      if (troubled.length && (step > from || from === last)) await settle(troubled, new Date(worldStepStart(step + 1) - 1));
      state = await closeStep(db, floor, step, state, grounds);
      taken++;
    }
    await beginWorks(db, floor, to, now);
  }
  return taken;
}

async function closeStep(db: Db, floor: number, step: number, state: WorldState, grounds: string[]): Promise<WorldState> {
  const at = new Date(worldStepStart(step + 1));
  return db.transaction(async (tx) => {
    const works = await turnWorks(tx, floor, step + 1, at);
    const deeds = await tx.select({ areaId: worldDeeds.areaId, kills: sql<number>`sum(${worldDeeds.kills})::int`, late: sql<number>`sum(${worldDeeds.late})::int` }).from(worldDeeds)
      .where(and(eq(worldDeeds.step, step), inArray(worldDeeds.areaId, grounds))).groupBy(worldDeeds.areaId);
    const next = nextWorldState(floor, step + 1, {
      state, hunters: [...(await huntersOn(tx)).entries()].reduce((n, [id, k]) => n + (grounds.includes(id) ? k : 0), 0),
      kills: Object.fromEntries(deeds.map((d) => [d.areaId, d.kills])), late: Object.fromEntries(deeds.map((d) => [d.areaId, d.late])),
    }, works);
    const [written] = await tx.insert(worldSteps).values({ floor, step: step + 1, state: next }).onConflictDoNothing().returning();
    if (!written) return (await worldIn(tx, floor, step + 1))!;
    for (const a of next.after.filter((x) => !state.after.some((b) => incidentKey(b) === incidentKey(x)))) await tellHelpers(tx, a, step, at);
    // no trouble lasts as long as the world is caught up on: nothing asks for what was done before that any more
    await tx.delete(worldDeeds).where(lt(worldDeeds.step, step - W.catchUp));
    return next;
  });
}

/** How a trouble ended, for everyone who had a hand in it; where it ended well, thanks wait for them in the town. */
async function tellHelpers(tx: Tx, a: Aftermath, until: number, at: Date) {
  const def = incident(a.id)!, kills = sql<number>`sum(${worldDeeds.kills})::int`;
  const helpers = await tx.select({ id: worldDeeds.characterId, kills }).from(worldDeeds).innerJoin(characters, eq(characters.id, worldDeeds.characterId))
    .where(and(eq(characters.status, 'alive'), eq(worldDeeds.areaId, def.areaId), gte(worldDeeds.step, a.since), lte(worldDeeds.step, until)))
    .groupBy(worldDeeds.characterId).having(gte(kills, W.incident.thanks.from));
  for (const h of helpers) {
    if (a.won) await tx.insert(worldThanks).values({ characterId: h.id, incident: incidentKey(a), kills: h.kills }).onConflictDoNothing();
    await addEvent(tx, h.id, a.won ? 'incident_won' : 'incident_lost', { incidentKo: def.nameKo, areaId: def.areaId, kills: h.kills }, at);
  }
}

/** How many are out on each ground now. */
async function huntersOn(db: Db | Tx, but?: string): Promise<Map<string, number>> {
  const areaId = sql<string>`${activities.params} ->> 'areaId'`;
  const rows = await db.select({ areaId, n: sql<number>`count(*)::int` }).from(activities)
    .where(and(eq(activities.type, 'hunting'), ...(but ? [ne(activities.characterId, but)] : []))).groupBy(areaId);
  return new Map(rows.map((r) => [r.areaId, r.n]));
}

/* ------------------------------------------------------------ what one hears of it */

/** Steps never change once written, and everyone asks for the same ones. */
const read = new WeakMap<Db, Map<number, { step: number; states: { step: number; state: WorldState }[] }>>();
/** The step that is running on a floor and those before it, latest first. */
async function recentSteps(db: Db, floor: number, now: Date) {
  const step = worldStepAt(now.getTime()), all = read.get(db) ?? new Map();
  read.set(db, all);
  const kept = all.get(floor);
  if (kept?.step === step) return kept.states as { step: number; state: WorldState }[];
  const states = await db.select({ step: worldSteps.step, state: worldSteps.state }).from(worldSteps)
    .where(and(eq(worldSteps.floor, floor), lte(worldSteps.step, step), gt(worldSteps.step, step - W.told - 1))).orderBy(desc(worldSteps.step));
  if (states[0]?.step === step) all.set(floor, { step, states });
  return states;
}

type Reach = Pick<Whereabouts, 'knows' | 'open' | 'here'> & { floor: number };
async function reachOf(db: Db, ch: CharacterRow): Promise<Reach> {
  const { facts, barred } = await sharedFacts(db, ch, [`map:f${ch.floor}-`, `town:f${ch.floor}-`]);
  return { ...reachFrom(ch.floor, townOf(ch).id, facts, barred), floor: ch.floor };
}

/**
 * News travels only as far as one's own knowledge: of a ground one cannot find yet, and of a town one has not heard of, there is
 * none, and a line that names such a town is not passed on either.
 */
function tellable(at: Reach, textKo: string): boolean {
  return Object.values(HUNTING_AREAS).every((a) => a.floor !== at.floor || a.roads.every((r) => at.knows(r.town) || !textKo.includes(nameOf(r.town))));
}
/** what people call a town: "라젤 마을" is just 라젤 */
const nameOf = (town: string) => getTown(town)!.nameKo.replace(/ 마을$/, '');

function newsFor(at: Reach, states: { step: number; state: WorldState }[], i: number): WorldNewsView[] {
  const { state } = states[i]!;
  const words = (n: WorldNews) => (n.kind !== 'trader' ? n.textKo : state.trader.kept ? T.trader.kept(nameOf(n.town!)) : T.trader.came(nameOf(n.town!)));
  return worldNews(at.floor, state, states[i + 1]?.state ?? null)
    .filter((n) => (!n.areaId || at.open(n.areaId)) && (n.kind === 'incident' || !n.town || at.knows(n.town)))
    .map((n) => ({ kind: n.kind, tone: n.tone, textKo: words(n) })).filter((n) => tellable(at, n.textKo));
}

const partOf = (now: Date) => (now.getTime() - worldStepStart(worldStepAt(now.getTime()))) / (W.stepHours * 3_600_000);

/** The troubles of a floor one can lend a hand with, and how far everybody together has got. */
async function incidentsFor(db: Db, ch: CharacterRow, at: Reach, state: WorldState, now: Date): Promise<IncidentView[]> {
  const going = state.going.filter((g) => at.open(incident(g.id)!.areaId));
  if (!going.length) return [];
  const step = worldStepAt(now.getTime()), areas = going.map((g) => incident(g.id)!.areaId);
  const [deeds, others] = await Promise.all([
    db.select({ who: worldDeeds.characterId, step: worldDeeds.step, areaId: worldDeeds.areaId, kills: worldDeeds.kills }).from(worldDeeds)
      .where(and(inArray(worldDeeds.areaId, areas), gte(worldDeeds.step, Math.min(...going.map((g) => g.since))), lte(worldDeeds.step, step))),
    huntersOn(db, ch.id),
  ]);
  const sum = (rows: typeof deeds) => rows.reduce((n, d) => n + d.kills, 0);
  return going.map((g) => {
    const def = incident(g.id)!, here = deeds.filter((d) => d.areaId === def.areaId && d.step >= g.since);
    const texts = [...(g.left < def.steps ? [def.laterKo] : []), def.startKo];
    const mine = sum(here.filter((d) => d.who === ch.id));
    return {
      id: incidentKey(g), nameKo: def.nameKo, textKo: texts.find((t) => tellable(at, t)) ?? null, areaId: def.areaId, areaKo: HUNTING_AREAS[def.areaId]!.nameKo,
      townKo: at.knows(def.town) ? getTown(def.town)!.nameKo : null, endsAt: endOf(g, step), need: g.need,
      done: incidentDone(g, { kills: sum(here.filter((d) => d.step === step)), part: partOf(now) }),
      mine, asked: W.incident.thanks.from, others: others.get(def.areaId) ?? 0,
    };
  });
}
const endOf = (g: Going, step: number) => new Date(worldStepStart(step + g.left)).toISOString();

const thanksPay = (key: string, kills: number) => incidentThanks(incident(key.split('@')[0])!, kills)!;
async function thanksFor(db: Db, ch: CharacterRow, at: Reach): Promise<ThanksView[]> {
  const rows = await db.select().from(worldThanks).where(and(eq(worldThanks.characterId, ch.id), isNull(worldThanks.claimedAt)));
  const standing = rows.length ? await standingIn(db, ch) : null;
  const beasts = await thanksDue(db, ch.id), at0 = beasts.length ? standing ?? await standingIn(db, ch) : null;
  return [...beasts.map(({ beast, wounds, pay }): ThanksView => ({
    id: `beast:${beast.id}`, nameKo: beast.nameKo, textKo: beast.thanksKo, kills: 0, wounds, payKo: payText(pay), townKo: gratefulTown(beast).nameKo, ready: at0 === beast.town,
  })), ...rows.filter((r) => incident(r.incident.split('@')[0])).map((r) => {
    const def = incident(r.incident.split('@')[0])!, pay = thanksPay(r.incident, r.kills);
    return {
      id: r.incident, nameKo: def.nameKo, textKo: tellable(at, def.won.textKo) ? def.won.textKo : null, kills: r.kills, payKo: payText(pay),
      townKo: at.knows(def.town) || def.floor !== ch.floor ? getTown(def.town)!.nameKo : null, ready: standing === def.town,
    };
  })];
}
const payText = (pay: { col: number; items: Record<string, number> }) =>
  [ko.errand.pay.col(pay.col), ...Object.entries(pay.items).map(([id, n]) => ko.errand.pay.item(itemName(id), n))].join(' · ');

/** The floor one is on, as word of it goes round. */
export async function worldView(db: Db, ch: CharacterRow, now: Date): Promise<WorldView | null> {
  const [states, at] = await Promise.all([recentSteps(db, ch.floor, now), reachOf(db, ch)]);
  const state = states[0]?.state;
  if (!state) return null;
  const step = states[0]!.step;
  const [incidents, thanks, beast, told, built, work] = await Promise.all([
    incidentsFor(db, ch, at, state, now), thanksFor(db, ch, at), beastView(db, ch, at, now), beastNews(db, ch, at, [step]), workNews(db, at, [step]), workGlance(db, ch, at, now),
  ]);
  const { town, kept } = state.trader;
  return {
    floor: ch.floor, nextAt: new Date(worldStepStart(worldStepAt(now.getTime()) + 1)).toISOString(), incidents, thanks,
    beast: beast && !beast.fallenAt ? beast : null, work,
    // what is going on has a place of its own; the rest is news
    news: [...built.get(step) ?? [], ...told.get(step) ?? [], ...newsFor(at, states, 0).filter((n) => !incidents.some((i) => i.textKo === n.textKo))],
    trader: town && at.knows(town) ? { townKo: getTown(town)!.nameKo, here: town === at.here, late: !!kept } : null,
  };
}

/** What has been told of the floor lately, step by step. */
export async function worldNewsOf(db: Db, ch: CharacterRow, now: Date): Promise<WorldNewsResponse> {
  const [states, at] = await Promise.all([recentSteps(db, ch.floor, now), reachOf(db, ch)]), steps = states.slice(0, W.told);
  const ns = steps.map((s) => s.step), [beast, told, built] = await Promise.all([beastView(db, ch, at, now, true), beastNews(db, ch, at, ns), workNews(db, at, ns)]);
  return {
    floor: ch.floor, beast,
    steps: steps.map((s, i) => ({ at: new Date(worldStepStart(s.step)).toISOString(), news: [...built.get(s.step) ?? [], ...told.get(s.step) ?? [], ...newsFor(at, states, i)] })).filter((s) => s.news.length > 0),
  };
}

/** What a hunt on this ground, and a stay in this town, are like now. */
export async function worldMarks(db: Db, ch: CharacterRow, now: Date): Promise<{ ground: (areaId: string) => GroundNowView | undefined; town: (id: string) => TownNowView | undefined }> {
  const [[current], others, reach] = await Promise.all([recentSteps(db, ch.floor, now), huntersOn(db, ch.id), reachOf(db, ch)]);
  const state = current?.state, built = workMarks(state?.works ?? [], reach);
  return {
    ground: (areaId) => {
      if (!state) return undefined;
      const mood = groundMood(state, areaId), trouble = state.going.find((g) => incident(g.id)!.areaId === areaId);
      return { mood, bounty: bountyOn(100, mood).col, others: others.get(areaId) ?? 0, ...(trouble && { trouble: incident(trouble.id)!.nameKo }), ...(built.ground(areaId).length > 0 && { works: built.ground(areaId) }) };
    },
    town: (id) => {
      if (!state) return undefined;
      const mood = townMood(state, id);
      return { mood, supplies: Math.round(100 * W.prices[mood]) - 100, ...(state.trader.town === id && { trader: true }), ...(built.town(id) && { work: built.town(id) }) };
    },
  };
}

/* ------------------------------------------------------------ the shelves of a town */

export type Shelf = ShopItemView['shelf'];
/** What can be bought where a character is, at the price of the hour: the floor's own goods, the smith of the town, and the trader if it is there. */
export async function shelvesFor(db: Db | Tx, ch: Pick<CharacterRow, 'floor' | 'town'>, now: Date): Promise<{ itemId: string; price: number; usual: number; shelf: Shelf }[]> {
  const step = worldStepAt(now.getTime()), state = await worldIn(db, ch.floor, step), town = townOf(ch).id;
  const mood = state ? townMood(state, town) : 'uneasy';
  const at = (itemId: string, shelf: Shelf, price = getItem(itemId)!.buy!) => ({ itemId, price, usual: price, shelf });
  return [
    ...shopStock(ch.floor).map((id) => {
      const it = at(id, 'common');
      return getItem(id)!.kind === 'consumable' ? { ...it, price: supplyPrice(it.usual, mood) } : it;
    }),
    ...townWeapons(town).map((id) => at(id, 'town')),
    ...(state?.trader.town === town ? traderShelf(ch.floor, step).map((s) => at(s.itemId, 'road', s.price)) : []),
  ];
}
export const shopItems = async (db: Db, ch: CharacterRow, now: Date): Promise<ShopItemView[]> =>
  (await shelvesFor(db, ch, now)).map(({ itemId, price, usual, shelf }) => ({ ...itemInfo(itemId), price, shelf, ...(usual !== price && { usual }) }));

/* ------------------------------------------------------------ thanks */

export async function takeThanks(db: Db, accountId: string, key: string, now: Date): Promise<{ rewardKo: string }> {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (key.startsWith('beast:')) {
      const due = (await thanksDue(tx, ch.id)).find((d) => `beast:${d.beast.id}` === key);
      if (!due) throw new GameError('not_found');
      if (await standingIn(tx, ch) !== due.beast.town) throw new GameError('quest_away');
      await assertInTown(tx, ch.id);
      const rewardKo = payText(due.pay);
      await thankedFor(tx, ch.id, due.beast.id, due.round, now);
      await grant(tx, ch, due.pay, now, due.beast.floor, 'bounty');
      await addEvent(tx, ch.id, 'incident_thanked', { incidentKo: due.beast.nameKo, payKo: rewardKo }, now);
      await audit(tx, accountId, 'world.thanks', { characterId: ch.id, beast: due.beast.id });
      return { rewardKo };
    }
    const mine = and(eq(worldThanks.characterId, ch.id), eq(worldThanks.incident, key), isNull(worldThanks.claimedAt));
    const [row] = await tx.select().from(worldThanks).where(mine), def = incident(key.split('@')[0]);
    if (!row || !def) throw new GameError('not_found');
    if (await standingIn(tx, ch) !== def.town) throw new GameError('quest_away');
    await assertInTown(tx, ch.id);
    const pay = thanksPay(key, row.kills), rewardKo = payText(pay);
    await tx.update(worldThanks).set({ claimedAt: now }).where(mine);
    await grant(tx, ch, pay, now, def.floor, 'bounty');
    await addEvent(tx, ch.id, 'incident_thanked', { incidentKo: def.nameKo, payKo: rewardKo }, now);
    await audit(tx, accountId, 'world.thanks', { characterId: ch.id, incident: key });
    return { rewardKo };
  });
}

/* ------------------------------------------------------------ QA */

/** Development only: decides how the running step of a floor stands. What is not named is as quiet as on the first day. */
export async function devWorld(db: Db, floor: number, now: Date, as: { pressure?: Record<string, number>; going?: string[]; won?: string[]; lost?: string[]; trader?: string | null }) {
  const step = worldStepAt(now.getTime()), first = nextWorldState(floor, step, null), def = (id: string) => incident(id)!;
  const end = (won: boolean) => (id: string): Aftermath => ({ id, since: step - def(id).steps, won, left: W.incident.felt, helped: 120, need: 340 });
  const state: WorldState = {
    ...first, works: (await worldIn(db, floor, step))?.works, pressure: { ...first.pressure, ...as.pressure }, trader: { town: as.trader ?? null },
    going: (as.going ?? []).map((id): Going => ({ id, since: step, left: def(id).steps, need: 340, hired: 200, done: 90 })),
    after: [...(as.won ?? []).map(end(true)), ...(as.lost ?? []).map(end(false))],
  };
  await db.insert(worldSteps).values({ floor, step, state }).onConflictDoUpdate({ target: [worldSteps.floor, worldSteps.step], set: { state } });
  read.delete(db);
}
/** Development only: a written step has been changed after all. */
export const forgetSteps = (db: Db) => { read.delete(db); };
/** Development only: a trouble the character has helped to end. */
export async function devThanks(db: Db, characterId: string, id: string, kills: number, now: Date) {
  await db.insert(worldThanks).values({ characterId, incident: incidentKey({ id, since: worldStepAt(now.getTime()) - 2 }), kills }).onConflictDoNothing();
}

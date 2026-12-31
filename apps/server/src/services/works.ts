import { and, asc, eq, gt, gte, inArray, max, sql } from 'drizzle-orm';
import { BALANCE, HUNTING_AREAS, TOWN_WORKS, getTownWork, type TownWorkDef, type WorkWay } from '@aincrad/game-data';
import { getTown, worldStepAt, worldStepStart, workMost, workNeed, workOwn, workWay, type WorkStanding } from '@aincrad/game-engine';
import { ko, type GroundWorkView, type TownWorkView, type WorkGlanceView, type WorksResponse, type WorkWayView, type WorldNewsView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characters, townWorkGifts, townWorks, worldSteps } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent, audit, doneBefore } from './events.ts';
import { assertInTown } from './inventory.ts';
import { recordCol } from './ledger.ts';
import { whereabouts, type Whereabouts } from './towns.ts';

/**
 * The works of the towns (A85, docs/WORLD.md §9). For every work one round after the other is paid for: the first builds it, those
 * after it keep it up. A round that is paid for stands for a time counted in steps of the world, and always from a step that has not
 * begun: so a hunt finds the same ground whenever it is settled. Who gives holds its own row and then that of the work, nothing else.
 */
const W = BALANCE.world.work, T = ko.work;
type Row = typeof townWorks.$inferSelect;
const roundOf = (work: string, round: number) => and(eq(townWorks.work, work), eq(townWorks.round, round));
const worksOn = (floor: number) => TOWN_WORKS.filter((w) => w.floor === floor);
const has = (r: Row, step: number) => Math.min(r.need, r.given + workOwn(r.need, r.since, step));

/* ------------------------------------------------------------ as the world goes on */

/** Those a work is meant for: alive, on its floor, of its level and seen lately. */
async function peopleFor(tx: Tx, def: TownWorkDef, at: Date): Promise<number> {
  const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(characters).where(and(
    eq(characters.status, 'alive'), eq(characters.floor, def.floor), gte(characters.level, def.level), gt(characters.lastSeenAt, new Date(at.getTime() - W.seenDays * 86_400_000))));
  return Math.min(W.people, Math.max(1, n));
}
async function collect(tx: Tx, def: TownWorkDef, round: number, step: number, at: Date) {
  const people = await peopleFor(tx, def, at);
  await tx.insert(townWorks).values({ work: def.id, round, people, need: workNeed(def, round, people), since: step }).onConflictDoNothing();
}
/** It is paid for: the voices are counted, and it stands from the first step that is not written yet, or when the time before it is up. */
async function settle(tx: Tx, def: TownWorkDef, row: Row, before: Row | undefined, first: number, at: Date): Promise<Row> {
  const gifts = await tx.select({ id: townWorkGifts.characterId, way: townWorkGifts.way, alive: sql<boolean>`${characters.status} = 'alive'` }).from(townWorkGifts)
    .innerJoin(characters, eq(characters.id, townWorkGifts.characterId)).where(and(eq(townWorkGifts.work, row.work), eq(townWorkGifts.round, row.round))).orderBy(asc(townWorkGifts.firstAt), asc(townWorkGifts.characterId));
  const way = workWay(def, gifts.flatMap((g) => g.way ?? []), before?.way ?? undefined), fromStep = Math.max(first, before?.untilStep ?? 0);
  const [done] = await tx.update(townWorks).set({ way, paidAt: at, fromStep, untilStep: fromStep + W.lasts }).where(roundOf(row.work, row.round)).returning();
  const wayKo = def.ways.find((w) => w.id === way)!.nameKo;
  for (const g of gifts) if (g.alive) await addEvent(tx, g.id, 'work_paid', { workKo: def.nameKo, townKo: getTown(def.town)!.nameKo, wayKo, round: row.round }, at);
  return done!;
}

/**
 * Brings the works of a floor up to a step that is about to be written, and says which stand in it. What the towns put together by
 * themselves counts here; the next round begins when the one before starts to stand.
 */
export async function turnWorks(tx: Tx, floor: number, step: number, at: Date): Promise<WorkStanding[]> {
  const defs = worksOn(floor), stand: WorkStanding[] = [];
  if (!defs.length) return stand;
  const rows = await tx.select().from(townWorks).where(inArray(townWorks.work, defs.map((d) => d.id))).orderBy(asc(townWorks.work), asc(townWorks.round)).for('update');
  for (const def of defs) {
    const own = rows.filter((r) => r.work === def.id), last = own.at(-1);
    if (last && !last.paidAt && has(last, step) >= last.need) own[own.length - 1] = await settle(tx, def, last, own.at(-2), step, at);
    const on = own.find((r) => r.paidAt && r.fromStep! <= step && step < r.untilStep!);
    if (on) stand.push({ work: def.id, way: on.way! });
    const newest = own.at(-1);
    if (!newest) await collect(tx, def, 1, step, at);
    else if (newest.paidAt && newest.fromStep! <= step) await collect(tx, def, newest.round + 1, step, at);
  }
  return stand;
}
/** Works that came to the game, or to a floor, while its step was already running. */
export async function beginWorks(db: Db, floor: number, step: number, at: Date) {
  const defs = worksOn(floor);
  if (!defs.length) return;
  const rows = await db.selectDistinct({ work: townWorks.work }).from(townWorks).where(inArray(townWorks.work, defs.map((d) => d.id)));
  const fresh = defs.filter((d) => !rows.some((r) => r.work === d.id));
  if (fresh.length) await db.transaction(async (tx) => { for (const def of fresh) await collect(tx, def, 1, step, at); });
}

/* ------------------------------------------------------------ giving */

/**
 * Gives Col to a work, says for which way of doing it, or both. Nobody pays more than is missing, and nobody pays it all for the
 * others: what is asked for beyond that stays with whoever offered it. Returns what was taken.
 */
export async function giveToWork(db: Db, accountId: string, id: string, ask: { amount?: number; way?: string; request?: string }, now: Date): Promise<{ given: number; paid: boolean }> {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId), def = getTownWork(id);
    if (await doneBefore(tx, ch.id, 'work_given', ask.request)) return { given: 0, paid: false };
    if (!def || def.floor !== ch.floor || !(await whereabouts(tx, ch)).knows(def.town)) throw new GameError('not_found');
    if (ask.way && !def.ways.some((w) => w.id === ask.way)) throw new GameError('invalid_request');
    await assertInTown(tx, ch.id);
    const rows = await tx.select().from(townWorks).where(eq(townWorks.work, id)).orderBy(asc(townWorks.round)).for('update'), row = rows.at(-1);
    if (!row || row.paidAt) throw new GameError('work_over');
    // read once the work is held: a step that was closed meanwhile has been written, and this gift counts from the one after it
    const [{ step } = { step: null }] = await tx.select({ step: max(worldSteps.step) }).from(worldSteps).where(eq(worldSteps.floor, def.floor));
    const written = step ?? worldStepAt(now.getTime()), mineIs = and(eq(townWorkGifts.work, id), eq(townWorkGifts.round, row.round), eq(townWorkGifts.characterId, ch.id));
    const [mine] = await tx.select().from(townWorkGifts).where(mineIs);
    if (!ask.amount) {
      if (!mine) throw new GameError('work_voice');
      await tx.update(townWorkGifts).set({ way: ask.way ?? mine.way }).where(mineIs);
      return { given: 0, paid: false };
    }
    const missing = row.need - has(row, written), given = Math.min(ask.amount, missing, workMost(row.need, row.people) - (mine?.amount ?? 0));
    if (given <= 0) throw new GameError('work_enough');
    if (given < Math.min(W.least, missing)) throw new GameError('invalid_request');
    const paidFor = await tx.update(characters).set({ col: sql`${characters.col} - ${given}` }).where(and(eq(characters.id, ch.id), sql`${characters.col} >= ${given}`)).returning({ id: characters.id });
    if (!paidFor.length) throw new GameError('insufficient_col');
    await recordCol(tx, ch.id, 'work', -given, now, def.floor);
    await tx.insert(townWorkGifts).values({ work: id, round: row.round, characterId: ch.id, amount: given, way: ask.way ?? null, name: ch.name, firstAt: now })
      .onConflictDoUpdate({ target: [townWorkGifts.work, townWorkGifts.round, townWorkGifts.characterId], set: { amount: sql`${townWorkGifts.amount} + excluded.amount`, way: sql`coalesce(excluded.way, ${townWorkGifts.way})` } });
    const [now_] = await tx.update(townWorks).set({ given: sql`${townWorks.given} + ${given}` }).where(roundOf(id, row.round)).returning();
    await addEvent(tx, ch.id, 'work_given', { workKo: def.nameKo, townKo: getTown(def.town)!.nameKo, amount: given, ...(ask.request && { request: ask.request }) }, now);
    await audit(tx, accountId, 'world.work', { characterId: ch.id, work: id, round: row.round, amount: given });
    const paid = has(now_!, written) >= row.need;
    if (paid) await settle(tx, def, now_!, rows.at(-2), written + 1, now);
    return { given, paid };
  });
}

/* ------------------------------------------------------------ what one hears of it */

type Reach = Pick<Whereabouts, 'knows' | 'open'> & { floor: number };
const at = (step: number) => new Date(worldStepStart(step)).toISOString();

/** What a way of doing it brings, told by the grounds one knows the way to. */
function effectOf(way: WorkWay, reach: Reach): string {
  const D = W.does, does = way.does;
  if (does.kind === 'trader') return T.does.trader;
  if (does.kind === 'raid') return T.does.raid(Math.round(100 * D.raid));
  const names = does.grounds.filter((id) => reach.open(id)).map((id) => HUNTING_AREAS[id]!.nameKo), rest = does.grounds.length - names.length;
  const where = names.length ? T.does.where(names.join(', '), rest > 0) : T.does.nowhere;
  return does.kind === 'road' ? T.does.road(where, Math.round(100 * (1 - D.road))) : does.kind === 'shade' ? T.does.shade(where, BALANCE.psyche.camp.shade)
    : does.kind === 'guard' ? T.does.guard(where, Math.round(100 * (1 - D.guard))) : T.does.watch(where);
}

/** The works of the towns one knows on a floor: what is being collected, what stands, and who has given to it, by when they first did. */
export async function worksOf(db: Db, ch: CharacterRow, now: Date): Promise<WorksResponse> {
  const place = await whereabouts(db, ch), reach = { ...place, floor: ch.floor }, defs = worksOn(ch.floor).filter((d) => reach.knows(d.town)), step = worldStepAt(now.getTime());
  const ids = defs.map((d) => d.id);
  const [rows, gifts, [act]] = await Promise.all([
    db.select().from(townWorks).where(inArray(townWorks.work, ids)).orderBy(asc(townWorks.round)),
    db.select().from(townWorkGifts).where(inArray(townWorkGifts.work, ids)).orderBy(asc(townWorkGifts.firstAt), asc(townWorkGifts.characterId)),
    db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, ch.id)),
  ]);
  return {
    floor: ch.floor, inTown: act?.type !== 'hunting', least: W.least, days: W.lasts * BALANCE.world.stepHours / 24,
    works: defs.flatMap((def): TownWorkView[] => {
      const own = rows.filter((r) => r.work === def.id), row = own.at(-1);
      if (!row) return [];
      const on = own.find((r) => r.paidAt && r.fromStep! <= step && step < r.untilStep!), next = row.paidAt && row.fromStep! > step ? row : null;
      const was = own.findLast((r) => r.paidAt && r.untilStep! <= step), here = gifts.filter((g) => g.work === def.id && g.round === row.round), mine = here.find((g) => g.characterId === ch.id);
      const way = (id: string | null) => def.ways.find((w) => w.id === id)!;
      const stands = on ?? (next ? null : was);
      const have = row.paidAt ? row.need : has(row, step);
      return [{
        id: def.id, nameKo: def.nameKo, townKo: getTown(def.town)!.nameKo, here: def.town === place.here, round: row.round, level: def.level,
        textKo: row.round > 1 ? def.againKo : def.needKo, need: row.need, have, mine: mine?.amount ?? 0,
        most: row.paidAt ? 0 : Math.max(0, Math.min(row.need - have, workMost(row.need, row.people) - (mine?.amount ?? 0))), open: !row.paidAt,
        ways: def.ways.map((w): WorkWayView => ({
          id: w.id, nameKo: w.nameKo, textKo: w.textKo, doesKo: effectOf(w, reach), look: w.look,
          voices: here.filter((g) => g.way === w.id).length, ...(mine?.way === w.id && { mine: true }), ...((on ?? was)?.way === w.id && { before: true }),
        })),
        stands: stands ? { wayKo: way(stands.way).nameKo, doneKo: way(stands.way).doneKo, doesKo: effectOf(way(stands.way), reach), look: way(stands.way).look, until: at(stands.untilStep!), ...(!on && { worn: true }) } : null,
        next: next ? { wayKo: way(next.way).nameKo, from: at(next.fromStep!) } : null,
        names: here.map((g) => ({ name: g.name, ...(g.characterId === ch.id && { mine: true as const }) })),
      }];
    }),
  };
}

/** The one work that is worth a word on the first page: in the town one is in if it still asks for something there, or else what is nearest to being done. */
export async function workGlance(db: Db, ch: CharacterRow, reach: Reach & { here: string }, now: Date): Promise<WorkGlanceView | null> {
  const defs = worksOn(ch.floor).filter((d) => reach.knows(d.town) && d.level <= ch.level), step = worldStepAt(now.getTime());
  if (!defs.length) return null;
  const rows = await db.select({ row: townWorks, mine: townWorkGifts.amount }).from(townWorks)
    .leftJoin(townWorkGifts, and(eq(townWorkGifts.work, townWorks.work), eq(townWorkGifts.round, townWorks.round), eq(townWorkGifts.characterId, ch.id)))
    .where(and(inArray(townWorks.work, defs.map((d) => d.id)), sql`${townWorks.paidAt} is null`));
  const asks = rows.map(({ row, mine }) => ({ def: getTownWork(row.work)!, need: row.need, have: has(row, step), mine: mine ?? 0 }))
    .sort((a, b) => Number(b.def.town === reach.here) - Number(a.def.town === reach.here) || Number(!!a.mine) - Number(!!b.mine) || b.have / b.need - a.have / a.need);
  const [first] = asks;
  return first ? { id: first.def.id, nameKo: first.def.nameKo, townKo: getTown(first.def.town)!.nameKo, need: first.need, have: first.have, mine: first.mine } : null;
}

/** What was told of the works in some steps: one that stands for the first time, one that was seen to again, and one that nobody saw to. */
export async function workNews(db: Db, reach: Reach, steps: readonly number[]): Promise<Map<number, WorldNewsView[]>> {
  const defs = worksOn(reach.floor).filter((d) => reach.knows(d.town)), out = new Map<number, WorldNewsView[]>();
  if (!defs.length || !steps.length) return out;
  const rows = await db.select().from(townWorks).where(and(inArray(townWorks.work, defs.map((d) => d.id)), gte(townWorks.untilStep, Math.min(...steps)))).orderBy(asc(townWorks.round));
  for (const step of steps) {
    const news = rows.flatMap((r): WorldNewsView[] => {
      const def = getTownWork(r.work)!, way = def.ways.find((w) => w.id === r.way)!, town = getTown(def.town)!.nameKo;
      const before = rows.find((x) => x.work === r.work && x.round === r.round - 1);
      if (step === r.fromStep) return [{ kind: 'work', tone: 'good', textKo: r.round === 1 || (before && before.way !== r.way) ? way.doneKo : T.news.kept(town, way.nameKo) }];
      return step === r.untilStep && !rows.some((x) => x.work === r.work && x.fromStep === step) ? [{ kind: 'work', tone: 'bad', textKo: T.news.worn(town, way.nameKo) }] : [];
    });
    if (news.length) out.set(step, news);
  }
  return out;
}

/** What stands on a ground and in a town, of the towns one knows. */
export function workMarks(stand: readonly WorkStanding[], reach: Reach): { ground: (areaId: string) => GroundWorkView[]; town: (id: string) => GroundWorkView | undefined } {
  const all = stand.flatMap((s) => { const def = getTownWork(s.work), way = def?.ways.find((w) => w.id === s.way); return def && way && reach.knows(def.town) ? [{ def, way }] : []; });
  const view = ({ way }: (typeof all)[number]): GroundWorkView => ({ nameKo: way.nameKo, doesKo: effectOf(way, reach), look: way.look });
  return {
    ground: (areaId) => all.filter(({ way }) => 'grounds' in way.does && way.does.grounds.includes(areaId)).map(({ way }) => ({
      nameKo: way.nameKo, look: way.look, doesKo: way.does.kind === 'road' ? T.on.road : way.does.kind === 'shade' ? T.on.shade : way.does.kind === 'guard' ? T.on.guard : T.on.watch,
    })),
    town: (id) => { const own = all.find(({ def }) => def.town === id); return own && view(own); },
  };
}

/* ------------------------------------------------------------ QA */

/** Development only: how a work stands. `stands`: it was built this way and stands now, its upkeep being collected; `given`: what others have given to the round that is open. */
export async function devWork(db: Db, id: string, as: { stands?: string; worn?: boolean; given?: number; people?: number }, now: Date) {
  const def = getTownWork(id)!, step = worldStepAt(now.getTime()), people = as.people ?? 1;
  await db.transaction(async (tx) => {
    await tx.delete(townWorkGifts).where(eq(townWorkGifts.work, id));
    await tx.delete(townWorks).where(eq(townWorks.work, id));
    const from = as.worn ? step - W.lasts : step;
    if (as.stands) {
      const need = workNeed(def, 1, people);
      await tx.insert(townWorks).values({ work: id, round: 1, people, need, given: need, since: from - 4, way: as.stands, paidAt: now, fromStep: from, untilStep: from + W.lasts });
    }
    const round = as.stands ? 2 : 1;
    await tx.insert(townWorks).values({ work: id, round, people, need: workNeed(def, round, people), given: as.given ?? 0, since: step });
    const [{ state } = { state: null }] = await tx.select({ state: worldSteps.state }).from(worldSteps).where(and(eq(worldSteps.floor, def.floor), eq(worldSteps.step, step)));
    if (state) {
      const works = [...(state.works ?? []).filter((w) => w.work !== id), ...(as.stands && !as.worn ? [{ work: id, way: as.stands }] : [])];
      await tx.update(worldSteps).set({ state: { ...state, works } }).where(and(eq(worldSteps.floor, def.floor), eq(worldSteps.step, step)));
    }
  });
}

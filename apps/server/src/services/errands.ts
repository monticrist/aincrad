import { and, eq, inArray } from 'drizzle-orm';
import { BALANCE, ERRANDS, HUNTING_AREAS, MONSTERS, getErrand, type ErrandDef, type ErrandPay, type HuntingAreaDef } from '@aincrad/game-data';
import { errandFragment, filledAt, getTown, lotsIn, manyLots, payFor, visitAfter, visitsMade, type HuntAccount } from '@aincrad/game-engine';
import { ko, type ErrandMarkView, type ErrandView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { characterErrands, inventoryItems } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent, audit } from './events.ts';
import { assertInTown, consumeStack, itemName } from './inventory.ts';
import { addFragments, knowledgeMap, requireFloor, trailProgress, type Facts, type KnownFact } from './knowledge.ts';
import { grant, standingIn } from './quests.ts';
import { sharedFacts } from './towns.ts';
import type { Barred } from './barred.ts';

/**
 * Errands (A49, docs/QUESTS.md): small favours people keep asking for. One is told of them on coming into their town with
 * something they have a use for, and takes them on once. From then on whatever hunts bring home fills them, and full lots
 * wait in the pack until the player hands them over. Nothing is counted here but how far each of them has told its story.
 */

type ErrandRow = typeof characterErrands.$inferSelect;
const E = ko.errand;

const rowOf = (characterId: string, errandId: string) => and(eq(characterErrands.characterId, characterId), eq(characterErrands.errandId, errandId));
/** every errand a character ever took on, also those it has put down */
const rowsOf = (db: Db | Tx, characterId: string) => db.select().from(characterErrands).where(eq(characterErrands.characterId, characterId));
const takenIn = (rows: readonly ErrandRow[]) => ERRANDS.filter((e) => rows.some((r) => r.errandId === e.id && r.taken));

/** The errands a character has taken on. */
export const errandsOf = async (db: Db | Tx, characterId: string): Promise<ErrandDef[]> => takenIn(await rowsOf(db, characterId));

/** How much of what these errands want lies in the pack. */
async function packOf(db: Db | Tx, characterId: string, errands: readonly ErrandDef[]): Promise<Record<string, number>> {
  const wanted = errands.flatMap((e) => Object.keys(e.wants));
  if (!wanted.length) return {};
  const rows = await db.select({ id: inventoryItems.itemId, n: inventoryItems.quantity }).from(inventoryItems)
    .where(and(eq(inventoryItems.characterId, characterId), inArray(inventoryItems.itemId, wanted)));
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}

/* ------------------------------------------------------------ going on */

/** Tells of the lots a settled part of a hunt has filled, each at the end of the bout that did. The pack is as that part left it. */
export async function followErrands(tx: Tx, ch: CharacterRow, taken: readonly ErrandDef[], hunt: Pick<HuntAccount, 'deeds' | 'from' | 'boutMs'>) {
  if (!taken.length) return;
  const before = await packOf(tx, ch.id, taken);
  for (const { drops } of hunt.deeds) for (const [id, n] of Object.entries(drops ?? {})) if (id in before) before[id]! -= n;
  for (const e of taken) {
    const at = filledAt(e.wants, before, hunt);
    if (at !== null) await addEvent(tx, ch.id, 'errand_filled', { errandId: e.id, errandKo: e.nameKo, townKo: getTown(e.giver.town)!.nameKo }, new Date(at));
  }
}

/**
 * Whoever comes into a town with something in the pack that somebody there has a use for is spoken to: by one person at a
 * time, so that a full pack does not bring down a list.
 */
export async function hearErrands(tx: Tx, ch: CharacterRow, town: string, at: Date) {
  const here = ERRANDS.filter((e) => e.giver.town === town);
  if (!here.length) return;
  const heard = await knowledgeMap(tx, ch.accountId, here.map((e) => errandFragment(e.id)));
  const open = here.filter((e) => !heard.has(errandFragment(e.id)));
  const pack = await packOf(tx, ch.id, open);
  for (const e of open.filter(({ wants }) => Object.keys(wants).some((id) => pack[id])).slice(0, BALANCE.errand.heardPerArrival)) {
    await addFragments(tx, ch.accountId, [errandFragment(e.id)], 'errand', at);
    await addEvent(tx, ch.id, 'errand_heard', { errandId: e.id, errandKo: e.nameKo, giverKo: e.giver.nameKo }, at);
  }
}

/* ------------------------------------------------------------ what the player does */

export async function takeErrand(db: Db, accountId: string, errandId: string, now: Date) {
  const e = getErrand(errandId);
  if (!e) throw new GameError('not_found');
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId), heard = errandFragment(e.id);
    // what one has not been told of does not exist, whatever its id
    if (!(await sharedFacts(tx, ch, [heard])).facts.has(heard)) throw new GameError('not_found');
    await requireFloor(tx, ch, e.floor, 'not_found');
    if (await standingIn(tx, ch) !== e.giver.town) throw new GameError('quest_away');
    if ((await tx.select().from(characterErrands).where(rowOf(ch.id, e.id)))[0]?.taken) return;
    await tx.insert(characterErrands).values({ characterId: ch.id, errandId: e.id })
      .onConflictDoUpdate({ target: [characterErrands.characterId, characterErrands.errandId], set: { taken: true } });
    // on a companion's word one goes there, and then has been asked oneself
    await addFragments(tx, accountId, [heard], 'errand', now);
    await addEvent(tx, ch.id, 'errand_taken', { errandId: e.id, errandKo: e.nameKo }, now);
  });
}

/** Hands over every full lot in the pack. The errand goes on: what is left counts for the next. */
export async function handErrand(db: Db, accountId: string, errandId: string, now: Date): Promise<{ rewardKo: string }> {
  const e = getErrand(errandId);
  if (!e) throw new GameError('not_found');
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [row] = await tx.select().from(characterErrands).where(rowOf(ch.id, e.id));
    if (!row?.taken) throw new GameError('not_found');
    if (await standingIn(tx, ch) !== e.giver.town) throw new GameError('quest_away');
    await assertInTown(tx, ch.id);
    const lots = lotsIn(e.wants, await packOf(tx, ch.id, [e]));
    if (!lots) throw new GameError('quest_unmet');
    for (const [itemId, n] of Object.entries(manyLots(e.wants, lots))) await consumeStack(tx, ch.id, itemId, n);
    const pay = payFor(e, lots), rewardKo = payText(pay);
    await grant(tx, ch, pay, now, e.floor, 'errand');
    await tx.update(characterErrands).set({ visits: visitsMade(e, row.visits) }).where(rowOf(ch.id, e.id));
    await addEvent(tx, ch.id, 'errand_handed', { errandId: e.id, errandKo: e.nameKo, payKo: rewardKo }, now);
    await audit(tx, accountId, 'errand.hand', { characterId: ch.id, errandId: e.id, lots });
    return { rewardKo };
  });
}

/** Puts an errand down. The pack keeps what it holds, and one can take it on again where it was asked for. */
export async function leaveErrand(db: Db, accountId: string, errandId: string) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const left = await tx.update(characterErrands).set({ taken: false }).where(and(rowOf(ch.id, errandId), eq(characterErrands.taken, true))).returning();
    if (!left.length) throw new GameError('not_found');
  });
}

/* ------------------------------------------------------------ views */

const payText = ({ col, items = {} }: ErrandPay): string =>
  [...(col ? [E.pay.col(col)] : []), ...Object.entries(items).map(([id, n]) => E.pay.item(itemName(id), n))].join(' · ');

/** what can be handed over here first, then what is full, then the rest in their own order: rows are not to change places while they fill */
const byNeed = (a: ErrandMarkView, b: ErrandMarkView) => Number(b.ready) - Number(a.ready) || Number(b.lots > 0) - Number(a.lots > 0);

function markOf(e: ErrandDef, pack: Record<string, number>, here: string | null): ErrandMarkView {
  const lots = lotsIn(e.wants, pack);
  return {
    id: e.id, nameKo: e.nameKo, giver: { nameKo: e.giver.nameKo, townKo: getTown(e.giver.town)!.nameKo }, lots, ready: lots > 0 && e.giver.town === here,
    items: Object.entries(e.wants).map(([itemId, need]) => ({ itemId, nameKo: itemName(itemId), have: pack[itemId] ?? 0, need })),
  };
}

/** The grounds one knows to have what an errand wants: something that lives there has been seen to leave it behind. */
function groundsFor(e: ErrandDef, facts: Facts, barred: Barred): HuntingAreaDef[] {
  const carriers = Object.values(MONSTERS).filter((m) => m.drops.some((d) => e.wants[d.itemId] && facts.has(`monster:${m.id}:drop:${d.itemId}`)));
  return Object.values(HUNTING_AREAS).filter((a) => a.floor === e.floor && trailProgress(a, facts, barred).open && carriers.some((m) => facts.has(`monster:${m.id}:habitat:${a.id}`)));
}

/** Every errand of the floor one has been told of, and those taken on elsewhere, for the quest page. */
export async function errandViews(db: Db, ch: CharacterRow, here: string | null, seenAt: Date | null): Promise<ErrandView[]> {
  const [rows, { facts, told, barred }] = await Promise.all([rowsOf(db, ch.id), sharedFacts(db, ch, ['errand:', 'monster:', `map:f${ch.floor}-`])]);
  const taken = takenIn(rows);
  const listed = ERRANDS.filter((e) => taken.includes(e) || (e.floor === ch.floor && facts.has(errandFragment(e.id))));
  const pack = await packOf(db, ch.id, listed);
  return listed.map((e) => {
    const mark = markOf(e, pack, here), going = taken.includes(e), row = rows.find((r) => r.errandId === e.id), visits = row?.visits ?? 0;
    const fact = facts.get(errandFragment(e.id)), { townKo } = mark.giver;
    return {
      ...mark, ready: going && mark.ready, taken: going, asksKo: visitAfter(e, visits).asksKo, thanksKo: visits ? visitAfter(e, visits - 1).thanksKo : null,
      payKo: payText(e.gives), payAllKo: mark.lots > 1 ? payText(payFor(e, mark.lots)) : null, foundKo: groundsFor(e, facts, barred).map((a) => a.nameKo),
      awayKo: e.floor !== ch.floor ? E.away.floor(e.floor) : e.giver.town === here ? null : (going ? E.away.hand : E.away.take)(townKo),
      toldBy: told.get(errandFragment(e.id)) ?? null, isNew: !row && isNewly(fact, seenAt),
    };
  }).sort((a, b) => Number(b.taken) - Number(a.taken) || byNeed(a, b));
}
const isNewly = (fact: KnownFact | undefined, seenAt: Date | null) => !!fact && fact.source !== 'party' && fact.acquiredAt > (seenAt ?? new Date(0));

/** For the dashboard and the menu. `own`: what the account itself has been told of. */
export async function errandGlance(db: Db, ch: CharacterRow, here: string | null, own: Map<string, KnownFact>, seenAt: Date | null) {
  const rows = await rowsOf(db, ch.id), taken = takenIn(rows), pack = await packOf(db, ch.id, taken);
  return {
    errands: taken.map((e) => markOf(e, pack, here)).sort(byNeed),
    newErrands: ERRANDS.filter((e) => e.floor === ch.floor && !rows.some((r) => r.errandId === e.id) && isNewly(own.get(errandFragment(e.id)), seenAt)).length,
  };
}

/** Where on this floor the errands taken on are known to be filled, where a full lot is waited for, and what past ones have left behind. */
export async function errandMarks(db: Db, ch: CharacterRow, facts: Facts, barred: Barred) {
  const areas = new Map<string, ErrandMarkView[]>(), towns = new Map<string, ErrandMarkView[]>(), traces = new Map<string, string[]>();
  const push = <T>(to: Map<string, T[]>, key: string, value: T) => void to.set(key, [...(to.get(key) ?? []), value]);
  const [rows, here] = await Promise.all([rowsOf(db, ch.id), standingIn(db, ch)]);
  const taken = takenIn(rows).filter((e) => e.floor === ch.floor), pack = await packOf(db, ch.id, taken);
  for (const e of taken) {
    const mark = markOf(e, pack, here);
    for (const a of groundsFor(e, facts, barred)) push(areas, a.id, mark);
    if (mark.lots) push(towns, e.giver.town, mark);
  }
  for (const e of ERRANDS) if (rows.some((r) => r.errandId === e.id && r.visits >= e.visits.length)) push(traces, e.giver.town, e.traceKo);
  return { areas, towns, traces };
}

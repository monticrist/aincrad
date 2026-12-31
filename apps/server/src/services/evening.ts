import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { BALANCE, TALES, dayTalk, getHuntingArea, getMonster, getNpc, nextTeller, rememberedFrom, type DayFact, type DayTopic, type Supper } from '@aincrad/game-data';
import { getTown, taleFragment } from '@aincrad/game-engine';
import type { EveningAct, EveningMark, EveningView, TaleView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterEvents, characters, npcCareers, parties, type ActivityState } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter, lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import { addObservations, knowledgeMap, type KnownFact } from './knowledge.ts';
import { townOf } from './towns.ts';

/**
 * The evening after a hunt with companions (A73). Nothing is stored for it but what became of it: who sits at the table and what they
 * speak of is read from the event the hunt ended with, and so is, once somebody has told something, who and what (`Kept`). What one
 * has been told is knowledge of the account, so whoever comes after knows it too. It lasts until one goes out again.
 */
const V = BALANCE.evening, ENDED = ['hunt_withdrawn', 'hunt_escaped'];
interface Kept { over?: true; teller?: string; part?: number; said?: string | null }
interface Payload { areaId: string; town: string; travelTo?: string; startedAt?: number; reason?: string | null; report?: ActivityState; evening?: Kept }
type Hunt = typeof characterEvents.$inferSelect & { payload: Payload };
/** a hunt long enough to be spoken of, with somebody hired in it */
const SPOKEN_OF = sql`(${characterEvents.payload}->'report'->'companions') @> '[{"kind":"npc"}]'::jsonb and ${characterEvents.payload}->>'travelTo' is null
  and extract(epoch from ${characterEvents.createdAt}) * 1000 - (${characterEvents.payload}->>'startedAt')::float8 >= ${V.leastMinutes * 60_000}`;
type Me = Pick<CharacterRow, 'id' | 'accountId' | 'floor' | 'town'>;
const NPC = 'npc:';

const hired = (report: ActivityState | undefined) => (report?.companions ?? []).filter((c) => c.kind === 'npc').map((c) => ({ id: c.key.slice(NPC.length), key: c.key }));
const minutesOf = (e: Hunt) => (e.payload.startedAt ? (e.createdAt.getTime() - e.payload.startedAt) / 60_000 : 0);

/** The last hunt, if it ended in the town one is in, was long enough and had companions in it. */
async function lastHunt(db: Db | Tx, me: Me): Promise<Hunt | null> {
  const [e] = await db.select().from(characterEvents).where(and(eq(characterEvents.characterId, me.id), inArray(characterEvents.type, ENDED)))
    .orderBy(desc(characterEvents.id)).limit(1) as Hunt[];
  if (!e || e.payload.travelTo || e.payload.town !== townOf(me).id || minutesOf(e) < V.leastMinutes) return null;
  return e;
}
/** Those of a hunt who sit at the table: whoever went to bed early does not, and nobody who has died since. */
async function atTable(db: Db | Tx, report: ActivityState | undefined) {
  const early = new Set(report?.restingAllies ?? []), all = hired(report).filter((c) => getNpc(c.id));
  const rows = all.length ? await db.select().from(npcCareers).where(inArray(npcCareers.npcId, all.map((c) => c.id))) : [];
  const dead = new Set(rows.filter((r) => r.career.activity === 'dead').map((r) => r.npcId));
  const there = all.filter((c) => !early.has(c.key) && !dead.has(c.id)).map((c) => getNpc(c.id)!);
  return { there, early: all.filter((c) => early.has(c.key) && !dead.has(c.id)).map((c) => getNpc(c.id)!.nameKo) };
}

/** How far each companion has got with what they tell, who told last, and what one answered. */
export function talesIn(facts: ReadonlyMap<string, KnownFact>) {
  const told = new Map<string, number>(), said = new Map<string, string>();
  let last: string | null = null, at = 0;
  for (const [id, f] of facts) {
    const [kind, npc, what, which] = id.split(':');
    if (kind !== 'npc' || !npc || !which) continue;
    if (what === 'said') said.set(npc, which);
    if (what !== 'tale') continue;
    told.set(npc, Math.max(told.get(npc) ?? 0, Number(which)));
    if (f.acquiredAt.getTime() >= at) { at = f.acquiredAt.getTime(); last = npc; }
  }
  return { told, said, last };
}
export const heardFrom = async (db: Db | Tx, accountId: string) => talesIn(await knowledgeMap(db, accountId, [NPC]));

/** What a companion has told this account, as it can be read again; what is left of them, once they are dead and were heard out. */
export function taleOf(npcId: string, heard: ReturnType<typeof talesIn>, dead: boolean): TaleView | null {
  const tale = TALES[npcId], n = heard.told.get(npcId) ?? 0;
  if (!tale || !n) return null;
  const answer = tale.answers.find((a) => a.id === heard.said.get(npcId)), whole = n >= tale.parts.length;
  return {
    parts: tale.parts.slice(0, n).map((p) => ({ ...p })), saidKo: answer?.textKo ?? null, replyKo: whole ? answer?.replyKo ?? tale.quietKo : null,
    leftKo: dead && whole ? tale.leftKo : null,
  };
}
/** By the fire on the eve of a raid (A71) whoever was answered by the leader of their party says something of their own, by party. */
export async function answeredWords(db: Db | Tx, partyIds: string[]): Promise<Map<string, ReadonlyMap<string, string>>> {
  const leads = partyIds.length ? await db.select({ party: parties.id, account: characters.accountId }).from(parties)
    .innerJoin(characters, eq(characters.id, parties.leaderCharacterId)).where(inArray(parties.id, partyIds)) : [];
  return new Map(await Promise.all(leads.map(async (l) => {
    const { said } = await heardFrom(db, l.account);
    return [l.party, new Map([...said].flatMap(([npc, id]) => { const a = TALES[npc]?.answers.find((x) => x.id === id); return a ? [[npc, a.eveKo] as const] : []; }))] as const;
  })));
}

/** Whether an evening waits, or, out hunting for a while, whether somebody seems to have something to say. Asked with every look at the dashboard. */
export async function eveningMark(db: Db, me: Me, now: Date): Promise<EveningMark | null> {
  const [out] = await db.select({ type: activities.type, startedAt: activities.startedAt, travels: sql<boolean>`${activities.params}->>'travelTo' is not null`,
    companions: sql<ActivityState['companions'] | null>`${activities.state}->'companions'`, restingAllies: sql<string[] | null>`${activities.state}->'restingAllies'`,
  }).from(activities).where(eq(activities.characterId, me.id));
  if (out) {
    const report: ActivityState = { companions: out.companions ?? [], restingAllies: out.restingAllies ?? [] };
    if (out.type !== 'hunting' || out.travels || now.getTime() - out.startedAt.getTime() < V.leastMinutes * 60_000 || !hired(report).length) return null;
    const { there } = await atTable(db, report), { told, last } = await heardFrom(db, me.accountId);
    const who = nextTeller(there.map((n) => n.id), told, last);
    return who ? { at: 'road', whoKo: getNpc(who)!.nameKo } : null;
  }
  const e = await lastHunt(db, me);
  if (!e || e.payload.evening || !hired(e.payload.report).length) return null;
  const { there } = await atTable(db, e.payload.report);
  return there.length ? { at: 'table', townKo: getTown(e.payload.town)!.nameKo, people: there.map((n) => n.nameKo) } : null;
}

/** The last character of this account that somebody here sat with, if they sit with this one for the first time. */
async function satBefore(db: Db | Tx, me: Me, npcs: string[], e: Hunt): Promise<DayFact | undefined> {
  const [row] = await db.select({ name: characters.name, npc: sql<string>`${characterEvents.payload}->>'npcId'` }).from(characterEvents)
    .innerJoin(characters, eq(characters.id, characterEvents.characterId))
    .where(and(eq(characters.accountId, me.accountId), eq(characters.status, 'dead'), eq(characterEvents.type, 'tale_heard'), inArray(sql`${characterEvents.payload}->>'npcId'`, npcs)))
    .orderBy(desc(characterEvents.id)).limit(1);
  if (!row) return undefined;
  const [met] = await db.select({ id: characterEvents.id }).from(characterEvents).where(and(eq(characterEvents.characterId, me.id), lt(characterEvents.id, e.id),
    inArray(characterEvents.type, ENDED), SPOKEN_OF, sql`(${characterEvents.payload}->'report'->'companions') @> ${JSON.stringify([{ key: NPC + row.npc }])}::jsonb`)).limit(1);
  return met ? undefined : { who: row.name, npc: row.npc };
}

/** What can be said of a hunt: only what its record says. */
function dayOf(e: Hunt, early: string[]): Partial<Record<DayTopic, DayFact>> {
  const r = e.payload.report ?? {}, D = V.speakOf, hours = Math.floor(minutesOf(e) / 60);
  const low = Math.round((r.minHpFraction ?? 1) * 100), chief = Object.entries(r.chiefs ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  const is = (when: boolean | undefined, fact: DayFact = {}) => (when ? fact : undefined);
  return Object.fromEntries(Object.entries({
    crystal: is(e.type === 'hunt_escaped'), left: is(early.length > 0, { who: early.join(', ') }), panic: is((r.partyPsyche?.allyPanics ?? 0) > 0),
    close: is(low < D.close, { n: Math.max(1, low) }), unhurt: is(low >= D.unhurt), chief: is(Boolean(chief), { who: getMonster(chief ?? '')?.nameKo ?? '' }),
    chest: is((r.chests?.length ?? 0) > 0), crowd: is((r.largestPack ?? 0) >= D.crowd, { n: r.largestPack }), found: is((r.campReport?.found ?? 0) > 0),
    camp: is((r.campReport?.rests ?? 0) + (r.campReport?.breaks ?? 0) > 0), guarded: is((r.partyPsyche?.protections ?? 0) > 0), worn: is(e.payload.reason === 'worn'),
    long: is(hours >= D.hours, { n: hours }), switches: is((r.switches ?? 0) >= D.switches), potions: is((r.potionsUsed ?? 0) >= D.potions, { n: r.potionsUsed }),
    learned: is((r.newFragments ?? 0) >= D.learned),
  }).filter(([, v]) => v)) as Partial<Record<DayTopic, DayFact>>;
}

/** An evening that is over, as far as its hunt tells: what was spoken of then is not what one hears first now. */
function supperOf(e: Hunt, turn: number): Supper {
  const early = new Set(e.payload.report?.restingAllies ?? []), all = hired(e.payload.report).flatMap((c) => { const n = getNpc(c.id); return n ? [{ n, key: c.key }] : []; });
  const facts = dayOf(e, all.filter((c) => early.has(c.key)).map((c) => c.n.nameKo));
  if (turn === 0) facts.first = {};
  return { facts, table: all.filter((c) => !early.has(c.key)).map((c) => c.n) };
}

/** The evening as this player comes to it; null when there is none. Read-only. */
export async function eveningView(db: Db | Tx, accountId: string): Promise<EveningView | null> {
  const me = await findLivingCharacter(db, accountId);
  if (!me) throw new GameError('no_character');
  const [out] = await db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, me.id));
  const e = out ? null : await lastHunt(db, me), kept = e?.payload.evening;
  if (!e) return null;
  const { there, early } = await atTable(db, e.payload.report), ids = there.map((n) => n.id);
  if (!there.length) return null;
  const spoken = and(eq(characterEvents.characterId, me.id), inArray(characterEvents.type, ENDED), lt(characterEvents.id, e.id), SPOKEN_OF);
  const [turn, past, heard, before] = await Promise.all([
    db.select({ turn: sql<number>`count(*)::int` }).from(characterEvents).where(spoken).then(([r]) => r!.turn),
    db.select().from(characterEvents).where(spoken).orderBy(desc(characterEvents.id)).limit(2 * V.recall).then((rows) => (rows as Hunt[]).reverse()),
    heardFrom(db, accountId), satBefore(db, me, ids, e),
  ]);
  const day = dayOf(e, early), since = rememberedFrom(turn, V.recall);
  const remembered = turn > since ? past.slice(since - turn).map((h, i) => supperOf(h, since + i)) : [];
  if (before) day.before = before;
  else if (turn === 0) day.first = {};
  const teller = kept ? null : nextTeller(ids, heard.told, heard.last), tale = kept?.teller ? TALES[kept.teller] : undefined;
  const part = kept?.part ?? 0, asks = tale && part === tale.parts.length, answer = tale?.answers.find((a) => a.id === kept?.said);
  const area = getHuntingArea(e.payload.areaId);
  return {
    townKo: getTown(e.payload.town)!.nameKo, areaKo: area?.nameKo ?? '', minutes: Math.round(minutesOf(e)), people: there.map((n) => n.nameKo), early,
    talk: dayTalk(day, there, turn, V.lines, remembered).map((l) => ({ who: getNpc(l.npc)!.nameKo, textKo: l.textKo })),
    stays: teller ? getNpc(teller)!.nameKo : null, over: Boolean(kept),
    tale: tale && kept?.teller ? {
      who: getNpc(kept.teller)!.nameKo, ...tale.parts[part - 1]!, before: tale.parts.slice(0, part - 1).map((p) => ({ ...p })),
      answers: asks && kept.said === undefined ? tale.answers.map(({ id, textKo }) => ({ id, textKo })) : [],
      saidKo: answer?.textKo ?? null, replyKo: asks && kept.said !== undefined ? answer?.replyKo ?? tale.quietKo : null,
    } : null,
  };
}

/**
 * One goes on sitting with whoever stays up (`stay`), says something or nothing to the question their tale ends with (`answer`), or
 * gets up (`leave`). Asking for the same twice changes nothing.
 */
export async function eveningDo(db: Db, accountId: string, what: EveningAct, now: Date): Promise<EveningView | null> {
  return db.transaction(async (tx) => {
    const me = await lockLivingCharacter(tx, accountId);
    const [out] = await tx.select({ type: activities.type }).from(activities).where(eq(activities.characterId, me.id));
    const e = out ? null : await lastHunt(tx, me);
    if (!e) throw new GameError('evening_over');
    const kept = e.payload.evening;
    const keep = (evening: Kept) => tx.update(characterEvents).set({ payload: sql`${characterEvents.payload} || ${JSON.stringify({ evening })}::jsonb` }).where(eq(characterEvents.id, e.id));
    if (what.do === 'answer') {
      const tale = TALES[kept?.teller ?? ''];
      if (!tale || kept!.part !== tale.parts.length || (what.answer !== null && !tale.answers.some((a) => a.id === what.answer))) throw new GameError('invalid_request');
      if (kept!.said === undefined) {
        await keep({ ...kept, said: what.answer });
        if (what.answer) await addObservations(tx, accountId, { [taleFragment.said(kept!.teller!, what.answer)]: 1 }, 'party', now);
      }
    } else if (!kept) {
      if (what.do === 'leave') await keep({ over: true });
      else {
        const { there } = await atTable(tx, e.payload.report), { told, last } = await heardFrom(tx, accountId);
        const teller = nextTeller(there.map((n) => n.id), told, last);
        if (!teller) throw new GameError('invalid_request');
        const part = (told.get(teller) ?? 0) + 1;
        await keep({ teller, part });
        await addObservations(tx, accountId, { [taleFragment.part(teller, part)]: 1 }, 'party', now);
        await addEvent(tx, me.id, 'tale_heard', { npcId: teller, name: getNpc(teller)!.nameKo, titleKo: TALES[teller]!.parts[part - 1]!.titleKo, part, whole: part === TALES[teller]!.parts.length }, now);
      }
    }
    return eveningView(tx, accountId);
  });
}

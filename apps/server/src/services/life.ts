import { and, asc, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { ERRANDS, OPENING_STORY, getEncounter, getNpc, getQuest } from '@aincrad/game-data';
import { asLived, getTown } from '@aincrad/game-engine';
import { ko, type LifeView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { woundsOf } from './beasts.ts';
import { battleParticipants, battles, characterErrands, characterEvents, characterQuests, characters } from '../db/schema.ts';

/** Where the names of those who did not come back are kept: inside the gate every new character walks out of. */
export const PLAQUE_TOWN = getQuest(OPENING_STORY)!.giver!.town;

/** What a character did in its time (A66), read out of what the server has kept of it. Nothing in it is counted against anybody. */
export async function lifeOf(db: Db, characterId: string): Promise<LifeView> {
  const [quests, errands, events, bosses, beasts] = await Promise.all([
    db.select().from(characterQuests).where(eq(characterQuests.characterId, characterId)).orderBy(asc(characterQuests.updatedAt)),
    db.select().from(characterErrands).where(eq(characterErrands.characterId, characterId)),
    db.select({ type: characterEvents.type, payload: characterEvents.payload }).from(characterEvents)
      .where(and(eq(characterEvents.characterId, characterId), inArray(characterEvents.type, ['town_found', 'incident_won', 'floor_cleared', 'tale_heard']))).orderBy(asc(characterEvents.id)),
    db.select({ encounterId: battles.encounterId, times: count() }).from(battleParticipants).innerJoin(battles, eq(battles.id, battleParticipants.battleId))
      .where(and(eq(battleParticipants.characterId, characterId), isNotNull(battles.raidId))).groupBy(battles.encounterId),
    woundsOf(db, characterId),
  ]);
  // the stories, and the floor's main quest once one had a say in how it ended (A72)
  const told = quests.flatMap((row) => { const q = getQuest(row.questId); return q?.lead || (q && row.ending) ? [{ row, q: asLived(q, row) }] : []; });
  const names = (type: string, key: string) => [...new Set(events.flatMap((e) => (e.type === type && typeof e.payload[key] === 'string' ? [e.payload[key] as string] : [])))];
  const opened = new Set(events.flatMap((e) => (e.type === 'floor_cleared' ? [Number(e.payload.floor)] : [])));
  const by = told.findLast(({ row }) => row.opened[0]?.by)?.row.opened[0]!.by;
  return {
    stories: told.flatMap(({ row, q }) => {
      const ending = q.endings?.find((e) => e.id === row.ending);
      return ending ? [{ nameKo: q.nameKo, endingKo: ending.nameKo, traceKo: ending.trace.textKo }] : [];
    }),
    helped: ERRANDS.filter((e) => errands.some((r) => r.errandId === e.id && r.visits >= e.visits.length)).map((e) => e.traceKo),
    unfinished: told.filter(({ row }) => row.status === 'active').map(({ q }) => q.nameKo),
    towns: names('town_found', 'town').flatMap((id) => getTown(id)?.nameKo ?? []),
    troubles: names('incident_won', 'incidentKo'),
    heard: [...new Set(events.flatMap((e) => (e.type === 'tale_heard' && e.payload.whole ? [String(e.payload.name)] : [])))],
    bosses: bosses.flatMap(({ encounterId, times }) => {
      const floor = getEncounter(encounterId)?.floor;
      return floor === undefined ? [] : [{ floor, times, opened: opened.has(floor) }];
    }),
    beasts: beasts.map((b) => ({ nameKo: b.beast.nameKo, wounds: b.wounds, felled: b.fallen })),
    engravedBy: by ? getNpc(by)?.nameKo ?? null : null,
  };
}

/** The dead of an account, the last one first. */
const deadOf = (db: Db, accountId: string) => db.select({ id: characters.id, name: characters.name }).from(characters)
  .where(and(eq(characters.accountId, accountId), eq(characters.status, 'dead'))).orderBy(desc(characters.diedAt), desc(characters.createdAt));

/** The line about the plaque, for whoever comes after: only the names the player knows to have been there. */
export async function plaqueLine(db: Db, accountId: string): Promise<string | null> {
  const dead = await deadOf(db, accountId);
  return dead.length ? ko.death.life.plaque(dead.slice(0, 3).map((d) => d.name), dead.length) : null;
}

/** The last of them who went out of that gate with this companion. */
export async function walkedWith(db: Db, accountId: string, npcId: string): Promise<string | null> {
  const rows = await db.select({ name: characters.name, opened: characterQuests.opened }).from(characters)
    .innerJoin(characterQuests, and(eq(characterQuests.characterId, characters.id), eq(characterQuests.questId, OPENING_STORY)))
    .where(and(eq(characters.accountId, accountId), eq(characters.status, 'dead'))).orderBy(desc(characters.diedAt), desc(characters.createdAt));
  return rows.find((r) => r.opened[0]?.by === npcId)?.name ?? null;
}

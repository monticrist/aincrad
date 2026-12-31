import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { MEETING, getEncounter, getMonster, getQuest, roomIn } from '@aincrad/game-data';
import { asLived, getTown } from '@aincrad/game-engine';
import { ko, type RoomThing, type RoomView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { battleParticipants, battles, characterEvents, characterQuests, characters } from '../db/schema.ts';
import { woundsOf } from './beasts.ts';
import type { CharacterRow } from './characters.ts';
import { townOf } from './towns.ts';

/**
 * The room one stays in (A74) and what stands in it. Nothing is kept for it: a thing is there because of what the server has
 * written down of this life, says how it came there, and is sent only once it is there. It gives nothing and is worth nothing.
 */
const T = ko.room.things;
const EVENTS = ['chest_opened', 'rock_layer', 'cake_eaten', 'cake_shared', 'tale_heard', 'incident_won', 'town_found', 'floor_cleared'] as const;
const HOME = ['hunt_withdrawn', 'hunt_escaped'];

export async function roomView(db: Db, me: Pick<CharacterRow, 'id' | 'accountId' | 'floor' | 'town'>): Promise<RoomView> {
  const [quests, events, hunts, fights, dead, beasts] = await Promise.all([
    db.select().from(characterQuests).where(and(eq(characterQuests.characterId, me.id), isNotNull(characterQuests.ending))).orderBy(asc(characterQuests.updatedAt)),
    db.select({ type: characterEvents.type, p: characterEvents.payload }).from(characterEvents)
      .where(and(eq(characterEvents.characterId, me.id), inArray(characterEvents.type, [...EVENTS]))).orderBy(asc(characterEvents.id)),
    db.select({ chiefs: sql<Record<string, number>>`${characterEvents.payload}->'report'->'chiefs'` }).from(characterEvents)
      .where(and(eq(characterEvents.characterId, me.id), inArray(characterEvents.type, HOME), sql`${characterEvents.payload}->'report'->'chiefs' is not null`)).orderBy(asc(characterEvents.id)),
    db.select({ encounter: battles.encounterId, unit: battleParticipants.unitId, words: battles.words }).from(battleParticipants)
      .innerJoin(battles, eq(battles.id, battleParticipants.battleId))
      .where(and(eq(battleParticipants.characterId, me.id), isNotNull(battles.raidId), isNotNull(battles.endedAt))).orderBy(asc(battles.startedAt)),
    db.select({ name: characters.name }).from(characters)
      .where(and(eq(characters.accountId, me.accountId), eq(characters.status, 'dead'))).orderBy(desc(characters.diedAt)),
    woundsOf(db, me.id),
  ]);
  const of = (...types: (typeof EVENTS)[number][]) => events.filter((e) => (types as string[]).includes(e.type)).map((e) => e.p);
  const names = (list: Record<string, unknown>[], key: string) => [...new Set(list.map((p) => String(p[key])))];
  const things: RoomThing[] = [];
  const put = (kind: RoomThing['kind'], n: number, textKo: () => string) => { if (n > 0) things.push({ kind, n, nameKo: T[kind].name, textKo: textKo() }); };

  const ended = quests.flatMap((row) => {
    const q = getQuest(row.questId), as = q && asLived(q, row), ending = as?.endings?.find((e) => e.id === row.ending);
    return as && ending ? [{ id: row.questId, nameKo: as.nameKo, endingKo: ending.nameKo }] : [];
  });
  const told = ended.filter((s) => s.id !== MEETING.quest), met = ended.find((s) => s.id === MEETING.quest);
  put('notes', told.length, () => T.notes.text(told.length, told.at(-1)!.nameKo, told.at(-1)!.endingKo));
  put('plan', met ? 1 : 0, () => T.plan.text(met!.endingKo));

  const found = names(of('town_found'), 'town').flatMap((id) => getTown(id)?.nameKo ?? []);
  put('map', found.length, () => T.map.text(found.length, found.at(-1)!));
  const chests = of('chest_opened');
  put('chest', chests.length, () => T.chest.text(chests.length, String(chests.at(-1)!.name)));
  const layers = of('rock_layer').length;
  put('stone', layers, () => T.stone.text(layers));

  const chiefs = new Map<string, number>();
  for (const h of hunts) for (const [id, n] of Object.entries(h.chiefs ?? {})) { const was = chiefs.get(id) ?? 0; chiefs.delete(id); chiefs.set(id, was + Number(n)); }
  const slain = [...chiefs.values()].reduce((s, n) => s + n, 0);
  put('horn', slain, () => T.horn.text(slain, getMonster([...chiefs.keys()].at(-1)!)?.nameKo ?? ''));

  for (const { beast, wounds } of beasts.filter((b) => b.fallen)) put(beast.keeps.kind, wounds, () => T[beast.keeps.kind].text(wounds, beast.nameKo));

  const opened = new Set(of('floor_cleared').map((p) => Number(p.floor)));
  const floors = [...new Set(fights.flatMap((f) => getEncounter(f.encounter)?.floor ?? []))];
  put('banner', floors.length, () => T.banner.text(floors.at(-1)!, opened.has(floors.at(-1)!)));
  const said = fights.flatMap((f) => f.words?.[f.unit] ?? []);
  put('candle', said.length, () => T.candle.text(said.at(-1)!));

  const troubles = names(of('incident_won'), 'incidentKo');
  put('poster', troubles.length, () => T.poster.text(troubles.length, troubles.at(-1)!));
  const heard = names(of('tale_heard').filter((p) => p.whole), 'name');
  put('cup', heard.length, () => T.cup.text(heard));
  const cakes = of('cake_eaten', 'cake_shared');
  put('ribbon', cakes.length, () => T.ribbon.text([...(cakes.at(-1)!.shared as string[] | undefined ?? []), ...(cakes.at(-1)!.by ? [String(cakes.at(-1)!.by)] : [])]));
  put('plate', dead.length, () => T.plate.text(dead.slice(0, 3).map((d) => d.name), dead.length));

  const town = townOf(me), { nameKo, lineKo, look } = roomIn(town.id);
  return { townKo: town.nameKo, nameKo, lineKo, look, things };
}

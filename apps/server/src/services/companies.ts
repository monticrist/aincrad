import { and, asc, eq, inArray } from 'drizzle-orm';
import { BALANCE, COMPANY_TOWNS, COMPANY_WORDS, NPC_ADVENTURERS, QUESTS, companyOf, type NpcAdventurerDef } from '@aincrad/game-data';
import { getTown, townKnown, type NpcCareer } from '@aincrad/game-engine';
import { ko, type RaidCompanyView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { characterQuests, partyMembers, raids } from '../db/schema.ts';
import { readNpcCareers } from './npcCareer.ts';

/**
 * The towns that go along to the boss's door (A64). A town stands by whoever has seen one of its stories through to the end;
 * the raid leader asks it along. Whether it still does is read anew each time, so nobody comes for somebody who has left
 * the raid, and the parties of players always have the first claim on a place.
 */
type RaidRow = typeof raids.$inferSelect;
const { raidParties: PARTIES } = BALANCE.capacity;

/** Which town each story belongs to, where somebody in it has something to say about the raid. */
const TOWN_OF = new Map(QUESTS.flatMap((q) => {
  const town = q.giver?.town;
  return q.lead && town && COMPANY_TOWNS.includes(town) && COMPANY_WORDS[q.id] ? [[q.id, town] as const] : [];
}));
export const townOfStory = (questId: string) => TOWN_OF.get(questId);

/** The towns that stand by any of these characters, each with the story that was finished there last. */
export async function townsBeside(db: Db | Tx, characterIds: string[]): Promise<Map<string, string>> {
  if (!characterIds.length) return new Map();
  const rows = await db.select({ quest: characterQuests.questId }).from(characterQuests)
    .where(and(inArray(characterQuests.characterId, characterIds), eq(characterQuests.status, 'done'), inArray(characterQuests.questId, [...TOWN_OF.keys()])))
    .orderBy(asc(characterQuests.updatedAt));
  return new Map(rows.map((r) => [TOWN_OF.get(r.quest)!, r.quest]));
}

/** Six of a town at most: those of its adventurers who live and whom nobody here has hired, the strongest first, then the neighbours. */
function peopleOf(town: string, careers: Map<string, NpcCareer>, hired: ReadonlySet<string>): NpcAdventurerDef[] {
  const level = (n: NpcAdventurerDef) => careers.get(n.id)?.hunt.level ?? n.level;
  const adventurers = companyOf(town).filter((n) => NPC_ADVENTURERS.includes(n));
  const free = adventurers.filter((n) => !hired.has(n.id) && careers.get(n.id)?.activity !== 'dead').sort((a, b) => level(b) - level(a));
  return [...free, ...companyOf(town).filter((n) => !adventurers.includes(n))].slice(0, BALANCE.raid.companies.size);
}

export interface Company { id: string; town: string; nameKo: string; people: NpcAdventurerDef[] }

/** What a raid has to do with the towns: which stand by it, and which of those come along, as far as there is room. */
export async function companiesOf(db: Db | Tx, raid: Pick<RaidRow, 'floor' | 'companies'>, partyIds: string[]) {
  const ms = partyIds.length ? await db.select({ character: partyMembers.characterId, npc: partyMembers.npcId }).from(partyMembers).where(inArray(partyMembers.partyId, partyIds)) : [];
  const beside = await townsBeside(db, ms.flatMap((m) => m.character ?? []));
  const careers = await readNpcCareers(db), hired = new Set(ms.flatMap((m) => m.npc ?? []));
  const here = COMPANY_TOWNS.filter((t) => getTown(t)?.floor === raid.floor);
  const people = new Map(here.map((t) => [t, peopleOf(t, careers, hired)]));
  const willing = here.filter((t) => beside.has(t) && people.get(t)!.length > 0);
  const coming: Company[] = raid.companies.filter((c) => willing.includes(c.town)).slice(0, Math.max(0, PARTIES - partyIds.length))
    .map((c) => ({ ...c, nameKo: ko.raid.companies.name(getTown(c.town)!.nameKo), people: people.get(c.town)! }));
  return { here, beside, willing, people, coming };
}

/** The towns as the raid page shows them; one that nobody in the raid has done anything for is named to those who know it. */
export function companiesView(c: Awaited<ReturnType<typeof companiesOf>>, knows: (fragment: string) => boolean): { companies: RaidCompanyView[]; aloof: string[] } {
  const order = new Map(c.coming.map((x, i) => [x.town, i]));
  const place = (t: string) => order.get(t) ?? PARTIES;
  return {
    companies: [...c.willing].sort((a, b) => place(a) - place(b)).map((town) => ({
      town, nameKo: getTown(town)!.nameKo, coming: order.has(town), word: COMPANY_WORDS[c.beside.get(town)!]!,
      people: c.people.get(town)!.map((n) => ({ nameKo: n.nameKo, trade: NPC_ADVENTURERS.includes(n) ? null : n.noteKo })),
    })),
    aloof: c.here.filter((t) => !c.willing.includes(t) && townKnown(t, knows)).map((t) => getTown(t)!.nameKo),
  };
}

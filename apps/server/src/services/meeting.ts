import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS, MEETING, MEETING_QUIET, getMonster, getNpc, getQuest, meetingActs, meetingClose, type EveTruth } from '@aincrad/game-data';
import { getTown, questStep } from '@aincrad/game-engine';
import { ko, type MeetingView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { battles, characterQuests, characters, partyMembers, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter } from './characters.ts';
import { companiesOf } from './companies.ts';
import { knowledgeMap } from './knowledge.ts';
import { monsterView } from './knowledgeViews.ts';
import { membershipOf } from './party.ts';
import { floorCleared } from './quests.ts';

const QUEST = getQuest(MEETING.quest)!, STEP = questStep(QUEST, MEETING.step)!;
const BOSS = ENCOUNTERS.find((e) => e.boss && e.floor === QUEST.floor)!;
/** what of a boss goes on the board: how it strikes and how it changes */
const ON_BOARD = new Set(['attack', 'ability', 'phase']);

/** What one said at the meeting before this floor's boss, as something that is true by the fire (A71). */
const TRUTH: Record<string, EveTruth> = { back: 'metBack', write: 'metWrite', names: 'metNames' };
export async function metTruth(db: Db | Tx, characterId: string, floor: number): Promise<EveTruth | null> {
  if (floor !== QUEST.floor) return null;
  const [row] = await db.select({ ending: characterQuests.ending }).from(characterQuests).where(and(eq(characterQuests.characterId, characterId), eq(characterQuests.questId, QUEST.id)));
  return TRUTH[row?.ending ?? ''] ?? null;
}

/** Whether the meeting is being held for this character: it is the open step of the floor's main quest, and the character is on that floor. */
export async function meetingIsOn(db: Db, ch: { id: string; floor: number }): Promise<boolean> {
  if (ch.floor !== QUEST.floor) return false;
  const [row] = await db.select({ step: characterQuests.step, status: characterQuests.status }).from(characterQuests)
    .where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, QUEST.id)));
  return row?.status === 'active' && row.step === STEP.id;
}

/**
 * The meeting as this character comes to it (A72): what is said, what its account can put on the board, and who sits on the steps.
 * Null while the quest has not got there. Read-only: it is finished like any step of a quest, with what one said or without.
 */
export async function meetingView(db: Db, accountId: string): Promise<MeetingView | null> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const [row] = await db.select().from(characterQuests).where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, QUEST.id)));
  const over = row?.status === 'done';
  if (!row || (!over && row.step !== STEP.id)) return null;

  const mon = getMonster(BOSS.enemies[0]!.monsterId)!;
  const [opened, facts, [tried], [six], [gathering], m] = await Promise.all([
    floorCleared(db, QUEST.floor), knowledgeMap(db, accountId, [`monster:${mon.id}:`]),
    db.select({ n: count() }).from(battles).where(and(eq(battles.encounterId, BOSS.id), isNotNull(battles.raidId), inArray(battles.status, ['lost', 'withdrawn', 'timeout']))),
    db.select({ ending: characterQuests.ending }).from(characterQuests).where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, 'f1-witness'))),
    db.select({ n: count() }).from(raids).where(and(eq(raids.floor, QUEST.floor), eq(raids.status, 'forming'))),
    membershipOf(db, ch.id),
  ]);
  const board = monsterView(mon, facts, null).slots.flatMap(({ key, category, labelKo, valueKo, state }) =>
    (ON_BOARD.has(category) && state !== 'unknown' ? [{ key, labelKo, valueKo: valueKo!, state }] : []));
  const mates = m ? await db.select({ character: partyMembers.characterId, npc: partyMembers.npcId, name: characters.name }).from(partyMembers)
    .leftJoin(characters, eq(characters.id, partyMembers.characterId)).where(eq(partyMembers.partyId, m.party.id)).orderBy(asc(partyMembers.joinedAt)) : [];
  const towns = await companiesOf(db, { floor: QUEST.floor, companies: [] }, m ? [m.party.id] : []);
  const names = (town: string) => towns.people.get(town)!.map((n) => n.nameKo).filter((n) => n !== MEETING.speaker);

  const benches: MeetingView['benches'] = [
    { nameKo: m?.party.name ?? null, mine: true, people: mates.filter((x) => x.character !== ch.id).map((x) => x.name ?? getNpc(x.npc ?? '')?.nameKo ?? '').filter(Boolean) },
    { nameKo: getTown(MEETING.town)!.nameKo, people: [...names(MEETING.town), ...(six?.ending === 'six' ? ['테온'] : [])] },
    ...towns.willing.filter((t) => t !== MEETING.town).map((t) => ({ nameKo: getTown(t)!.nameKo, people: names(t) })),
  ];
  const ending = QUEST.endings?.find((e) => e.id === row.ending);
  const { raidParties, raidMembers } = BALANCE.capacity;
  return {
    questId: QUEST.id, over, opened, awayKo: ch.floor === QUEST.floor ? null : ko.quest.otherFloor(QUEST.floor),
    acts: over ? [] : meetingActs({
      name: ch.name, opened, tries: Number(tried?.n ?? 0), known: board.length, brought: row.branch, six: six?.ending ?? null,
      people: benches.reduce((n, b) => n + b.people.length, 1),
    }),
    speakers: { chair: MEETING.speaker, bold: MEETING.bold, wary: MEETING.wary },
    board,
    answers: over || opened ? [] : STEP.answers!.map(({ id, nameKo }) => ({ id, textKo: nameKo })),
    benches,
    result: over ? {
      saidKo: STEP.answers!.find((a) => a.next === `end:${ending?.id}`)?.nameKo ?? null, titleKo: ending?.nameKo ?? null,
      textKo: ending?.textKo ?? MEETING_QUIET, closeKo: meetingClose(opened, raidParties, raidMembers),
    } : null,
    gathering: Number(gathering?.n ?? 0),
  };
}

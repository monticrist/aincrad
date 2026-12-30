import { eq } from 'drizzle-orm';
import { OPENING_STORY, getHuntingArea, getNpc, getQuest, type QuestDef } from '@aincrad/game-data';
import { STARTING_POLICY, adventurer, besideOf, followsLeader, isGoal, questFragment, questStep } from '@aincrad/game-engine';
import { ko, type OpeningAnswer, type OpeningView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { characters } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { closeAbsence } from './absence.ts';
import { startActivity } from './activity.ts';
import { findLivingCharacter, lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import { addFragments } from './knowledge.ts';
import { estimateAreaRisk, needsWord } from './hunting.ts';
import { readNpcCareers } from './npcCareer.ts';
import { createParty, hireNpc, membershipOf } from './party.ts';
import { walkedWith } from './life.ts';
import { acceptQuest, storyOf } from './questLog.ts';
import { standingIn } from './quests.ts';
import { sharedFacts } from './towns.ts';

/**
 * The first quarter of an hour (A61, docs/QUESTS.md): somebody stops a new character at the west gate and asks it along. What
 * follows is an ordinary party, an ordinary story and an ordinary hunt; this only brings them together with one word, and
 * keeps how far the two of them are, so that the first page can tell of nothing else until they part.
 */
const STORY = getQuest(OPENING_STORY)!;
const goal = STORY.steps[0]!.requirement!;
const GROUND = getHuntingArea('areaId' in goal ? goal.areaId! : '')!;
const MINUTE = 60_000;
/** What there is to answer at each point; out together one can go on by oneself at any time, and the story goes on as it is. */
const ANSWERS: Record<NonNullable<CharacterRow['opening']>, readonly OpeningAnswer[]> = {
  meet: ['together', 'alone'], together: ['alone'], farewell: ['rest'],
};

/** The ground as this character has to judge it. */
const riskFor = async (db: Db, ch: CharacterRow) => estimateAreaRisk(GROUND, (await sharedFacts(db, ch, [`map:${GROUND.id}:`, 'monster:'])).facts, ch.level);

/** The first of them who is alive and would follow somebody of this level. */
async function whoAsks(db: Db, level: number): Promise<string | null> {
  const careers = await readNpcCareers(db);
  return STORY.beside!.who.find((id) => {
    const npc = getNpc(id)!, career = careers.get(id);
    return career?.activity !== 'dead' && followsLeader(adventurer(npc, career).level, level);
  }) ?? null;
}

/** What is said at one's side now: by how far the goal has come, and on the way home by the minutes since it began. */
function asideOf(q: QuestDef, stepId: string, share: number | undefined, since: number): string | null {
  const step = questStep(q, stepId), lines = step?.asidesKo;
  if (!lines?.length) return null;
  const at = isGoal(step!.requirement) ? Math.floor((share ?? 0) * lines.length) : Math.floor(since / MINUTE);
  return lines[Math.min(lines.length - 1, Math.max(0, at))]!;
}

export async function openingView(db: Db, ch: CharacterRow, now: Date): Promise<OpeningView | null> {
  if (!ch.opening) return null;
  const at = { areaId: GROUND.id, areaKo: GROUND.nameKo, risk: await riskFor(db, ch) };
  if (ch.opening === 'meet') {
    // they stand at the gate, and only there
    if (await standingIn(db, ch) !== STORY.giver!.town) return null;
    const by = await whoAsks(db, ch.level);
    if (by === null) return null;
    const { asksKo, mournsKo } = besideOf(STORY, by).beside!, before = await walkedWith(db, ch.accountId, by);
    return { ...at, phase: 'meet', nameKo: getNpc(by)!.nameKo, saysKo: asksKo, mournsKo: before && mournsKo.replace('{name}', () => before), grownKo: null, quest: null };
  }
  const story = await storyOf(db, ch, STORY.id, now), by = story?.row.opened[0]?.by;
  if (!story || !by) return null;
  const { row, quest, view } = story, { grownKo, partsKo } = quest.beside!;
  const share = view.steps.find((s) => s.state === 'current')?.requirement?.share;
  const home = row.status === 'active' && !isGoal(questStep(quest, row.step)?.requirement) && await standingIn(db, ch) !== null;
  return {
    ...at, mournsKo: null, phase: ch.opening, nameKo: getNpc(by)!.nameKo, quest: view, grownKo,
    saysKo: ch.opening === 'farewell' ? partsKo : home ? null : asideOf(quest, row.step, share, now.getTime() - row.stepAt.getTime()),
  };
}

/** What the player answers: whether to go along, on the way that it goes on by itself, and at the end that it stays in town. */
export async function answerOpening(db: Db, accountId: string, answer: OpeningAnswer, acknowledgeRisk: boolean, now: Date) {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  if (!ch.opening || !ANSWERS[ch.opening].includes(answer)) throw new GameError('opening_over');
  const turn = (opening: CharacterRow['opening'], heard: boolean) => db.transaction(async (tx) => {
    const locked = await lockLivingCharacter(tx, accountId);
    if (locked.opening !== ch.opening) throw new GameError('opening_over');
    await tx.update(characters).set({ opening }).where(eq(characters.id, ch.id));
    // the story has told what happened on the way: nothing is told of it a second time (A62)
    await closeAbsence(tx, ch.id);
    if (!heard) return;
    await addFragments(tx, accountId, [questFragment.lead(STORY.id)], 'quest', now);
    await addEvent(tx, ch.id, 'quest_lead', { questId: STORY.id, questKo: STORY.nameKo }, now);
  });
  // whoever turns the companion down has heard of the child all the same
  if (answer !== 'together') return turn(null, ch.opening === 'meet');

  // asked before anything has begun: a ground this account knows to be dangerous is gone to only by who says so
  if (needsWord(await riskFor(db, ch)) && !acknowledgeRisk) throw new GameError('risk_not_acknowledged');
  // Each of these may have been done by an answer that never came back: what is done already is not asked for again.
  const by = await whoAsks(db, ch.level);
  if (!(await membershipOf(db, ch.id))) await createParty(db, accountId, ko.opening.party(ch.name), 'striker', { purpose: 'story', entry: 'closed' });
  // in somebody else's party it is not one's own to ask them in: then the story is taken on as anybody would
  if (by) await hireNpc(db, accountId, by, now).catch((e) => { if (!(e instanceof GameError)) throw e; });
  await db.transaction((tx) => addFragments(tx, accountId, [questFragment.lead(STORY.id)], 'quest', now));
  await acceptQuest(db, accountId, STORY.id, now).catch((e) => { if (!(e instanceof GameError && e.code === 'quest_done')) throw e; });
  const beside = (await storyOf(db, ch, STORY.id, now))?.row.opened[0]?.by;
  await turn(beside ? 'together' : null, false);
  await startActivity(db, accountId, { type: 'hunting', areaId: GROUND.id, policy: ch.huntingPolicy ?? STARTING_POLICY, acknowledgeRisk }, now);
}

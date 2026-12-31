import { and, eq, inArray } from 'drizzle-orm';
import { BALANCE, ERRANDS, OPENING_STORY, QUESTS, getHuntingArea, getMonster, getQuest, type QuestDef, type QuestLead, type QuestReward, type QuestStepDef } from '@aincrad/game-data';
import {
  asLived, beginQuest, besideOf, blowMs, deadlineOf, getTown, goalOf, goalProgress, isGoal, layerBlows, leadsTo, openStep, passTime, pathsFrom, questFragment as F, questStep, rockBlows, throughHunt, whenLeft,
  type CellsOf, type HuntAccount, type QuestRun, type StrikeGoal,
} from '@aincrad/game-engine';
import {
  ko, type QuestAdvanceResult, type QuestGlanceView, type QuestMarkView, type QuestNoticeView, type QuestRequirementView, type QuestStepView, type QuestView,
  type QuestsResponse, type StrikeView, type WeaponType,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { accounts, activities, characterQuests, characters, partyMembers, questNotices } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { townOfStory } from './companies.ts';
import { errandGlance, errandViews } from './errands.ts';
import { findLivingCharacter, lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent, audit } from './events.ts';
import { assertInTown, consumeStack, inventoryOf } from './inventory.ts';
import { addFragments, fieldKnowledge, knowledgeMap, mappedCells, mergeObservations, requireFloor, type KnownFact } from './knowledge.ts';
import { check, floorCleared, grant, mainQuestView, rewardText, standingIn, weaponOf, type QuestRow } from './quests.ts';
import { sharedFacts } from './towns.ts';
import { withoutBarred } from './barred.ts';

/**
 * Stories (A46, docs/QUESTS.md): how one comes upon them, how they go on during a hunt and while nobody is there, and how
 * what is known of them is passed on. Their rules are the engine's (quests.ts); this keeps what they came to.
 * The floor's main quest keeps the ways it had (./quests.ts): everybody knows it, and every step of it is reported by hand.
 */

type Story = QuestDef & { lead: QuestLead };
const isStory = (q: QuestDef): q is Story => !!q.lead;
/** The story as this character goes through it, or went (A61). */
const lived = <Q extends QuestDef>(q: Q, row?: Pick<QuestRow, 'opened'>) => asLived(q, row) as Q;
const STORIES: readonly Story[] = QUESTS.filter(isStory);
const Q = ko.quest;

export interface Going { quest: Story; row: QuestRow }

const runOf = (r: QuestRow): QuestRun => ({ step: r.step, startedAt: r.startedAt.getTime(), stepAt: r.stepAt.getTime(), have: r.have, opened: r.opened });
const rowOf = (characterId: string, questId: string) => and(eq(characterQuests.characterId, characterId), eq(characterQuests.questId, questId));

/** The stories a character has taken on and not finished. */
export async function storiesOf(db: Db | Tx, characterId: string): Promise<Going[]> {
  const rows = await db.select().from(characterQuests).where(and(eq(characterQuests.characterId, characterId), eq(characterQuests.status, 'active')));
  return STORIES.flatMap((quest) => rows.filter((row) => row.questId === quest.id).map((row) => ({ quest: lived(quest, row), row })));
}

/** How much of the maps these stories ask for the account has: its own cells, and those that are common knowledge. */
async function mapsFor(db: Db | Tx, accountId: string, quests: readonly QuestDef[], also: string[] = []): Promise<Record<string, number>> {
  const areas = [...new Set([...also, ...quests.flatMap((q) => q.steps.flatMap((s) => (s.requirement?.kind === 'map' ? [s.requirement.areaId] : [])))])];
  if (!areas.length) return {};
  const known = await fieldKnowledge(db, accountId, areas.map((a) => `map:${a}:`));
  return Object.fromEntries(areas.map((a) => [a, mappedCells(a, known)]));
}
const cellsIn = (maps: Record<string, number>): CellsOf => (areaId) => maps[areaId] ?? 0;

/* ------------------------------------------------------------ going on */

/** What a step that opens leaves with the account for good: that it exists, and whatever one was told there. */
async function learnStep(tx: Tx, ch: CharacterRow, q: QuestDef, stepId: string, at: Date) {
  await tell(tx, ch, { [F.step(q.id, stepId)]: 1, ...questStep(q, stepId)!.tells }, at);
}
async function tell(tx: Tx, ch: CharacterRow, told: Record<string, number>, at: Date) {
  const { changed } = await mergeObservations(tx, ch.accountId, await withoutBarred(tx, told), 'quest', at);
  for (const id of changed) if (id.startsWith('town:')) await addEvent(tx, ch.id, 'town_found', { town: id.split(':')[1], by: 'told' }, at);
}

/** Writes down how far a story has come by itself, and what opened on the way. */
async function keep(tx: Tx, ch: CharacterRow, { quest: q, row }: Going, run: QuestRun) {
  const opened = run.opened.slice(row.opened.length);
  if (!opened.length && run.have === row.have) return;
  await tx.update(characterQuests).set({
    step: run.step, stepAt: new Date(run.stepAt), have: run.have, opened: run.opened, ...(opened.length > 0 && { seeking: false, updatedAt: new Date(run.stepAt) }),
  }).where(rowOf(ch.id, q.id));
  for (const { step, at } of opened) {
    await learnStep(tx, ch, q, step, new Date(at));
    await addEvent(tx, ch.id, 'quest_scene', { questId: q.id, questKo: q.nameKo, sceneKo: questStep(q, step)!.nameKo }, new Date(at));
  }
}

/** The named monsters of a ground this character is out after (A47). */
export const quarryIn = (going: readonly Going[], areaId: string): string[] => going.flatMap(({ quest, row }) => {
  const goal = goalOf(quest, row);
  return row.seeking && goal?.kind === 'quarry' && goal.areaId === areaId ? [goal.monsterId] : [];
});
/** The creatures of a ground this character has chosen not to harm, by the story they are spared for. */
export const sparedIn = (going: readonly Going[], areaId: string): Map<string, string> => new Map(going.flatMap(({ quest, row }) => {
  const goal = goalOf(quest, row);
  return goal?.kind === 'search' && goal.spare && goal.areaId === areaId ? [[goal.spare, quest.nameKo] as const] : [];
}));

/**
 * Carries the character's stories through what a settled part of a hunt came to, and lets it come upon new ones. Called with
 * the character as it is after that part, in the same transaction. `town`: the one it has just come into, if it has.
 */
export async function followHunt(tx: Tx, ch: CharacterRow, going: readonly Going[], hunt: Omit<HuntAccount, 'cells'>, town: string | null) {
  if (going.length) {
    const maps = await mapsFor(tx, ch.accountId, going.map((g) => g.quest), [hunt.areaId]);
    // the count is asked for after the hunt was written down: what it had before is what the bouts add up from
    const cells = { ...maps, [hunt.areaId]: maps[hunt.areaId]! - hunt.deeds.reduce((n, d) => n + (d.cells ?? 0), 0) };
    for (const g of going) await keep(tx, ch, g, throughHunt(g.quest, runOf(g.row), { ...hunt, cells }));
  }
  await hearOf(tx, ch, town, new Date(hunt.until));
}

/** The rock a story has this character strike (A69), if it is at that step. */
const rockOf = ({ quest, row }: Going): StrikeGoal | null => { const goal = goalOf(quest, row); return goal?.kind === 'strike' ? goal : null; };

/** Puts the character before the rock: what it had cracked and left has closed. Returns how long a blow takes it. */
export async function beforeRock(tx: Tx, ch: CharacterRow, questId: string): Promise<{ quest: string; everyMs: number }> {
  const g = (await storiesOf(tx, ch.id)).find(({ quest }) => quest.id === questId), rock = g && rockOf(g);
  if (!rock) throw new GameError('not_found');
  if (await standingIn(tx, ch) !== rock.town) throw new GameError('quest_away');
  const have = whenLeft(rock, g.row.have);
  if (have !== g.row.have) await tx.update(characterQuests).set({ have }).where(rowOf(ch.id, questId));
  return { quest: questId, everyMs: blowMs(ch.attributes) };
}

/** So many blows at the rock, the first of them begun at `from`. `over`: it has come apart, or there is none any more. */
export async function strikeRock(tx: Tx, ch: CharacterRow, { quest: questId, everyMs }: { quest: string; everyMs: number }, blows: number, from: Date) {
  const g = (await storiesOf(tx, ch.id)).find(({ quest }) => quest.id === questId), rock = g && rockOf(g);
  if (!rock) return { struck: 0, over: true };
  const struck = Math.min(blows, rockBlows(rock) - g.row.have), have = g.row.have + struck, at = (n: number) => new Date(from.getTime() + n * everyMs);
  const layer = layerBlows(rock);
  for (let n = Math.floor(g.row.have / layer) + 1; n <= Math.floor(have / layer); n++) {
    await addEvent(tx, ch.id, 'rock_layer', { questKo: g.quest.nameKo, layer: n, layers: rock.layers }, at(n * layer - g.row.have));
  }
  const over = have >= rockBlows(rock), next = over ? leadsTo(g.quest, g.row.step) : null, run = { ...runOf(g.row), have };
  await keep(tx, ch, g, next && 'step' in next ? openStep(run, next.step, at(struck).getTime()) : run);
  return { struck, over };
}

/** Waits that are over and deadlines that have passed, for whoever is not out hunting or has been away. */
export async function settleQuests(db: Db, accountId: string, now: Date) {
  const pass = async (tx: Db | Tx, ch: CharacterRow) => {
    const going = await storiesOf(tx, ch.id);
    const cells = cellsIn(await mapsFor(tx, accountId, going.map((g) => g.quest)));
    return going.map((g) => ({ g, run: passTime(g.quest, runOf(g.row), cells, now.getTime()) })).filter(({ g, run }) => run.opened.length > g.row.opened.length);
  };
  const ch = await findLivingCharacter(db, accountId);
  if (!ch || !(await pass(db, ch)).length) return;
  await db.transaction(async (tx) => {
    const locked = await lockLivingCharacter(tx, accountId);
    for (const { g, run } of await pass(tx, locked)) await keep(tx, locked, g, run);
  });
}

/* ------------------------------------------------------------ coming upon one */

/**
 * The stories one has come to hear of here and now: by what is mapped, carried, known or done. Those that are told in a town
 * come one at a time, so that a first visit is not a list.
 */
export async function hearOf(tx: Tx, ch: CharacterRow, town: string | null, at: Date) {
  const near = STORIES.filter((q) => q.floor === ch.floor && (!q.lead.town || q.lead.town === town) && ch.level >= (q.lead.level ?? 1));
  if (!near.length) return;
  const heard = await knowledgeMap(tx, ch.accountId, ['quest:']);
  const open = near.filter((q) => !heard.has(F.lead(q.id)));
  const wanted = open.flatMap(({ lead }) => [...(lead.map ? [`map:${lead.map.areaId}:`] : []), ...(lead.knows ? [lead.knows] : [])]);
  const [facts, bag, done] = await Promise.all([
    wanted.length ? knowledgeMap(tx, ch.accountId, wanted) : new Map<string, KnownFact>(),
    open.some((q) => q.lead.itemId) ? inventoryOf(tx, ch.id) : [],
    open.some((q) => q.lead.after) ? tx.select({ id: characterQuests.questId }).from(characterQuests)
      .where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.status, 'done'))) : [],
  ]);
  let told = 0;
  for (const { id, nameKo, lead } of open) {
    if (lead.map && mappedCells(lead.map.areaId, facts) < lead.map.cells) continue;
    if (lead.itemId && !bag.some((i) => i.itemId === lead.itemId)) continue;
    if (lead.knows && !facts.has(lead.knows)) continue;
    if (lead.after?.some((q) => !done.some((d) => d.id === q))) continue;
    if (lead.town && told++ >= BALANCE.quest.leadsPerArrival) continue;
    await addFragments(tx, ch.accountId, [F.lead(id)], 'quest', at);
    await addEvent(tx, ch.id, 'quest_lead', { questId: id, questKo: nameKo }, at);
  }
}

/* ------------------------------------------------------------ what the player does */

/** Whether the account, or anybody in the character's party, has heard of a story. */
async function heardOf(tx: Tx, ch: CharacterRow, q: Story) {
  return (await sharedFacts(tx, ch, [F.lead(q.id)])).facts.has(F.lead(q.id));
}

export async function acceptQuest(db: Db, accountId: string, questId: string, now: Date) {
  const q = getQuest(questId);
  if (!q) throw new GameError('not_found');
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    // what one has not heard of does not exist, whatever its id
    if (isStory(q) && !(await heardOf(tx, ch, q))) throw new GameError('not_found');
    await requireFloor(tx, ch, q.floor, 'not_found');
    if (q.giver && await standingIn(tx, ch) !== q.giver.town) throw new GameError('quest_away');
    const by = await companionFor(tx, ch, q);
    const { opened } = beginQuest(q, now.getTime(), by);
    const inserted = await tx.insert(characterQuests).values({
      characterId: ch.id, questId: q.id, step: q.steps[0]!.id, startedAt: now, updatedAt: now, stepAt: now, opened, read: opened.length,
    }).onConflictDoNothing().returning();
    if (inserted.length === 0) throw new GameError('quest_done');
    await addEvent(tx, ch.id, 'quest_accepted', { questId: q.id, ...(isStory(q) && { questKo: q.nameKo }) }, now);
    if (!isStory(q)) return;
    // on a companion's word one goes there, and then knows it oneself
    await addFragments(tx, accountId, [F.lead(q.id)], 'quest', now);
    await learnStep(tx, ch, by ? besideOf(q, by) : q, q.steps[0]!.id, now);
  });
  await settleQuests(db, accountId, now);
}
/** The companion in the character's party with whom this story is lived differently (A61). */
async function companionFor(tx: Tx, ch: CharacterRow, q: QuestDef): Promise<string | undefined> {
  if (!q.beside) return undefined;
  const own = tx.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, ch.id));
  const there = await tx.select({ npcId: partyMembers.npcId }).from(partyMembers).where(inArray(partyMembers.partyId, own));
  return q.beside.who.find((id) => there.some((m) => m.npcId === id));
}

/**
 * Does what the open step asks of the player, or takes a way at a fork: gives what is owed, and goes on. `homeward`: the way
 * taken leads to this town, and a hunt that is under way turns round for it.
 */
export async function advanceQuest(db: Db, accountId: string, questId: string, branchId: string | undefined, now: Date): Promise<Omit<QuestAdvanceResult, 'quests'> & { homeward: string | null }> {
  const def = getQuest(questId);
  if (!def) throw new GameError('not_found');
  const result = await db.transaction(async (tx) => {
    let ch = await lockLivingCharacter(tx, accountId);
    const [row] = await tx.select().from(characterQuests).where(rowOf(ch.id, def.id)).for('no key update');
    const q = lived(def, row);
    if (!row && isStory(q)) throw new GameError('not_found');
    await requireFloor(tx, ch, q.floor, 'not_found');
    if (!row) throw new GameError('not_found');
    if (row.status === 'done') throw new GameError('quest_done');
    const step = questStep(q, row.step)!;
    const fork = step.branches?.find((b) => b.id === branchId);
    // what one says at a meeting is not a way one takes: it can be left out (A72)
    const answer = step.answers?.find((a) => a.id === branchId);
    if ((step.branches && !fork) || (step.answers && branchId !== undefined && !answer)) throw new GameError('quest_branch');
    const { requirement: req, requirementKo } = fork ?? step;
    // what hunts and time fill is never reported by hand
    if (isGoal(req)) throw new GameError('quest_unmet');
    if (req && !(await check(tx, ch, row, req, requirementKo ?? '')).met) throw new GameError(await isAway(tx, ch, step) ? 'quest_away' : 'quest_unmet');
    if (req?.kind === 'deliver') await consumeStack(tx, ch.id, req.itemId, req.quantity);

    const to = leadsTo(q, step.id, fork?.id ?? answer?.id);
    const ending = to && 'ending' in to ? q.endings?.find((e) => e.id === to.ending) : undefined;
    const weapon = await weaponOf(tx, ch);
    const rewards: QuestReward[] = [(fork ?? step).reward, ending?.reward].filter((r) => r !== undefined);
    const rewardKo = [(fork ?? step).rewardKo ?? rewardText((fork ?? step).reward, weapon), rewardText(ending?.reward, weapon)].filter(Boolean).join(' · ') || null;
    for (const r of rewards) ch = await grant(tx, ch, r, now, q.floor);

    // whoever finished the last step of a quest begun before its scenes were kept has none to add to
    const done = row.opened.map((o, i) => (fork && i === row.opened.length - 1 ? { ...o, choice: fork.id } : o));
    const next = to && 'step' in to ? openStep({ ...runOf(row), opened: done }, to.step, now.getTime()) : null;
    const opened = next?.opened ?? done;
    await tx.update(characterQuests).set({
      step: next?.step ?? step.id, stepAt: next ? now : row.stepAt, have: 0, seeking: false, opened, read: opened.length,
      branch: fork?.id ?? row.branch, status: next ? 'active' : 'done', ending: ending?.id ?? null, updatedAt: now,
    }).where(rowOf(ch.id, q.id));
    if (isStory(q)) {
      if (next) await learnStep(tx, ch, q, next.step, now);
      if (ending) await addFragments(tx, accountId, [F.ending(q.id, ending.id)], 'quest', now);
    }
    // the floor's main quest keeps no scenes, but it too can say where one is wanted next
    const tells = !isStory(q) && next ? questStep(q, next.step)!.tells : undefined;
    if (tells) await tell(tx, ch, tells, now);
    if (!next || !isStory(q)) {
      await addEvent(tx, ch.id, next ? 'quest_step' : 'quest_done',
        { questId: q.id, step: step.id, branch: fork?.id ?? row.branch, ...(ending && { questKo: q.nameKo, endingKo: ending.nameKo }) }, now);
    }
    await audit(tx, accountId, 'quest.advance', { questId: q.id, step: step.id, branch: fork?.id ?? null, ...(ending && { ending: ending.id }) });
    // one story can be the way into another
    if (ending) await hearOf(tx, ch, await standingIn(tx, ch), now);
    // whoever walked along with a new character parts from it here for now
    if (ending && ch.opening === 'together' && q.id === OPENING_STORY) await tx.update(characters).set({ opening: 'farewell' }).where(eq(characters.id, ch.id));
    return { rewardKo, completed: !next, homeward: fork?.homeward ?? null };
  });
  await settleQuests(db, accountId, now);
  return result;
}

const townAsked = (step: QuestStepDef | undefined) => (step?.requirement?.kind === 'meet' || step?.requirement?.kind === 'deliver' || step?.requirement?.kind === 'strike' ? step.requirement.town ?? null : null);
async function isAway(db: Db | Tx, ch: CharacterRow, step: QuestStepDef) {
  const town = townAsked(step);
  return town !== null && await standingIn(db, ch) !== town;
}

/** Sets out after the named monster of the open step, or gives it up for now (A47). */
export async function pursueQuest(db: Db, accountId: string, questId: string, seeking: boolean) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const g = (await storiesOf(tx, ch.id)).find(({ quest }) => quest.id === questId);
    if (!g) throw new GameError('not_found');
    if (goalOf(g.quest, g.row)?.kind !== 'quarry') throw new GameError('quest_unmet');
    await tx.update(characterQuests).set({ seeking }).where(rowOf(ch.id, questId));
  });
}

/** The scenes of one story have been read, or the list of what one has heard has been looked at. */
export async function readQuest(db: Db, accountId: string, questId: string) {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const [row] = await db.select({ opened: characterQuests.opened }).from(characterQuests).where(rowOf(ch.id, questId));
  if (!row) throw new GameError('not_found');
  await db.update(characterQuests).set({ read: row.opened.length }).where(rowOf(ch.id, questId));
}
export async function seeQuests(db: Db, accountId: string, now: Date) {
  await db.update(accounts).set({ questsSeenAt: now }).where(eq(accounts.id, accountId));
}

/* ------------------------------------------------------------ telling others */

/** Puts up what the account knows of a story on the notice boards, under the character's name. There is no taking it back. */
export async function publishQuest(db: Db, accountId: string, questId: string, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const known = await knowledgeMap(tx, accountId, [`quest:${questId}:`]);
    const q = getQuest(questId);
    if (!q || !known.has(F.lead(questId))) throw new GameError('not_found');
    const added = await tx.insert(questNotices).values([...known.keys()].map((fragmentId) => ({ fragmentId, questId, author: ch.name, createdAt: now })))
      .onConflictDoNothing().returning({ id: questNotices.fragmentId });
    if (!added.length) throw new GameError('nothing_new');
    await addEvent(tx, ch.id, 'quest_published', { questId, questKo: q.nameKo }, now);
    await audit(tx, accountId, 'quest.publish', { questId, fragments: added.length });
  });
}

/** Copies what is on the board about a story into one's own record, where it stays. */
export async function copyNotice(db: Db, accountId: string, questId: string, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const posted = await tx.select({ id: questNotices.fragmentId }).from(questNotices).where(eq(questNotices.questId, questId));
    const q = getQuest(questId);
    if (!q || !posted.length || q.floor !== ch.floor) throw new GameError('not_found');
    const { added } = await mergeObservations(tx, accountId, Object.fromEntries(posted.map((p) => [p.id, 1])), 'board', now);
    if (!added) throw new GameError('nothing_new');
    await addEvent(tx, ch.id, 'quest_copied', { questId, questKo: q.nameKo, n: added }, now);
  });
}

/* ------------------------------------------------------------ views */

interface Sight {
  ch: CharacterRow;
  here: string | null;
  facts: Map<string, KnownFact>;
  /** who told what the account does not know itself */
  told: Map<string, string>;
  cells: CellsOf;
  posted: Set<string>;
  weapon: WeaponType;
  seenAt: Date | null;
  now: Date;
  /** nobody has broken through this floor yet */
  bossStands: boolean;
  striking: Striking;
}

const giverView = (q: QuestDef) => (q.giver ? { nameKo: q.giver.nameKo, townKo: getTown(q.giver.town)!.nameKo } : null);

/** How the rock stands: as it is being struck, or as it was left. */
export function strikeView(q: QuestDef, row: Pick<QuestRow, 'have'>, goal: StrikeGoal, everyMs: number, on: boolean): StrikeView {
  const need = layerBlows(goal), have = on ? row.have : whenLeft(goal, row.have), layer = Math.min(goal.layers, Math.floor(have / need) + 1);
  return { questId: q.id, layer, layers: goal.layers, have: have - (layer - 1) * need, need, everyMs, on };
}
/** The rock one is striking at this moment, and what is said beside it by now. */
export async function rockNow(db: Db | Tx, ch: CharacterRow) {
  const { quest, everyMs } = await strikingOf(db, ch), g = (await storiesOf(db, ch.id)).find((x) => x.quest.id === quest), goal = g && rockOf(g);
  if (!g || !goal) return undefined;
  const said = questStep(g.quest, g.row.step)?.asidesKo ?? [], at = Math.floor((g.row.have / rockBlows(goal)) * said.length);
  return { ...strikeView(g.quest, g.row, goal, everyMs, true), asideKo: said[Math.min(at, said.length - 1)] ?? null };
}
/** What this character strikes now, if it does. */
async function strikingOf(db: Db | Tx, ch: CharacterRow) {
  const [act] = await db.select({ params: activities.params }).from(activities).where(eq(activities.characterId, ch.id));
  return { quest: act?.params.strike?.quest ?? null, everyMs: act?.params.strike?.everyMs ?? blowMs(ch.attributes) };
}
type Striking = Awaited<ReturnType<typeof strikingOf>>;

function goalView(q: QuestDef, row: QuestRow, cells: CellsOf, now: Date, striking: Striking): QuestRequirementView | null {
  const step = questStep(q, row.step), goal = goalOf(q, row);
  if (!step || !goal) return null;
  if (goal.kind === 'strike') {
    const strike = strikeView(q, row, goal, striking.everyMs, striking.quest === q.id);
    return { labelKo: step.requirementKo ?? '', met: false, progressKo: Q.goal.blows(strike.layer, strike.layers, strike.have, strike.need), fills: 'strike', strike,
      share: ((strike.layer - 1) * strike.need + strike.have) / rockBlows(goal) };
  }
  const { have, need } = goalProgress(goal, runOf(row), cells, now.getTime()), G = Q.goal;
  const progressKo = goal.kind === 'search' ? G.minutes(have, need) : goal.kind === 'map' ? G.cells(have, need) : goal.kind === 'slay' ? Q.progress(have, need)
    : goal.kind === 'quarry' ? (row.seeking ? G.seeking : G.notSeeking) : G.left(Math.max(1, Math.ceil(goal.minutes - (now.getTime() - row.stepAt.getTime()) / 60_000)));
  const fills = goal.kind === 'wait' ? 'time' : goal.kind !== 'search' ? 'hunt' : goal.spare ? 'spare' : 'look';
  return { labelKo: step.requirementKo ?? '', met: false, progressKo, fills, ...(goal.kind !== 'quarry' && { share: have / need }) };
}
/** Nobody comes upon a named monster by hunting on: that one goes after it is for the player to say. */
const undecided = (step: QuestStepDef | undefined, row: QuestRow) => step?.requirement?.kind === 'quarry' && !row.seeking;

/** what a step one has only heard of takes, without how far one is */
function needOf(goal: QuestStepDef['requirement']): string | null {
  const N = Q.goal.need;
  return goal?.kind === 'search' ? N.search(goal.minutes) : goal?.kind === 'map' ? N.map(goal.cells)
    : goal?.kind === 'slay' ? N.slay(goal.count) : goal?.kind === 'strike' ? N.strike(goal.layers) : goal?.kind === 'wait' ? N.wait(goal.minutes) : null;
}

async function storyView(db: Db, def: Story, row: QuestRow | undefined, s: Sight): Promise<QuestView> {
  const { ch, facts, now } = s, q = lived(def, row);
  const active = row?.status === 'active' ? row : undefined;
  const knows = (id: string) => facts.has(id);
  const step = active && questStep(q, active.step);
  const endingText = (id: string) => { const e = q.endings!.find((x) => x.id === id)!; return { nameKo: e.nameKo, rewardKo: rewardText(e.reward, s.weapon) ?? '' }; };
  let ready = false;

  const steps: QuestStepView[] = [];
  for (const [i, { step: id, choice }] of (row?.opened ?? []).entries()) {
    const def = questStep(q, id);
    if (!def) continue;
    const current = def === step && i === row!.opened.length - 1;
    const req = def.requirement;
    const requirement = !current || !req ? null : isGoal(req) ? goalView(q, active!, s.cells, now, s.striking) : await check(db, ch, active, req, def.requirementKo ?? '');
    const branches = current && def.branches ? await Promise.all(def.branches.map(async (b) => {
      const [only, another] = pathsFrom(q, id, b.id).endings;
      const end = only && !another && knows(F.ending(q.id, only)) ? endingText(only) : null;
      return {
        id: b.id, nameKo: b.nameKo, textKo: b.textKo, rewardKo: rewardText(b.reward, s.weapon),
        requirement: b.requirement ? await check(db, ch, active, b.requirement, b.requirementKo ?? '') : null, ...(end && { endsKo: Q.endsAt(end.nameKo, end.rewardKo) }),
      };
    })) : null;
    if (current) ready = branches ? branches.some((b) => b.requirement?.met !== false) : isGoal(req) ? undecided(def, active!) || (!!requirement?.strike && !requirement.strike.on) : requirement?.met === true;
    steps.push({
      id, nameKo: def.nameKo, textKo: def.textKo, state: current ? 'current' : 'done', chosenKo: def.branches?.find((b) => b.id === choice)?.nameKo ?? null,
      requirement, branches, rewardKo: current ? rewardText(def.reward, s.weapon) : null,
      ...(i >= row!.read && { isNew: true }), ...(current && def.actionKo && { actionKo: def.actionKo }),
    });
  }
  // What one has been told of the way ahead: what a step takes, never what is seen there.
  if (row?.status !== 'done') {
    const ahead = step ? pathsFrom(q, step.id).steps : new Set(q.steps.map((x) => x.id));
    for (const def of q.steps) {
      if (!ahead.has(def.id) || !knows(F.step(q.id, def.id))) continue;
      steps.push({ id: def.id, nameKo: def.nameKo, textKo: '', state: 'upcoming', chosenKo: null, rewardKo: null, branches: null,
        requirement: { labelKo: def.requirementKo ?? Q.fork, met: false, progressKo: needOf(def.requirement) } });
    }
  }

  const ending = row?.ending ? q.endings?.find((e) => e.id === row.ending) : undefined;
  const goal = step?.requirement?.kind === 'quarry' ? step.requirement : null;
  const wantedAt = row ? (step ? townAsked(step) : null) : q.giver?.town ?? null;
  const awayKo = row?.status === 'done' ? null : q.floor !== ch.floor ? Q.otherFloor(q.floor)
    : wantedAt && wantedAt !== s.here ? (row ? Q.away.town : Q.away.accept)(getTown(wantedAt)!.nameKo) : null;
  const deadline = active ? deadlineOf(q, runOf(active)) : null;
  const lead = facts.get(F.lead(q.id));
  const record = [...facts.keys()].filter((id) => id.startsWith(`quest:${q.id}:`) && !s.told.has(id));
  return {
    id: q.id, floor: q.floor, nameKo: q.nameKo, summaryKo: q.summaryKo, status: !row ? 'available' : row.status === 'done' ? 'done' : 'active', unlocksBossRaid: false, steps,
    story: {
      // that separate stories are one is seen when one of them has ended
      leadKo: q.lead.textKo, arcKo: row?.status === 'done' ? q.arcKo ?? null : null, level: q.level ?? null, party: q.party ?? null, giver: giverView(q), awayKo,
      toldBy: s.told.get(F.lead(q.id)) ?? null, isNew: !row && !!lead && lead.source !== 'party' && lead.acquiredAt > (s.seenAt ?? new Date(0)),
      unread: row ? Math.max(0, row.opened.length - row.read) : 0, ready,
      limitHours: q.limit?.hours ?? null, deadline: deadline === null ? null : new Date(deadline).toISOString(),
      quarry: goal ? { seeking: active!.seeking, areaKo: getHuntingArea(goal.areaId)!.nameKo, monsterKo: getMonster(goal.monsterId)!.nameKo } : null,
      ending: ending ? { ...endingText(ending.id), textKo: ending.textKo } : null,
      standsKo: ending && s.bossStands && townOfStory(q.id) ? getTown(townOfStory(q.id)!)!.nameKo : null,
      otherEndings: (q.endings ?? []).filter((e) => e !== ending && knows(F.ending(q.id, e.id))).map((e) => endingText(e.id)),
      record: record.length, posted: record.filter((id) => s.posted.has(id)).length,
    },
  };
}

function noticesView(rows: (typeof questNotices.$inferSelect)[], s: Sight): QuestNoticeView[] {
  return STORIES.filter((q) => q.floor === s.ch.floor).flatMap((q) => {
    const mine = rows.filter((r) => r.questId === q.id);
    if (!mine.length) return [];
    const count = (kind: 'step' | 'ending') => mine.filter((r) => r.fragmentId.startsWith(`quest:${q.id}:${kind}:`)).length;
    return [{ questId: q.id, nameKo: q.nameKo, giver: giverView(q), steps: count('step'), endings: count('ending'),
      authors: [...new Set(mine.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((r) => r.author))],
      fresh: mine.filter((r) => !s.facts.has(r.fragmentId) || s.told.has(r.fragmentId)).length }];
  });
}

/** One story this character has taken on, for where it is told apart from the others. */
export async function storyOf(db: Db, ch: CharacterRow, questId: string, now: Date): Promise<{ row: QuestRow; quest: QuestDef; view: QuestView } | null> {
  const def = STORIES.find((q) => q.id === questId), [row] = await db.select().from(characterQuests).where(rowOf(ch.id, questId));
  if (!def || !row) return null;
  const quest = lived(def, row);
  const [cleared, { facts, told }, here, weapon, maps] = await Promise.all([floorCleared(db, def.floor),
    sharedFacts(db, ch, [`quest:${questId}:`]), standingIn(db, ch), weaponOf(db, ch), mapsFor(db, ch.accountId, [quest])]);
  return { row, quest, view: await storyView(db, def, row, { ch, here, facts, told, now, weapon, posted: new Set(), seenAt: null, bossStands: !cleared, cells: cellsIn(maps), striking: await strikingOf(db, ch) }) };
}

export async function questsResponse(db: Db, accountId: string, now: Date): Promise<QuestsResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const rows = await db.select().from(characterQuests).where(eq(characterQuests.characterId, ch.id));
  const [cleared, { facts, told }, here, notices, [account], weapon] = await Promise.all([floorCleared(db, ch.floor),
    sharedFacts(db, ch, ['quest:']), standingIn(db, ch), db.select().from(questNotices), db.select().from(accounts).where(eq(accounts.id, accountId)), weaponOf(db, ch),
  ]);
  const active = (q: QuestDef) => rows.some((r) => r.questId === q.id && r.status === 'active');
  // a floor's quests are taken and done on it; what one has begun elsewhere stays in the log (A43)
  const listed = QUESTS.filter((q) => active(q) || (q.floor === ch.floor && (!isStory(q) || facts.has(F.lead(q.id)) || rows.some((r) => r.questId === q.id))));
  const sight: Sight = { ch, here, facts, told, now, weapon, posted: new Set(notices.map((n) => n.fragmentId)), seenAt: account?.questsSeenAt ?? null, bossStands: !cleared, striking: await strikingOf(db, ch),
    cells: cellsIn(await mapsFor(db, accountId, listed.filter(active))) };
  const quests = await Promise.all(listed.map((q) => {
    const row = rows.find((r) => r.questId === q.id);
    return isStory(q) ? storyView(db, q, row, sight) : mainQuestView(db, ch, q, row);
  }));
  return {
    quests, floorCleared: cleared, townKo: here ? getTown(here)!.nameKo : null,
    toldHere: STORIES.some((q) => q.floor === ch.floor), notices: noticesView(notices, sight),
    errands: await errandViews(db, ch, here, sight.seenAt), askedHere: ERRANDS.some((e) => e.floor === ch.floor),
  };
}

/** What a story asks for now, and how far that has come. */
function markOf({ quest, row }: Going, asked: QuestRequirementView | null): QuestMarkView {
  return { questId: quest.id, nameKo: quest.nameKo, stepKo: questStep(quest, row.step)?.requirementKo ?? Q.fork, progressKo: asked?.progressKo ?? null, share: asked?.share ?? null };
}

/** For the dashboard and the menu: what goes on, what waits, and what one has newly heard. */
export async function questGlance(db: Db, ch: CharacterRow, now: Date): Promise<QuestGlanceView> {
  const rows = await db.select({ id: characterQuests.questId }).from(characterQuests).where(eq(characterQuests.characterId, ch.id));
  const [going, heard, here, [account]] = await Promise.all([
    storiesOf(db, ch.id), knowledgeMap(db, ch.accountId, ['quest:', 'errand:']), standingIn(db, ch),
    db.select({ at: accounts.questsSeenAt }).from(accounts).where(eq(accounts.id, ch.accountId)),
  ]);
  const cells = cellsIn(await mapsFor(db, ch.accountId, going.map((g) => g.quest))), striking = await strikingOf(db, ch);
  const marks = await Promise.all(going.map(async (g) => {
    const step = questStep(g.quest, g.row.step), req = step?.requirement, town = townAsked(step);
    const goal = goalView(g.quest, g.row, cells, now, striking), asked = req && !isGoal(req) ? await check(db, ch, g.row, req, '') : null;
    return {
      ...markOf(g, goal ?? asked), unread: Math.max(0, g.row.opened.length - g.row.read),
      ready: g.quest.floor === ch.floor && (goal ? undecided(step, g.row) || (!!goal.strike && !goal.strike.on) : asked ? asked.met : !!step?.branches),
      waitsIn: town && town !== here ? getTown(town)!.nameKo : null,
    };
  }));
  const leads = STORIES.filter((q) => q.floor === ch.floor && heard.has(F.lead(q.id)) && !rows.some((r) => r.id === q.id));
  return {
    going: marks.sort((a, b) => Number(b.ready) - Number(a.ready) || b.unread - a.unread),
    leads: leads.length, newLeads: leads.filter((q) => heard.get(F.lead(q.id))!.acquiredAt > (account?.at ?? new Date(0))).length,
    ...await errandGlance(db, ch, here, heard, account?.at ?? null),
  };
}

/** Where on this floor the character's stories go on, who waits in which town, and what has stayed behind in them. */
export async function questMarks(db: Db, ch: CharacterRow, now: Date) {
  const areas = new Map<string, QuestMarkView[]>(), towns = new Map<string, string[]>(), traces = new Map<string, string[]>();
  const push = <T>(to: Map<string, T[]>, key: string, value: T) => void to.set(key, [...(to.get(key) ?? []), value]);
  const [going, { facts }, rows] = await Promise.all([storiesOf(db, ch.id), sharedFacts(db, ch, ['quest:']),
    db.select().from(characterQuests).where(and(eq(characterQuests.characterId, ch.id), inArray(characterQuests.questId, QUESTS.map((q) => q.id))))]);
  const cells = cellsIn(await mapsFor(db, ch.accountId, going.map((g) => g.quest))), striking = await strikingOf(db, ch);
  for (const g of going) {
    const goal = goalOf(g.quest, g.row), town = townAsked(questStep(g.quest, g.row.step));
    if (goal && 'areaId' in goal && goal.areaId) push(areas, goal.areaId, markOf(g, goalView(g.quest, g.row, cells, now, striking)));
    if (town) push(towns, town, g.quest.nameKo);
  }
  for (const q of QUESTS) {
    const row = rows.find((r) => r.questId === q.id);
    if (!row && q.lead && q.giver && facts.has(F.lead(q.id))) push(towns, q.giver.town, q.nameKo);
    const trace = row?.ending ? lived(q, row).endings?.find((e) => e.id === row.ending)?.trace : undefined;
    if (trace) push(traces, trace.town, trace.textKo);
  }
  return { areas, towns, traces, spared: (areaId: string) => sparedIn(going, areaId) };
}

import { and, eq, gte, inArray } from 'drizzle-orm';
import { QUESTS, getQuest, type QuestDef, type QuestRequirement, type QuestReward } from '@aincrad/game-data';
import { applyFloorXp, atLeast, maxHpFor } from '@aincrad/game-engine';
import { ko, type QuestRequirementView, type QuestStepView, type QuestView, type QuestsResponse } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterEvents, characterQuests, characters, inventoryItems, worldFloors } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { addEvent, audit } from './events.ts';
import { createPendingChoices, findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { consumeStack } from './inventory.ts';
import { addObservations, knowledgeMap, requireFloor } from './knowledge.ts';

type CharacterRow = typeof characters.$inferSelect;
type QuestRow = typeof characterQuests.$inferSelect;
const Q = ko.quest;

/** Whether a requirement is met now (and how far along it is). Nothing here names undiscovered content. */
async function check(db: Db | Tx, ch: CharacterRow, row: QuestRow | undefined, req: QuestRequirement, labelKo: string): Promise<QuestRequirementView> {
  switch (req.kind) {
    case 'level':
      return { labelKo, met: ch.level >= req.level, progressKo: null };
    case 'knowledge': {
      const k = await knowledgeMap(db, ch.accountId, [req.fragmentId]);
      return { labelKo, met: atLeast(k.get(req.fragmentId)?.confidence, req.min), progressKo: null };
    }
    case 'deliver': {
      const [inv] = await db.select({ q: inventoryItems.quantity }).from(inventoryItems)
        .where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.itemId, req.itemId)));
      const have = inv?.q ?? 0;
      return { labelKo, met: have >= req.quantity, progressKo: Q.progress(Math.min(have, req.quantity), req.quantity) };
    }
    case 'kills': {
      const have = row ? await killsSince(db, ch.id, req.areaId, row.startedAt) : 0;
      return { labelKo, met: have >= req.count, progressKo: Q.progress(Math.min(have, req.count), req.count) };
    }
  }
}

/** Kills in an area over the hunts begun at or after `since`: those that ended (their report) and the one running. */
async function killsSince(db: Db | Tx, characterId: string, areaId: string, since: Date) {
  const sum = (kills: unknown) => Object.values((kills ?? {}) as Record<string, number>).reduce((a, n) => a + n, 0);
  const ended = await db.select({ payload: characterEvents.payload }).from(characterEvents).where(and(
    eq(characterEvents.characterId, characterId), inArray(characterEvents.type, ['hunt_withdrawn', 'hunt_escaped']), gte(characterEvents.createdAt, since)));
  let n = 0;
  for (const { payload: p } of ended) {
    if (p.areaId === areaId && typeof p.startedAt === 'number' && p.startedAt >= since.getTime()) n += sum((p.report as { kills?: unknown } | undefined)?.kills);
  }
  const [act] = await db.select().from(activities).where(eq(activities.characterId, characterId));
  if (act?.type === 'hunting' && act.params.areaId === areaId && act.startedAt >= since) n += sum(act.state.kills);
  return n;
}

export async function floorCleared(db: Db | Tx, floor: number) {
  const [f] = await db.select({ at: worldFloors.bossDefeatedAt }).from(worldFloors).where(eq(worldFloors.floor, floor));
  return Boolean(f?.at);
}

/** A floor boss falls once, for good: raids are formed, joined and booked only while it stands (and it cannot fall meanwhile). */
export async function requireStandingBoss(tx: Tx, floor: number) {
  const [f] = await tx.select({ at: worldFloors.bossDefeatedAt }).from(worldFloors).where(eq(worldFloors.floor, floor)).for('share');
  if (f?.at) throw new GameError('boss_defeated');
}

export async function questView(db: Db, ch: CharacterRow, q: QuestDef, row: QuestRow | undefined): Promise<QuestView> {
  const status: QuestView['status'] = !row ? 'available' : row.status === 'done' ? 'done' : 'active';
  const cur = row && row.status === 'active' ? q.steps.findIndex((s) => s.id === row.step) : row ? q.steps.length : -1;
  const steps: QuestStepView[] = [];
  for (const [i, s] of q.steps.entries()) {
    const state = i < cur ? 'done' : i === cur ? 'current' : 'upcoming';
    // upcoming steps show their name only; the path ahead is not spelled out
    if (state === 'upcoming') {
      steps.push({ id: s.id, nameKo: s.nameKo, textKo: '', state, chosenKo: null, requirement: null, rewardKo: null, branches: null });
      continue;
    }
    const chosen = s.branches && row?.branch ? s.branches.find((b) => b.id === row.branch) : undefined;
    steps.push({
      id: s.id, nameKo: s.nameKo, textKo: s.textKo, state,
      chosenKo: state === 'done' && chosen ? chosen.nameKo : null,
      requirement: state === 'current' && s.requirement ? await check(db, ch, row, s.requirement, s.requirementKo ?? '') : null,
      rewardKo: s.rewardKo ?? null,
      branches: state === 'current' && s.branches
        ? await Promise.all(s.branches.map(async (b) => ({
          id: b.id, nameKo: b.nameKo, textKo: b.textKo, rewardKo: b.rewardKo, requirement: await check(db, ch, row, b.requirement, b.requirementKo),
        })))
        : null,
    });
  }
  return { id: q.id, floor: q.floor, nameKo: q.nameKo, summaryKo: q.summaryKo, status, unlocksBossRaid: Boolean(q.unlocksBossRaid), steps };
}

export async function questsResponse(db: Db, accountId: string): Promise<QuestsResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const rows = await db.select().from(characterQuests).where(eq(characterQuests.characterId, ch.id));
  // a floor's quests are taken and done on it; what one has begun elsewhere stays in the log (A43)
  const listed = QUESTS.filter((q) => q.floor === ch.floor || rows.some((r) => r.questId === q.id && r.status === 'active'));
  const quests = await Promise.all(listed.map((q) => questView(db, ch, q, rows.find((r) => r.questId === q.id))));
  return { quests, floorCleared: await floorCleared(db, ch.floor) };
}

export async function hasCompletedBossQuest(db: Db | Tx, characterId: string, floor: number) {
  const ids = QUESTS.filter((q) => q.floor === floor && q.unlocksBossRaid).map((q) => q.id);
  const rows = await db.select().from(characterQuests).where(and(eq(characterQuests.characterId, characterId), eq(characterQuests.status, 'done')));
  return rows.some((r) => ids.includes(r.questId));
}

export async function acceptQuest(db: Db, accountId: string, questId: string, now: Date) {
  const q = getQuest(questId);
  if (!q) throw new GameError('not_found');
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await requireFloor(tx, ch, q.floor, 'not_found');
    const inserted = await tx.insert(characterQuests).values({ characterId: ch.id, questId: q.id, step: q.steps[0]!.id, startedAt: now, updatedAt: now })
      .onConflictDoNothing().returning();
    if (inserted.length === 0) throw new GameError('quest_done');
    await addEvent(tx, ch.id, 'quest_accepted', { questId: q.id }, now);
  });
}

/** Completes the current step (or the chosen branch) if its requirement holds, grants the reward, moves on. */
export async function advanceQuest(db: Db, accountId: string, questId: string, branchId: string | undefined, now: Date) {
  const q = getQuest(questId);
  if (!q) throw new GameError('not_found');
  return db.transaction(async (tx) => {
    let ch = await lockLivingCharacter(tx, accountId);
    await requireFloor(tx, ch, q.floor, 'not_found');
    const [row] = await tx.select().from(characterQuests)
      .where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, q.id))).for('update');
    if (!row) throw new GameError('not_found');
    if (row.status === 'done') throw new GameError('quest_done');
    const idx = q.steps.findIndex((s) => s.id === row.step);
    const step = q.steps[idx]!;
    let req = step.requirement;
    let label = step.requirementKo ?? '';
    let reward: QuestReward | undefined = step.reward;
    let rewardKo = step.rewardKo ?? null;
    let branch: string | null = row.branch;
    if (step.branches) {
      const b = step.branches.find((x) => x.id === branchId);
      if (!b) throw new GameError('quest_branch');
      req = b.requirement;
      label = b.requirementKo;
      reward = b.reward;
      rewardKo = b.rewardKo;
      branch = b.id;
    }
    if (req && !(await check(tx, ch, row, req, label)).met) throw new GameError('quest_unmet');
    if (req?.kind === 'deliver') await consumeStack(tx, ch.id, req.itemId, req.quantity);
    if (reward) ch = await grant(tx, ch, reward, now, q.floor);
    const next = q.steps[idx + 1];
    await tx.update(characterQuests).set({ step: next?.id ?? step.id, branch, status: next ? 'active' : 'done', updatedAt: now })
      .where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, q.id)));
    await addEvent(tx, ch.id, next ? 'quest_step' : 'quest_done', { questId: q.id, step: step.id, branch }, now);
    await audit(tx, accountId, 'quest.advance', { questId: q.id, step: step.id, branch });
    return { rewardKo, completed: !next };
  });
}

async function grant(tx: Tx, ch: CharacterRow, r: QuestReward, now: Date, floor: number): Promise<CharacterRow> {
  if (r.knowledge) await addObservations(tx, ch.accountId, r.knowledge, 'quest', now);
  const xp = applyFloorXp(floor, ch.level, ch.xp, r.xp ?? 0);
  const maxHp = xp.level > ch.level ? maxHpFor(xp.level, ch.attributes) : ch.maxHp;
  const [updated] = await tx.update(characters).set({
    level: xp.level, xp: xp.xp, maxHp, hp: ch.hp, col: ch.col + (r.col ?? 0), version: ch.version + 1,
  }).where(eq(characters.id, ch.id)).returning();
  for (const lv of xp.levelsGained) await addEvent(tx, ch.id, 'level_up', { level: lv }, now);
  await createPendingChoices(tx, updated!, xp.levelsGained, now);
  return updated!;
}

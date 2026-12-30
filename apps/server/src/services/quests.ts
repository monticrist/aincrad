import { and, eq, gte, inArray } from 'drizzle-orm';
import { QUESTS, getItem, getSkill, questWeapon, usedSkillSlots, type QuestAsk, type QuestDef, type QuestReward } from '@aincrad/game-data';
import { applyFloorXp, atLeast, getTown, grownBy, isGoal, learningBy, maxHpFor, skillSlotsFor } from '@aincrad/game-engine';
import { ko, type QuestRequirementView, type QuestStepView, type QuestView, type WeaponType } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterEvents, characterQuests, characterSkills, characters, inventoryItems, worldFloors } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { recordCol } from './ledger.ts';
import { addEvent } from './events.ts';
import { createPendingChoices } from './characters.ts';
import { grantItem, inventoryOf, itemName } from './inventory.ts';
import { addObservations, knowledgeMap } from './knowledge.ts';
import { townOf } from './towns.ts';

type CharacterRow = typeof characters.$inferSelect;
export type QuestRow = typeof characterQuests.$inferSelect;
const Q = ko.quest;

/** The town a character is in, or null while it is out in the field. */
export async function standingIn(db: Db | Tx, ch: Pick<CharacterRow, 'id' | 'floor' | 'town'>): Promise<string | null> {
  const [act] = await db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, ch.id));
  return act?.type === 'hunting' ? null : townOf(ch).id;
}

/** Whether what is asked of the player is met now (and how far along it is). Nothing here names undiscovered content. */
export async function check(db: Db | Tx, ch: CharacterRow, row: QuestRow | undefined, req: QuestAsk, labelKo: string): Promise<QuestRequirementView> {
  switch (req.kind) {
    case 'meet':
      return { labelKo, met: await standingIn(db, ch) === req.town, progressKo: null };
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
      const there = !req.town || await standingIn(db, ch) === req.town;
      return { labelKo, met: have >= req.quantity && there, progressKo: Q.progress(Math.min(have, req.quantity), req.quantity) };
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

/** What one gets, in words. The weapon of a quest is of the kind one carries. */
export function rewardText(r: QuestReward | undefined, weapon: WeaponType): string | null {
  if (!r) return null;
  const R = Q.rewards, facts = Object.keys(r.knowledge ?? {}).length;
  const parts = [
    r.skill && R.skill(getSkill(r.skill)!.nameKo), r.xp && R.xp(r.xp), r.col && R.col(r.col), r.weaponLine && itemName(questWeapon(r.weaponLine, weapon)),
    ...Object.entries(r.items ?? {}).map(([id, n]) => R.item(itemName(id), n)), facts > 0 && R.facts(facts),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
/** the kind of weapon the character carries */
export async function weaponOf(db: Db | Tx, ch: Pick<CharacterRow, 'id' | 'startingWeapon'>): Promise<WeaponType> {
  const held = (await inventoryOf(db, ch.id)).find((i) => i.equippedSlot === 'weapon');
  return getItem(held?.itemId ?? '')?.weapon?.type ?? (ch.startingWeapon as WeaponType);
}

/** The floor's main quest: every step is listed from the start, the later ones by name. */
export async function mainQuestView(db: Db, ch: CharacterRow, q: QuestDef, row: QuestRow | undefined): Promise<QuestView> {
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
      id: s.id, nameKo: s.nameKo, textKo: s.textKo, state, ...(s.scene && { scene: s.scene }),
      chosenKo: state === 'done' && chosen ? chosen.nameKo : null,
      requirement: state === 'current' && s.requirement && !isGoal(s.requirement) ? await check(db, ch, row, s.requirement, s.requirementKo ?? '') : null,
      rewardKo: s.rewardKo ?? null,
      branches: state === 'current' && s.branches
        ? await Promise.all(s.branches.map(async (b) => ({
          id: b.id, nameKo: b.nameKo, textKo: b.textKo, rewardKo: b.rewardKo ?? null,
          requirement: b.requirement ? await check(db, ch, row, b.requirement, b.requirementKo ?? '') : null,
        })))
        : null,
    });
  }
  return { id: q.id, floor: q.floor, nameKo: q.nameKo, summaryKo: q.summaryKo, status, unlocksBossRaid: Boolean(q.unlocksBossRaid), steps };
}

export async function hasCompletedBossQuest(db: Db | Tx, characterId: string, floor: number) {
  const ids = QUESTS.filter((q) => q.floor === floor && q.unlocksBossRaid).map((q) => q.id);
  const rows = await db.select().from(characterQuests).where(and(eq(characterQuests.characterId, characterId), eq(characterQuests.status, 'done')));
  return rows.some((r) => ids.includes(r.questId));
}

/** A skill that is given, not bought: it goes into an empty slot if there is one, so that it is of use at once. */
async function teach(tx: Tx, ch: CharacterRow, skillId: string, now: Date) {
  const own = await tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id)), used = usedSkillSlots(own);
  const free = Array.from({ length: skillSlotsFor(ch.level) }, (_, i) => i).find((i) => !used.has(i)) ?? null;
  const added = await tx.insert(characterSkills).values({ characterId: ch.id, skillId, slot: free }).onConflictDoNothing().returning();
  if (added.length) await addEvent(tx, ch.id, 'skill_taught', { skillId, slotted: free !== null }, now);
}

export async function grant(tx: Tx, ch: CharacterRow, r: QuestReward, now: Date, floor: number, cause: 'quest' | 'errand' | 'bounty' = 'quest'): Promise<CharacterRow> {
  if (r.knowledge) await addObservations(tx, ch.accountId, r.knowledge, 'quest', now);
  for (const [itemId, n] of Object.entries(r.items ?? {})) await grantItem(tx, ch.id, itemId, n);
  if (r.skill) await teach(tx, ch, r.skill, now);
  if (r.weaponLine) await grantItem(tx, ch.id, questWeapon(r.weaponLine, await weaponOf(tx, ch)), 1);
  const xp = applyFloorXp(floor, ch.level, ch.xp, r.xp ?? 0);
  const attributes = grownBy(ch.attributes, xp.levelsGained, learningBy(ch.ways));
  const maxHp = xp.level > ch.level ? maxHpFor(xp.level, attributes) : ch.maxHp;
  const [updated] = await tx.update(characters).set({
    level: xp.level, xp: xp.xp, attributes, maxHp, hp: Math.min(ch.hp, maxHp), col: ch.col + (r.col ?? 0), version: ch.version + 1,
  }).where(eq(characters.id, ch.id)).returning();
  await recordCol(tx, ch.id, cause, r.col ?? 0, now, floor);
  for (const lv of xp.levelsGained) await addEvent(tx, ch.id, 'level_up', { level: lv }, now);
  await createPendingChoices(tx, updated!, xp.levelsGained, now);
  return updated!;
}

import { randomInt } from 'node:crypto';
import { and, asc, eq, lte } from 'drizzle-orm';
import { BALANCE, TRAINING_LOCATION_ID, getSkill } from '@aincrad/game-data';
import { maxHpFor, simulateTraining } from '@aincrad/game-engine';
import type { StartActivityRequest } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterSkills, characters } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { createPendingChoices, lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';

const BOUT_MS = BALANCE.activity.boutSeconds * 1000;

export interface SettleResult {
  bouts: number;
  levelsGained: number[];
  stopped?: string;
}

/**
 * Advances a character's activity from its checkpoint to `now` inside the caller's transaction.
 * The caller must hold the character row lock (FOR UPDATE), which serializes concurrent settlements;
 * checkpoint and rewards are written in the same transaction, so a pass can never be applied twice.
 */
export async function settleLocked(tx: Tx, ch: CharacterRow, now: Date): Promise<SettleResult> {
  if (ch.status !== 'alive') return { bouts: 0, levelsGained: [] };
  const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
  if (!act) return { bouts: 0, levelsGained: [] };
  const elapsed = now.getTime() - act.checkpointAt.getTime();
  const bouts = Math.min(Math.floor(elapsed / BOUT_MS), BALANCE.activity.maxBoutsPerPass);
  if (bouts <= 0) return { bouts: 0, levelsGained: [] };

  const [skill] = await tx.select().from(characterSkills)
    .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, act.params.skillId))).limit(1);
  if (!skill || skill.slot === null) {
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'skill_unavailable' }, now);
    return { bouts: 0, levelsGained: [], stopped: 'skill_unavailable' };
  }

  const r = simulateTraining(
    { level: ch.level, xp: ch.xp, attributes: ch.attributes, skill: { id: skill.skillId, proficiency: skill.proficiency, recent: skill.recentUse } },
    bouts, act.rngState,
  );
  const settledTo = new Date(act.checkpointAt.getTime() + bouts * BOUT_MS);
  const maxHp = maxHpFor(r.level, ch.attributes);

  // Safe zone: HP is restored to full.
  await tx.update(characters).set({ level: r.level, xp: r.xp, maxHp, hp: maxHp, version: ch.version + 1 })
    .where(eq(characters.id, ch.id));
  await tx.update(characterSkills).set({ proficiency: r.proficiency, recentUse: r.recent })
    .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skill.skillId)));
  await tx.update(activities).set({
    checkpointAt: settledTo,
    rngState: r.rngState,
    totals: {
      xp: act.totals.xp + r.xpGained,
      proficiency: act.totals.proficiency + r.proficiencyGained,
      bouts: act.totals.bouts + bouts,
    },
  }).where(eq(activities.characterId, ch.id));

  await createPendingChoices(tx, ch, r.levelsGained, settledTo);
  await addEvent(tx, ch.id, 'activity_settled', {
    activity: act.type, bouts, xp: r.xpGained, proficiency: Math.round(r.proficiencyGained * 10) / 10, skillId: skill.skillId,
  }, settledTo);
  for (const lv of r.levelsGained) await addEvent(tx, ch.id, 'level_up', { level: lv }, settledTo);
  for (const u of r.unlocks) await addEvent(tx, ch.id, 'sword_skill_unlocked', { ...u }, settledTo);
  return { bouts, levelsGained: r.levelsGained };
}

/** Settle the account's living character up to `now`, looping while more than one pass is due. */
export async function settleAccount(db: Db, accountId: string, now: Date): Promise<void> {
  for (let pass = 0; pass < 50; pass++) {
    const r = await db.transaction(async (tx) => {
      const [ch] = await tx.select().from(characters)
        .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1).for('update');
      if (!ch) return { bouts: 0, levelsGained: [] } as SettleResult;
      return settleLocked(tx, ch, now);
    });
    if (r.bouts < BALANCE.activity.maxBoutsPerPass) return;
  }
}

export async function settleCharacterById(db: Db, characterId: string, now: Date): Promise<SettleResult> {
  return db.transaction(async (tx) => {
    const [ch] = await tx.select().from(characters).where(eq(characters.id, characterId)).limit(1).for('update');
    if (!ch) return { bouts: 0, levelsGained: [] };
    return settleLocked(tx, ch, now);
  });
}

/** Background worker pass: settles activities whose checkpoint is old enough. Restart-safe (state lives in DB). */
export async function settleOverdue(db: Db, now: Date, limit = 200): Promise<number> {
  const threshold = new Date(now.getTime() - BALANCE.activity.workerMinSeconds * 1000);
  const due = await db.select({ characterId: activities.characterId }).from(activities)
    .where(lte(activities.checkpointAt, threshold)).orderBy(asc(activities.checkpointAt)).limit(limit);
  let settled = 0;
  for (const { characterId } of due) {
    const r = await settleCharacterById(db, characterId, now);
    if (r.bouts > 0) settled++;
  }
  return settled;
}

export async function startActivity(db: Db, accountId: string, req: StartActivityRequest, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await settleLocked(tx, ch, now);
    const def = getSkill(req.skillId);
    if (!def || def.kind !== 'weapon') throw new GameError('skill_not_slotted');
    const [skill] = await tx.select().from(characterSkills)
      .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, req.skillId))).limit(1);
    if (!skill || skill.slot === null) throw new GameError('skill_not_slotted');
    // Mutually exclusive: starting replaces whatever was running (already settled above).
    const [existing] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (existing) {
      await tx.delete(activities).where(eq(activities.characterId, ch.id));
      await addEvent(tx, ch.id, 'activity_stopped', { reason: 'replaced', totals: existing.totals }, now);
    }
    await tx.insert(activities).values({
      characterId: ch.id, type: req.type, params: { skillId: req.skillId, locationId: TRAINING_LOCATION_ID },
      startedAt: now, checkpointAt: now, rngState: randomInt(0, 2 ** 31 - 1), totals: { xp: 0, proficiency: 0, bouts: 0 },
    });
    await addEvent(tx, ch.id, 'activity_started', { activity: req.type, skillId: req.skillId, locationId: TRAINING_LOCATION_ID }, now);
  });
}

export async function stopActivity(db: Db, accountId: string, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await settleLocked(tx, ch, now);
    const [existing] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (!existing) return;
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'player', totals: existing.totals }, now);
  });
}

/** Development only: pretend `minutes` have passed for the current activity. */
export async function devAdvance(db: Db, accountId: string, minutes: number) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (!act) throw new GameError('not_found');
    const shift = minutes * 60_000;
    await tx.update(activities).set({
      startedAt: new Date(act.startedAt.getTime() - shift),
      checkpointAt: new Date(act.checkpointAt.getTime() - shift),
    }).where(eq(activities.characterId, ch.id));
  });
}

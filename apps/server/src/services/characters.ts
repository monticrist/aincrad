import { randomInt } from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { createCharacterSchema, type CharacterView, type CreateCharacterRequest, type GrowthPackage } from '@aincrad/shared';
import { BALANCE, STARTING_UTILITY_SKILLS, TRAINING_LOCATION_ID, getSkill } from '@aincrad/game-data';
import {
  Rng, applyGrowth, deriveSeed, generateGrowthOptions, maxHpFor, nextSwordSkill, skillSlotsFor, startingAttributes,
  unlockedSwordSkills, xpForNext,
} from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterEvents, characterSkills, characters, levelUpChoices } from '../db/schema.ts';
import { GameError, mapDbError } from '../errors.ts';
import { addEvent, audit } from './events.ts';

export type CharacterRow = typeof characters.$inferSelect;

const CREATION_SALT = 0xc4ea7e;
const GROWTH_SALT = 0x6e0b7;

export async function findLivingCharacter(db: Db | Tx, accountId: string): Promise<CharacterRow | null> {
  const [row] = await db.select().from(characters)
    .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1);
  return row ?? null;
}

/** Locks the account's living character row for the rest of the transaction. */
export async function lockLivingCharacter(tx: Tx, accountId: string): Promise<CharacterRow> {
  const [row] = await tx.select().from(characters)
    .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1).for('update');
  if (!row) throw new GameError('no_character');
  return row;
}

export async function createCharacter(db: Db, accountId: string, input: CreateCharacterRequest, ip?: string): Promise<string> {
  const parsed = createCharacterSchema.safeParse(input);
  if (!parsed.success) throw new GameError('invalid_name');
  const { name, startingWeapon } = parsed.data;
  try {
    return await db.transaction(async (tx) => {
      if (await findLivingCharacter(tx, accountId)) throw new GameError('living_character_exists');
      const seed = randomInt(0, 2 ** 31 - 1);
      const attributes = startingAttributes(startingWeapon, new Rng(deriveSeed(seed, CREATION_SALT)));
      const maxHp = maxHpFor(1, attributes);
      const [row] = await tx.insert(characters).values({
        accountId, name, startingWeapon, attributes, rngSeed: seed, hp: maxHp, maxHp, col: BALANCE.creation.startingCol,
      }).returning({ id: characters.id });
      const id = row!.id;
      await tx.insert(characterSkills).values([
        { characterId: id, skillId: startingWeapon, slot: 0 },
        ...STARTING_UTILITY_SKILLS.map((skillId) => ({ characterId: id, skillId, slot: null })),
      ]);
      await addEvent(tx, id, 'character_created', { name, startingWeapon });
      await audit(tx, accountId, 'character.create', { characterId: id, name }, ip);
      return id;
    });
  } catch (err) {
    throw mapDbError(err) ?? err;
  }
}

/** Growth options are a pure function of (character seed, level): persisted once, never regenerated. */
export function growthOptionsFor(rngSeed: number, level: number): GrowthPackage[] {
  return generateGrowthOptions(new Rng(deriveSeed(rngSeed, GROWTH_SALT, level)));
}

export async function createPendingChoices(tx: Tx, ch: Pick<CharacterRow, 'id' | 'rngSeed'>, levels: number[], at: Date) {
  if (levels.length === 0) return;
  await tx.insert(levelUpChoices)
    .values(levels.map((level) => ({ characterId: ch.id, level, options: growthOptionsFor(ch.rngSeed, level), createdAt: at })))
    .onConflictDoNothing();
}

export async function chooseGrowth(db: Db, accountId: string, choiceId: string, optionIndex: number, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [choice] = await tx.select().from(levelUpChoices)
      .where(and(eq(levelUpChoices.id, choiceId), eq(levelUpChoices.characterId, ch.id))).limit(1);
    if (!choice) throw new GameError('not_found');
    if (choice.status !== 'pending') throw new GameError('choice_resolved');
    const [oldest] = await tx.select({ id: levelUpChoices.id }).from(levelUpChoices)
      .where(and(eq(levelUpChoices.characterId, ch.id), eq(levelUpChoices.status, 'pending')))
      .orderBy(asc(levelUpChoices.level)).limit(1);
    if (oldest?.id !== choice.id) throw new GameError('choice_order');
    const pkg = choice.options[optionIndex];
    if (!pkg) throw new GameError('invalid_request');
    const attributes = applyGrowth(ch.attributes, pkg);
    const maxHp = maxHpFor(ch.level, attributes);
    const hp = Math.min(maxHp, ch.hp + Math.max(0, maxHp - ch.maxHp));
    await tx.update(characters).set({ attributes, maxHp, hp, version: ch.version + 1 }).where(eq(characters.id, ch.id));
    await tx.update(levelUpChoices).set({ status: 'resolved', chosenIndex: optionIndex, resolvedAt: now })
      .where(eq(levelUpChoices.id, choice.id));
    await addEvent(tx, ch.id, 'growth_chosen', { level: choice.level, archetype: pkg.archetype, deltas: pkg.deltas }, now);
    await audit(tx, accountId, 'character.growth', { characterId: ch.id, level: choice.level, optionIndex });
  });
}

export async function setSkillSlot(db: Db, accountId: string, skillId: string, slot: number | null) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const skills = await tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id));
    const target = skills.find((s) => s.skillId === skillId);
    if (!target) throw new GameError('skill_unknown');
    const total = skillSlotsFor(ch.level);
    if (slot === null) {
      await tx.update(characterSkills).set({ slot: null })
        .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skillId)));
      // An unslotted skill cannot keep being practised.
      const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id));
      if (act && act.params.skillId === skillId) {
        await tx.delete(activities).where(eq(activities.characterId, ch.id));
        await addEvent(tx, ch.id, 'activity_stopped', { reason: 'skill_unslotted', skillId });
      }
      return;
    }
    if (slot >= total) throw new GameError('slot_out_of_range');
    const occupant = skills.find((s) => s.slot === slot && s.skillId !== skillId);
    if (occupant) throw new GameError('no_free_slot');
    await tx.update(characterSkills).set({ slot })
      .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skillId)));
  });
}

export async function buildCharacterView(db: Db | Tx, ch: CharacterRow, now: Date): Promise<CharacterView> {
  const [skills, pending, act, events] = await Promise.all([
    db.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id)),
    db.select().from(levelUpChoices)
      .where(and(eq(levelUpChoices.characterId, ch.id), eq(levelUpChoices.status, 'pending')))
      .orderBy(asc(levelUpChoices.level)),
    db.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1),
    db.select().from(characterEvents).where(eq(characterEvents.characterId, ch.id))
      .orderBy(desc(characterEvents.id)).limit(20),
  ]);
  const a = act[0];
  return {
    id: ch.id,
    name: ch.name,
    status: ch.status,
    level: ch.level,
    xp: ch.xp,
    xpForNext: xpForNext(ch.level),
    hp: ch.hp,
    maxHp: ch.maxHp,
    col: ch.col,
    floor: ch.floor,
    startingWeapon: ch.startingWeapon as CharacterView['startingWeapon'],
    attributes: ch.attributes,
    skillSlots: skillSlotsFor(ch.level),
    skills: skills
      .sort((x, y) => (x.slot ?? 99) - (y.slot ?? 99) || x.skillId.localeCompare(y.skillId))
      .map((s) => {
        const next = nextSwordSkill(s.skillId, s.proficiency);
        return {
          skillId: s.skillId,
          proficiency: Math.floor(s.proficiency * 10) / 10,
          slot: s.slot,
          unlockedSwordSkills: unlockedSwordSkills(s.skillId, s.proficiency).map((x) => x.id),
          nextSwordSkill: next ? { id: next.id, at: next.unlockAt } : null,
        };
      }),
    pendingChoices: pending.map((p) => ({ id: p.id, level: p.level, options: p.options })),
    activity: a ? {
      type: a.type,
      skillId: a.params.skillId,
      startedAt: a.startedAt.toISOString(),
      checkpointAt: a.checkpointAt.toISOString(),
      risk: 'safeZone',
      location: a.params.locationId,
      totals: { ...a.totals, proficiency: Math.round(a.totals.proficiency * 10) / 10 },
      xpCapped: ch.level >= BALANCE.training.xpLevelCap,
    } : null,
    recentEvents: events.map((e) => ({ id: e.id, type: e.type, payload: e.payload, createdAt: e.createdAt.toISOString() })),
    createdAt: ch.createdAt.toISOString(),
    serverTime: now.toISOString(),
  };
}

export function assertKnownSkill(skillId: string) {
  if (!getSkill(skillId)) throw new GameError('skill_unknown');
}
export { TRAINING_LOCATION_ID };

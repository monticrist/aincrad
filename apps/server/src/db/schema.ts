import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { Attributes, GrowthPackage } from '@aincrad/shared';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  email: text('email'),
  role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const authIdentities = pgTable('auth_identities', {
  provider: text('provider', { enum: ['google', 'dev'] }).notNull(),
  subject: text('subject').notNull(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.provider, t.subject] }), index('auth_identities_account_idx').on(t.accountId)]);

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('sessions_account_idx').on(t.accountId)]);

export const characters = pgTable('characters', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  status: text('status', { enum: ['alive', 'dead'] }).notNull().default('alive'),
  level: integer('level').notNull().default(1),
  xp: integer('xp').notNull().default(0),
  hp: integer('hp').notNull(),
  maxHp: integer('max_hp').notNull(),
  col: integer('col').notNull().default(0),
  floor: integer('floor').notNull().default(1),
  attributes: jsonb('attributes').$type<Attributes>().notNull(),
  startingWeapon: text('starting_weapon').notNull(),
  rngSeed: integer('rng_seed').notNull(),
  diedAt: ts('died_at'),
  version: integer('version').notNull().default(0),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [
  // An account may own at most one living character. Relax this index to allow more in the future.
  uniqueIndex('characters_one_living_per_account').on(t.accountId).where(sql`status = 'alive'`),
  uniqueIndex('characters_living_name_ci').on(sql`lower(${t.name})`).where(sql`status = 'alive'`),
  index('characters_account_idx').on(t.accountId),
  check('characters_hp_range', sql`${t.hp} >= 0 AND ${t.hp} <= ${t.maxHp}`),
  check('characters_col_nonneg', sql`${t.col} >= 0`),
  check('characters_dead_has_time', sql`(${t.status} = 'dead') = (${t.diedAt} IS NOT NULL)`),
]);

export const characterSkills = pgTable('character_skills', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  skillId: text('skill_id').notNull(),
  proficiency: doublePrecision('proficiency').notNull().default(0),
  slot: integer('slot'),
  recentUse: jsonb('recent_use').$type<Record<string, number>>().notNull().default({}),
}, (t) => [
  primaryKey({ columns: [t.characterId, t.skillId] }),
  uniqueIndex('character_skills_slot_unique').on(t.characterId, t.slot).where(sql`slot IS NOT NULL`),
  check('character_skills_prof_range', sql`${t.proficiency} >= 0 AND ${t.proficiency} <= 1000`),
]);

export const levelUpChoices = pgTable('level_up_choices', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  level: integer('level').notNull(),
  options: jsonb('options').$type<GrowthPackage[]>().notNull(),
  status: text('status', { enum: ['pending', 'resolved'] }).notNull().default('pending'),
  chosenIndex: integer('chosen_index'),
  createdAt: ts('created_at').notNull().defaultNow(),
  resolvedAt: ts('resolved_at'),
}, (t) => [uniqueIndex('level_up_choices_char_level').on(t.characterId, t.level)]);

export interface ActivityParams {
  skillId: string;
  locationId: string;
}
export interface ActivityTotals {
  xp: number;
  proficiency: number;
  bouts: number;
}

export const activities = pgTable('activities', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  type: text('type', { enum: ['training'] }).notNull(),
  params: jsonb('params').$type<ActivityParams>().notNull(),
  startedAt: ts('started_at').notNull(),
  checkpointAt: ts('checkpoint_at').notNull(),
  rngState: bigint('rng_state', { mode: 'number' }).notNull(),
  totals: jsonb('totals').$type<ActivityTotals>().notNull(),
}, (t) => [index('activities_checkpoint_idx').on(t.checkpointAt)]);

export const characterEvents = pgTable('character_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('character_events_char_idx').on(t.characterId, t.id)]);

export const accountKnowledge = pgTable('account_knowledge', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  fragmentId: text('fragment_id').notNull(),
  confidence: text('confidence', { enum: ['observed', 'inferred', 'verified'] }).notNull(),
  source: text('source').notNull(),
  acquiredAt: ts('acquired_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.accountId, t.fragmentId] })]);

export const worldFloors = pgTable('world_floors', {
  floor: integer('floor').primaryKey(),
  state: text('state', { enum: ['locked', 'open_unexplored', 'frontier', 'boss_discovered', 'boss_defeated'] }).notNull(),
  openedAt: ts('opened_at'),
  bossDefeatedAt: ts('boss_defeated_at'),
});

export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  accountId: uuid('account_id'),
  action: text('action').notNull(),
  detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  ip: text('ip'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('audit_log_account_idx').on(t.accountId)]);

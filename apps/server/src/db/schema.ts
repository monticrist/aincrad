import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, bigint, bigserial, boolean, check, customType, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { Attributes, GrowthPackage, LearntWay, WayId, MemberTimelineView, NpcPlan, OperationPlan, PartyPurpose, RiskLevel, WeaponType } from '@aincrad/shared';
import type { AttackFamiliarity, AttackStats, CombatInit, Command, HuntingPolicy, HuntState, Tactics, TraceBout, NpcCareer, QuestRun, WorldState } from '@aincrad/game-engine';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
/** node-postgres hands bytes over as a Buffer, the embedded database as a Uint8Array */
const bytes = customType<{ data: Buffer; driverData: Uint8Array }>({ dataType: () => 'bytea', fromDriver: (v) => Buffer.from(v) });

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  email: text('email'),
  role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
  createdAt: ts('created_at').notNull().defaultNow(),
  /** fragments changed after this are shown as "새로 발견" (M3) */
  knowledgeSeenAt: ts('knowledge_seen_at'),
  /** quests heard of after this are shown as new (A46) */
  questsSeenAt: ts('quests_seen_at'),
  /** its own link to give to others, made when it is first looked at (A81) */
  inviteCode: text('invite_code').unique(),
  /** whose link brought it here */
  invitedBy: uuid('invited_by').references((): AnyPgColumn => accounts.id, { onDelete: 'set null' }),
});

/** The days an account was there, and for how many minutes the game was on its screen (A81, services/visits.ts). */
export const accountDays = pgTable('account_days', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  day: date('day', { mode: 'string' }).notNull(),
  minutes: integer('minutes').notNull(),
}, (t) => [primaryKey({ columns: [t.accountId, t.day] }), index('account_days_day_idx').on(t.day)]);

/** How often the game was opened by somebody who was not signed in, on a day: nobody is told apart. */
export const doorDays = pgTable('door_days', {
  day: date('day', { mode: 'string' }).notNull(),
  door: text('door', { enum: ['front', 'invited'] }).notNull(),
  n: integer('n').notNull(),
}, (t) => [primaryKey({ columns: [t.day, t.door] })]);

export const authIdentities = pgTable('auth_identities', {
  provider: text('provider', { enum: ['google', 'dev', 'password'] }).notNull(),
  subject: text('subject').notNull(),
  /** provider 'password' only: the salted hash of the password (auth/password.ts) */
  secretHash: text('secret_hash'),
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
  /** the town of that floor the character last came to (null: the gate town, see townOf) */
  town: text('town'),
  attributes: jsonb('attributes').$type<Attributes>().notNull(),
  familiarity: jsonb('attack_familiarity').$type<AttackFamiliarity>().notNull().default({ patterns: {}, weapons: {} }),
  startingWeapon: text('starting_weapon').notNull(),
  rngSeed: integer('rng_seed').notNull(),
  huntingPolicy: jsonb('hunting_policy').$type<HuntingPolicy>(),
  /**
   * How far the first story of a new character has come (A61): somebody stands before it and asks, it goes along with them, or it
   * is over and they part for now. Null: there is nothing of the kind, as for every character made before.
   */
  opening: text('opening', { enum: ['meet', 'together', 'farewell'] }),
  /** tries at enhancing that luck still goes with (A70) */
  luck: integer('luck').notNull().default(0),
  /** its ways of fighting, in the order they were chosen, for good (A67) */
  ways: jsonb('ways').$type<LearntWay[]>().notNull().default([]),
  /** when the player last looked in, to within a few minutes: a party can tell that somebody is away (A57) */
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  /** wants to be found by a party (A57) */
  seeking: jsonb('seeking').$type<{ role: 'tank' | 'striker' | 'support'; purpose: PartyPurpose }>(),
  diedAt: ts('died_at'),
  deathAcknowledgedAt: ts('death_acknowledged_at'),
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
  /**
   * 'growth': one of three packages of attributes. 'way': a way of fighting (A67); its options are the order in which the
   * ways come to this person, and once it is resolved what was offered. Empty: not drawn yet (choices of the migration).
   */
  kind: text('kind', { enum: ['growth', 'way'] }).notNull().default('growth'),
  options: jsonb('options').$type<GrowthPackage[] | WayId[]>().notNull(),
  status: text('status', { enum: ['pending', 'resolved'] }).notNull().default('pending'),
  chosenIndex: integer('chosen_index'),
  createdAt: ts('created_at').notNull().defaultNow(),
  resolvedAt: ts('resolved_at'),
}, (t) => [uniqueIndex('level_up_choices_char_level').on(t.characterId, t.level, t.kind)]);

export interface ActivityParams {
  work?: { recipe: string; count: number };
  /** a rock of a story, and how long one blow at it takes (A69) */
  strike?: { quest: string; everyMs: number };
  locationId: string;
  /** training: the practised skill */
  skillId?: string;
  opponentWeapon?: WeaponType;
  swordSkillId?: string;
  /** hunting */
  areaId?: string;
  policy?: HuntingPolicy;
  /** a walk to another town, across `areaId` (A44) */
  travelTo?: string;
}
/** Mutable simulation state carried between settlement passes (hunting). */
export interface ActivityState {
  /** R1.6b Phase D: shared combat foundations the hunt runs under (set at start; absent = the hunt's original rules) */
  combatRules?: string;
  formation?: HuntState['formation'];
  allyRecovery?: HuntState['allyRecovery'];
  allyDamageTaken?: number;
  regeneration?: number;
  allyRegeneration?: number;
  research?: import('@aincrad/shared').HuntReportView['research'];
  practice?: Partial<Attributes>;
  /** what its ways of fighting did since the start (A67) */
  ways?: import('@aincrad/game-engine').WayReport;
  phase?: HuntState['phase'];
  returnLeft?: number;
  walk?: HuntState['walk'];
  /** the towns on this ground's roads that are known, by the character or by anyone in its party, as of the last pass */
  towns?: string[];
  hotMs?: number;
  hotRate?: number;
  /** running report since start */
  kills?: Record<string, number>;
  /** the leaders of their kind among them (A63) */
  chiefs?: Record<string, number>;
  /** chests opened on this hunt (A68) */
  chests?: string[];
  /** places come upon on this hunt (A77) */
  sights?: string[];
  /** Phase 12: shocks, panic flights and rational withdrawals since the start */
  psyche?: import('@aincrad/game-engine').PsycheReport;
  /** Phase 13: protections taken/declined and companions' panic since the start */
  partyPsyche?: import('@aincrad/game-engine').PartyPsycheReport;
  /** Phase 13: companions' stress carried between settlements, by ally key */
  allyStress?: Record<string, number>;
  /** how dangerous the ground is by what is known of it, as of the last settlement: the same estimate the list of grounds shows */
  risk?: RiskLevel;
  /** what the towns have paid on top for this hunt so far (A55), and the hundredths of a Col left over */
  bounty?: number;
  bountyRest?: number;
  /**
   * What the hired companions have kept of the Col so far (A84), and the hundredths left over. Agreed on when they set out: a hunt
   * without the number is one they take nothing of, as every one begun before there were shares.
   */
  shares?: number;
  sharesRest?: number;
  /** Phase 13: hired NPCs that asked to rest and left this expedition, by ally key */
  restingAllies?: string[];
  /** a camp break in progress, and what the breaks of this hunt came to (A48) */
  camp?: HuntState['camp'];
  campReport?: import('@aincrad/game-engine').CampReport;
  drops?: Record<string, number>;
  potionsUsed?: number;
  damageTaken?: number;
  predictedEvades?: number;
  newFragments?: number;
  upgradedFragments?: number;
  /** per attack kind ('' = basic attacks): see AttackStats in the engine */
  attackStats?: AttackStats;
  breaks?: number;
  readMisses?: number;
  /** party hunting (A30) */
  switches?: number;
  linkedHits?: number;
  windowHits?: number;
  timetableAttempts?: number;
  tableUses?: Record<string, number>;
  tableReads?: Record<string, number>;
  timetableLate?: number;
  packs?: number;
  largestPack?: number;
  aids?: number;
  allyDmg?: number;
  aimed?: [number, number];
  /** companions' HP carried between settlements, by ally key */
  allyHp?: Record<string, number>;
  /** who hunted alongside at the last settlement (for the view) */
  companions?: {
    key: string; name: string; role: 'tank' | 'striker' | 'support'; kind: 'npc' | 'player'; hp: number; maxHp: number; timeline?: MemberTimelineView;
  }[];
  minHpFraction?: number;
  stopReason?: string | null;
  /** last few bouts for the battle playback; `at` = real start time (epoch ms) */
  trace?: (TraceBout & { at: number })[];
}
/** What an absence came to (A62), added up over the hunts settled in it. */
export interface AbsenceSums { bouts: number; kills: number; chiefs?: number; chests?: number; sights?: number; /** left a great beast of the field (A76) */ wounds?: number; xp: number; col: number; /** kept by the hired companions (A84) */ shares?: number; levels: number; learned: number; potions: number }
export interface HuntEnd { at: number; how: 'withdrawn' | 'escaped'; town: string; reason: string | null }

export interface ActivityTotals {
  xp: number;
  proficiency: number;
  bouts: number;
  col?: number;
}

export const activities = pgTable('activities', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  type: text('type', { enum: ['training', 'hunting'] }).notNull(),
  params: jsonb('params').$type<ActivityParams>().notNull(),
  state: jsonb('state').$type<ActivityState>().notNull().default({}),
  startedAt: ts('started_at').notNull(),
  checkpointAt: ts('checkpoint_at').notNull(),
  rngState: bigint('rng_state', { mode: 'number' }).notNull(),
  totals: jsonb('totals').$type<ActivityTotals>().notNull(),
}, (t) => [index('activities_checkpoint_idx').on(t.checkpointAt)]);

/**
 * The hunting done while a character's player was away (A62, services/absence.ts), and the one bout of it that came nearest to
 * a death. A table of its own: a recorded bout is large, and a character is read many times where nobody asks for it.
 */
export const absences = pgTable('absences', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  /** when the player was last seen, and when they were back; null while they are still away */
  fromAt: ts('from_at').notNull(),
  backAt: ts('back_at'),
  sums: jsonb('sums').$type<AbsenceSums>().notNull(),
  /** how the hunt ended, if it did */
  ending: jsonb('ending').$type<HuntEnd>(),
  peril: doublePrecision('peril').notNull().default(0),
  moment: jsonb('moment').$type<{ bout: TraceBout; at: number; areaId: string; weapon: WeaponType | null }>(),
});

export const characterEvents = pgTable('character_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('character_events_char_idx').on(t.characterId, t.id)]);

/** What Col came from and went to, added up by character, day, cause and floor (services/ledger.ts). */
export const colLedger = pgTable('col_ledger', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  day: date('day').notNull(),
  cause: text('cause').notNull(),
  /** 0: not a matter of a floor */
  floor: integer('floor').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  times: integer('times').notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.day, t.cause, t.floor] }), index('col_ledger_day_idx').on(t.day)]);

export const accountKnowledge = pgTable('account_knowledge', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  fragmentId: text('fragment_id').notNull(),
  confidence: text('confidence', { enum: ['observed', 'inferred', 'verified'] }).notNull(),
  source: text('source').notNull(),
  acquiredAt: ts('acquired_at').notNull().defaultNow(),
  /** observation count; confidence is derived from it (M3) */
  observations: integer('observations').notNull().default(1),
  changedAt: ts('changed_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.accountId, t.fragmentId] }), check('knowledge_obs_positive', sql`${t.observations} > 0`)]);

export const worldFloors = pgTable('world_floors', {
  floor: integer('floor').primaryKey(),
  state: text('state', { enum: ['locked', 'open_unexplored', 'frontier', 'boss_discovered', 'boss_defeated'] }).notNull(),
  openedAt: ts('opened_at'),
  bossDefeatedAt: ts('boss_defeated_at'),
});

/**
 * The world as it stood in one of its steps (A55, services/world.ts). Written once, when the step before it is over, and never
 * changed: whatever is settled later finds it as it was.
 */
export const worldSteps = pgTable('world_steps', {
  floor: integer('floor').notNull(),
  step: integer('step').notNull(),
  state: jsonb('state').$type<WorldState>().notNull(),
}, (t) => [primaryKey({ columns: [t.floor, t.step] })]);

/** What a character hunted on a ground in a step of the world. `late`: hunted before it, and only known of now. */
export const worldDeeds = pgTable('world_deeds', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  step: integer('step').notNull(),
  areaId: text('area_id').notNull(),
  kills: integer('kills').notNull(),
  late: integer('late').notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.step, t.areaId] }), index('world_deeds_step_idx').on(t.step, t.areaId)]);

/** Thanks waiting in a town for whoever had a hand in ending its trouble. */
export const worldThanks = pgTable('world_thanks', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  /** the trouble and the step it began with */
  incident: text('incident').notNull(),
  kills: integer('kills').notNull(),
  claimedAt: ts('claimed_at'),
}, (t) => [primaryKey({ columns: [t.characterId, t.incident] })]);

/**
 * One round of a work of a town (A85, services/works.ts): the first builds it, those after it keep it up. What was asked for is
 * settled when it begins. Once it is paid for, it stands from one step of the world up to another, and none of that changes again.
 */
export const townWorks = pgTable('town_works', {
  work: text('work').notNull(),
  round: integer('round').notNull(),
  /** how many it was reckoned for, and the Col that comes to */
  people: integer('people').notNull(),
  need: integer('need').notNull(),
  /** what players have given; what the town puts together by itself follows from the step it began in */
  given: integer('given').notNull().default(0),
  since: integer('since').notNull(),
  paidAt: ts('paid_at'),
  way: text('way'),
  fromStep: integer('from_step'),
  /** the first step in which it does not stand any more */
  untilStep: integer('until_step'),
}, (t) => [primaryKey({ columns: [t.work, t.round] })]);
/** What a character gave to it, and which way it is for: one voice, whatever was given. The name stays as it was that day. */
export const townWorkGifts = pgTable('town_work_gifts', {
  work: text('work').notNull(),
  round: integer('round').notNull(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  way: text('way'),
  name: text('name').notNull(),
  firstAt: ts('first_at').notNull(),
}, (t) => [primaryKey({ columns: [t.work, t.round, t.characterId] }), index('town_work_gifts_character_idx').on(t.characterId)]);

/** How it stands with a great beast of the field (A76). No row: nobody has wounded it yet. It falls for everybody; another of its kind that comes later has a row of its own (A82). */
export const fieldBeasts = pgTable('field_beasts', {
  beast: text('beast').notNull(),
  /** the first of its kind, the second, … */
  round: integer('round').notNull().default(1),
  wounds: integer('wounds').notNull().default(0),
  fallenAt: ts('fallen_at'),
  /** the ground it fell on, where something of it stays */
  areaId: text('area_id'),
}, (t) => [primaryKey({ columns: [t.beast, t.round] })]);
/** One meeting with it: a character has at most one in a step of the world. The name stays as it was that day. */
export const fieldBeastMeetings = pgTable('field_beast_meetings', {
  beast: text('beast').notNull(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  round: integer('round').notNull().default(1),
  step: integer('step').notNull(),
  /** the part of its life it was in, counted from 0 */
  stage: integer('stage').notNull(),
  /** it was driven off with one more wound */
  won: boolean('won').notNull(),
  areaId: text('area_id').notNull(),
  name: text('name').notNull(),
  at: ts('at').notNull(),
}, (t) => [primaryKey({ columns: [t.beast, t.characterId, t.step] }), index('field_beast_meetings_character_idx').on(t.characterId)]);
/** Whether a character goes after a beast, and whether it has been thanked for its part. Said of each of its kind anew: the risk is another one. */
export const fieldBeastHunters = pgTable('field_beast_hunters', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  beast: text('beast').notNull(),
  round: integer('round').notNull().default(1),
  seeking: boolean('seeking').notNull().default(false),
  thankedAt: ts('thanked_at'),
}, (t) => [primaryKey({ columns: [t.characterId, t.beast, t.round] })]);

/** One name on the monument, as it was that day */
export interface MonumentName {
  /** null: a hired adventurer */
  characterId: string | null;
  name: string;
  party: string;
  /** led the whole raid */
  raidLeader?: boolean;
}
export interface FloorClearRecord {
  raidName: string;
  /** raids sent at this boss, this one included */
  attempts: number;
  openedAt: string | null;
  durationMs: number;
  /** how many parties fought: of several only the leaders are named, a lone party is named whole */
  parties: number;
  names: MonumentName[];
  lastAttack: { characterId: string | null; name: string; kind: 'player' | 'npc' } | null;
}
/** The Monument of Swordsmen: one record per floor, written once by the raid that broke through it (A40). */
export const floorClears = pgTable('floor_clears', {
  floor: integer('floor').primaryKey(),
  battleId: uuid('battle_id').references(() => battles.id, { onDelete: 'set null' }),
  clearedAt: ts('cleared_at').notNull(),
  record: jsonb('record').$type<FloorClearRecord>().notNull(),
});

/** One canonical autonomous career per catalogue NPC. Locked before every advancement or hire. */
export const npcCareers = pgTable('npc_careers', {
  npcId: text('npc_id').primaryKey(),
  career: jsonb('career').$type<NpcCareer>().notNull(),
  nextAt: ts('next_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [index('npc_careers_next_idx').on(t.nextAt)]);

/**
 * The account's next character, revealed before creation and consumed by it (character origins). One row per account:
 * reading it never changes it, so refreshing, signing in again or retrying creation shows the same profile; only an
 * explicit redraw replaces it. The seed stays on the server and becomes the character's own seed. `draw` names the
 * profile without revealing the seed: a new one with every draw, so creation can tell which profile the player saw.
 */
export const characterOrigins = pgTable('character_origins', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  seed: integer('seed').notNull(),
  version: integer('version').notNull(),
  draw: uuid('draw').notNull().defaultRandom(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  accountId: uuid('account_id'),
  action: text('action').notNull(),
  detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  ip: text('ip'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('audit_log_account_idx').on(t.accountId)]);

export const inventoryItems = pgTable('inventory_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  quantity: integer('quantity').notNull(),
  durability: integer('durability').notNull().default(100),
  /** weapons: level of enhancement, and the tries spent on it (A51) */
  enhance: integer('enhance').notNull().default(0),
  enhanceUsed: integer('enhance_used').notNull().default(0),
  stackable: boolean('stackable').notNull(),
  equippedSlot: text('equipped_slot', { enum: ['weapon', 'armor'] }),
  acquiredAt: ts('acquired_at').notNull().defaultNow(),
}, (t) => [
  index('inventory_char_idx').on(t.characterId),
  uniqueIndex('inventory_stack_unique').on(t.characterId, t.itemId).where(sql`stackable`),
  uniqueIndex('inventory_equipped_unique').on(t.characterId, t.equippedSlot).where(sql`equipped_slot IS NOT NULL`),
  check('inventory_durability_range', sql`${t.durability} BETWEEN 0 AND 100`),
  check('inventory_enhance_range', sql`${t.enhance} >= 0 AND ${t.enhance} <= ${t.enhanceUsed}`),
  check('inventory_qty_positive', sql`${t.quantity} > 0`),
  check('inventory_nonstack_single', sql`${t.stackable} OR ${t.quantity} = 1`),
]);

/** The kitchen garden (A52): a row for every bed that is sown, gone with the harvest. */
export const gardenPlots = pgTable('garden_plots', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  bed: integer('bed').notNull(),
  crop: text('crop').notNull(),
  sownAt: ts('sown_at').notNull(),
  readyAt: ts('ready_at').notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.bed] }), check('garden_bed_range', sql`${t.bed} BETWEEN 0 AND 11`)]);

export interface DeathSummary {
  level: number;
  attributes: Attributes;
  skills: { skillId: string; proficiency: number }[];
  col: number;
  items: { itemId: string; quantity: number }[];
  livedMs: number;
}

export const characterDeaths = pgTable('character_deaths', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  areaId: text('area_id'),
  cause: jsonb('cause').$type<import('@aincrad/game-engine').DeathCause>().notNull(),
  lost: jsonb('lost').$type<DeathSummary>().notNull(),
  finalLog: jsonb('final_log').$type<string[]>().notNull(),
  diedAt: ts('died_at').notNull(),
}, (t) => [index('character_deaths_account_idx').on(t.accountId)]);

/** Item auctions (M3). The listed item is held here in escrow; the current high bid's Col is held off the bidder. */
export const auctions = pgTable('auctions', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerCharacterId: uuid('seller_character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  quantity: integer('quantity').notNull(),
  durability: integer('durability').notNull().default(100),
  enhance: integer('enhance').notNull().default(0),
  enhanceUsed: integer('enhance_used').notNull().default(0),
  startPrice: integer('start_price').notNull(),
  buyoutPrice: integer('buyout_price'),
  currentBid: integer('current_bid'),
  bidderCharacterId: uuid('bidder_character_id').references(() => characters.id, { onDelete: 'set null' }),
  bids: integer('bids').notNull().default(0),
  status: text('status', { enum: ['open', 'sold', 'expired', 'cancelled'] }).notNull().default('open'),
  endsAt: ts('ends_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  settledAt: ts('settled_at'),
}, (t) => [
  index('auctions_open_idx').on(t.status, t.endsAt),
  index('auctions_seller_idx').on(t.sellerCharacterId),
  check('auctions_durability_range', sql`${t.durability} BETWEEN 0 AND 100`),
  check('auctions_enhance_range', sql`${t.enhance} >= 0 AND ${t.enhance} <= ${t.enhanceUsed}`),
  check('auctions_qty_positive', sql`${t.quantity} > 0`),
  check('auctions_prices', sql`${t.startPrice} > 0 AND (${t.buyoutPrice} IS NULL OR ${t.buyoutPrice} >= ${t.startPrice})`),
]);

/**
 * Information listings (M3): a snapshot of the seller's fragments about one subject. Information is copied, so a
 * listing can be bought once per account; buyers never see the contents before buying.
 */
export const infoListings = pgTable('info_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerAccountId: uuid('seller_account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  subjectKind: text('subject_kind', { enum: ['monster', 'area', 'quest'] }).notNull(),
  subjectId: text('subject_id').notNull(),
  fragments: jsonb('fragments').$type<{ id: string; observations: number }[]>().notNull(),
  price: integer('price').notNull(),
  sales: integer('sales').notNull().default(0),
  status: text('status', { enum: ['open', 'closed'] }).notNull().default('open'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('info_listings_open_idx').on(t.status), check('info_price_positive', sql`${t.price} > 0`)]);

export const infoPurchases = pgTable('info_purchases', {
  listingId: uuid('listing_id').notNull().references(() => infoListings.id, { onDelete: 'cascade' }),
  buyerAccountId: uuid('buyer_account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  price: integer('price').notNull(),
  newFragments: integer('new_fragments').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.listingId, t.buyerAccountId] })]);

/* ---------------------------------------------------------------- tactical combat (M4) */

/** A party: one leader (a character), up to 6 members, players or hired NPC adventurers. It is wherever its leader stands. */
export const parties = pgTable('parties', {
  id: uuid('id').primaryKey().defaultRandom(),
  leaderCharacterId: uuid('leader_character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  status: text('status', { enum: ['forming', 'in_battle', 'disbanded'] }).notNull().default('forming'),
  tactics: jsonb('tactics').$type<Tactics>().notNull(),
  /** the notice: what the party is out for, who may join and how (A57) */
  purpose: text('purpose', { enum: ['hunt', 'raid', 'story'] }).notNull().default('hunt'),
  entry: text('entry', { enum: ['open', 'ask', 'closed'] }).notNull().default('open'),
  areaId: text('area_id'),
  minLevel: integer('min_level').notNull().default(1),
  wanted: jsonb('wanted').$type<('tank' | 'striker' | 'support')[]>().notNull().default([]),
  /** the raid this party has joined (M5) */
  raidId: uuid('raid_id'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('parties_status_idx').on(t.status), index('parties_raid_idx').on(t.raidId)]);

/**
 * A raid groups parties for a floor boss (M5). The raid leader is the leader of the party that formed it and owns the
 * raid-wide directive categories; each party leader keeps the rest for their own party.
 */
export const raids = pgTable('raids', {
  id: uuid('id').primaryKey().defaultRandom(),
  leaderCharacterId: uuid('leader_character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  floor: integer('floor').notNull(),
  encounterId: text('encounter_id').notNull(),
  status: text('status', { enum: ['forming', 'in_battle', 'disbanded'] }).notNull().default('forming'),
  /** party missions edited by the leaders (null = the encounter's authored template); frozen into the battle at start */
  plan: jsonb('plan').$type<OperationPlan>(),
  /** the towns asked along (A64), in the order they were asked; `id` stands for their company wherever a party has one */
  companies: jsonb('companies').$type<{ id: string; town: string }[]>().notNull().default([]),
  /** the slot of the boss room this raid has booked: it sets out by itself then. Null until the raid leader books one */
  startsAt: ts('starts_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [
  index('raids_status_idx').on(t.status),
  // one raid a slot: two raids can never fight the same boss at the same time
  uniqueIndex('raids_slot_uq').on(t.encounterId, t.startsAt).where(sql`${t.startsAt} IS NOT NULL AND ${t.status} <> 'disbanded'`),
]);

/** Personal floor quests: lost with the character (GAME_DESIGN §death). */
export const characterQuests = pgTable('character_quests', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  questId: text('quest_id').notNull(),
  step: text('step').notNull(),
  branch: text('branch'),
  status: text('status', { enum: ['active', 'done'] }).notNull().default('active'),
  startedAt: ts('started_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  /** when the open step opened, and how far its goal has come (A46) */
  stepAt: ts('step_at').notNull().defaultNow(),
  have: integer('have').notNull().default(0),
  /** out after the named monster of this step */
  seeking: boolean('seeking').notNull().default(false),
  /** the steps that have opened, in order, with what was chosen there, and how many of them have been read */
  opened: jsonb('opened').$type<QuestRun['opened']>().notNull().default([]),
  read: integer('read').notNull().default(0),
  ending: text('ending'),
}, (t) => [primaryKey({ columns: [t.characterId, t.questId] })]);

/** Errands a character has taken on (A49). What they want is counted in the pack, not here. Lost with the character. */
export const characterErrands = pgTable('character_errands', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  errandId: text('errand_id').notNull(),
  /** false: put down, and kept only for what has been said */
  taken: boolean('taken').notNull().default(true),
  /** visits made, as far as they have something new to say: no tally of favours */
  visits: integer('visits').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.characterId, t.errandId] })]);

/**
 * The chests of a character (A68): opened, or, sealed, what was decided about it. What was written in one stays with the account, so
 * the rows of the dead are kept with them.
 */
export const characterChests = pgTable('character_chests', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  chestId: text('chest_id').notNull(),
  state: text('state', { enum: ['seek', 'left', 'open'] }).notNull(),
  at: ts('at').notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.chestId] })]);

/** What players have put up on the notice boards about a quest, for anybody to copy (A46). It cannot be taken down. */
export const questNotices = pgTable('quest_notices', {
  fragmentId: text('fragment_id').primaryKey(),
  questId: text('quest_id').notNull(),
  /** who put it up, as named that day */
  author: text('author').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('quest_notices_quest_idx').on(t.questId)]);

/** Named directive sets (account-level, like knowledge they outlive characters). */
export const tacticPresets = pgTable('tactic_presets', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  tactics: jsonb('tactics').$type<Tactics>().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('tactic_presets_name_uq').on(t.accountId, t.name)]);

export const partyMembers = pgTable('party_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  partyId: uuid('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'cascade' }),
  npcId: text('npc_id'),
  npcPlan: jsonb('npc_plan').$type<NpcPlan>(),
  /** what a companion asked for a raid when it was hired (A53) */
  fee: integer('fee'),
  fieldDuty: text('field_duty', { enum: ['captain', 'accepted', 'declined'] }),
  role: text('role', { enum: ['tank', 'striker', 'support'] }).notNull(),
  /** the player's own choice to go for the Last Attack in the next raid (A38); never a companion's */
  seeksLast: boolean('seeks_last').notNull().default(false),
  /** the line it left by the fire on the eve of the raid (A71, packages/game-data/src/eve.ts); a companion's is its own and stands nowhere */
  words: text('words'),
  joinedAt: ts('joined_at').notNull().defaultNow(),
}, (t) => [
  index('party_members_party_idx').on(t.partyId),
  // a character is in at most one party
  uniqueIndex('party_members_character_uq').on(t.characterId).where(sql`${t.characterId} IS NOT NULL`),
  check('party_members_one_kind', sql`(${t.characterId} IS NULL) <> (${t.npcId} IS NULL)`),
]);

/**
 * A letter about a party (A57): a character asks to join, or the leader invites one. At most one between a party and a
 * character, whoever wrote it. It ends with an answer, with either of them, or with time.
 */
export const partyLetters = pgTable('party_letters', {
  id: uuid('id').primaryKey().defaultRandom(),
  partyId: uuid('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['ask', 'invite'] }).notNull(),
  /** the role the character asks for */
  role: text('role', { enum: ['tank', 'striker', 'support'] }),
  createdAt: ts('created_at').notNull(),
}, (t) => [
  uniqueIndex('party_letters_pair_uq').on(t.partyId, t.characterId),
  index('party_letters_character_idx').on(t.characterId),
]);

/**
 * A battle is init + ordered command log + rules version. Its state at any moment is recomputed by the pure engine,
 * so a replay is exact. Results are applied to characters once, when the engine reports an outcome.
 */
export const battles = pgTable('battles', {
  id: uuid('id').primaryKey().defaultRandom(),
  partyId: uuid('party_id').references(() => parties.id, { onDelete: 'set null' }),
  raidId: uuid('raid_id').references(() => raids.id, { onDelete: 'set null' }),
  encounterId: text('encounter_id').notNull(),
  rulesVersion: text('rules_version').notNull(),
  init: jsonb('init').$type<CombatInit>().notNull(),
  commands: jsonb('commands').$type<Command[]>().notNull().default([]),
  status: text('status', { enum: ['running', 'won', 'lost', 'withdrawn', 'timeout'] }).notNull().default('running'),
  startedAt: ts('started_at').notNull(),
  endedAt: ts('ended_at'),
  result: jsonb('result').$type<BattleResult>(),
  /** what the players in it had said on its eve (A71), by unit */
  words: jsonb('words').$type<Record<string, string>>(),
}, (t) => [index('battles_status_idx').on(t.status, t.startedAt)]);

/** A fight that is over, as it went (services/replays.ts). Without a line here it is worked out again from `init` and `commands`. */
export const battleReplays = pgTable('battle_replays', {
  battleId: uuid('battle_id').primaryKey().references(() => battles.id, { onDelete: 'cascade' }),
  replay: bytes('replay').notNull(),
});

export const battleParticipants = pgTable('battle_participants', {
  battleId: uuid('battle_id').notNull().references(() => battles.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  unitId: text('unit_id').notNull(),
}, (t) => [
  primaryKey({ columns: [t.battleId, t.characterId] }),
  index('battle_participants_account_idx').on(t.accountId),
  index('battle_participants_character_idx').on(t.characterId),
]);

export interface BattleResult {
  outcome: 'won' | 'lost' | 'withdrawn' | 'timeout';
  endTick: number;
  causes: string[];
  rewards: Record<string, { xp: number; col: number; items: Record<string, number>; died: boolean; hpEnd: number; potionsUsed: number }>;
  /** floor boss raids (A38): how far it got, who ended it, and everyone's part (by unit id) */
  raid?: {
    /** how many went in; missing for the raids before that was kept (A61) */
    people?: number;
    bossHpLeft: number;
    lastAttack: { unitId: string; nameKo: string; kind: 'player' | 'npc'; characterId: string | null } | null;
    contributions: Record<string, import('@aincrad/game-engine').Contribution>;
  };
}

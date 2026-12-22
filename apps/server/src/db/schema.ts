import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, boolean, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { Attributes, GrowthPackage, MemberTimelineView, NpcPlan, OperationPlan, WeaponType } from '@aincrad/shared';
import type { AttackFamiliarity, AttackStats, CombatInit, Command, HuntingPolicy, Tactics, TraceBout, NpcCareer } from '@aincrad/game-engine';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  email: text('email'),
  role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
  createdAt: ts('created_at').notNull().defaultNow(),
  /** fragments changed after this are shown as "새로 발견" (M3) */
  knowledgeSeenAt: ts('knowledge_seen_at'),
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
  familiarity: jsonb('attack_familiarity').$type<AttackFamiliarity>().notNull().default({ patterns: {}, weapons: {} }),
  startingWeapon: text('starting_weapon').notNull(),
  rngSeed: integer('rng_seed').notNull(),
  huntingPolicy: jsonb('hunting_policy').$type<HuntingPolicy>(),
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
  options: jsonb('options').$type<GrowthPackage[]>().notNull(),
  status: text('status', { enum: ['pending', 'resolved'] }).notNull().default('pending'),
  chosenIndex: integer('chosen_index'),
  createdAt: ts('created_at').notNull().defaultNow(),
  resolvedAt: ts('resolved_at'),
}, (t) => [uniqueIndex('level_up_choices_char_level').on(t.characterId, t.level)]);

export interface ActivityParams {
  work?: { recipe: string; count: number };
  locationId: string;
  /** training: the practised skill */
  skillId?: string;
  opponentWeapon?: WeaponType;
  swordSkillId?: string;
  /** hunting */
  areaId?: string;
  policy?: HuntingPolicy;
}
/** Mutable simulation state carried between settlement passes (hunting). */
export interface ActivityState {
  /** R1.6b Phase D: shared combat foundations the hunt runs under (set at start; absent = the hunt's original rules) */
  combatRules?: string;
  formation?: import('@aincrad/game-engine').HuntState['formation'];
  allyRecovery?: import('@aincrad/game-engine').HuntState['allyRecovery'];
  allyDamageTaken?: number;
  regeneration?: number;
  allyRegeneration?: number;
  research?: import('@aincrad/shared').HuntReportView['research'];
  practice?: Partial<Attributes>;
  phase?: 'hunting' | 'returning';
  returnLeft?: number;
  hotMs?: number;
  hotRate?: number;
  /** running report since start */
  kills?: Record<string, number>;
  /** Phase 12: shocks, panic flights and rational withdrawals since the start */
  psyche?: import('@aincrad/game-engine').PsycheReport;
  /** Phase 13: protections taken/declined and companions' panic since the start */
  partyPsyche?: import('@aincrad/game-engine').PartyPsycheReport;
  /** Phase 13: companions' stress carried between settlements, by ally key */
  allyStress?: Record<string, number>;
  /** Phase 13: hired NPCs that asked to rest and left this expedition, by ally key */
  restingAllies?: string[];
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

/** Who recorded a floor's cell or fact first on this server (A39). The fragment id never leaves the server. */
export const firstDiscoveries = pgTable('first_discoveries', {
  fragmentId: text('fragment_id').primaryKey(),
  floor: integer('floor').notNull(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  foundAt: ts('found_at').notNull(),
});

/** A character's part in one floor's race: counted while its boss stands, kept for good afterwards (A39). */
export const climbMerits = pgTable('climb_merits', {
  floor: integer('floor').notNull(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  discoveries: integer('discoveries').notNull().default(0),
  /** the best single raid, not a sum: losing on purpose again and again earns nothing */
  raidPoints: integer('raid_points').notNull().default(0),
  raids: integer('raids').notNull().default(0),
  cleared: boolean('cleared').notNull().default(false),
  lastAttack: boolean('last_attack').notNull().default(false),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.floor, t.characterId] })]);

export interface FloorClearRecord {
  raidName: string;
  leaderName: string;
  /** raids sent at this boss, this one included */
  attempts: number;
  openedAt: string | null;
  durationMs: number;
  lastAttack: { name: string; kind: 'player' | 'npc' } | null;
  /** the players who fought, most contribution first; names as they were that day */
  roster: { characterId: string; name: string; level: number; party: string; fallen: boolean }[];
}
/** The Monument of Swordsmen: one record per floor, written once by the raid that opened the way (A40). */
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
 * reading it never changes it, so refreshing, signing in again or retrying creation shows the same profile. The seed
 * stays on the server and becomes the character's own seed.
 */
export const characterOrigins = pgTable('character_origins', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  seed: integer('seed').notNull(),
  version: integer('version').notNull(),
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
  stackable: boolean('stackable').notNull(),
  equippedSlot: text('equipped_slot', { enum: ['weapon', 'armor'] }),
  acquiredAt: ts('acquired_at').notNull().defaultNow(),
}, (t) => [
  index('inventory_char_idx').on(t.characterId),
  uniqueIndex('inventory_stack_unique').on(t.characterId, t.itemId).where(sql`stackable`),
  uniqueIndex('inventory_equipped_unique').on(t.characterId, t.equippedSlot).where(sql`equipped_slot IS NOT NULL`),
  check('inventory_durability_range', sql`${t.durability} BETWEEN 0 AND 100`),
  check('inventory_qty_positive', sql`${t.quantity} > 0`),
  check('inventory_nonstack_single', sql`${t.stackable} OR ${t.quantity} = 1`),
]);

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
  subjectKind: text('subject_kind', { enum: ['monster', 'area'] }).notNull(),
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

/** A party: one leader (a character), up to 6 members, players or hired NPC adventurers. */
export const parties = pgTable('parties', {
  id: uuid('id').primaryKey().defaultRandom(),
  leaderCharacterId: uuid('leader_character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  floor: integer('floor').notNull().default(1),
  status: text('status', { enum: ['forming', 'in_battle', 'disbanded'] }).notNull().default('forming'),
  tactics: jsonb('tactics').$type<Tactics>().notNull(),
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
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('raids_status_idx').on(t.status)]);

/** Personal floor quests: lost with the character (GAME_DESIGN §death). */
export const characterQuests = pgTable('character_quests', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  questId: text('quest_id').notNull(),
  step: text('step').notNull(),
  branch: text('branch'),
  status: text('status', { enum: ['active', 'done'] }).notNull().default('active'),
  startedAt: ts('started_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.questId] })]);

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
  fieldDuty: text('field_duty', { enum: ['captain', 'accepted', 'declined'] }),
  role: text('role', { enum: ['tank', 'striker', 'support'] }).notNull(),
  /** the player's own choice to go for the Last Attack in the next raid (A38); never a companion's */
  seeksLast: boolean('seeks_last').notNull().default(false),
  joinedAt: ts('joined_at').notNull().defaultNow(),
}, (t) => [
  index('party_members_party_idx').on(t.partyId),
  // a character is in at most one party
  uniqueIndex('party_members_character_uq').on(t.characterId).where(sql`${t.characterId} IS NOT NULL`),
  check('party_members_one_kind', sql`(${t.characterId} IS NULL) <> (${t.npcId} IS NULL)`),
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
}, (t) => [index('battles_status_idx').on(t.status, t.startedAt)]);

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
  /** floor boss raids (A38, A39): how far it got, who ended it, and everyone's part (by unit id) */
  raid?: {
    bossHpLeft: number;
    lastAttack: { unitId: string; nameKo: string; kind: 'player' | 'npc'; characterId: string | null } | null;
    contributions: Record<string, import('@aincrad/game-engine').Contribution>;
  };
}

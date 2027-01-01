import { randomInt, randomUUID } from 'node:crypto';
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import { indexActions, FIELD_VERSION, type StageSubscription, ATTRIBUTE_KEYS, createCharacterSchema, ko, type CampReportView, type CharacterView, type MomentId, type StageBoutView, type StageEventView, type CreateCharacterRequest, type GrowthPackage, type OriginView, type WayId, type WayMomentsView } from '@aincrad/shared';
import { skillSlotRule, BALANCE, CAKE_TOWN, getHuntingArea, getWay, getItem, getMonster, getSkill, motionOf, PATTERN_NAMES, playerAttack, SKILLS, STARTING_UTILITY_SKILLS, TRAINING_LOCATION_ID, weaponSkillFor, type HuntingAreaDef } from '@aincrad/game-data';
import {
  STARTING_POLICY, getRecipe, Rng, characterFeatures, normalizePolicy, applyGrowth, deriveSeed, fieldLimits, practiceBudget, generateGrowthOptions, maxHpFor, nextSwordSkill, skillSlotsFor,
  ORIGIN_VERSION, originProfile, strengthsAndWeaknesses, weaponGuide, weaponRecommendations,
  regenerationEffect, swordSkillEffect, unlockedSwordSkills, xpForNext, type TraceBout,
  currentStress, gateTown, getTown, mended, worksOnGround, type CampReport, type WorkStanding,
  grownBy, isWayLevel, learningOf, wayLevelOf, wayOffer, wayOrder, type WayReport,
} from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { readActivity } from '../db/kept.ts';
import { activities, characterEvents, characterOrigins, characterSkills, characters, inventoryItems, levelUpChoices, type ActivityState } from '../db/schema.ts';
import { GameError, mapDbError } from '../errors.ts';
import { gardenView } from './garden.ts';
import { rockNow } from './questLog.ts';
import { recordCol } from './ledger.ts';
import { addEvent, audit } from './events.ts';
import { familiarityView } from './familiarity.ts';
import { grantStarterKit, itemInfo, itemName } from './inventory.ts';
import { leftStanding } from './barred.ts';
import { worksNow } from './standing.ts';
import { chestNames } from './chests.ts';
import { sightNames } from './sights.ts';
import { fragmentSet } from './knowledge.ts';
import { retreats, townOf } from './towns.ts';

export type CharacterRow = typeof characters.$inferSelect;

const GROWTH_SALT = 0x6e0b7, WAY_SALT = 0x3a71d;

export async function findLivingCharacter(db: Db | Tx, accountId: string): Promise<CharacterRow | null> {
  const [row] = await db.select().from(characters)
    .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1);
  return row ?? null;
}

/** Locks the account's living character row for the rest of the transaction. */
export async function lockLivingCharacter(tx: Tx, accountId: string): Promise<CharacterRow> {
  const [row] = await tx.select().from(characters)
    .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1).for('no key update');
  if (!row) throw new GameError('no_character');
  return row;
}

/**
 * The account's pending origin: drawn on the first look, read many times, consumed by character creation. A concurrent
 * first read inserts at most one row (primary key); every later read, from any device or session, returns that row.
 *
 * The living character is looked for only once the row is held: whoever waited here for a creation to finish must see
 * its character, or a new profile would be left pending beside it.
 */
async function pendingOrigin(tx: Tx, accountId: string, lock = false) {
  await tx.insert(characterOrigins).values({ accountId, seed: drawSeed(), version: ORIGIN_VERSION })
    .onConflictDoNothing({ target: characterOrigins.accountId });
  const q = tx.select().from(characterOrigins).where(eq(characterOrigins.accountId, accountId));
  const [row] = lock ? await q.for('no key update') : await q;
  // No row left: a creation consumed it while this waited for the lock.
  if (!row || await findLivingCharacter(tx, accountId)) throw new GameError('living_character_exists');
  return row;
}
const drawSeed = () => randomInt(0, 2 ** 31 - 1);

/** QA only: pin the pending origin of an account without a living character, so a test character is reproducible. */
export async function devPinOrigin(db: Db, accountId: string, seed: number) {
  await db.transaction(async (tx) => {
    if (await findLivingCharacter(tx, accountId)) throw new GameError('living_character_exists');
    await tx.insert(characterOrigins).values({ accountId, seed, version: ORIGIN_VERSION })
      .onConflictDoUpdate({ target: characterOrigins.accountId, set: { seed, version: ORIGIN_VERSION } });
  });
}

/** The profile for an origin row. Only version 1 exists; a later version must keep generating older rows as before. */
function profileOf(row: { seed: number; version: number }) {
  if (row.version !== 1) throw new Error(`unknown origin version ${row.version}`);
  return originProfile(row.seed);
}

/** What a new adventurer learns about themself before choosing a weapon and a name. Never includes the seed. */
function originView(row: typeof characterOrigins.$inferSelect): OriginView {
  const profile = profileOf(row);
  return {
    draw: row.draw,
    attributes: profile.attributes,
    features: profile.features,
    ...strengthsAndWeaknesses(profile.attributes),
    recommendations: weaponRecommendations(profile.attributes, profile.features)
      .map((fit) => ({ ...fit, guide: weaponGuide(fit.weapon) })),
  };
}

export async function readOrigin(db: Db, accountId: string): Promise<OriginView> {
  return originView(await db.transaction((tx) => pendingOrigin(tx, accountId)));
}

/**
 * Draws another profile in place of the pending one, as often as the player likes until a character is made of it. The
 * server draws; the client only asks. Two draws at once follow each other, and the last one stays.
 */
export async function redrawOrigin(db: Db, accountId: string): Promise<OriginView> {
  return originView(await db.transaction(async (tx) => {
    await pendingOrigin(tx, accountId, true);
    const [row] = await tx.update(characterOrigins)
      .set({ seed: drawSeed(), version: ORIGIN_VERSION, draw: randomUUID() })
      .where(eq(characterOrigins.accountId, accountId)).returning();
    return row!;
  }));
}

export async function createCharacter(db: Db, accountId: string, input: CreateCharacterRequest, now: Date, ip?: string): Promise<string> {
  // Only a name, a weapon and which profile was shown are accepted: attributes, features and seeds come from the server.
  if (Object.keys(input ?? {}).some((k) => k !== 'name' && k !== 'startingWeapon' && k !== 'origin')) throw new GameError('invalid_request');
  const parsed = createCharacterSchema.safeParse(input);
  if (!parsed.success) throw new GameError(parsed.error.issues.some((i) => i.path[0] === 'origin') ? 'invalid_request' : 'invalid_name');
  const { name, startingWeapon, origin: shown } = parsed.data;
  try {
    return await db.transaction(async (tx) => {
      // Locked and consumed here; a failed attempt rolls back and leaves the same origin pending.
      const origin = await pendingOrigin(tx, accountId, true);
      // Drawn anew since the player looked (another tab, a lost answer): never a character they have not seen.
      if (shown && shown !== origin.draw) throw new GameError('origin_changed');
      const seed = origin.seed;
      const { attributes } = profileOf(origin);
      const maxHp = maxHpFor(1, attributes);
      const [row] = await tx.insert(characters).values({
        accountId, name, startingWeapon, attributes, rngSeed: seed, hp: maxHp, maxHp, col: BALANCE.creation.startingCol, lastSeenAt: now, opening: 'meet',
      }).returning({ id: characters.id });
      const id = row!.id;
      await tx.insert(characterSkills).values([
        { characterId: id, skillId: weaponSkillFor(startingWeapon), slot: skillSlotRule(weaponSkillFor(startingWeapon))?.cost === 1 ? 0 : null },
        ...STARTING_UTILITY_SKILLS.map((skillId) => ({ characterId: id, skillId, slot: null })),
      ]);
      await recordCol(tx, id, 'start', BALANCE.creation.startingCol, now);
      await grantStarterKit(tx, id, startingWeapon);
      await tx.delete(characterOrigins).where(eq(characterOrigins.accountId, accountId));
      await addEvent(tx, id, 'character_created', { name, startingWeapon }, now);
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

/** The order in which the ways of fighting come to this person at one level. */
const wayOrderFor = (rngSeed: number, level: number): WayId[] => wayOrder(new Rng(deriveSeed(rngSeed, WAY_SALT, level)));

/**
 * What the levels just reached leave to decide: a way of fighting every few levels (A67). The levels in between ask nothing,
 * they follow the way (`grownBy`); beyond the last way each level brings a package of attributes, as all of them once did.
 */
export async function createPendingChoices(tx: Tx, ch: Pick<CharacterRow, 'id' | 'rngSeed'>, levels: number[], at: Date) {
  const rows = levels.flatMap((level): Pick<typeof levelUpChoices.$inferInsert, 'kind' | 'level' | 'options'>[] => isWayLevel(level) ? [{ kind: 'way', level, options: wayOrderFor(ch.rngSeed, level) }]
    : wayLevelOf(level) === null ? [{ kind: 'growth', level, options: growthOptionsFor(ch.rngSeed, level) }] : []);
  if (rows.length) await tx.insert(levelUpChoices).values(rows.map((r) => ({ characterId: ch.id, createdAt: at, ...r }))).onConflictDoNothing();
}

type ChoiceRow = typeof levelUpChoices.$inferSelect;
/** What is still to be decided, in the order it has to be: by level, attributes before a way. */
const openChoices = (db: Db | Tx, characterId: string) => db.select().from(levelUpChoices)
  .where(and(eq(levelUpChoices.characterId, characterId), eq(levelUpChoices.status, 'pending'), lte(levelUpChoices.level, BALANCE.xp.maxLevel)))
  .orderBy(asc(levelUpChoices.level), asc(levelUpChoices.kind));
/** The ways offered to somebody at this choice. */
const offered = (ch: CharacterRow, choice: ChoiceRow): WayId[] =>
  wayOffer(choice.options.length ? choice.options as WayId[] : wayOrderFor(ch.rngSeed, choice.level), ch.ways.map((w) => w.id));
/** The levels already reached that wait for this way; one that brought a package of attributes when it was reached is not among them. */
const waitingLevels = (ch: CharacterRow, choice: ChoiceRow, packaged: ReadonlySet<number>): number[] =>
  Array.from({ length: BALANCE.ways.every }, (_, i) => choice.level + i).filter((lv) => lv <= ch.level && !packaged.has(lv));
const packagedLevels = async (db: Db | Tx, characterId: string): Promise<Set<number>> => new Set((await db.select({ level: levelUpChoices.level }).from(levelUpChoices)
  .where(and(eq(levelUpChoices.characterId, characterId), eq(levelUpChoices.kind, 'growth')))).map((r) => r.level));

export async function chooseGrowth(db: Db, accountId: string, choiceId: string, optionIndex: number, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [choice] = await tx.select().from(levelUpChoices)
      .where(and(eq(levelUpChoices.id, choiceId), eq(levelUpChoices.characterId, ch.id))).limit(1);
    if (!choice || choice.level > BALANCE.xp.maxLevel) throw new GameError('not_found');
    if (choice.status !== 'pending') throw new GameError('choice_resolved');
    const [oldest] = await openChoices(tx, ch.id).limit(1);
    if (oldest?.id !== choice.id) throw new GameError('choice_order');
    if (choice.kind === 'way') return chooseWay(tx, ch, choice, optionIndex, now);
    const pkg = (choice.options as GrowthPackage[])[optionIndex];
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

/** A way of fighting is for good. What it trains grows at once for the levels that waited for it, and by itself from here on. */
async function chooseWay(tx: Tx, ch: CharacterRow, choice: ChoiceRow, optionIndex: number, now: Date) {
  const offer = offered(ch, choice), way = offer[optionIndex];
  if (!way) throw new GameError('invalid_request');
  const levels = waitingLevels(ch, choice, await packagedLevels(tx, ch.id)), learning = learningOf(way, choice.level);
  const attributes = grownBy(ch.attributes, levels, learning);
  const maxHp = maxHpFor(ch.level, attributes), hp = Math.min(maxHp, ch.hp + Math.max(0, maxHp - ch.maxHp));
  await tx.update(characters).set({ attributes, maxHp, hp, ways: [...ch.ways, { id: way, level: choice.level }], version: ch.version + 1 }).where(eq(characters.id, ch.id));
  await tx.update(levelUpChoices).set({ status: 'resolved', options: offer, chosenIndex: optionIndex, resolvedAt: now }).where(eq(levelUpChoices.id, choice.id));
  const grown = levels.length * BALANCE.ways.perLevel;
  await addEvent(tx, ch.id, 'growth_chosen', { level: choice.level, way, deltas: grown ? Object.fromEntries(learning.trains.map((k) => [k, grown])) : {} }, now);
  await audit(tx, ch.accountId, 'character.way', { characterId: ch.id, level: choice.level, way });
}

export async function setSkillSlot(db: Db, accountId: string, skillId: string, slot: number | null, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const skills = await tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id));
    const target = skills.find((s) => s.skillId === skillId);
    if (!target || skillSlotRule(skillId)?.mode !== 'equipped') throw new GameError('skill_unknown');
    if (getSkill(skillId)?.kind === 'life') {
      const [activity] = await tx.select().from(activities).where(eq(activities.characterId, ch.id));
      if (activity?.type === 'hunting') throw new GameError('not_in_town');
    }
    const total = skillSlotsFor(ch.level);
    if (slot === null) {
      await tx.update(characterSkills).set({ slot: null })
        .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skillId)));
      // An unslotted skill cannot keep being practised.
      const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id));
      if (act && act.params.skillId === skillId) {
        await tx.delete(activities).where(eq(activities.characterId, ch.id));
        await addEvent(tx, ch.id, 'activity_stopped', { reason: 'skill_unslotted', skillId }, now);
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

export async function buildCharacterView(db: Db | Tx, ch: CharacterRow, now: Date, sub: StageSubscription = { interest: 'stage' }): Promise<CharacterView> {
  const [skills, pending, act, events, inv, garden] = await Promise.all([
    db.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id)),
    openChoices(db, ch.id),
    readActivity(db, ch.id),
    db.select().from(characterEvents).where(eq(characterEvents.characterId, ch.id))
      .orderBy(desc(characterEvents.id)).limit(20),
    db.select().from(inventoryItems).where(eq(inventoryItems.characterId, ch.id)).orderBy(asc(inventoryItems.acquiredAt)),
    gardenView(db, ch.id),
  ]);
  const a = act;
  const packaged = pending.some((p) => p.kind === 'way') ? await packagedLevels(db, ch.id) : new Set<number>();
  const floor = getHuntingArea(a?.params.areaId ?? '')?.floor ?? ch.floor;
  const { id: town, nameKo: townKo, safeZone } = townOf(ch);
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
    town: { id: town, nameKo: townKo, safeZone, ...(town === CAKE_TOWN && { cake: true as const }) }, luck: ch.luck,
    startingWeapon: ch.startingWeapon as CharacterView['startingWeapon'],
    attributes: ch.attributes,
    abilityPractice: ch.familiarity.abilityPractice ?? {},
    features: characterFeatures(ch.rngSeed,ch.familiarity.featureHistory),
    acquiredFeatures: ch.familiarity.featureHistory?.acquired??[],
    garden,
    stress: Math.round(currentStress(ch.familiarity.psyche, now.getTime()) * 10) / 10,
    practice: { floor, budget: practiceBudget(ch.familiarity, ch.level), limits: fieldLimits(floor), points: ch.familiarity.practice ?? {} },
    familiarity: familiarityView(ch.familiarity, ch.attributes.anticipation),
    skillSlots: skillSlotsFor(ch.level),
    skills: skills
      .sort((x, y) => (x.slot ?? 99) - (y.slot ?? 99) || x.skillId.localeCompare(y.skillId))
      .map((s) => {
        const next = nextSwordSkill(s.skillId, s.proficiency);
        const weapon = getSkill(s.skillId)?.weapon;
        const unlocked = unlockedSwordSkills(s.skillId, s.proficiency);
        return {
          skillId: s.skillId,
          proficiency: Math.floor(s.proficiency * 10) / 10,
          slot: s.slot,
          unlockedSwordSkills: unlocked.map((x) => x.id),
          swordMastery: weapon ? unlocked.map((x) => ({
            id: x.id, nameKo: x.nameKo, patternKo: PATTERN_NAMES[playerAttack(weapon, x.id).pattern],
            ...swordSkillEffect(ch.familiarity, x),
          })) : [],
          nextSwordSkill: next ? { id: next.id, at: next.unlockAt } : null,
        };
      }),
    pendingChoices: pending.map((p) => p.kind === 'growth' ? { id: p.id, level: p.level, options: p.options as GrowthPackage[] } : {
      id: p.id, level: p.level, options: [],
      way: { offer: offered(ch, p), due: waitingLevels(ch, p, packaged).length, until: p.level + BALANCE.ways.every - 1 },
    }),
    ways: ch.ways,
    activity: a ? activityView(a, ch, a.type === 'hunting' && sub.interest === 'stage' ? await fragmentSet(db, ch.accountId) : new Set(), inv, sub, a.params.strike && await rockNow(db, ch),
      a.type === 'hunting' ? await worksNow(db, ch.floor) : [],
      a.type === 'hunting' && sub.interest === 'stage' ? (await leftStanding(db, ch.floor)).get(a.params.areaId ?? '')?.kind : undefined) : null,
    inventory: inv.map((i) => ({ ...itemInfo(i.itemId, i), id: i.id, quantity: i.quantity, equippedSlot: i.equippedSlot })),
    huntingPolicy: normalizePolicy(ch.huntingPolicy ?? STARTING_POLICY),
    // by when it happened: a long absence is settled at once, and its scenes are written down after its result
    recentEvents: events.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id).map((e) => ({ id: e.id, type: e.type, payload: withTownName(e.payload), createdAt: e.createdAt.toISOString() })),
    createdAt: ch.createdAt.toISOString(),
    serverTime: now.toISOString(),
  };
}

/** Events keep the id of the town they happened in; the client has no list of towns to look the name up in. */
const withTownName = (payload: Record<string, unknown>) =>
  (typeof payload.town === 'string' ? { ...payload, townKo: getTown(payload.town)?.nameKo } : payload);

export function assertKnownSkill(skillId: string) {
  if (!getSkill(skillId)) throw new GameError('skill_unknown');
}
export { TRAINING_LOCATION_ID };

export const momentName = (id: MomentId): string => (id === 'martialArts' ? getSkill(id) : getWay(id))!.nameKo;
/** What somebody's ways of fighting did, the busiest first. */
export const wayMoments = (r: WayReport): WayMomentsView[] =>
  (Object.entries(r) as [MomentId, { n: number; dmg: number }][]).map(([id, w]) => ({ id, n: w.n, dmg: Math.round(w.dmg) })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));

const counted = (r: Record<string, number>) => Object.entries(r).map(([id, count]) => ({ id, nameKo: itemName(id), count }));
/** The rests and camp breaks of a hunt (A48), by name: the client does not know every item. */
export function campReportView(c: CampReport): CampReportView {
  const minutes = (bouts: number) => Math.round(bouts * BALANCE.hunting.boutSeconds / 60);
  return {
    rests: c.rests, breaks: c.breaks, found: c.found, ringsSlipped: c.ringsSlipped,
    minutes: { hunting: minutes(c.hunted), settling: minutes(c.settled), resting: minutes(c.rested) },
    eaten: counted(c.eaten), cooked: counted(c.cooked), caught: counted(c.caught),
  };
}

function activityView(
  a: typeof activities.$inferSelect, ch: CharacterRow, known: Set<string>, inv: (typeof inventoryItems.$inferSelect)[], sub: StageSubscription, strike?: NonNullable<CharacterView['activity']>['strike'],
  /** the works of the towns that stand (A85) */ works: readonly WorkStanding[] = [], /** what a great beast left standing on the ground (A76) */ landmark?: 'tree' | 'horns',
): CharacterView['activity'] {
  const hunting = a.type === 'hunting';
  const plain = hunting ? getHuntingArea(a.params.areaId ?? '') : undefined, area = plain && mended(plain, works);
  const policy = a.params.policy ? normalizePolicy(a.params.policy) : null;
  const pct = (ch.hp / ch.maxHp) * 100;
  const st = a.state, built = area ? worksOnGround(area.id, works).map(({ look }) => look) : [];
  const risk = !hunting ? townOf(ch).risk
    : policy && pct <= policy.retreatAt ? 'immediate' as const
    : st.risk ?? area?.risk ?? 'uncertain';
  return {
    type: a.type,
    ...(a.params.work && { work: a.params.work }),
    ...(strike && { strike }),
    skillId: a.params.skillId ?? null,
    swordSkillId: a.params.swordSkillId ?? policy?.swordSkillId ?? null,
    opponentWeapon: a.params.opponentWeapon ?? null,
    startedAt: a.startedAt.toISOString(),
    checkpointAt: a.checkpointAt.toISOString(),
    risk,
    location: a.params.locationId,
    locationNameKo: a.params.work ? (a.params.skillId === 'fishing' ? '마을 저수지' : '생활 공방') : a.params.strike ? ko.rock.place(townOf(ch).nameKo) : area?.nameKo ?? null,
    totals: { ...a.totals, proficiency: Math.round(a.totals.proficiency * 10) / 10 },
    xpCapped: !a.params.work && !a.params.strike && !hunting && ch.level >= BALANCE.training.xpLevelCap,
    areaId: area?.id ?? null,
    policy,
    phase: hunting ? st.phase ?? 'hunting' : null,
    weaponCall: !hunting ? null
      : !inv.some((i) => i.equippedSlot === 'weapon') ? (st.phase === 'returning' ? 'unarmed' : 'fists') : st.phase === 'returning' && st.stopReason === 'worn' ? 'worn' : null,
    walk: walkView(st, area),
    recall: area ? retreats(area, st, ch.attributes) : [],
    camp: hunting && st.camp && (st.phase ?? 'hunting') === 'hunting' ? {
      reason: st.camp.reason, settling: st.camp.setup > 0, minutes: Math.floor(st.camp.bouts * BALANCE.hunting.boutSeconds / 60),
      cookingKo: st.camp.cooking ? itemName(getRecipe(st.camp.cooking.recipe)?.output ?? '') : null,
      fishing: st.camp.reason === 'stress' && st.camp.fishing !== undefined, fed: !!st.camp.fed,
    } : null,
    companions: hunting ? (st.companions ?? []).map(({ name, role, kind, hp, maxHp, timeline }) => ({ name, role, kind, hp, maxHp, ...(timeline && { timeline }) })) : [],
    report: hunting ? {
      regen: regenerationEffect(ch.familiarity.regeneration),
      research: st.research ?? {
        area: { observations: 0, added: 0, upgraded: 0 }, monster: { observations: 0, added: 0, upgraded: 0 },
      },
      practice: ATTRIBUTE_KEYS.map((key) => ({ key, gain: st.practice?.[key] ?? 0 }))
        .filter((v) => v.gain > 0).sort((a, b) => b.gain - a.gain),
      kills: Object.entries(st.kills ?? {}).map(([id, count]) => ({ id, nameKo: getMonster(id)?.nameKo ?? id, count })),
      ...(st.chiefs && { chiefs: Object.entries(st.chiefs).map(([id, count]) => ({ id, nameKo: getMonster(id)?.nameKo ?? id, count })) }),
      ...(st.chests && { chests: chestNames(st.chests) }),
      ...(st.sights && { sights: sightNames(st.sights) }),
      ...(st.ways && { ways: wayMoments(st.ways) }),
      drops: Object.entries(st.drops ?? {}).map(([id, count]) => ({ id, nameKo: itemName(id), count })),
      potionsUsed: st.potionsUsed ?? 0, bounty: st.bounty ?? 0, shares: st.shares ?? 0,
      allyDamageTaken: st.allyDamageTaken ?? 0,
      regeneration: st.regeneration ?? 0, allyRegeneration: st.allyRegeneration ?? 0,
      damageTaken: st.damageTaken ?? 0, minHpFraction: st.minHpFraction ?? 1,
      predictedEvades: st.predictedEvades ?? 0,
      newFragments: st.newFragments ?? 0,
      upgradedFragments: st.upgradedFragments ?? 0,
      breaks: st.breaks ?? 0,
      readMisses: st.readMisses ?? 0,
      switches: st.switches ?? 0, linkedHits: st.linkedHits ?? 0,
      windowHits: st.windowHits ?? 0,
      timetableAttempts: st.timetableAttempts ?? 0, timetableLate: st.timetableLate ?? 0,
      tableUses: st.tableUses ?? {},
      tableReads: st.tableReads ?? {},
      packs: st.packs ?? 0, largestPack: st.largestPack ?? 0,
      aids: st.aids ?? 0,
      ...(st.psyche && { psyche: st.psyche }),
      ...(st.partyPsyche && { partyPsyche: st.partyPsyche }),
      ...(st.campReport && { camp: campReportView(st.campReport) }),
      allyShare: (() => {
        const own = Object.values(st.attackStats ?? {}).reduce((n, s) => n + s.dmg, 0);
        const ally = st.allyDmg ?? 0;
        return ally + own > 0 ? Math.round((ally / (ally + own)) * 100) / 100 : 0;
      })(),
      aimedAtMe: st.aimed && st.aimed[0] + st.aimed[1] > 0 ? Math.round((st.aimed[0] / (st.aimed[0] + st.aimed[1])) * 100) / 100 : null,
      attacks: Object.entries(st.attackStats ?? {})
        .map(([id, s]) => ({
          id: id || null, nameKo: id ? swordSkillName(id) ?? id : ko.hunting.attackStats.basic,
          uses: s.uses, landed: s.landed, cut: s.cut, countered: s.countered, dmg: Math.round(s.dmg), dmgTaken: s.dmgTaken,
          dps: s.ms > 0 ? Math.round((s.dmg / s.ms) * 10000) / 10 : 0,
        }))
        .sort((x, y) => (x.id === null ? -1 : y.id === null ? 1 : y.uses - x.uses)),
    } : null,
    stage: hunting && area && sub.interest === 'stage' ? {
      version: FIELD_VERSION, cursor: a.checkpointAt.getTime(),
      boutMs: BALANCE.hunting.boutSeconds * 1000,
      scene: area.scene, ...(landmark && { landmark }), ...(built.length && { works: built }),
      weapon: getItem(inv.find((i) => i.equippedSlot === 'weapon')?.itemId ?? '')?.weapon?.type ?? null,
      bouts: (st.trace ?? []).slice(-STAGE_BOUTS)
        .filter(b => sub.after === undefined || sub.after > a.checkpointAt.getTime() || b.at >= sub.after)
        .map(b => stageBout(b, known, ch.id)),
    } : null,
  };
}

/** Where the road leads and how much of it is left. */
function walkView(st: ActivityState, area: HuntingAreaDef | undefined): NonNullable<CharacterView['activity']>['walk'] {
  if (!area || (st.phase ?? 'hunting') === 'hunting') return null;
  if (st.phase === 'approach') return { kind: 'out', toKo: area.nameKo, town: null, bouts: st.walk?.off ?? 1 };
  const town = st.walk?.to ?? gateTown(area.floor);
  return { kind: st.walk?.trip ? 'trip' : 'home', toKo: getTown(town)!.nameKo, town, bouts: st.returnLeft ?? 1 };
}

/** Bouts sent per poll; the client queues them and plays each over one bout of real time. */
const STAGE_BOUTS = BALANCE.hunting.traceBouts;

function swordSkillName(id: string | null): string | null {
  if (!id) return null;
  for (const sk of Object.values(SKILLS)) {
    const ss = sk.swordSkills.find((x) => x.id === id);
    if (ss) return ss.nameKo;
  }
  return null;
}

/**
 * Resolves engine ids to display names. Everything here was seen by the character; an ability is only
 * named once this account has recorded it as knowledge, otherwise it is a generic "special attack".
 */
export function stageBout(b: TraceBout & { at: number }, known: Set<string>, id: string): StageBoutView {
  let monId = '';
  const abilityName = (id: string | null) => {
    if (!id) return null;
    const ab = getMonster(monId)?.abilities.find((x) => x.id === id);
    return known.has(`monster:${monId}:ability:${id}`) && ab ? ab.nameKo : '특수 공격';
  };
  /** the motion of its attack, which anybody sees, whatever they know of it */
  const how = (id: string | null) => motionOf(getMonster(monId)!, id);
  const met = (e: { shut?: 1; back?: 1 }) => ({ ...(e.shut && { shut: e.shut }), ...(e.back && { back: e.back }) });
  const ev: StageEventView[] = b.ev.map((e): StageEventView => {
    switch (e.k) {
      case 'enc': {
        monId = e.mon;
        const m = getMonster(e.mon);
        const others = e.others?.map((id) => getMonster(id)!).map((o) => ({ name: o.nameKo, sprite: o.art ?? o.sprite }));
        return { t: e.t, k: 'enc', ...(others && { others }), ...(e.variant && { variant: e.variant }), ...(e.chief && { chief: 1 as const }), ...(e.great && { great: 1 as const }), ...(e.m !== undefined && { m: e.m }), name: (e.chief ? '우두머리 ' : '') + (e.variant === 'fruit' ? '열매 달린 ' : e.variant === 'flower' ? '꽃 핀 ' : '') + (m?.nameKo ?? '?'), sprite: m?.art ?? m?.sprite ?? 'beast', amb: e.amb, pack: e.pack, continuing: e.continuing, level: e.level, ...(e.scout && { scout: true }) };
      }
      case 'hit': return {
        t: e.t, k: 'hit', ...(e.way && { way: e.way }), ...met(e), ...(e.swarm && { swarm: e.swarm }), patternKo: e.pattern && PATTERN_NAMES[e.pattern], punish: e.punish, relay: e.relay, dmg: e.dmg, skill: swordSkillName(e.ss), m: e.m, ...(e.aff ? { aff: e.aff } : {}), ...(e.fx ? { fx: e.fx } : {}), ...(e.sw ? { sw: e.sw } : {}),
      };
      case 'broke': return {
        t: e.t, k: 'broke', weaponKo: e.weapon ? itemName(e.weapon) : '무기', nextKo: e.next && itemName(e.next),
        weapon: getItem(e.next ?? '')?.weapon?.type ?? null,
      };
      case 'cut': return { t: e.t, k: 'cut', skill: swordSkillName(e.ss) ?? '', ...(e.i ? { i: e.i } : {}) };
      case 'miss': return { t: e.t, k: 'miss', skill: swordSkillName(e.ss) };
      case 'mon': return {
        t: e.t, k: 'mon', ...(e.way && { way: e.way }), ...(e.startup && { startup: e.startup }), how: how(e.ab), res: e.res, dmg: e.dmg, ability: abilityName(e.ab), h: e.h, ...(e.tgt ? { tgt: e.tgt, ah: e.ah } : {}),
      };
      case 'act': return {
        t: e.t, k: 'act', a: e.a, d: e.d, ...(e.s ? { s: e.s } : {}), ...(e.ss ? { skillId: e.ss, skill: swordSkillName(e.ss) ?? '' } : {}), ...(e.i ? { i: e.i } : {}),
      };
      case 'wind': return { t: e.t, k: 'wind', how: how(e.ab), ability: abilityName(e.ab), w: e.w, ...(e.tgt ? { tgt: e.tgt } : {}), ...(e.sprung && { sprung: e.sprung }), ...(e.grown && { grown: e.grown }) };
      case 'break': return { t: e.t, k: 'break', ability: abilityName(e.ab), ...(e.by ? { by: e.by } : {}) };
      case 'ally': return { t: e.t, k: 'ally', ...(e.way && { way: e.way }), ...met(e), ...(e.swarm && { swarm: e.swarm }), patternKo: e.pattern && PATTERN_NAMES[e.pattern], punish: e.punish, relay: e.relay, i: e.i, skill: swordSkillName(e.ss), dmg: e.dmg, m: e.m, ...(e.fx ? { fx: e.fx } : {}) };
      case 'read': return { t: e.t, k: 'read', who: e.who, skill: swordSkillName(e.ss) ?? '', n: e.n };
      case 'camp': return {
        t: e.t, k: 'camp', why: e.why, known: e.known, ...(e.setup && { setup: e.setup }), ...(e.fish && { fish: e.fish }),
        ...(e.cook && { cookKo: itemName(getRecipe(e.cook)?.output ?? '') }), ...(e.ate && { ateKo: itemName(e.ate) }),
        ...(e.caught && { caughtKo: itemName(e.caught) }), ...(e.over && { over: e.over }),
      };
      case 'sight': return { t: e.t, k: 'sight', nameKo: sightNames([e.id])[0] ?? '' };
      case 'chest': return { t: e.t, k: 'chest', how: e.how, nameKo: chestNames([e.id])[0] ?? '' };
      case 'kill': return { t: e.t, k: 'kill', h: e.h, effort: e.effort, col: e.col, drops: e.drops.map(itemName), xp: e.xp };
      default: return e;
    }
  });
  return {
    encounterId: id + '/' + b.at, slots: b.slots,
    at: new Date(b.at).toISOString(), phase: b.phase, dur: b.dur, h0: b.h0, maxHp: b.maxHp, ev: indexActions(ev),
    ...(b.party?.length && {
      party: b.party.map((p) => ({ name: p.nameKo, weapon: p.weapon, role: p.role, kind: p.kind, hp: p.hp, maxHp: p.maxHp, ...(p.style && { style: p.style, position: p.position }) })),
    }),
    ...(b.me && { me: b.me }),
  };
}

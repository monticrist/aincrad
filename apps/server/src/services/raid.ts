import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { attackNameKo, BALANCE, ENCOUNTERS, getDirective, getEncounter, getItem, getNpc, type DirectiveCategory } from '@aincrad/game-data';
import { bossAttackIds, normalizePolicy, plainBlow, raidFee, STARTING_POLICY, type Confidence, type Tactics } from '@aincrad/game-engine';
import {
  OPERATION_ZONES, WAVE_ZONES, floor1Template, ko, validateOperation, type MissionStep, type OperationPlan, type RaidOperationView, type RaidResponse, type RaidStrength, type RaidView,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, battles, characters, inventoryItems, parties, partyMembers, raids, worldFloors } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { eachInTurn } from '../turns.ts';
import { addEvent, audit } from './events.ts';
import { findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { knowledgeMap, requireFloor } from './knowledge.ts';
import { directiveUnlocked, directiveViews, encounterView, membershipOf } from './party.ts';
import { companiesOf, companiesView } from './companies.ts';
import { bossRoomTaken, launch, settleMembers, sharedKnowledge } from './battle.ts';
import { settleAccount } from './activity.ts';
import { agreedFee } from './companions.ts';
import { worksNow } from './standing.ts';
import { readNpcCareers } from './npcCareer.ts';
import { bookings, calledHome, dissolveRaid, isThin, partyCount, tellRaid } from './raidRoster.ts';
import { eveView, forgetWords } from './eve.ts';
import { floorCleared, hasCompletedBossQuest, requireStandingBoss } from './quests.ts';

const R = BALANCE.raid;
const K = ko.raid;
type PartyRow = typeof parties.$inferSelect;
export const isRaidCategory = (c: string) => (R.raidCategories as readonly string[]).includes(c);

/** The raid-owned categories of a directive set. */
const raidPart = (t: Tactics) => Object.fromEntries(Object.entries(t).filter(([c]) => isRaidCategory(c))) as Partial<Tactics>;
async function leaderTactics(tx: Db | Tx, leaderCharacterId: string) {
  const [p] = await tx.select({ tactics: parties.tactics }).from(parties)
    .where(and(eq(parties.leaderCharacterId, leaderCharacterId), sql`${parties.status} <> 'disbanded'`));
  return p?.tactics ?? null;
}

const bossEncounter = (floor: number) => ENCOUNTERS.find((e) => e.boss && e.floor === floor);

/* ------------------------------------------------------------ operation plan (R1) */

/** Party order used for lanes and for the authored template: the raid leader's party first, then by id. */
const fieldOrder = <T extends { id: string; leaderCharacterId: string }>(ps: T[], raidLeaderId: string) =>
  [...ps.filter((p) => p.leaderCharacterId === raidLeaderId), ...ps.filter((p) => p.leaderCharacterId !== raidLeaderId).sort((a, b) => (a.id < b.id ? -1 : 1))];

/** The live raid is the paced one (combat-1.9): guards come in waves through the inner passages. */
const waves = BALANCE.combat.calibration.enabled;
const operationZones = (encounterId: string) => {
  const zones = R.operation.enabled ? OPERATION_ZONES[encounterId] : undefined;
  return zones ? [...zones, ...(waves ? WAVE_ZONES[encounterId] ?? [] : [])] : null;
};

/** The plan that would run now: the leaders' edits for parties still in the raid, the template for the rest. */
function effectivePlan(stored: OperationPlan | null, partyIds: string[]): { plan: OperationPlan; isDefault: boolean } {
  const template = floor1Template(partyIds, { waves });
  if (!stored) return { plan: template, isDefault: true };
  const parties: OperationPlan['parties'] = {};
  for (const id of partyIds) {
    const steps = stored.parties[id] ?? template.parties[id];
    if (steps) parties[id] = steps;
  }
  return { plan: { version: 1, parties }, isDefault: false };
}

/** The parties of a raid in field order, and behind them the people of the towns in the order they were asked (A64). */
async function linedUp(db: Db | Tx, r: typeof raids.$inferSelect, ps: { id: string; leaderCharacterId: string }[]) {
  const towns = await companiesOf(db, r, ps.map((p) => p.id));
  return { towns, ids: [...fieldOrder(ps, r.leaderCharacterId).map((p) => p.id), ...towns.coming.map((c) => c.id)] };
}

const planContext = (encounterId: string, partyIds: string[]) => ({ partyIds, field: BALANCE.combat.field, zones: operationZones(encounterId) ?? [] });

/** A leader edits one party's missions: the raid leader any party's, a party leader only their own. */
export async function setRaidPlan(db: Db, accountId: string, partyId: string, steps: MissionStep[] | null) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m?.party.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, m.party.raidId)).for('no key update');
    if (!r || r.status === 'disbanded') throw new GameError('not_in_raid');
    if (r.status !== 'forming') throw new GameError('battle_running');
    if (!operationZones(r.encounterId)) throw new GameError('no_operation');
    const ps = await tx.select({ id: parties.id, leaderCharacterId: parties.leaderCharacterId }).from(parties).where(eq(parties.raidId, r.id));
    const { ids } = await linedUp(tx, r, ps);
    if (!ids.includes(partyId)) throw new GameError('invalid_request');
    if (r.leaderCharacterId !== ch.id && ps.find((p) => p.id === partyId)?.leaderCharacterId !== ch.id) throw new GameError('not_raid_leader');
    let plan: OperationPlan | null;
    if (steps === null) {
      // only the raid leader resets the whole plan to the template
      if (r.leaderCharacterId !== ch.id) throw new GameError('not_raid_leader');
      plan = null;
    } else {
      const cur = effectivePlan(r.plan ?? null, ids).plan;
      plan = { version: 1, parties: { ...cur.parties, [partyId]: steps } };
      // problems in the edited steps are refused now; a step of another party left waiting on a removed mission is
      // kept and shown, and blocks the start until someone fixes it (leaders edit in any order)
      const own = new Set(steps.map((s) => s.id));
      const issues = validateOperation(plan, planContext(r.encounterId, ids));
      if (issues.some((i) => !('missionId' in i) || own.has(i.missionId) || i.code === 'cycle' || i.code === 'duplicateMission')) throw new GameError('plan_invalid');
    }
    await tx.update(raids).set({ plan }).where(eq(raids.id, r.id));
    await audit(tx, accountId, 'raid.plan', { raidId: r.id, partyId, steps: steps?.length ?? null });
  });
}

/** The caller as the leader of a forming party (locked). */
async function leaderParty(tx: Tx, accountId: string) {
  const ch = await lockLivingCharacter(tx, accountId);
  const m = await membershipOf(tx, ch.id);
  if (!m) throw new GameError('not_in_party');
  const [p] = await tx.select().from(parties).where(eq(parties.id, m.party.id)).for('no key update');
  if (!p || p.status === 'disbanded') throw new GameError('not_in_party');
  if (p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
  return { ch, p };
}

export async function createRaid(db: Db, accountId: string, name: string) {
  const floor = (await findLivingCharacter(db, accountId))?.floor;
  return db.transaction(async (tx) => {
    if (floor !== undefined) await requireStandingBoss(tx, floor);
    const { ch, p } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (p.raidId) throw new GameError('in_raid');
    // moved on between the two reads: the boss looked at above is not the one here
    if (ch.floor !== floor) throw new GameError('other_floor');
    const enc = bossEncounter(ch.floor);
    if (!enc) throw new GameError('no_boss_yet');
    if (!(await hasCompletedBossQuest(tx, ch.id, enc.floor))) throw new GameError('quest_required');
    const [r] = await tx.insert(raids).values({ leaderCharacterId: ch.id, name, floor: enc.floor, encounterId: enc.id }).returning();
    await tx.update(parties).set({ raidId: r!.id }).where(eq(parties.id, p.id));
    await forgetWords(tx, p.id);
    await audit(tx, accountId, 'raid.create', { raidId: r!.id });
  });
}

export async function joinRaid(db: Db, accountId: string, raidId: string, now: Date) {
  const [target] = await db.select({ floor: raids.floor }).from(raids).where(eq(raids.id, raidId));
  if (!target) throw new GameError('not_found');
  return db.transaction(async (tx) => {
    await requireStandingBoss(tx, target.floor);
    const { ch, p } = await leaderParty(tx, accountId);
    await requireFloor(tx, ch, target.floor, 'not_found');
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (p.raidId) throw new GameError('in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, raidId)).for('no key update');
    if (!r || r.status === 'disbanded') throw new GameError('not_found');
    if (r.status !== 'forming') throw new GameError('battle_running');
    const ps = await tx.select({ id: parties.id }).from(parties).where(eq(parties.raidId, r.id));
    if (ps.length >= BALANCE.capacity.raidParties) throw new GameError('raid_full');
    // players have the first claim on a place: where all are taken, the town asked last stays at home (A64)
    const { coming } = await companiesOf(tx, r, ps.map((x) => x.id));
    const stays = ps.length + coming.length >= BALANCE.capacity.raidParties ? coming.at(-1)!.nameKo : null;
    // a joining party takes the raid's current raid-wide directives
    await tx.update(parties).set({ raidId: r.id, tactics: { ...p.tactics, ...raidPart(await leaderTactics(tx, r.leaderCharacterId) ?? p.tactics) } })
      .where(eq(parties.id, p.id));
    await forgetWords(tx, p.id);
    await addEvent(tx, r.leaderCharacterId, 'raid_joined', { party: p.name, ...(stays && { stays }) }, now);
  });
}

/** The raid leader asks a town along that stands by somebody in the raid, or lets it stay (A64). */
export async function askTown(db: Db, accountId: string, town: string, along: boolean) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const mine = await raidOfLeader(tx, ch.id);
    if (!mine) throw new GameError('not_raid_leader');
    const [r] = await tx.select().from(raids).where(eq(raids.id, mine.id)).for('no key update');
    if (r?.status !== 'forming') throw new GameError('battle_running');
    const ps = await tx.select({ id: parties.id }).from(parties).where(eq(parties.raidId, r.id));
    const { willing, coming } = await companiesOf(tx, r, ps.map((p) => p.id));
    const rest = coming.filter((c) => c.town !== town).map(({ id, town: t }) => ({ id, town: t }));
    if (along) {
      if (!willing.includes(town)) throw new GameError('town_unwilling');
      if (coming.some((c) => c.town === town)) return;
      if (ps.length + coming.length >= BALANCE.capacity.raidParties) throw new GameError('raid_full');
      rest.push({ id: randomUUID(), town });
    }
    await tx.update(raids).set({ companies: rest }).where(eq(raids.id, r.id));
    await audit(tx, accountId, 'raid.town', { raidId: r.id, town, along });
  });
}

/** The caller's own choice, for their own character: go for the Last Attack in the next raid, or fight as usual (A38). */
export async function setLastAttack(db: Db, accountId: string, seek: boolean) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m?.party.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select({ status: raids.status }).from(raids).where(eq(raids.id, m.party.raidId)).for('no key update');
    if (r?.status !== 'forming') throw new GameError('battle_running');
    // whoever has said by the fire that the last blow is theirs takes that back with it (A71)
    await tx.update(partyMembers).set({ seeksLast: seek, ...(!seek && m.member.words === 'last' && { words: null }) }).where(eq(partyMembers.characterId, ch.id));
  });
}

/** A party leader takes their party out; the raid leader leaving dissolves the raid. */
export async function leaveRaid(db: Db, accountId: string) {
  return db.transaction(async (tx) => {
    const { ch, p } = await leaderParty(tx, accountId);
    if (!p.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, p.raidId)).for('no key update');
    if (r && r.status === 'in_battle') throw new GameError('battle_running');
    if (r && r.leaderCharacterId === ch.id) await dissolveRaid(tx, r.id);
    else await tx.update(parties).set({ raidId: null }).where(eq(parties.id, p.id));
  });
}

async function raidOfLeader(tx: Db | Tx, characterId: string) {
  const [r] = await tx.select().from(raids).where(and(eq(raids.leaderCharacterId, characterId), sql`${raids.status} <> 'disbanded'`));
  return r ?? null;
}

async function raidLeaderAccounts(db: Db | Tx, raidId: string) {
  return (await db.select({ accountId: characters.accountId }).from(parties).innerJoin(characters, eq(characters.id, parties.leaderCharacterId))
    .where(eq(parties.raidId, raidId))).map((x) => x.accountId);
}

export async function setRaidDirective(db: Db, accountId: string, category: DirectiveCategory, directiveId: string) {
  if (!isRaidCategory(category)) throw new GameError('invalid_request');
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const r = await raidOfLeader(tx, ch.id);
    if (!r) throw new GameError('not_raid_leader');
    if (r.status !== 'forming') throw new GameError('battle_running');
    const def = getDirective(category, directiveId);
    if (!def) throw new GameError('invalid_request');
    const enc = getEncounter(r.encounterId)!;
    if (!directiveUnlocked(def, enc, await sharedKnowledge(tx, await raidLeaderAccounts(tx, r.id), enc))) throw new GameError('directive_locked');
    await tx.update(parties).set({ tactics: sql`${parties.tactics} || ${JSON.stringify({ [category]: directiveId })}::jsonb` }).where(eq(parties.raidId, r.id));
  });
}

/* ------------------------------------------------------------ booking the boss room (A41) */

const B = R.booking;
const MIN = 60_000;
const SLOT = B.slotMinutes * MIN, NOTICE = B.noticeMinutes * MIN, GRACE = B.graceMinutes * MIN;

/** The slots that can be booked right now, first and last. */
const bookable = (now: Date) => ({
  from: Math.ceil((now.getTime() + NOTICE) / SLOT) * SLOT,
  to: Math.floor((now.getTime() + B.horizonDays * 24 * 60 * MIN) / SLOT) * SLOT,
});

/** The raid leader books the hour their raid sets out, or gives it back (null). One raid a slot, first come first served. */
export async function bookRaid(db: Db, accountId: string, startsAt: Date | null, now: Date) {
  const leader = await findLivingCharacter(db, accountId);
  if (!leader) throw new GameError('no_character');
  const r0 = await raidOfLeader(db, leader.id);
  // a raid called off because the boss fell: say that, not that there is no raid
  if (!r0) throw new GameError(await floorCleared(db, leader.floor) ? 'boss_defeated' : 'not_raid_leader');
  if (startsAt) {
    const { from, to } = bookable(now), at = startsAt.getTime();
    if (at % SLOT !== 0 || at < from || at > to) throw new GameError('slot_invalid');
  }
  return db.transaction(async (tx) => {
    await requireStandingBoss(tx, r0.floor);
    const ch = await lockLivingCharacter(tx, accountId);
    const [r] = await tx.select().from(raids).where(eq(raids.id, r0.id)).for('no key update');
    if (!r || r.leaderCharacterId !== ch.id || r.status === 'disbanded') throw new GameError('not_raid_leader');
    if (r.status !== 'forming') throw new GameError('battle_running');
    if (startsAt?.getTime() === r.startsAt?.getTime()) return;
    if (startsAt && (await bookings(tx, r.encounterId)).some((x) => x.raidId !== r.id && x.startsAt === startsAt.toISOString())) throw new GameError('slot_taken');
    // two leaders reaching for the same slot at once: the unique index lets one of them have it (errors.ts)
    await tx.update(raids).set({ startsAt }).where(eq(raids.id, r.id));
    await tellRaid(tx, r.id, startsAt ? 'raid_booked' : 'raid_unbooked', { raid: r.name, ...(startsAt ? { startsAt: startsAt.toISOString() } : {}) }, now);
    await audit(tx, accountId, 'raid.book', { raidId: r.id, startsAt: startsAt?.toISOString() ?? null });
  });
}

/**
 * The appointment holds whether or not anyone is watching (worker + lazy reads): members still out hunting are called
 * home in time, and the raids whose hour has come set out by themselves.
 */
export async function keepAppointments(db: Db, now: Date) {
  const called = eachInTurn(await calledHome(db, now), ({ accountId }) => settleAccount(db, accountId, now));
  // whoever cannot be called home keeps no raid from setting out
  await called.catch(() => undefined);
  const due = await db.select({ id: raids.id }).from(raids).where(and(eq(raids.status, 'forming'), lte(raids.startsAt, now))).orderBy(asc(raids.startsAt));
  await eachInTurn(due, ({ id }) => depart(db, id, now));
  await called;
}

type Lapse = 'late' | 'room' | 'leader';

/**
 * One raid sets out: every party that is ready goes in, the others stay behind. Without the raid leader's own party, or
 * long after its hour (the server was down), the raid stays home and has to book again.
 */
async function depart(db: Db, raidId: string, now: Date): Promise<{ battleId: string } | { lapsed: Lapse } | null> {
  const [r0] = await db.select().from(raids).where(eq(raids.id, raidId));
  if (!r0) return null;
  const partyIds = async (d: Db | Tx) => (await d.select({ id: parties.id }).from(parties).where(eq(parties.raidId, raidId))).map((x) => x.id);
  await settleMembers(db, await partyIds(db), now);
  const occupied = await bossRoomTaken(db, r0.encounterId, now);
  return db.transaction(async (tx) => {
    // floor, characters, parties, raid: the same order as a leader joining or leaving, so nobody waits in a circle
    await tx.select({ floor: worldFloors.floor }).from(worldFloors).where(eq(worldFloors.floor, r0.floor)).for('share');
    const ids = await partyIds(tx);
    const ms = ids.length ? await tx.select({ id: partyMembers.characterId }).from(partyMembers).where(and(inArray(partyMembers.partyId, ids), isNotNull(partyMembers.characterId))) : [];
    const them = inArray(characters.id, ms.map((x) => x.id!));
    if (ms.length) await tx.select({ id: characters.id }).from(characters).where(them).orderBy(characters.id).for('no key update');
    const ps = await tx.select().from(parties).where(eq(parties.raidId, raidId)).orderBy(asc(parties.id)).for('no key update');
    const [r] = await tx.select().from(raids).where(eq(raids.id, raidId)).for('no key update');
    // called off, moved, or sent out by another request in the meantime
    if (r?.status !== 'forming' || !r.startsAt || r.startsAt > now) return null;
    // town is where everyone recovers, as after a hunt or in training: they have been there since the notice at least
    if (ms.length) await tx.update(characters).set({ hp: characters.maxHp }).where(and(them, eq(characters.status, 'alive')));
    const ready = await partyReadiness(tx, ps, r.floor);
    const goes = (p: PartyRow | undefined) => Boolean(p && !ready.get(p.id)!.whyKo);
    const own = ps.find((p) => p.leaderCharacterId === r.leaderCharacterId);
    const lapsed: Lapse | null = now.getTime() - r.startsAt.getTime() > GRACE ? 'late' : occupied ? 'room' : goes(own) ? null : 'leader';
    if (lapsed) {
      await tx.update(raids).set({ startsAt: null }).where(eq(raids.id, r.id));
      await tellRaid(tx, r.id, 'raid_lapsed', { raid: r.name, why: lapsed }, now);
      return { lapsed };
    }
    for (const p of ps.filter((x) => !goes(x))) {
      await tellRaid(tx, r.id, 'raid_left_behind', { raid: r.name, why: ready.get(p.id)!.whyKo }, now, p.id);
      await tx.update(parties).set({ raidId: null }).where(eq(parties.id, p.id));
    }
    // the raid leader's party goes first (it fields the first lane); every party fights under the raid-wide directives
    const ordered = [own!, ...ps.filter((p) => p !== own && goes(p))].map((p, _i, all) => ({ ...p, tactics: { ...p.tactics, ...raidPart(all[0]!.tactics) } }));
    const going = ordered.map((p) => p.id);
    // those who died before the raid set out are no longer anyone's party members
    const dead = await tx.select({ id: characters.id }).from(characters).innerJoin(partyMembers, eq(partyMembers.characterId, characters.id))
      .where(and(inArray(partyMembers.partyId, going), eq(characters.status, 'dead')));
    if (dead.length) await tx.delete(partyMembers).where(inArray(partyMembers.characterId, dead.map((x) => x.id)));
    // a town comes for somebody: they have to be among those who go
    const { coming } = await companiesOf(tx, r, going);
    const line = [...going, ...coming.map((c) => c.id)];
    const enc = getEncounter(r.encounterId)!;
    let operation: OperationPlan | undefined;
    if (operationZones(enc.id)) {
      operation = effectivePlan(r.plan ?? null, line).plan;
      // a plan that leans on a party left behind cannot run: the basic one does
      if (validateOperation(operation, planContext(enc.id, line)).length) operation = effectivePlan(null, line).plan;
    }
    const [leader] = await tx.select({ accountId: characters.accountId }).from(characters).where(eq(characters.id, r.leaderCharacterId));
    const battleId = await launch(tx, leader!.accountId, ordered, enc, r.id, now, { ...(operation && { operation }), companies: coming });
    await tx.update(raids).set({ status: 'in_battle' }).where(eq(raids.id, r.id));
    return { battleId };
  });
}

/** Dev only: the caller's raid sets out now, whatever the timetable says. */
export async function devDepart(db: Db, accountId: string, now: Date) {
  const leader = await findLivingCharacter(db, accountId);
  const r = leader && await raidOfLeader(db, leader.id);
  if (!r) throw new GameError('not_raid_leader');
  if (r.status !== 'forming') throw new GameError('battle_running');
  await db.update(raids).set({ startsAt: now }).where(eq(raids.id, r.id));
  const out = await depart(db, r.id, now);
  if (!out || 'lapsed' in out) throw new GameError(out?.lapsed === 'room' ? 'battle_running' : 'party_not_ready');
  return out.battleId;
}

/* ------------------------------------------------------------ view */

export async function raidResponse(db: Db, accountId: string, now: Date): Promise<RaidResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const m = await membershipOf(db, ch.id);
  const isPartyLeader = m?.party.leaderCharacterId === ch.id;
  const raid = m?.party.raidId ? await raidView(db, m.party.raidId, ch.id, m.party.id, now) : null;
  // the raid one has joined stays at hand wherever one goes meanwhile; else this is about the floor one stands on (A43)
  const floor = raid?.floor ?? ch.floor;
  const cleared = await floorCleared(db, floor);
  const questDone = await hasCompletedBossQuest(db, ch.id, floor);
  const enc = bossEncounter(floor);
  const slots = bookable(now);
  const open = await db.select({ id: raids.id, name: raids.name, leader: characters.name, startsAt: raids.startsAt, n: partyCount }).from(raids).innerJoin(characters, eq(characters.id, raids.leaderCharacterId))
    .where(and(eq(raids.status, 'forming'), eq(raids.floor, floor))).orderBy(sql`${raids.startsAt} asc nulls last`, desc(raids.createdAt)).limit(20);
  const createBlockedKo = cleared ? K.floorCleared : !enc ? K.noBoss : !m ? K.needParty : !isPartyLeader ? K.needPartyLeader : !questDone ? K.needQuest : null;
  const joinBlockedKo = !m ? K.needParty : !isPartyLeader ? K.needPartyLeader : null;
  return {
    floor, hasBoss: Boolean(enc), raid,
    openRaids: open.filter((o) => o.id !== raid?.id).map((o) => ({
      id: o.id, name: o.name, leaderName: o.leader, parties: o.n, maxParties: BALANCE.capacity.raidParties, startsAt: o.startsAt?.toISOString() ?? null,
    })),
    createBlockedKo, joinBlockedKo, floorCleared: cleared,
    timetable: cleared || !enc ? null : {
      slotMinutes: B.slotMinutes, noticeMinutes: B.noticeMinutes, from: new Date(slots.from).toISOString(), to: new Date(slots.to).toISOString(),
      booked: await bookings(db, enc.id),
    },
  };
}

/** How a raid of so many stands before this boss: it is standing, so whoever has gone in has lost. */
async function strengthOf(db: Db, encounterId: string, people: number): Promise<RaidStrength> {
  const size = sql<number>`(${battles.result}->'raid'->>'people')::int`;
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(battles)
    .where(and(eq(battles.encounterId, encounterId), inArray(battles.status, ['lost', 'withdrawn', 'timeout']), sql`${size} <= ${people}`));
  return { people, full: BALANCE.capacity.raidMembers, thin: isThin(people), lostAlike: row?.n ?? 0 };
}

const BAND = { hurts: 0.2, half: 0.45 };
/**
 * What the boss's attacks would take from this character (none it does not know of its own). An attack that has only been seen is
 * told in words, a better known one to the nearest 5 %; whether it goes past one's own line follows from what is told.
 */
function blowsOf(c: typeof characters.$inferSelect, armor: number, monsterId: string, known: Record<string, Confidence>): RaidView['blows'] {
  const retreatAt = Math.max(10, normalizePolicy(c.huntingPolicy ?? STARTING_POLICY).retreatAt);
  const all = bossAttackIds(monsterId).flatMap((id) => {
    const sure = known[`monster:${monsterId}:ability:${id}`], dmg = sure ? plainBlow(monsterId, id, armor) : null;
    return dmg === null ? [] : [{ nameKo: attackNameKo(monsterId, id) ?? id, sure, part: dmg / c.maxHp }];
  }).sort((a, b) => b.part - a.part);
  return { retreatAt, known: all.map(({ nameKo, sure, part }) => {
    const band = part >= BAND.half ? 'half' : part >= BAND.hurts ? 'hurts' : 'light', share = sure === 'observed' ? null : Math.max(5, Math.round(part * 20) * 5);
    return { nameKo, share, band, over: (share ?? { light: 0, hurts: BAND.hurts * 100, half: BAND.half * 100 }[band]) >= retreatAt };
  }) };
}

async function raidView(db: Db, raidId: string, meId: string, myPartyId: string, now: Date): Promise<RaidView | null> {
  const [r] = await db.select().from(raids).where(eq(raids.id, raidId));
  if (!r || r.status === 'disbanded') return null;
  const ps = await db.select({ p: parties, leaderName: characters.name, leaderAccount: characters.accountId }).from(parties)
    .innerJoin(characters, eq(characters.id, parties.leaderCharacterId)).where(eq(parties.raidId, r.id)).orderBy(asc(parties.createdAt));
  if (!ps.length) return null; // dissolved between the two questions
  const enc = getEncounter(r.encounterId)!;
  const [me] = await db.select().from(characters).where(eq(characters.id, meId)), viewer = me!.accountId;
  const [coat] = await db.select({ itemId: inventoryItems.itemId }).from(inventoryItems).where(and(eq(inventoryItems.characterId, meId), eq(inventoryItems.equippedSlot, 'armor')));
  const known = await knowledgeMap(db, viewer, ['monster:', `town:f${r.floor}-`]);
  const seen = Object.fromEntries([...known].filter(([id]) => id.startsWith('monster:')).map(([id, f]) => [id, f.confidence]));
  const shared = await sharedKnowledge(db, ps.map((x) => x.leaderAccount), enc);
  const ready = await partyReadiness(db, ps.map((x) => x.p), r.floor);
  const leaderParty = ps.find((x) => x.p.leaderCharacterId === r.leaderCharacterId)?.p;
  const [running] = await db.select({ id: battles.id }).from(battles).where(and(eq(battles.raidId, r.id), eq(battles.status, 'running'))).limit(1);
  const [mine] = await db.select({ seeks: partyMembers.seeksLast }).from(partyMembers).where(eq(partyMembers.characterId, meId));
  const { ids, towns } = await linedUp(db, r, ps.map((x) => x.p));
  let operation: RaidOperationView | null = null;
  const zones = operationZones(r.encounterId);
  if (zones) {
    const eff = effectivePlan(r.plan ?? null, ids);
    const isRaidLeader = r.leaderCharacterId === meId;
    operation = {
      plan: eff.plan, isDefault: eff.isDefault, zones: zones.map((z) => ({ ...z })),
      editLockKo: Object.fromEntries(ids.map((id) => [id,
        r.status !== 'forming' ? ko.operation.planLocked : isRaidLeader || ps.find((x) => x.p.id === id)?.p.leaderCharacterId === meId ? null : ko.operation.planLeaderOnly])),
      issues: validateOperation(eff.plan, planContext(r.encounterId, ids)),
    };
  }
  return {
    id: r.id, name: r.name, floor: r.floor, status: r.status, isRaidLeader: r.leaderCharacterId === meId,
    isPartyLeader: ps.some((x) => x.p.leaderCharacterId === meId),
    parties: [...ps.map((x) => ({
      id: x.p.id, name: x.p.name, leaderName: x.leaderName, members: ready.get(x.p.id)?.members ?? 0, notReadyKo: ready.get(x.p.id)?.whyKo ?? null,
      isMine: x.p.id === myPartyId, isRaidLeaderParty: x.p.leaderCharacterId === r.leaderCharacterId,
    })), ...towns.coming.map((c) => ({
      company: true as const, id: c.id, name: c.nameKo, leaderName: c.people[0]!.nameKo, members: c.people.length, notReadyKo: null, isMine: false, isRaidLeaderParty: false,
    }))],
    maxParties: BALANCE.capacity.raidParties,
    ...companiesView(towns, (id) => known.has(id)),
    strength: await strengthOf(db, enc.id, [...ready.values()].reduce((n, p) => n + p.members, 0) + towns.coming.reduce((n, c) => n + c.people.length, 0)),
    encounter: encounterView(enc, seen),
    blows: blowsOf(me!, getItem(coat?.itemId ?? '')?.armor?.def ?? 0, enc.enemies[0]!.monsterId, seen),
    directives: directiveViews(leaderParty?.tactics ?? ps[0]!.p.tactics, enc, shared).filter((d) => isRaidCategory(d.category)),
    battleId: running?.id ?? null,
    startsAt: r.startsAt?.toISOString() ?? null,
    operation,
    seeksLast: mine?.seeks ?? false,
    eve: await eveView(db, r, fieldOrder(ps.map((x) => x.p), r.leaderCharacterId), towns, { id: meId, accountId: viewer, partyId: myPartyId }, now),
  };
}

/**
 * Why a party would be left behind if the raid set out now (null: it goes). A member who is hunting is called back in
 * time and rests in town, so that only counts at the hour itself; the dead no longer count at all, unless they lead.
 */
async function partyReadiness(db: Db | Tx, ps: PartyRow[], floor: number) {
  const out = new Map<string, { members: number; whyKo: string | null }>();
  if (ps.length === 0) return out;
  const W = K.notReadyWhy;
  const ms = await db.select({ m: partyMembers, c: characters }).from(partyMembers)
    .leftJoin(characters, eq(characters.id, partyMembers.characterId)).where(inArray(partyMembers.partyId, ps.map((p) => p.id)));
  const ids = ms.flatMap((x) => (x.c ? [x.c.id] : []));
  const [hunting, armed, careers, works] = await Promise.all([
    ids.length ? db.select({ id: activities.characterId }).from(activities).where(and(inArray(activities.characterId, ids), eq(activities.type, 'hunting'))) : [],
    ids.length ? db.select({ id: inventoryItems.characterId }).from(inventoryItems).where(and(inArray(inventoryItems.characterId, ids), eq(inventoryItems.equippedSlot, 'weapon'))) : [],
    readNpcCareers(db), worksNow(db, floor),
  ]);
  for (const p of ps) {
    const all = ms.filter((x) => x.m.partyId === p.id), alive = all.filter((x) => x.c?.status !== 'dead');
    const leader = alive.find((x) => x.c?.id === p.leaderCharacterId)?.c;
    const fee = raidFee(alive.reduce((n, x) => n + agreedFee(x.m, careers), 0), works);
    const players = alive.flatMap((x) => (x.c ? [x.c] : []));
    const whyKo = !leader ? W.leader
      : alive.length > BALANCE.capacity.partyMembers ? W.size
        : alive.some((x) => x.m.npcId && careers.get(x.m.npcId)?.activity === 'dead') ? W.npc
          : players.some((c) => hunting.some((h) => h.id === c.id)) ? W.hunting
            : players.some((c) => !armed.some((x) => x.id === c.id)) ? W.weapon
              : leader.col < fee ? W.fee : null;
    out.set(p.id, { members: all.length, whyKo });
  }
  return out;
}

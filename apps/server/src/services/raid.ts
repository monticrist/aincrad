import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS, getDirective, getEncounter, type DirectiveCategory } from '@aincrad/game-data';
import type { Tactics } from '@aincrad/game-engine';
import {
  OPERATION_ZONES, WAVE_ZONES, floor1Template, ko, validateOperation, type MissionStep, type OperationPlan, type RaidOperationView, type RaidResponse, type RaidView,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, battles, characters, parties, partyMembers, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { addEvent, audit } from './events.ts';
import { findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { knowledgeMap } from './knowledge.ts';
import { directiveUnlocked, directiveViews, encounterView, membershipOf } from './party.ts';
import { launch, settleMembers, sharedKnowledge } from './battle.ts';
import { floorCleared, hasCompletedBossQuest } from './quests.ts';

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

const planContext = (encounterId: string, partyIds: string[]) => ({ partyIds, field: BALANCE.combat.field, zones: operationZones(encounterId) ?? [] });

/** A leader edits one party's missions: the raid leader any party's, a party leader only their own. */
export async function setRaidPlan(db: Db, accountId: string, partyId: string, steps: MissionStep[] | null) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m?.party.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, m.party.raidId)).for('update');
    if (!r || r.status === 'disbanded') throw new GameError('not_in_raid');
    if (r.status !== 'forming') throw new GameError('battle_running');
    if (!operationZones(r.encounterId)) throw new GameError('no_operation');
    const ps = await tx.select({ id: parties.id, leaderCharacterId: parties.leaderCharacterId }).from(parties).where(eq(parties.raidId, r.id));
    const target = ps.find((p) => p.id === partyId);
    if (!target) throw new GameError('invalid_request');
    if (r.leaderCharacterId !== ch.id && target.leaderCharacterId !== ch.id) throw new GameError(target.leaderCharacterId === ch.id ? 'not_leader' : 'not_raid_leader');
    const ids = fieldOrder(ps, r.leaderCharacterId).map((p) => p.id);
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
  const [p] = await tx.select().from(parties).where(eq(parties.id, m.party.id)).for('update');
  if (!p || p.status === 'disbanded') throw new GameError('not_in_party');
  if (p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
  return { ch, p };
}

export async function createRaid(db: Db, accountId: string, name: string) {
  return db.transaction(async (tx) => {
    const { ch, p } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (p.raidId) throw new GameError('in_raid');
    const enc = bossEncounter(ch.floor);
    if (!enc) throw new GameError('not_found');
    if (await floorCleared(tx, enc.floor)) throw new GameError('boss_defeated');
    if (!(await hasCompletedBossQuest(tx, ch.id, enc.floor))) throw new GameError('quest_required');
    const [r] = await tx.insert(raids).values({ leaderCharacterId: ch.id, name, floor: enc.floor, encounterId: enc.id }).returning();
    await tx.update(parties).set({ raidId: r!.id }).where(eq(parties.id, p.id));
    await audit(tx, accountId, 'raid.create', { raidId: r!.id });
  });
}

export async function joinRaid(db: Db, accountId: string, raidId: string) {
  return db.transaction(async (tx) => {
    const { p } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (p.raidId) throw new GameError('in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, raidId)).for('update');
    if (!r || r.status === 'disbanded') throw new GameError('not_found');
    if (r.status !== 'forming') throw new GameError('battle_running');
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(parties).where(and(eq(parties.raidId, r.id), eq(parties.status, 'forming')));
    if ((n?.n ?? 0) >= BALANCE.capacity.raidParties) throw new GameError('raid_full');
    // a joining party takes the raid's current raid-wide directives
    await tx.update(parties).set({ raidId: r.id, tactics: { ...p.tactics, ...raidPart(await leaderTactics(tx, r.leaderCharacterId) ?? p.tactics) } })
      .where(eq(parties.id, p.id));
    await addEvent(tx, r.leaderCharacterId, 'raid_joined', { party: p.name });
  });
}

/** The caller's own choice, for their own character: go for the Last Attack in the next raid, or fight as usual (A38). */
export async function setLastAttack(db: Db, accountId: string, seek: boolean) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m?.party.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select({ status: raids.status }).from(raids).where(eq(raids.id, m.party.raidId)).for('update');
    if (r?.status !== 'forming') throw new GameError('battle_running');
    await tx.update(partyMembers).set({ seeksLast: seek }).where(eq(partyMembers.characterId, ch.id));
  });
}

/** A party leader takes their party out; the raid leader leaving dissolves the raid. */
export async function leaveRaid(db: Db, accountId: string) {
  return db.transaction(async (tx) => {
    const { ch, p } = await leaderParty(tx, accountId);
    if (!p.raidId) throw new GameError('not_in_raid');
    const [r] = await tx.select().from(raids).where(eq(raids.id, p.raidId)).for('update');
    if (r && r.status === 'in_battle') throw new GameError('battle_running');
    if (r && r.leaderCharacterId === ch.id) {
      await tx.update(raids).set({ status: 'disbanded' }).where(eq(raids.id, r.id));
      await tx.update(parties).set({ raidId: null }).where(eq(parties.raidId, r.id));
    } else await tx.update(parties).set({ raidId: null }).where(eq(parties.id, p.id));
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

export async function startRaid(db: Db, accountId: string, now: Date) {
  const leader = await findLivingCharacter(db, accountId);
  if (!leader) throw new GameError('no_character');
  const r0 = await raidOfLeader(db, leader.id);
  if (!r0) throw new GameError('not_raid_leader');
  const ids = (await db.select({ id: parties.id }).from(parties).where(eq(parties.raidId, r0.id))).map((x) => x.id);
  await settleMembers(db, ids, now);
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [r] = await tx.select().from(raids).where(eq(raids.id, r0.id)).for('update');
    if (!r || r.leaderCharacterId !== ch.id || r.status === 'disbanded') throw new GameError('not_raid_leader');
    if (r.status !== 'forming') throw new GameError('battle_running');
    const enc = getEncounter(r.encounterId)!;
    if (await floorCleared(tx, enc.floor)) throw new GameError('boss_defeated');
    const ps = await tx.select().from(parties).where(eq(parties.raidId, r.id)).orderBy(asc(parties.id)).for('update');
    if (ps.some((p) => p.status !== 'forming')) throw new GameError('battle_running');
    // the raid leader's party goes first (it fields the first lane)
    const ordered = [...ps.filter((p) => p.leaderCharacterId === ch.id), ...ps.filter((p) => p.leaderCharacterId !== ch.id)]
      // every party fights under the raid leader's raid-wide directives
      .map((p, _i, all) => ({ ...p, tactics: { ...p.tactics, ...raidPart(all[0]!.tactics) } }));
    let operation: OperationPlan | undefined;
    if (operationZones(enc.id)) {
      const ids = ordered.map((p) => p.id);
      const eff = effectivePlan(r.plan ?? null, ids).plan;
      if (validateOperation(eff, planContext(enc.id, ids)).length) throw new GameError('plan_invalid');
      operation = eff;
    }
    const id = await launch(tx, accountId, ordered, enc, r.id, now, operation ? { operation } : {});
    await tx.update(raids).set({ status: 'in_battle' }).where(eq(raids.id, r.id));
    return id;
  });
}

/* ------------------------------------------------------------ view */

export async function raidResponse(db: Db, accountId: string): Promise<RaidResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const m = await membershipOf(db, ch.id);
  const cleared = await floorCleared(db, ch.floor);
  const questDone = await hasCompletedBossQuest(db, ch.id, ch.floor);
  const isPartyLeader = m?.party.leaderCharacterId === ch.id;
  let raid: RaidView | null = null;
  if (m?.party.raidId) raid = await raidView(db, m.party.raidId, ch.id, m.party.id);
  const open = await db.select({
    id: raids.id, name: raids.name, leader: characters.name,
    n: sql<number>`(select count(*)::int from parties p where p.raid_id = ${raids.id} and p.status <> 'disbanded')`,
  }).from(raids).innerJoin(characters, eq(characters.id, raids.leaderCharacterId))
    .where(and(eq(raids.status, 'forming'), eq(raids.floor, ch.floor))).orderBy(desc(raids.createdAt)).limit(20);
  const createBlockedKo = cleared ? K.floorCleared : !m ? K.needParty : !isPartyLeader ? K.needPartyLeader : !questDone ? K.needQuest : null;
  const joinBlockedKo = !m ? K.needParty : !isPartyLeader ? K.needPartyLeader : null;
  return {
    raid,
    openRaids: open.filter((o) => o.id !== raid?.id).map((o) => ({ id: o.id, name: o.name, leaderName: o.leader, parties: o.n, maxParties: BALANCE.capacity.raidParties })),
    createBlockedKo, joinBlockedKo, floorCleared: cleared,
  };
}

async function raidView(db: Db, raidId: string, meId: string, myPartyId: string): Promise<RaidView | null> {
  const [r] = await db.select().from(raids).where(eq(raids.id, raidId));
  if (!r || r.status === 'disbanded') return null;
  const ps = await db.select({ p: parties, leaderName: characters.name, leaderAccount: characters.accountId }).from(parties)
    .innerJoin(characters, eq(characters.id, parties.leaderCharacterId)).where(eq(parties.raidId, r.id)).orderBy(asc(parties.createdAt));
  const enc = getEncounter(r.encounterId)!;
  const viewer = (await db.select({ accountId: characters.accountId }).from(characters).where(eq(characters.id, meId)))[0]!.accountId;
  const all = await knowledgeMap(db, viewer, ['monster:']);
  const known = Object.fromEntries([...all].map(([id, f]) => [id, f.confidence]));
  const shared = await sharedKnowledge(db, ps.map((x) => x.leaderAccount), enc);
  const ready = await partyReadiness(db, ps.map((x) => x.p));
  const leaderParty = ps.find((x) => x.p.leaderCharacterId === r.leaderCharacterId)?.p;
  const [running] = await db.select({ id: battles.id }).from(battles).where(and(eq(battles.raidId, r.id), eq(battles.status, 'running'))).limit(1);
  const [mine] = await db.select({ seeks: partyMembers.seeksLast }).from(partyMembers).where(eq(partyMembers.characterId, meId));
  let operation: RaidOperationView | null = null;
  const zones = operationZones(r.encounterId);
  if (zones) {
    const ids = fieldOrder(ps.map((x) => x.p), r.leaderCharacterId).map((p) => p.id);
    const eff = effectivePlan(r.plan ?? null, ids);
    const isRaidLeader = r.leaderCharacterId === meId;
    operation = {
      plan: eff.plan, isDefault: eff.isDefault, zones: zones.map((z) => ({ ...z })),
      editLockKo: Object.fromEntries(ps.map((x) => [x.p.id,
        r.status !== 'forming' ? ko.operation.planLocked : isRaidLeader || x.p.leaderCharacterId === meId ? null : ko.operation.planLeaderOnly])),
      issues: validateOperation(eff.plan, planContext(r.encounterId, ids)),
    };
  }
  return {
    id: r.id, name: r.name, status: r.status, isRaidLeader: r.leaderCharacterId === meId,
    isPartyLeader: ps.some((x) => x.p.leaderCharacterId === meId),
    parties: ps.map((x) => ({
      id: x.p.id, name: x.p.name, leaderName: x.leaderName, members: ready.get(x.p.id)?.members ?? 0, ready: ready.get(x.p.id)?.ready ?? false,
      isMine: x.p.id === myPartyId, isRaidLeaderParty: x.p.leaderCharacterId === r.leaderCharacterId,
    })),
    maxParties: BALANCE.capacity.raidParties,
    encounter: encounterView(enc, known),
    directives: directiveViews(leaderParty?.tactics ?? ps[0]!.p.tactics, enc, shared).filter((d) => isRaidCategory(d.category)),
    battleId: running?.id ?? null,
    operation,
    seeksLast: mine?.seeks ?? false,
  };
}

async function partyReadiness(db: Db, ps: PartyRow[]) {
  const out = new Map<string, { members: number; ready: boolean }>();
  if (ps.length === 0) return out;
  const ms = await db.select({ partyId: partyMembers.partyId, c: characters }).from(partyMembers)
    .leftJoin(characters, eq(characters.id, partyMembers.characterId)).where(inArray(partyMembers.partyId, ps.map((p) => p.id)));
  const ids = ms.flatMap((x) => (x.c ? [x.c.id] : []));
  const hunting = ids.length ? (await db.select({ id: activities.characterId }).from(activities).where(and(inArray(activities.characterId, ids), eq(activities.type, 'hunting')))).map((x) => x.id) : [];
  for (const p of ps) {
    const mine = ms.filter((x) => x.partyId === p.id);
    const ok = mine.every((x) => !x.c || (x.c.status === 'alive' && !hunting.includes(x.c.id) && x.c.hp >= x.c.maxHp * BALANCE.combat.minHpToStart));
    out.set(p.id, { members: mine.length, ready: ok });
  }
  return out;
}


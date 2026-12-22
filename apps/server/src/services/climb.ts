import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS } from '@aincrad/game-data';
import { climbPoints, fieldLimits, fieldXpScale, raidMerit, type Contribution } from '@aincrad/game-engine';
import type { ClimbAttemptView, ClimbResponse, ClimbStandingView, FloorLimitsView, MonumentView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { battles, characters, climbMerits, firstDiscoveries, floorClears, raids, worldFloors, type BattleResult, type FloorClearRecord } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter } from './characters.ts';

const C = BALANCE.climb;

/* ------------------------------------------------------------ what counts (A39) */

/** Cells and facts nobody had recorded before, on a floor whose boss still stands. Returns how many were first. */
export async function recordDiscoveries(tx: Tx, characterId: string, floor: number, fragmentIds: string[], at: Date): Promise<number> {
  if (fragmentIds.length === 0 || !(await bossStands(tx, floor))) return 0;
  // in a fixed order, so two hunts recording the same ground never wait on each other
  const first = await tx.insert(firstDiscoveries).values([...new Set(fragmentIds)].sort().map((fragmentId) => ({ fragmentId, floor, characterId, foundAt: at })))
    .onConflictDoNothing().returning({ id: firstDiscoveries.fragmentId });
  if (first.length) await addMerit(tx, floor, characterId, { discoveries: first.length }, at);
  return first.length;
}

export async function bossStands(db: Db | Tx, floor: number) {
  const [f] = await db.select({ state: worldFloors.state, at: worldFloors.bossDefeatedAt }).from(worldFloors).where(eq(worldFloors.floor, floor));
  return Boolean(f) && f!.state !== 'locked' && !f!.at;
}

/** A finished raid on a boss that still stood when it ended: each player's best attempt counts, never their sum. */
export async function recordRaid(
  tx: Tx, floor: number, raid: NonNullable<BattleResult['raid']>, fighters: { characterId: string; unitId: string }[], won: boolean, at: Date,
) {
  for (const f of [...fighters].sort((a, b) => (a.characterId < b.characterId ? -1 : 1))) {
    await addMerit(tx, floor, f.characterId, {
      raidPoints: raidMerit(raid.contributions[f.unitId]?.score ?? 0, raid.bossHpLeft), raids: 1, cleared: won,
      lastAttack: raid.lastAttack?.characterId === f.characterId,
    }, at);
  }
}

async function addMerit(tx: Tx, floor: number, characterId: string, m: Partial<Omit<typeof climbMerits.$inferInsert, 'floor' | 'characterId' | 'updatedAt'>>, at: Date) {
  await tx.insert(climbMerits).values({ floor, characterId, ...m, updatedAt: at }).onConflictDoUpdate({
    target: [climbMerits.floor, climbMerits.characterId],
    set: {
      discoveries: sql`${climbMerits.discoveries} + excluded.discoveries`, raids: sql`${climbMerits.raids} + excluded.raids`,
      raidPoints: sql`greatest(${climbMerits.raidPoints}, excluded.raid_points)`,
      cleared: sql`${climbMerits.cleared} or excluded.cleared`, lastAttack: sql`${climbMerits.lastAttack} or excluded.last_attack`, updatedAt: at,
    },
  });
}

/** What the boss's bonus Col comes to for this part in the raid. An average member gets exactly the authored amount. */
export function bonusFor(bonusCol: number, c: Contribution | undefined): number {
  return Math.round(bonusCol * (1 - C.colByContribution + C.colByContribution * Math.min(C.contributionCap, c?.score ?? 1)));
}

/** The Monument of Swordsmen: written once, by the raid whose victory opened the floor above (A40). */
export async function engrave(
  tx: Tx, floor: number, battle: { id: string; raidId: string | null; startedAt: Date; encounterId: string }, result: NonNullable<BattleResult['raid']>,
  fighters: { characterId: string; unitId: string; partyName: string; fallen: boolean; name: string; level: number }[], at: Date,
) {
  const [raid] = battle.raidId
    ? await tx.select({ name: raids.name, leader: characters.name }).from(raids).innerJoin(characters, eq(characters.id, raids.leaderCharacterId)).where(eq(raids.id, battle.raidId))
    : [];
  const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(battles).where(and(eq(battles.encounterId, battle.encounterId), ne(battles.status, 'running'), ne(battles.id, battle.id)));
  const [f] = await tx.select({ openedAt: worldFloors.openedAt }).from(worldFloors).where(eq(worldFloors.floor, floor));
  const record: FloorClearRecord = {
    raidName: raid?.name ?? '', leaderName: raid?.leader ?? '', attempts: (n?.n ?? 0) + 1, openedAt: f?.openedAt?.toISOString() ?? null,
    durationMs: at.getTime() - battle.startedAt.getTime(),
    lastAttack: result.lastAttack ? { name: result.lastAttack.nameKo, kind: result.lastAttack.kind } : null,
    roster: [...fighters].sort((a, b) => (result.contributions[a.unitId]?.rank ?? 99) - (result.contributions[b.unitId]?.rank ?? 99))
      .map((x) => ({ characterId: x.characterId, name: x.name, level: x.level, party: x.partyName, fallen: x.fallen })),
  };
  await tx.insert(floorClears).values({ floor, battleId: battle.id, clearedAt: at, record }).onConflictDoNothing();
}

/* ------------------------------------------------------------ view */

const limitsView = (floor: number): FloorLimitsView => {
  const l = fieldLimits(floor);
  return { floor, levelCap: l.levelCap, reference: Math.round(l.xpSlowdown), attributes: l.attributes, understanding: l.familiarity };
};

/** The race on one floor (the one still open), its raids, and the record of the floors already behind. Names no boss and no undiscovered fact. */
export async function climbResponse(db: Db, accountId: string, asked?: number): Promise<ClimbResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const floors = await db.select().from(worldFloors).orderBy(asc(worldFloors.floor));
  const open = floors.filter((f) => f.state !== 'locked');
  // the race still open, unless a floor was asked for (a locked one is not shown, and not said to be)
  const front = open.find((f) => f.floor === asked) ?? open.find((f) => !f.bossDefeatedAt) ?? open.at(-1);
  const floor = front?.floor ?? 1;

  const rows = await db.select({ m: climbMerits, name: characters.name, level: characters.level, status: characters.status }).from(climbMerits)
    .innerJoin(characters, eq(characters.id, climbMerits.characterId)).where(eq(climbMerits.floor, floor));
  const all = rows.map((r) => ({ ...r, points: climbPoints(r.m) })).filter((r) => r.points > 0 || r.m.raids > 0)
    // equal points: whoever got there first
    .sort((a, b) => b.points - a.points || a.m.updatedAt.getTime() - b.m.updatedAt.getTime() || (a.m.characterId < b.m.characterId ? -1 : 1));
  const standings: ClimbStandingView[] = all.map((r, i) => ({
    rank: i + 1, name: r.name, level: r.level, points: r.points, discoveries: r.m.discoveries, raidPoints: r.m.raidPoints, raids: r.m.raids,
    lastAttack: r.m.lastAttack, fallen: r.status === 'dead', isMe: r.m.characterId === ch.id,
  }));

  const boss = ENCOUNTERS.find((e) => e.boss && e.floor === floor);
  const tried = boss ? await db.select({
    status: battles.status, startedAt: battles.startedAt, endedAt: battles.endedAt, result: battles.result, raidName: raids.name, leader: characters.name,
  }).from(battles).innerJoin(raids, eq(raids.id, battles.raidId)).innerJoin(characters, eq(characters.id, raids.leaderCharacterId))
    .where(eq(battles.encounterId, boss.id)).orderBy(desc(battles.startedAt)).limit(C.attemptsShown) : [];
  const attempts: ClimbAttemptView[] = tried.map((t) => ({
    raidName: t.raidName, leaderName: t.leader, status: t.status, startedAt: t.startedAt.toISOString(),
    durationMs: t.endedAt ? t.endedAt.getTime() - t.startedAt.getTime() : null,
    bossHpLeft: t.result?.raid ? Math.ceil(t.result.raid.bossHpLeft * 100) : null,
    fallen: Object.values(t.result?.rewards ?? {}).filter((r) => r.died).length,
  }));

  const cleared = floors.filter((f) => f.bossDefeatedAt).map((f) => f.floor);
  const records = cleared.length ? await db.select().from(floorClears).where(inArray(floorClears.floor, cleared)) : [];
  // a name on the monument is struck through once its bearer has died, whenever that was
  const ids = [...new Set(records.flatMap((r) => r.record.roster.map((x) => x.characterId)))];
  const dead = new Set(ids.length ? (await db.select({ id: characters.id }).from(characters).where(and(inArray(characters.id, ids), eq(characters.status, 'dead')))).map((x) => x.id) : []);
  const monument: MonumentView[] = floors.filter((f) => f.bossDefeatedAt).sort((a, b) => b.floor - a.floor).map((f) => {
    const r = records.find((x) => x.floor === f.floor);
    return {
      floor: f.floor, clearedAt: f.bossDefeatedAt!.toISOString(),
      record: r ? {
        raidName: r.record.raidName, leaderName: r.record.leaderName, attempts: r.record.attempts, openedAt: r.record.openedAt, durationMs: r.record.durationMs,
        lastAttack: r.record.lastAttack,
        names: r.record.roster.map((x) => ({ name: x.name, party: x.party, fallen: x.fallen || dead.has(x.characterId), isMe: x.characterId === ch.id })),
      } : null,
    };
  });

  const here = limitsView(ch.floor), scale = fieldXpScale(ch.floor, ch.level);
  return {
    floors: open.map((f) => ({ floor: f.floor, cleared: Boolean(f.bossDefeatedAt) })).reverse(),
    frontier: { floor, openedAt: front?.openedAt?.toISOString() ?? null, cleared: Boolean(front?.bossDefeatedAt), hasBoss: Boolean(boss) },
    growth: { level: ch.level, xpRate: Math.round(scale * 100), here, next: ch.floor < BALANCE.xp.finalFloor ? limitsView(ch.floor + 1) : null },
    standings: standings.slice(0, C.boardSize), me: standings.find((s) => s.isMe) ?? null, racers: standings.length,
    attempts, monument,
  };
}

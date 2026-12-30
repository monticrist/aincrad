import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS, armorTier, getItem, shopWeapon } from '@aincrad/game-data';
import { fieldLimits, fieldXpScale, type CombatInit } from '@aincrad/game-engine';
import type { ClimbAttemptView, ClimbResponse, FloorLimitsView, MonumentView, WeaponType } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { battles, characters, floorClears, inventoryItems, parties, raids, worldFloors, type BattleResult, type FloorClearRecord, type MonumentName } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter } from './characters.ts';
import { bookings } from './raidRoster.ts';

/**
 * The Monument of Swordsmen: written once, by the raid that broke through the floor (A40). Of several parties only the
 * leaders are named, and of the people of a town (A64) whoever walked ahead; a party that did it alone is named to the last member. The Last Attack stands beside them.
 */
export async function engrave(
  tx: Tx, floor: number, battle: { id: string; raidId: string | null; startedAt: Date; encounterId: string; init: CombatInit },
  lastAttack: NonNullable<BattleResult['raid']>['lastAttack'], at: Date,
) {
  const [raid] = battle.raidId ? await tx.select({ name: raids.name, leaderId: raids.leaderCharacterId }).from(raids).where(eq(raids.id, battle.raidId)) : [];
  const fighters = battle.init.combatants.filter((c) => c.partyId);
  // in the order they took the field: the raid leader's party first
  const ids = [...new Set(fighters.map((c) => c.partyId!))];
  const led = await tx.select({ id: parties.id, party: parties.name, leaderId: characters.id, leader: characters.name }).from(parties)
    .innerJoin(characters, eq(characters.id, parties.leaderCharacterId)).where(inArray(parties.id, ids));
  const names: MonumentName[] = ids.length === 1
    ? fighters.map((c) => ({ characterId: c.characterId ?? null, name: c.nameKo, party: led[0]?.party ?? '' }))
    : ids.flatMap((id): MonumentName[] => {
      const p = led.find((x) => x.id === id);
      const town = battle.init.companies?.[id];
      return p ? [{ characterId: p.leaderId, name: p.leader, party: p.party }]
        : town ? [{ characterId: null, name: fighters.find((c) => c.partyId === id)!.nameKo, party: town }] : [];
    });
  const [before] = await tx.select({ n: sql<number>`count(*)::int` }).from(battles).where(and(eq(battles.encounterId, battle.encounterId), lt(battles.startedAt, battle.startedAt)));
  const [f] = await tx.select({ openedAt: worldFloors.openedAt }).from(worldFloors).where(eq(worldFloors.floor, floor));
  const record: FloorClearRecord = {
    raidName: raid?.name ?? '', attempts: (before?.n ?? 0) + 1, openedAt: f?.openedAt?.toISOString() ?? null,
    durationMs: at.getTime() - battle.startedAt.getTime(), parties: ids.length,
    names: names.map((n) => ({ ...n, ...(n.characterId && n.characterId === raid?.leaderId ? { raidLeader: true } : {}) })),
    lastAttack: lastAttack ? { characterId: lastAttack.characterId, name: lastAttack.nameKo, kind: lastAttack.kind } : null,
  };
  await tx.insert(floorClears).values({ floor, battleId: battle.id, clearedAt: at, record }).onConflictDoNothing();
}

/* ------------------------------------------------------------ view */

const limitsView = (floor: number, weapon: WeaponType): FloorLimitsView => {
  const l = fieldLimits(floor), shop = shopWeapon(weapon, floor);
  return {
    floor, levelCap: l.levelCap, reference: Math.round(l.xpSlowdown), attributes: l.attributes, understanding: l.familiarity,
    gear: shop ? { atk: shop.weapon!.atk, def: armorTier(floor), level: shop.gear!.level } : null,
  };
};

/** Who broke through each floor already behind, latest first. */
async function monument(db: Db, floors: (typeof worldFloors.$inferSelect)[], meId: string): Promise<MonumentView[]> {
  const cleared = floors.filter((f) => f.bossDefeatedAt).sort((a, b) => b.floor - a.floor);
  const records = cleared.length ? await db.select().from(floorClears).where(inArray(floorClears.floor, cleared.map((f) => f.floor))) : [];
  // a name is struck through once its bearer has died, whenever that was
  const ids = [...new Set(records.flatMap((r) => [...(r.record.names ?? []), r.record.lastAttack].flatMap((x) => x?.characterId ?? [])))];
  const dead = new Set(ids.length ? (await db.select({ id: characters.id }).from(characters).where(and(inArray(characters.id, ids), eq(characters.status, 'dead')))).map((x) => x.id) : []);
  const bearer = (id: string | null) => ({ fallen: id !== null && dead.has(id), isMe: id === meId });
  return cleared.map((f) => {
    const row = records.find((x) => x.floor === f.floor), r = row?.record;
    return {
      floor: f.floor, clearedAt: f.bossDefeatedAt!.toISOString(),
      record: r ? {
        battleId: row!.battleId, raidName: r.raidName, attempts: r.attempts, openedAt: r.openedAt, durationMs: r.durationMs, parties: r.parties ?? 0,
        lastAttack: r.lastAttack ? { name: r.lastAttack.name, kind: r.lastAttack.kind, ...bearer(r.lastAttack.characterId ?? null) } : null,
        names: (r.names ?? []).map((n) => ({ name: n.name, party: n.party, raidLeader: Boolean(n.raidLeader), npc: n.characterId === null, ...bearer(n.characterId) })),
      } : null,
    };
  });
}

/**
 * One floor of the climb (the one still standing, unless another open one is asked for): what growing here comes to, the
 * raids that tried its boss, and who broke through the floors already behind. Names no boss and no undiscovered fact.
 */
export async function climbResponse(db: Db, accountId: string, asked?: number): Promise<ClimbResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const floors = await db.select().from(worldFloors).orderBy(asc(worldFloors.floor));
  const open = floors.filter((f) => f.state !== 'locked');
  // a locked floor is not shown, and not said to be
  const front = open.find((f) => f.floor === asked) ?? open.find((f) => !f.bossDefeatedAt) ?? open.at(-1);
  const floor = front?.floor ?? 1;

  const [held] = await db.select({ itemId: inventoryItems.itemId }).from(inventoryItems).where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.equippedSlot, 'weapon')));
  const weapon = getItem(held?.itemId ?? '')?.weapon?.type ?? (ch.startingWeapon as WeaponType);
  const boss = ENCOUNTERS.find((e) => e.boss && e.floor === floor);
  const tried = boss ? await db.select({
    status: battles.status, startedAt: battles.startedAt, endedAt: battles.endedAt, result: battles.result, raidName: raids.name, leader: characters.name,
  }).from(battles).innerJoin(raids, eq(raids.id, battles.raidId)).innerJoin(characters, eq(characters.id, raids.leaderCharacterId))
    .where(eq(battles.encounterId, boss.id)).orderBy(desc(battles.startedAt)).limit(BALANCE.climb.attemptsShown) : [];
  const attempts: ClimbAttemptView[] = tried.map((t) => ({
    raidName: t.raidName, leaderName: t.leader, status: t.status, startedAt: t.startedAt.toISOString(),
    durationMs: t.endedAt ? t.endedAt.getTime() - t.startedAt.getTime() : null,
    bossHpLeft: t.result?.raid ? Math.ceil(t.result.raid.bossHpLeft * 100) : null,
    fallen: Object.values(t.result?.rewards ?? {}).filter((r) => r.died).length,
  }));

  return {
    floors: open.map((f) => ({ floor: f.floor, cleared: Boolean(f.bossDefeatedAt) })).reverse(),
    frontier: { floor, openedAt: front?.openedAt?.toISOString() ?? null, cleared: Boolean(front?.bossDefeatedAt), hasBoss: Boolean(boss) },
    growth: { level: ch.level, xpRate: Math.round(fieldXpScale(floor, ch.level) * 100), here: limitsView(floor, weapon), next: floor < BALANCE.xp.finalFloor ? limitsView(floor + 1, weapon) : null },
    attempts, booked: boss ? await bookings(db, boss.id) : [], monument: await monument(db, floors, ch.id),
  };
}

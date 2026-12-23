import { and, count, eq, gt, isNull, lt, lte } from 'drizzle-orm';
import { ENCOUNTERS, gearLevel, shopStock, getItem } from '@aincrad/game-data';
import { enterTown, fieldLimits } from '@aincrad/game-engine';
import type { FloorsResponse } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { characters, worldFloors } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { audit } from './events.ts';
import { assertInTown } from './inventory.ts';
import { openFieldFloor } from './knowledge.ts';
import { hearErrands } from './errands.ts';
import { hearOf } from './questLog.ts';
import { townOf } from './towns.ts';

/**
 * Each player chooses the floor they stand on (A43): hunting, the shop, quests, parties looking for members and the boss
 * raid are those of that floor. The gates in the towns link every open floor (C08), so going there costs nothing and
 * takes no time, but one has to be in town: whoever is out hunting walks home first.
 */
export async function travel(db: Db, accountId: string, floor: number, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    if (floor > await openFieldFloor(tx)) throw new GameError('floor_locked');
    if (floor === ch.floor) return;
    // one steps out of the gate, in the town it stands in; that one is always a safe zone
    const familiarity = townOf(ch).safeZone ? ch.familiarity : { ...ch.familiarity, psyche: enterTown(ch.familiarity.psyche, now.getTime()) };
    const [there] = await tx.update(characters).set({ floor, town: null, familiarity, version: ch.version + 1 }).where(eq(characters.id, ch.id)).returning();
    await hearOf(tx, there!, townOf(there!).id, now);
    await hearErrands(tx, there!, townOf(there!).id, now);
    await audit(tx, accountId, 'character.travel', { characterId: ch.id, from: ch.floor, to: floor });
  });
}

/** The floors one can go to, highest first, with what tells them apart. A floor still shut is not described. */
export async function floorsResponse(db: Db, accountId: string): Promise<FloorsResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const top = await openFieldFloor(db);
  const [cleared, there] = await Promise.all([
    db.select({ floor: worldFloors.floor, at: worldFloors.bossDefeatedAt }).from(worldFloors).where(lte(worldFloors.floor, top)),
    db.select({ floor: characters.floor, n: count() }).from(characters).where(eq(characters.status, 'alive')).groupBy(characters.floor),
  ]);
  return {
    here: ch.floor,
    floors: Array.from({ length: top }, (_, i) => top - i).map((floor) => ({
      floor, cleared: cleared.some((f) => f.floor === floor && f.at), hasBoss: ENCOUNTERS.some((e) => e.boss && e.floor === floor),
      levelCap: fieldLimits(floor).levelCap,
      gearLevel: shopStock(floor).some((id) => getItem(id)!.gear) ? gearLevel('weapon', floor) : null,
      players: there.find((x) => x.floor === floor)?.n ?? 0,
    })),
  };
}

/** Dev only: the world as if every floor below `frontier` had been broken through (1: as on the first day). */
export async function devOpenFloors(db: Db, frontier: number, now: Date) {
  await db.transaction(async (tx) => {
    const F = worldFloors.floor;
    await tx.update(worldFloors).set({ state: 'boss_defeated', bossDefeatedAt: now }).where(and(lt(F, frontier), isNull(worldFloors.bossDefeatedAt)));
    await tx.update(worldFloors).set({ state: frontier === 1 ? 'frontier' : 'open_unexplored', openedAt: now, bossDefeatedAt: null }).where(eq(F, frontier));
    await tx.update(worldFloors).set({ state: 'locked', openedAt: null, bossDefeatedAt: null }).where(gt(F, frontier));
    await tx.update(characters).set({ floor: frontier, town: null }).where(gt(characters.floor, frontier));
  });
}

import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { DeathView } from '@aincrad/shared';
import { attackNameKo, getEncounter, getHuntingArea, getMonster } from '@aincrad/game-data';
import type { DeathCause } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { absences, activities, battleParticipants, battles, characterDeaths, characterSkills, characters, gardenPlots, inventoryItems, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lastFight } from './absence.ts';
import type { CharacterRow } from './characters.ts';
import { lifeOf } from './life.ts';
import { recordCol } from './ledger.ts';
import { addEvent, audit } from './events.ts';
import { fragmentSet } from './knowledge.ts';
import { cancelAuctionsOnDeath } from './market.ts';
import { itemName } from './inventory.ts';
import { buryMember } from './partyRoster.ts';
import { dissolveRaid, tellRaid } from './raidRoster.ts';

/**
 * Permanent death. The character row becomes immutable history (status 'dead'); everything character-specific
 * is lost: equipment, inventory and Col are removed. Account knowledge is untouched.
 */
export async function killCharacter(
  tx: Tx, ch: CharacterRow, level: number, cause: DeathCause, areaId: string | null, finalLog: string[], at: Date,
) {
  const [skills, items] = await Promise.all([
    tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id)),
    tx.select().from(inventoryItems).where(eq(inventoryItems.characterId, ch.id)),
  ]);
  await tx.insert(characterDeaths).values({
    characterId: ch.id, accountId: ch.accountId, areaId, cause, finalLog, diedAt: at,
    lost: {
      level, attributes: ch.attributes, col: ch.col,
      skills: skills.map((s) => ({ skillId: s.skillId, proficiency: Math.floor(s.proficiency * 10) / 10 })),
      items: items.map((i) => ({ itemId: i.itemId, quantity: i.quantity })),
      livedMs: at.getTime() - ch.createdAt.getTime(),
    },
  });
  await cancelAuctionsOnDeath(tx, ch.id, at);
  await tx.delete(inventoryItems).where(eq(inventoryItems.characterId, ch.id));
  await tx.delete(activities).where(eq(activities.characterId, ch.id));
  await tx.delete(gardenPlots).where(eq(gardenPlots.characterId, ch.id));
  await tx.update(characters).set({ status: 'dead', hp: 0, col: 0, level, diedAt: at, version: ch.version + 1 })
    .where(eq(characters.id, ch.id));
  await recordCol(tx, ch.id, 'death', -ch.col, at);
  // a raid still gathering ends with its leader, and the hour it had booked is free again (one in battle: battle.ts)
  for (const r of await tx.select({ id: raids.id, name: raids.name }).from(raids).where(and(eq(raids.leaderCharacterId, ch.id), eq(raids.status, 'forming')))) {
    await tellRaid(tx, r.id, 'raid_lapsed', { raid: r.name, why: 'leaderDied' }, at);
    await dissolveRaid(tx, r.id);
  }
  await buryMember(tx, ch, at);
  await addEvent(tx, ch.id, 'death', { monsterId: cause.monsterId, abilityId: cause.abilityId, areaId }, at);
  await audit(tx, ch.accountId, 'character.death', { characterId: ch.id, areaId, cause });
}

/** Latest death the player has not acknowledged yet (shown before creating a new character). */
export async function pendingDeathView(db: Db, accountId: string): Promise<DeathView | null> {
  const [row] = await db.select({ d: characterDeaths, c: characters })
    .from(characterDeaths).innerJoin(characters, eq(characters.id, characterDeaths.characterId))
    .where(and(eq(characterDeaths.accountId, accountId), isNull(characters.deathAcknowledgedAt)))
    .orderBy(desc(characterDeaths.diedAt)).limit(1);
  if (!row) return null;
  const { d, c } = row;
  const monster = getMonster(d.cause.monsterId);
  const known = await fragmentSet(db, accountId);
  const [told] = await db.select({ peril: absences.peril }).from(absences).where(and(eq(absences.characterId, c.id), isNotNull(absences.moment)));
  // of a death in a raid: what it had said the night before (A71)
  const [last] = await db.select({ id: battles.id, raidId: battles.raidId, status: battles.status, encounter: battles.encounterId, result: battles.result, words: battles.words, unit: battleParticipants.unitId }).from(battleParticipants)
    .innerJoin(battles, eq(battles.id, battleParticipants.battleId)).where(eq(battleParticipants.characterId, c.id)).orderBy(desc(battles.startedAt)).limit(1);
  const fell = last?.result?.rewards[c.id]?.died ? last : null, left = fell?.result?.raid?.bossHpLeft;
  return {
    characterId: c.id,
    scene: lastFight(told),
    characterName: c.name,
    level: d.lost.level,
    diedAt: d.diedAt.toISOString(),
    livedMs: d.lost.livedMs,
    areaName: d.areaId ? getHuntingArea(d.areaId)?.nameKo ?? null : null,
    cause: {
      monsterName: monster?.nameKo ?? d.cause.monsterId,
      abilityName: attackNameKo(d.cause.monsterId, d.cause.abilityId),
      combatMs: d.cause.combatMs,
      damage: d.cause.damage,
      hpBefore: d.cause.hpBefore,
    },
    lost: {
      level: d.lost.level,
      attributeTotal: Object.values(d.lost.attributes).reduce((s, v) => s + v, 0),
      skills: d.lost.skills,
      col: d.lost.col,
      items: d.lost.items.map((i) => ({ ...i, nameKo: itemName(i.itemId) })),
    },
    retained: { fragments: known.size, tactics: 0 },
    finalLog: d.finalLog,
    life: await lifeOf(db, c.id),
    saidKo: fell?.words?.[fell.unit] ?? null,
    raid: fell?.raidId ? { battleId: fell.id, floor: getEncounter(fell.encounter)!.floor, won: fell.status === 'won', bossLeft: left === undefined ? null : Math.ceil(left * 100) } : null,
  };
}

export async function acknowledgeDeath(db: Db, accountId: string, now: Date) {
  const view = await pendingDeathView(db, accountId);
  if (!view) throw new GameError('no_death');
  await db.update(characters).set({ deathAcknowledgedAt: now }).where(eq(characters.id, view.characterId));
  await db.delete(absences).where(eq(absences.characterId, view.characterId));
}

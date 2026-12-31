import { and, eq, inArray } from 'drizzle-orm';
import { CHESTS, chestId, chestsOn, getChest, getHuntingArea, questWeapon, type ChestDef } from '@aincrad/game-data';
import { alarmCalls, cellFragment, type ChestFound, type HuntChest } from '@aincrad/game-engine';
import type { ChestDecision, ChestToDecide, ChestView, WeaponType } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { accountKnowledge, characterChests, characters } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import { grantItem } from './inventory.ts';
import { fragmentSet } from './knowledge.ts';
import { rewardText } from './quests.ts';

/**
 * The chests a character has come upon (A68). A row stands for one it has opened or, of the sealed ones, for what the player has
 * decided: to go for it, or to leave it for now. One that has no row is still shut, and whether anybody knows of it is a matter
 * of the map. What was written in a chest stays with the account, whichever of its characters opened it.
 */
const cellOf = (c: ChestDef) => cellFragment(c.areaId, c.x, c.y);
const rowOf = (characterId: string, id: string) => and(eq(characterChests.characterId, characterId), eq(characterChests.chestId, id));

/** What a hunt on this ground can still come upon. */
export async function chestsAhead(tx: Tx | Db, characterId: string, areaId: string): Promise<HuntChest[]> {
  const all = chestsOn(areaId);
  const rows = await tx.select().from(characterChests).where(and(eq(characterChests.characterId, characterId), inArray(characterChests.chestId, all.map(chestId))));
  const state = new Map(rows.map((r) => [r.chestId, r.state]));
  return all.flatMap((c) => {
    const id = chestId(c), s = state.get(id);
    return s === 'open' ? [] : [{ id, x: c.x, y: c.y, ...(c.sealed && { sealed: true as const, ...(s === 'seek' && { seek: true as const }) }), ...(c.holds.items && { brings: c.holds.items }) }];
  });
}

const write = (tx: Tx, characterId: string, id: string, state: 'seek' | 'left' | 'open', at: Date) =>
  tx.insert(characterChests).values({ characterId, chestId: id, state, at }).onConflictDoUpdate({ target: [characterChests.characterId, characterChests.chestId], set: { state, at } });

/** Writes down what a stretch of hunting came upon and hands over the things; the Col is the caller's to add, with the rest of the hunt's. */
export async function takeChests(tx: Tx, ch: CharacterRow, found: readonly ChestFound[], weapon: WeaponType, at: Date): Promise<{ opened: string[]; col: number }> {
  const opened: string[] = [];
  let col = 0;
  for (const { id, how } of found) {
    const c = getChest(id)!;
    if (how === 'opened') {
      opened.push(id);
      await write(tx, ch.id, id, 'open', at);
      for (const [itemId, n] of Object.entries(c.holds.items ?? {})) await grantItem(tx, ch.id, itemId, n);
      if (c.holds.weaponLine) await grantItem(tx, ch.id, questWeapon(c.holds.weaponLine, weapon), 1);
      col += c.holds.col ?? 0;
      await addEvent(tx, ch.id, 'chest_opened', { chest: id, name: c.nameKo, areaId: c.areaId, got: rewardText(c.holds, weapon) }, at);
      continue;
    }
    // the ring was not beaten: going for it again is a new decision
    if (how === 'lost') await write(tx, ch.id, id, 'left', at);
    await addEvent(tx, ch.id, how === 'lost' ? 'chest_lost' : 'chest_seen', { chest: id, name: c.nameKo, areaId: c.areaId }, at);
  }
  return { opened, col };
}

export const chestNames = (ids: readonly string[]) => ids.flatMap((id) => getChest(id)?.nameKo ?? []);

/** The chests on what an account has mapped, by ground, as its living character finds them. */
export async function chestViews(db: Db | Tx, accountId: string, known: { has(id: string): boolean }): Promise<(areaId: string) => ChestView[]> {
  const rows = await db.select({ id: characterChests.chestId, state: characterChests.state, status: characters.status }).from(characterChests)
    .innerJoin(characters, eq(characters.id, characterChests.characterId)).where(eq(characters.accountId, accountId));
  const mine = new Map(rows.filter((r) => r.status === 'alive').map((r) => [r.id, r]));
  const read = new Set(rows.filter((r) => r.state === 'open').map((r) => r.id));
  return (areaId) => chestsOn(areaId).filter((c) => known.has(cellOf(c))).map((c) => {
    const id = chestId(c), own = mine.get(id);
    return {
      id, x: c.x, y: c.y, nameKo: c.nameKo, sealed: !!c.sealed, state: own?.state ?? 'shut',
      ...(c.sealed && own?.state !== 'open' && { more: alarmCalls(getHuntingArea(areaId)!.floor, 0) }),
      ...(read.has(id) && { noteKo: c.noteKo }),
    };
  });
}

/** The sealed chest of the ground one is hunting on that nothing has been decided about yet. */
export async function chestToDecide(db: Db | Tx, ch: Pick<CharacterRow, 'id' | 'accountId'>, areaId: string | undefined): Promise<ChestToDecide | null> {
  const sealed = chestsOn(areaId ?? '').filter((c) => c.sealed);
  if (!sealed.length) return null;
  const [rows, seen] = await Promise.all([
    db.select({ id: characterChests.chestId }).from(characterChests).where(and(eq(characterChests.characterId, ch.id), inArray(characterChests.chestId, sealed.map(chestId)))),
    db.select({ id: accountKnowledge.fragmentId }).from(accountKnowledge).where(and(eq(accountKnowledge.accountId, ch.accountId), inArray(accountKnowledge.fragmentId, sealed.map(cellOf)))),
  ]);
  const c = sealed.find((x) => seen.some((s) => s.id === cellOf(x)) && !rows.some((r) => r.id === chestId(x)));
  return c ? { areaId: c.areaId, nameKo: c.nameKo } : null;
}

/** QA only: whoever has hunted here for months has opened what it came past. */
export async function devOpenChests(tx: Tx, ch: CharacterRow, at: Date) {
  const known = await fragmentSet(tx, ch.accountId);
  for (const c of CHESTS) if (!c.sealed && known.has(cellOf(c))) await write(tx, ch.id, chestId(c), 'open', at);
}

/** Going for a sealed chest, or leaving it for now. Of one the account has not mapped nothing is said, not even that it exists. */
export async function decideChest(db: Db, accountId: string, id: string, decision: ChestDecision, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const c = getChest(id);
    if (!c?.sealed || !(await fragmentSet(tx, accountId)).has(cellOf(c))) throw new GameError('not_found');
    const [row] = await tx.select().from(characterChests).where(rowOf(ch.id, id));
    if (row?.state === 'open') throw new GameError('not_found');
    await write(tx, ch.id, id, decision, now);
  });
}

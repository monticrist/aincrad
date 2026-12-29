import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { ItemInfoView, WeaponType } from '@aincrad/shared';
import { BALANCE, enhanceable, enhancedWeapon, enhanceStep, STARTER_KIT, STARTER_WEAPON, getItem, weaponSkillFor } from '@aincrad/game-data';
import type { HuntSkill, SpareWeapon } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { activities, characterEvents, characterSkills, characters, inventoryItems } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter } from './characters.ts';
import { runningBattleOf } from './party.ts';
import { recordCol } from './ledger.ts';
import { addEvent, audit, doneBefore } from './events.ts';
import { shelvesFor } from './world.ts';

export type InventoryRow = typeof inventoryItems.$inferSelect;

/** What sets one weapon apart from another of its kind. It goes along wherever the weapon goes. */
export type Condition = Pick<InventoryRow, 'durability' | 'enhance' | 'enhanceUsed'>;
/** The weapon of a row as it strikes, with its enhancement. */
export const weaponOf = (row: Pick<InventoryRow, 'itemId' | 'enhance'>) => {
  const d = getItem(row.itemId);
  return d?.weapon ? enhancedWeapon(d, row.enhance) : undefined;
};
const enhancedName = (nameKo: string, level: number) => (level > 0 ? `${nameKo} +${level}` : nameKo);

/** Public item facts for items the character holds or the town shop sells. */
export function itemInfo(itemId: string, { durability = BALANCE.weapon.maxDurability, enhance = 0, enhanceUsed = 0 }: Partial<Condition> = {}): ItemInfoView {
  const d = getItem(itemId);
  if (!d) return { itemId, nameKo: itemId, kind: 'material', descKo: '', sell: 0 };
  const taken = enhanceable(d, enhance, enhanceUsed);
  return {
    itemId, nameKo: enhancedName(d.nameKo, enhance), kind: d.kind, descKo: d.descKo, sell: d.sell,
    ...(d.weapon ? { weapon: { type: d.weapon.type, atk: enhancedWeapon(d, enhance).atk, intervalMs: d.weapon.intervalMs, strengthScale: d.weapon.strengthScale, durability } } : {}),
    ...(d.armor ? { armor: { def: d.armor.def } } : {}),
    ...(d.gear ? { gear: { ...d.gear } } : {}),
    ...(taken ? { enhance: { ...taken, perLevel: enhanceStep(d) } } : {}),
  };
}

export const itemName = (itemId: string, level = 0) => enhancedName(getItem(itemId)?.nameKo ?? itemId, level);

/** Every floor's shop has its own line of equipment (A42): one buys it there (A43). */

export async function inventoryOf(db: Db | Tx, characterId: string): Promise<InventoryRow[]> {
  return db.select().from(inventoryItems).where(eq(inventoryItems.characterId, characterId));
}

/** Adds stackable items (upsert on the partial unique index) or one row per non-stackable item. */
export async function grantItem(tx: Tx, characterId: string, itemId: string, quantity: number, equippedSlot: 'weapon' | 'armor' | null = null, { durability, enhance, enhanceUsed }: Partial<Condition> = {}) {
  const def = getItem(itemId);
  if (!def || quantity <= 0) return;
  if (def.stackable) {
    await tx.insert(inventoryItems).values({ characterId, itemId, quantity, stackable: true })
      .onConflictDoUpdate({
        target: [inventoryItems.characterId, inventoryItems.itemId],
        targetWhere: sql`stackable`,
        set: { quantity: sql`${inventoryItems.quantity} + excluded.quantity` },
      });
    return;
  }
  for (let i = 0; i < quantity; i++) {
    await tx.insert(inventoryItems).values({ characterId, itemId, quantity: 1, stackable: false, durability, enhance, enhanceUsed, equippedSlot: i === 0 ? equippedSlot : null });
  }
}

/** Removes `quantity` of a stackable item; deletes the row at zero. Throws if not enough. */
export async function consumeStack(tx: Tx, characterId: string, itemId: string, quantity: number) {
  if (quantity <= 0) return;
  const [row] = await tx.select().from(inventoryItems)
    .where(and(eq(inventoryItems.characterId, characterId), eq(inventoryItems.itemId, itemId), eq(inventoryItems.stackable, true)));
  if (!row || row.quantity < quantity) throw new GameError('insufficient_items');
  if (row.quantity === quantity) await tx.delete(inventoryItems).where(eq(inventoryItems.id, row.id));
  else await tx.update(inventoryItems).set({ quantity: row.quantity - quantity }).where(eq(inventoryItems.id, row.id));
}

export async function grantStarterKit(tx: Tx, characterId: string, weapon: WeaponType) {
  await grantItem(tx, characterId, STARTER_WEAPON[weapon], 1, 'weapon');
  await grantItem(tx, characterId, STARTER_KIT.armor, 1, 'armor');
  await grantItem(tx, characterId, 'healingPotion', STARTER_KIT.potions);
}

export async function assertInTown(tx: Tx, characterId: string) {
  const [act] = await tx.select({ type: activities.type }).from(activities).where(eq(activities.characterId, characterId));
  if (act?.type === 'hunting') throw new GameError('not_in_town');
  if (await runningBattleOf(tx, characterId)) throw new GameError('in_battle');
}

export async function repairWeapon(db: Db, accountId: string, inventoryId: string) {
  await db.transaction(async tx => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const [row] = await tx.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.characterId, ch.id)));
    if (!row) throw new GameError('not_found');
    if (!getItem(row.itemId)?.weapon) throw new GameError('not_equippable');
    await tx.update(inventoryItems).set({ durability: BALANCE.weapon.maxDurability }).where(eq(inventoryItems.id, row.id));
  });
}

/** The way out for whoever has lost every weapon and cannot pay for the simplest one (A58): the kind it is best at, new, in its hand. */
export async function lendWeapon(db: Db, accountId: string, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId), { belowCol, everyHours } = BALANCE.weapon.lend;
    await assertInTown(tx, ch.id);
    if (ch.col >= belowCol || (await inventoryOf(tx, ch.id)).some((i) => getItem(i.itemId)?.weapon)) throw new GameError('weapon_not_needed');
    const [lately] = await tx.select({ id: characterEvents.id }).from(characterEvents).where(and(eq(characterEvents.characterId, ch.id),
      eq(characterEvents.type, 'weapon_given'), gt(characterEvents.createdAt, new Date(now.getTime() - everyHours * 3_600_000)))).limit(1);
    if (lately) throw new GameError('weapon_given_today');
    const skills = new Map((await tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id))).map((s) => [s.skillId, s.proficiency]));
    const skilled = (type: WeaponType) => skills.get(weaponSkillFor(type)) ?? -1;
    const type = (Object.keys(STARTER_WEAPON) as WeaponType[]).reduce((a, b) => (skilled(b) > skilled(a) ? b : a), ch.startingWeapon as WeaponType);
    await grantItem(tx, ch.id, STARTER_WEAPON[type], 1, 'weapon');
    await addEvent(tx, ch.id, 'weapon_given', { name: itemName(STARTER_WEAPON[type]), town: ch.town }, now);
    await audit(tx, accountId, 'weapon.given', { characterId: ch.id, itemId: STARTER_WEAPON[type] });
  });
}

/** Only settle the weapon locked in for this character. Caller holds the character lock. */
export async function saveWeaponWear(tx: Tx, characterId: string, id: string, durability: number) {
  await tx.update(inventoryItems).set({ durability }).where(and(
    eq(inventoryItems.characterId, characterId), eq(inventoryItems.id, id), eq(inventoryItems.equippedSlot, 'weapon'),
  ));
}

/** Home for a repair (A58): it costs nothing, so the spares in the pack are seen to as well. Only weapons ever wear. */
export async function repairAll(tx: Tx, characterId: string) {
  const full = BALANCE.weapon.maxDurability;
  await tx.update(inventoryItems).set({ durability: full }).where(and(eq(inventoryItems.characterId, characterId), lt(inventoryItems.durability, full)));
}

/** What a hunt or a battle did to the weapons: those that broke are gone, the one drawn last is in hand now, as worn as it is (A58). */
export async function settleWeapons(tx: Tx, characterId: string, broken: readonly string[], inHand: { id: string; durability: number } | null) {
  if (!broken.length) {
    if (inHand) await saveWeaponWear(tx, characterId, inHand.id, inHand.durability);
    return;
  }
  await tx.delete(inventoryItems).where(and(eq(inventoryItems.characterId, characterId), inArray(inventoryItems.id, [...broken])));
  if (!inHand) return;
  const [row] = await tx.update(inventoryItems).set({ equippedSlot: 'weapon', durability: inHand.durability })
    .where(and(eq(inventoryItems.characterId, characterId), eq(inventoryItems.id, inHand.id))).returning();
  const type = row && getItem(row.itemId)?.weapon?.type;
  if (type) await tx.insert(characterSkills).values({ characterId, skillId: weaponSkillFor(type), slot: null }).onConflictDoNothing();
}

/**
 * What else the character could take in hand, in the order it would (A58): weapons it has trained for first, then the stronger.
 * The order does not hang on the weapon in hand, so it is the same however often a hunt is settled.
 */
export function spareWeapons(inv: readonly InventoryRow[], level: number, skillOf: (skillId: string) => HuntSkill | null): SpareWeapon[] {
  return inv.flatMap((row) => {
    const stats = row.equippedSlot || row.durability <= 0 ? undefined : weaponOf(row);
    if (!stats || level < (getItem(row.itemId)?.gear?.level ?? 1)) return [];
    return [{ id: row.id, itemId: row.itemId, stats, durability: row.durability, skill: skillOf(weaponSkillFor(stats.type)) }];
  }).sort((a, b) => Number(!!b.skill) - Number(!!a.skill) || b.stats.atk - a.stats.atk || (a.id < b.id ? -1 : 1));
}

export async function buyItem(db: Db, accountId: string, itemId: string, quantity: number, now: Date, agreed?: number, request?: string) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (await doneBefore(tx, ch.id, 'shop_buy', request)) return;
    await assertInTown(tx, ch.id);
    const def = getItem(itemId), offer = (await shelvesFor(tx, ch, now)).find((o) => o.itemId === itemId);
    if (!def || !offer) throw new GameError('not_for_sale');
    if (agreed !== undefined && offer.price > agreed) throw new GameError('price_changed');
    if (quantity > BALANCE.shop.maxQuantity || (!def.stackable && quantity > 5)) throw new GameError('invalid_request');
    const cost = offer.price * quantity;
    if (ch.col < cost) throw new GameError('insufficient_col');
    // Conditional update: Col can never go negative even under concurrent requests (row is also locked).
    const updated = await tx.update(characters).set({ col: sql`${characters.col} - ${cost}`, version: ch.version + 1 })
      .where(and(eq(characters.id, ch.id), sql`${characters.col} >= ${cost}`)).returning({ col: characters.col });
    if (updated.length === 0) throw new GameError('insufficient_col');
    await recordCol(tx, ch.id, 'shop_buy', -cost, now, ch.floor);
    await grantItem(tx, ch.id, itemId, quantity);
    await addEvent(tx, ch.id, 'shop_buy', { itemId, quantity, cost, ...(request && { request }) }, now);
    await audit(tx, accountId, 'shop.buy', { characterId: ch.id, itemId, quantity, cost });
  });
}

export async function sellItem(db: Db, accountId: string, inventoryId: string, quantity: number, now: Date, request?: string) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (await doneBefore(tx, ch.id, 'shop_sell', request)) return;
    await assertInTown(tx, ch.id);
    const [row] = await tx.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.characterId, ch.id)));
    if (!row) throw new GameError('not_found');
    if (row.equippedSlot) throw new GameError('item_equipped');
    if (quantity > row.quantity) throw new GameError('insufficient_items');
    const def = getItem(row.itemId);
    const gain = (def?.sell ?? 0) * quantity;
    if (row.quantity === quantity) await tx.delete(inventoryItems).where(eq(inventoryItems.id, row.id));
    else await tx.update(inventoryItems).set({ quantity: row.quantity - quantity }).where(eq(inventoryItems.id, row.id));
    await tx.update(characters).set({ col: sql`${characters.col} + ${gain}`, version: ch.version + 1 }).where(eq(characters.id, ch.id));
    await recordCol(tx, ch.id, 'shop_sell', gain, now, ch.floor);
    await addEvent(tx, ch.id, 'shop_sell', { itemId: row.itemId, quantity, gain, ...(request && { request }) }, now);
    await audit(tx, accountId, 'shop.sell', { characterId: ch.id, itemId: row.itemId, quantity, gain });
  });
}

export async function equipItem(db: Db, accountId: string, inventoryId: string, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const [row] = await tx.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.characterId, ch.id)));
    if (!row) throw new GameError('not_found');
    const def = getItem(row.itemId);
    const slot = def?.kind === 'weapon' ? 'weapon' : def?.kind === 'armor' ? 'armor' : null;
    if (!slot) throw new GameError('not_equippable');
    // what is already worn stays on; anything can be bought or made ahead of time
    if (ch.level < (def?.gear?.level ?? 1)) throw new GameError('level_too_low');
    await tx.update(inventoryItems).set({ equippedSlot: null })
      .where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.equippedSlot, slot)));
    await tx.update(inventoryItems).set({ equippedSlot: slot }).where(eq(inventoryItems.id, row.id));
    // A new weapon type teaches its weapon skill (unslotted, proficiency 0).
    if (slot === 'weapon' && def?.weapon) {
      await tx.insert(characterSkills).values({ characterId: ch.id, skillId: weaponSkillFor(def.weapon.type), slot: null }).onConflictDoNothing();
    }
    await addEvent(tx, ch.id, 'equipped', { itemId: row.itemId, slot }, now);
  });
}

export async function unequip(db: Db, accountId: string, slot: 'weapon' | 'armor') {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    await tx.update(inventoryItems).set({ equippedSlot: null })
      .where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.equippedSlot, slot)));
  });
}

/** Characters created before inventories existed receive the starter kit once (idempotent). */
export async function backfillStarterKits(db: Db) {
  const rows = await db.execute(sql`
    select c.id, c.starting_weapon from characters c
    where c.status = 'alive' and not exists (select 1 from inventory_items i where i.character_id = c.id)`);
  const list = ((rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[])) as { id: string; starting_weapon: WeaponType }[];
  for (const r of list) {
    await db.transaction((tx) => grantStarterKit(tx, r.id, r.starting_weapon));
  }
  return list.length;
}

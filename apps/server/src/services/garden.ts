import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { activeSkill, canUseChild, gardenBeds, growMinutes, lifeGrowth, RECIPES } from '@aincrad/game-data';
import type { GardenView, LifeAction } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { characters, characterSkills, gardenPlots } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import type { CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import { grantItem, itemName } from './inventory.ts';
import { recordCol } from './ledger.ts';

/**
 * The kitchen garden (A52). A bed is paid for when it is sown and then grows by the clock alone, whatever its owner is doing:
 * a crop is what a hunt of some hours comes home to. Nothing withers. The caller holds the lock on the character.
 */
const cropOf = (id: string) => RECIPES.find((r) => r.id === id && r.grow);
const farming = (characterId: string) => and(eq(characterSkills.characterId, characterId), eq(characterSkills.skillId, 'farming'));

export async function gardenView(db: Db | Tx, characterId: string): Promise<GardenView | null> {
  const [skill] = await db.select().from(characterSkills).where(farming(characterId));
  if (!skill) return null;
  const rows = await db.select().from(gardenPlots).where(eq(gardenPlots.characterId, characterId)).orderBy(asc(gardenPlots.bed));
  return { beds: gardenBeds(skill.proficiency), sown: rows.map((r) => ({ bed: r.bed, crop: r.crop, readyAt: r.readyAt.toISOString() })) };
}

export async function sow(tx: Tx, ch: CharacterRow, action: Extract<LifeAction, { kind: 'sow' }>, now: Date) {
  const crop = cropOf(action.id);
  if (!crop) throw new GameError('invalid_request');
  const [skill] = await tx.select().from(characterSkills).where(farming(ch.id));
  if (!skill || !activeSkill(skill)) throw new GameError('skill_not_slotted');
  if (!canUseChild(skill, crop.id)) throw new GameError('invalid_request');
  const taken = new Set((await tx.select({ bed: gardenPlots.bed }).from(gardenPlots).where(eq(gardenPlots.characterId, ch.id))).map((r) => r.bed));
  const free = Array.from({ length: gardenBeds(skill.proficiency) }, (_, bed) => bed).filter((bed) => !taken.has(bed));
  // the order says how many beds were free when it was given: sent twice, it sows them once
  if (action.free !== free.length || action.beds > free.length) throw new GameError('garden_stale');
  const cost = crop.grow!.col * action.beds;
  const paid = await tx.update(characters).set({ col: sql`${characters.col} - ${cost}`, version: ch.version + 1 })
    .where(and(eq(characters.id, ch.id), sql`${characters.col} >= ${cost}`)).returning({ id: characters.id });
  if (!paid.length) throw new GameError('insufficient_col');
  await recordCol(tx, ch.id, 'sow', -cost, now);
  const readyAt = new Date(now.getTime() + growMinutes(crop.grow!.hours, skill.proficiency) * 60_000);
  await tx.insert(gardenPlots).values(free.slice(0, action.beds).map((bed) => ({ characterId: ch.id, bed, crop: crop.id, sownAt: now, readyAt })));
  await addEvent(tx, ch.id, 'garden_sown', { name: crop.name, beds: action.beds, cost }, now);
}

/** Everything that is ripe, at once. What one learns of it comes with the harvest, like the rest of a craft. */
export async function harvest(tx: Tx, ch: CharacterRow, now: Date) {
  const ripe = await tx.delete(gardenPlots).where(and(eq(gardenPlots.characterId, ch.id), lte(gardenPlots.readyAt, now))).returning();
  if (!ripe.length) throw new GameError('garden_unripe');
  const [skill] = await tx.select().from(characterSkills).where(farming(ch.id));
  let proficiency = skill?.proficiency ?? 0;
  for (const id of [...new Set(ripe.map((r) => r.crop))].sort()) {
    const crop = cropOf(id), beds = ripe.filter((r) => r.crop === id).length;
    if (!crop) continue;
    const before = proficiency;
    proficiency = lifeGrowth(proficiency, crop, beds);
    await grantItem(tx, ch.id, crop.output, crop.quantity * beds);
    await addEvent(tx, ch.id, 'life_output', { name: itemName(crop.output), quantity: crop.quantity * beds, gain: skill ? proficiency - before : 0, finished: true, short: false }, now);
  }
  if (skill) await tx.update(characterSkills).set({ proficiency }).where(farming(ch.id));
}

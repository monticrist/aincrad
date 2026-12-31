import { FIELD_BEASTS, HUNTING_AREAS, type FieldBeastDef } from '@aincrad/game-data';
import { townFragment } from '@aincrad/game-engine';
import { and, inArray, isNotNull } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.ts';
import { fieldBeasts, worldFloors } from '../db/schema.ts';

/**
 * The ways a great beast of the field stands in (A76). As long as it does nobody finds what lies behind it, by map, by hearsay or by
 * a companion's word; whoever knew the way before keeps it. A floor that has been broken through has no way barred any more.
 */
export type Barred = ReadonlySet<string>;
export type BeastRow = typeof fieldBeasts.$inferSelect;

/** The towns and grounds nobody can find now. */
export async function barredNow(db: Db | Tx): Promise<Barred> {
  const bars = FIELD_BEASTS.filter((b) => b.bars);
  const [rows, open] = await Promise.all([
    db.select({ beast: fieldBeasts.beast }).from(fieldBeasts).where(isNotNull(fieldBeasts.fallenAt)),
    db.select({ floor: worldFloors.floor }).from(worldFloors).where(isNotNull(worldFloors.bossDefeatedAt)),
  ]);
  return new Set(bars.filter((b) => !rows.some((r) => r.beast === b.id) && !open.some((f) => f.floor === b.floor)).flatMap((b) => [...b.bars!.towns, ...b.bars!.areas]));
}

/** Whether a fact would show the way to one of them: where a town lies, or anything about a ground behind it. */
export const showsBarred = (fragmentId: string, barred: Barred): boolean =>
  [...barred].some((id) => fragmentId === townFragment(id) || (!!HUNTING_AREAS[id] && fragmentId.startsWith(`map:${id}:`)));
/** Those of some facts to be learnt that do not. */
export async function withoutBarred(db: Db | Tx, facts: Record<string, number>): Promise<Record<string, number>> {
  const near = FIELD_BEASTS.some((b) => b.bars && Object.keys(facts).some((id) => showsBarred(id, new Set([...b.bars!.towns, ...b.bars!.areas]))));
  if (!near) return facts;
  const barred = await barredNow(db);
  return Object.fromEntries(Object.entries(facts).filter(([id]) => !showsBarred(id, barred)));
}

/** What stands on a floor's grounds because a beast fell there. */
export async function leftStanding(db: Db | Tx, floor: number): Promise<Map<string, FieldBeastDef['stays']>> {
  const beasts = FIELD_BEASTS.filter((b) => b.floor === floor);
  if (!beasts.length) return new Map();
  const rows = await db.select().from(fieldBeasts).where(and(inArray(fieldBeasts.beast, beasts.map((b) => b.id)), isNotNull(fieldBeasts.fallenAt)));
  return new Map(rows.map((r) => [r.areaId!, beasts.find((b) => b.id === r.beast)!.stays]));
}

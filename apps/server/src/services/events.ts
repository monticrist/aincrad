import { desc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.ts';
import { auditLog, characterEvents } from '../db/schema.ts';

/** `at` is when it happened by the server's clock, never the database's: the news is shown in that order. */
export async function addEvent(tx: Tx, characterId: string, type: string, payload: Record<string, unknown>, at: Date): Promise<number> {
  const [{ id }] = await tx.insert(characterEvents).values({ characterId, type, payload, createdAt: at }).returning({ id: characterEvents.id }) as [{ id: number }];
  // Only repetitive summaries expire. Death records, trade receipts and milestones are permanent.
  if (type === 'life_output' || type === 'hunt_settled' || type === 'activity_settled') {
    await tx.execute(sql`delete from character_events where character_id = ${characterId}
      and type = ${type} and id in (
        select id from character_events where character_id = ${characterId}
          and type = ${type} order by id desc offset 64 limit 64
      )`);
  }
  return id;
}

/**
 * Whether what this press of a button asked for has been done already: its answer got lost, and it was asked for again.
 * The character must be locked, so that two of them cannot both find nothing.
 */
export async function doneBefore(tx: Tx, characterId: string, type: string, request: string | undefined): Promise<boolean> {
  if (!request) return false;
  // whoever asks again does so at once: it is among the latest news, however long the whole list has become
  const latest = await tx.select({ type: characterEvents.type, payload: characterEvents.payload }).from(characterEvents)
    .where(eq(characterEvents.characterId, characterId)).orderBy(desc(characterEvents.id)).limit(60);
  return latest.some((e) => e.type === type && e.payload.request === request);
}

/** The same news, gone on: what was told is now this, as of then. */
export const retellEvent = (tx: Tx, id: number, payload: Record<string, unknown>, at: Date) =>
  tx.update(characterEvents).set({ payload, createdAt: at }).where(eq(characterEvents.id, id));

export async function audit(tx: Tx, accountId: string | null, action: string, detail: Record<string, unknown> = {}, ip?: string) {
  await tx.insert(auditLog).values({ accountId, action, detail, ip: ip ?? null });
}

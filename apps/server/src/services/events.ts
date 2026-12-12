import type { Tx } from '../db/client.ts';
import { auditLog, characterEvents } from '../db/schema.ts';

export async function addEvent(tx: Tx, characterId: string, type: string, payload: Record<string, unknown> = {}, at?: Date) {
  await tx.insert(characterEvents).values({ characterId, type, payload, ...(at ? { createdAt: at } : {}) });
}

export async function audit(tx: Tx, accountId: string | null, action: string, detail: Record<string, unknown> = {}, ip?: string) {
  await tx.insert(auditLog).values({ accountId, action, detail, ip: ip ?? null });
}

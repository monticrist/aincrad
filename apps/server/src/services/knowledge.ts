import { and, eq, inArray, like, or, sql } from 'drizzle-orm';
import { confidenceFor, type Confidence } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { accountKnowledge } from '../db/schema.ts';

export interface KnownFact {
  observations: number;
  confidence: Confidence;
  changedAt: Date;
  acquiredAt: Date;
  source: string;
}

/**
 * Records observations. Set semantics by the (account, fragment) primary key; repeated observations raise the count,
 * and confidence (observed → inferred → verified) is derived from it. Survives character death.
 * Returns how many fragments were new to the account and how many rose in confidence.
 */
export async function addObservations(
  tx: Tx, accountId: string, counts: Record<string, number>, source: string, at: Date,
): Promise<{ added: number; upgraded: number; changed: string[] }> {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  if (entries.length === 0) return { added: 0, upgraded: 0, changed: [] };
  const rows = await tx.insert(accountKnowledge)
    .values(entries.map(([fragmentId, n]) => ({
      accountId, fragmentId, observations: n, confidence: confidenceFor(fragmentId, n), source, acquiredAt: at, changedAt: at,
    })))
    .onConflictDoUpdate({
      target: [accountKnowledge.accountId, accountKnowledge.fragmentId],
      set: { observations: sql`${accountKnowledge.observations} + excluded.observations` },
    })
    .returning({
      id: accountKnowledge.fragmentId, observations: accountKnowledge.observations,
      confidence: accountKnowledge.confidence, inserted: sql<boolean>`(xmax = 0)`,
    });
  let added = 0;
  const changed: string[] = [];
  const upgrades = new Map<Confidence, string[]>();
  for (const r of rows) {
    if (r.inserted) {
      added += 1;
      changed.push(r.id);
      continue;
    }
    const next = confidenceFor(r.id, r.observations);
    if (next !== r.confidence) {
      upgrades.set(next, [...(upgrades.get(next) ?? []), r.id]);
      changed.push(r.id);
    }
  }
  for (const [confidence, ids] of upgrades) {
    await tx.update(accountKnowledge).set({ confidence, changedAt: at })
      .where(and(eq(accountKnowledge.accountId, accountId), inArray(accountKnowledge.fragmentId, ids)));
  }
  return { added, upgraded: changed.length - added, changed };
}

/** Kept for callers that only record one-off facts. */
export async function addFragments(tx: Tx, accountId: string, ids: string[], source: string, at: Date): Promise<number> {
  return (await addObservations(tx, accountId, Object.fromEntries(ids.map((id) => [id, 1])), source, at)).added;
}

export async function fragmentSet(db: Db | Tx, accountId: string): Promise<Set<string>> {
  const rows = await db.select({ id: accountKnowledge.fragmentId }).from(accountKnowledge).where(eq(accountKnowledge.accountId, accountId));
  return new Set(rows.map((r) => r.id));
}

/** Full knowledge with counts and confidence, optionally limited to fragment id prefixes. */
export async function knowledgeMap(db: Db | Tx, accountId: string, prefixes?: string[]): Promise<Map<string, KnownFact>> {
  const filter = prefixes && prefixes.length > 0
    ? and(eq(accountKnowledge.accountId, accountId), or(...prefixes.map((p) => like(accountKnowledge.fragmentId, `${p}%`))))
    : eq(accountKnowledge.accountId, accountId);
  const rows = await db.select().from(accountKnowledge).where(filter);
  return new Map(rows.map((r) => [r.fragmentId, { observations: r.observations, confidence: r.confidence, changedAt: r.changedAt, acquiredAt: r.acquiredAt, source: r.source }]));
}

/**
 * Merges purchased knowledge: each fragment is raised to at least `target` observations (never lowered). Merging is a
 * set union with max counts, so buying the same facts twice cannot inflate them.
 */
export async function mergeObservations(
  tx: Tx, accountId: string, targets: Record<string, number>, source: string, at: Date,
): Promise<{ added: number; upgraded: number; changed: string[] }> {
  const entries = Object.entries(targets).filter(([, n]) => n > 0);
  if (entries.length === 0) return { added: 0, upgraded: 0, changed: [] };
  const existing = await knowledgeMap(tx, accountId, entries.map(([id]) => id));
  let added = 0;
  let upgraded = 0;
  const changed: string[] = [];
  for (const [id, n] of entries) {
    const cur = existing.get(id);
    if (!cur) {
      await tx.insert(accountKnowledge).values({
        accountId, fragmentId: id, observations: n, confidence: confidenceFor(id, n), source, acquiredAt: at, changedAt: at,
      }).onConflictDoNothing();
      added += 1;
      changed.push(id);
      continue;
    }
    if (cur.observations >= n) continue;
    const confidence = confidenceFor(id, n);
    await tx.update(accountKnowledge)
      .set({ observations: n, confidence, ...(confidence !== cur.confidence ? { changedAt: at } : {}) })
      .where(and(eq(accountKnowledge.accountId, accountId), eq(accountKnowledge.fragmentId, id), sql`${accountKnowledge.observations} < ${n}`));
    if (confidence !== cur.confidence) {
      upgraded += 1;
      changed.push(id);
    }
  }
  return { added, upgraded, changed };
}

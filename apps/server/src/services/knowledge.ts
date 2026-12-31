import { BALANCE, FLOORS, HUNTING_AREAS, type HuntingAreaDef } from '@aincrad/game-data';
import { and, isNotNull, eq, inArray, like, or, sql } from 'drizzle-orm';
import { factKind, confidenceFor, townFragment, type Confidence } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { accountKnowledge, worldFloors } from '../db/schema.ts';
import { GameError, type ErrorCode } from '../errors.ts';
import { withoutBarred, type Barred } from './barred.ts';

export interface KnownFact {
  observations: number;
  confidence: Confidence;
  changedAt: Date;
  acquiredAt: Date;
  source: string;
}

/** How much of an enemy's health a fight lets anyone see: its share per mille in steps of 5 %, never the number itself. */
export const seenEnemyHp = (share: number) => Math.round(share * 20) * 50;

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

/** whatever can say whether a fragment is known */
export type Facts = { has(fragmentId: string): boolean };

export function mappedCells(areaId: string, known: Facts) {
  let count = 0;
  HUNTING_AREAS[areaId]!.map.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (known.has(`map:${areaId}:${x}.${y}`)) count++;
  });
  return count;
}

/** Raises boss knowledge to what the mapped part of this area shows. Idempotent: reaching a mark again adds nothing. */
export async function learnBossTraces(tx: Tx, accountId: string, area: HuntingAreaDef, at: Date) {
  if (!area.bossTraces) return { added: 0, upgraded: 0, changed: [] as string[] };
  const cells = mappedCells(area.id, new Set((await knowledgeMap(tx, accountId, [`map:${area.id}:`])).keys()));
  const targets = Object.assign({}, ...area.bossTraces.filter((b) => cells >= b.cells).map((b) => b.knowledge)) as Record<string, number>;
  return mergeObservations(tx, accountId, targets, 'exploration', at);
}

/** A map got in town shows where its roads lead as well as one drawn on the spot (A44; the engine reads the latter). Idempotent. */
export async function learnTowns(tx: Tx, accountId: string, area: HuntingAreaDef, at: Date) {
  const cells = mappedCells(area.id, await knowledgeMap(tx, accountId, [`map:${area.id}:`]));
  const shown = area.roads.filter((r) => r.cells > 0 && cells >= r.cells);
  return mergeObservations(tx, accountId, await withoutBarred(tx, Object.fromEntries(shown.map((r) => [townFragment(r.town), 1]))), 'exploration', at);
}

/**
 * Whether the way to a ground is known. A visit cannot be purchased. Once there, mapped terrain (including shared maps) can
 * guide exploration. Whoever has been to the ground itself, led there by a companion's map, finds it again. No map leads past
 * what bars the way (A76).
 */
export function trailProgress(area: HuntingAreaDef, known: Facts, barred: Barred) {
  if (!area.trail) return { open: true, count: 0 };
  const { from, cells } = area.trail;
  const count = mappedCells(from, known);
  return { open: known.has(`map:${area.id}:visited`) || (!barred.has(area.id) && known.has(`map:${from}:visited`) && count >= cells), count };
}

export async function fragmentSet(db: Db | Tx, accountId: string): Promise<Set<string>> {
  return new Set((await fieldKnowledge(db, accountId)).keys());
}

/** Full knowledge with counts and confidence, optionally limited to fragment id prefixes. */
export async function knowledgeMap(db: Db | Tx, accountId: string, prefixes?: string[]): Promise<Map<string, KnownFact>> {
  const filter = prefixes && prefixes.length > 0
    ? and(eq(accountKnowledge.accountId, accountId), or(...prefixes.map((p) => like(accountKnowledge.fragmentId, `${p}%`))))
    : eq(accountKnowledge.accountId, accountId);
  // in a fixed order: whoever lists these must not see them trade places between two reads
  const rows = await db.select().from(accountKnowledge).where(filter).orderBy(accountKnowledge.fragmentId);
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

// Read-only public guide. Ownership, quest checks and market listings use personal rows.
export async function fieldKnowledge(db: Db | Tx, accountId: string, prefixes?: string[]) {
  const known = await knowledgeMap(db, accountId, prefixes);
  const cleared = await db.select({ floor: worldFloors.floor, at: worldFloors.bossDefeatedAt })
    .from(worldFloors).where(isNotNull(worldFloors.bossDefeatedAt));
  if (!cleared.length) return known;
  const dates = new Map(cleared.map(f => [f.floor, f.at!]));
  // Everybody knows the towns of a floor that has been broken through.
  for (const [floor, at] of dates) for (const town of FLOORS[floor]?.towns ?? []) {
    const id = townFragment(town.id);
    if (known.has(id) || (prefixes?.length && !prefixes.some(p => id.startsWith(p)))) continue;
    known.set(id, { confidence: 'verified', observations: 1, changedAt: at, acquiredAt: at, source: 'public' });
  }
  const areas = Object.values(HUNTING_AREAS);
  const frontier = new Set(areas.filter(a => !dates.has(a.floor)).flatMap(a => a.spawns.map(s => s.monsterId)));
  const allowed = new Map<string, Date>();
  for (const area of areas) {
    const at = dates.get(area.floor);
    if (!at) continue;
    allowed.set('map:' + area.id + ':', at);
    for (const s of area.spawns) {
      if (!frontier.has(s.monsterId)) allowed.set('monster:' + s.monsterId + ':', at);
    }
  }
  const keys = [...allowed.keys()].filter(k => !prefixes?.length || prefixes.some(p => k.startsWith(p) || p.startsWith(k)));
  if (!keys.length) return known;
  const id = accountKnowledge.fragmentId;
  const rows = await db.selectDistinct({ id }).from(accountKnowledge).where(and(
    eq(accountKnowledge.confidence, 'verified'), or(...keys.map(k => like(id, k + '%')))));
  for (const { id } of rows) {
    const [category, subject, , detail] = id.split(':');
    const at = allowed.get(category + ':' + subject + ':');
    const kind = factKind(id);
    if (!at || !kind || kind === 'visited' || known.get(id)?.confidence === 'verified') continue;
    if (prefixes?.length && !prefixes.some(p => id.startsWith(p))) continue;
    if (kind === 'habitat' && !allowed.has('map:' + detail + ':')) continue;
    known.set(id, { confidence: 'verified', observations: BALANCE.knowledge.thresholds[kind][1],
      changedAt: at, acquiredAt: at, source: 'public' });
  }
  return known;
}

/** World access is shared, trail progress is personal. Stop at the first locked or missing floor. */
export async function openFieldFloor(db: Db | Tx): Promise<number> {
  const rows = await db.select({ floor: worldFloors.floor, state: worldFloors.state }).from(worldFloors);
  const open = new Set(rows.filter(row => row.state !== 'locked').map(row => row.floor));
  let floor = 1;
  while (open.has(floor + 1)) floor++;
  return floor;
}

/** What belongs to a floor is done standing on it (A43). A floor that is not open yet is not said to exist. */
export async function requireFloor(tx: Tx, ch: { floor: number }, floor: number, unknown: ErrorCode) {
  if (floor !== ch.floor) throw new GameError(floor > await openFieldFloor(tx) ? unknown : 'other_floor');
}

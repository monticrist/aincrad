import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { NpcCareer } from '@aincrad/game-engine';
import type { Db, Tx } from './client.ts';
import { accountKnowledge, activities, npcCareers } from './schema.ts';

/**
 * Three things are large and read with nearly every page: the state of a running hunt, what the hired people have lived through,
 * and all that an account knows. The server keeps what it last read of them. The database still says each time where a line lies and
 * who wrote it last (xmin and ctid): as long as that is the same nothing in it has changed, whoever may have written, and the line
 * itself stays where it is.
 * What is kept is the text, so that everybody who asks gets a copy of their own (scripts/db-traffic.mjs weighs it). What a
 * transaction that failed had written goes with its version: the line is again the one before.
 */
class Kept {
  private readonly lines = new Map<string, { version: string; text: string }>();
  constructor(private readonly most: number) {}
  version(key: string): string { return this.lines.get(key)?.version ?? ''; }
  /** `text`: as it was sent; null when the version asked with was still the right one. */
  read(key: string, version: string, text: string | null): string | undefined {
    const line = text === null ? this.lines.get(key) : { version, text };
    if (line?.version !== version) return undefined;
    this.keep(key, line.version, line.text);
    return line.text;
  }
  keep(key: string, version: string, text: string) {
    // the one asked for last is the last to go
    this.lines.delete(key);
    this.lines.set(key, { version, text });
    for (const old of this.lines.keys()) if (this.lines.size > this.most) this.lines.delete(old);
  }
}

const bytes = (a: string, b: string) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b));
/** The order PostgreSQL gives the keys of a jsonb object: the short ones first, and then byte by byte. */
const asStored = (v: unknown): unknown => (Array.isArray(v) ? v.map(asStored) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => bytes(a, b)).map(([k, x]) => [k, asStored(x)])) : v);
/** An object as it would come back from the database, so that nothing depends on where it was read from. */
const stored = (v: unknown) => JSON.stringify(asStored(JSON.parse(JSON.stringify(v))));
const states = new Kept(200);

const { state: _state, ...light } = getTableColumns(activities);
const lineOf = sql<string>`concat(${activities}.xmin, ${activities}.ctid)`;
export type ActivityRow = typeof activities.$inferSelect;

/** What a character is doing. */
export async function readActivity(db: Db | Tx, characterId: string): Promise<ActivityRow | undefined> {
  for (let had = states.version(characterId); ; had = '') {
    const [row] = await db.select({ ...light, version: lineOf, text: sql<string | null>`case when ${lineOf} = ${had} then null else ${activities.state}::text end` })
      .from(activities).where(eq(activities.characterId, characterId)).limit(1);
    if (!row) return undefined;
    const { version, text, ...act } = row, state = states.read(characterId, version, text);
    // kept no longer, by so many others in between: asked for once more, whole
    if (state !== undefined) return { ...act, state: JSON.parse(state) as ActivityRow['state'] };
  }
}

/** Writes down how a hunt goes on. The next to read it does not have to fetch what this server has just sent. */
export async function writeHunt(tx: Tx, characterId: string, set: Pick<ActivityRow, 'checkpointAt' | 'rngState' | 'totals' | 'state'>) {
  const [row] = await tx.update(activities).set(set).where(eq(activities.characterId, characterId)).returning({ version: lineOf });
  if (row) states.keep(characterId, row.version, stored(set.state));
}

/* ------------------------------------------------------------ the hired people */

const careerLine = sql<string>`concat(${npcCareers}.xmin, ${npcCareers}.ctid, extract(epoch from ${npcCareers.updatedAt}))`;
let careers = new Map<string, { version: string; text: string }>();

/**
 * What they have lived through, by who they are. Only what has changed is sent, and how many of the lines the server already has are
 * still the same: when that is all of them, the two together are the whole table.
 */
export async function readCareers(db: Db | Tx): Promise<Map<string, NpcCareer>> {
  for (let known = careers; ; known = new Map()) {
    const had = sql`any(string_to_array(${[...known.values()].map((c) => c.version).join(' ')}, ' '))`;
    const news = await db.select({ id: npcCareers.npcId, version: careerLine, text: sql<string>`${npcCareers.career}::text` }).from(npcCareers).where(sql`not (${careerLine} = ${had})`);
    const fresh = new Set(news.map((r) => r.id)), still = [...known].filter(([id]) => !fresh.has(id));
    const [{ n } = { n: 0 }] = still.length ? await db.select({ n: sql<number>`count(*)::int` }).from(npcCareers).where(sql`${careerLine} = ${had}`) : [];
    if (n !== still.length) continue;
    careers = new Map([...still, ...news.map(({ id, version, text }) => [id, { version, text }] as const)]);
    return new Map([...careers].map(([id, c]) => [id, JSON.parse(c.text) as NpcCareer]));
  }
}
/** One of them, held until the transaction is over. */
export async function lockCareer(tx: Tx, npcId: string): Promise<typeof npcCareers.$inferSelect | undefined> {
  const had = careers.get(npcId);
  const [row] = await tx.select({ npcId: npcCareers.npcId, nextAt: npcCareers.nextAt, updatedAt: npcCareers.updatedAt, version: careerLine,
    text: sql<string | null>`case when ${careerLine} = ${had?.version ?? ''} then null else ${npcCareers.career}::text end` })
    .from(npcCareers).where(eq(npcCareers.npcId, npcId)).for('no key update');
  if (!row) return undefined;
  const { version, text, ...rest } = row, kept = { version, text: text ?? had!.text };
  careers.set(npcId, kept);
  return { ...rest, career: JSON.parse(kept.text) as NpcCareer };
}
export async function writeCareer(tx: Tx, npcId: string, set: Pick<typeof npcCareers.$inferSelect, 'career' | 'nextAt' | 'updatedAt'>) {
  const [row] = await tx.update(npcCareers).set(set).where(eq(npcCareers.npcId, npcId)).returning({ version: careerLine });
  if (row) careers.set(npcId, { version: row.version, text: stored(set.career) });
}

/* ------------------------------------------------------------ what an account knows */

export type Fact = Readonly<Omit<typeof accountKnowledge.$inferSelect, 'accountId' | 'fragmentId'>>;
interface Known { digest: string; facts: Map<string, { version: string; fact: Fact }> }
const known = new Map<string, Known>();
/** so many facts are kept in all: some ten megabytes */
const FACTS_KEPT = 40_000;
const { accountId: _account, fragmentId, ...factOf } = getTableColumns(accountKnowledge);
const factLine = sql<string>`concat(${accountKnowledge}.xmin, ${accountKnowledge}.ctid)`;

/**
 * All that an account knows, by fragment and in the order of their names; whoever gets it from here only reads the facts. One number
 * over all lines tells whether anything has changed since the last time, and only what has is sent. It is the number from before
 * the lines are read: what comes in between is found the next time.
 */
export async function readKnowledge(db: Db | Tx, accountId: string): Promise<Map<string, Fact>> {
  const own = eq(accountKnowledge.accountId, accountId);
  const [now] = await db.select({ n: sql<number>`count(*)::int`, digest: sql<string>`coalesce(sum(hashtextextended(concat(${fragmentId}, ${factLine}), 0)), 0)::text` }).from(accountKnowledge).where(own);
  let kept = known.get(accountId);
  if (kept?.digest !== now!.digest || kept.facts.size !== now!.n) {
    let had = kept?.facts ?? new Map<string, never>();
    for (;;) {
      const versions = [...had.values()].map((f) => f.version).join(' ');
      const news = await db.select({ id: fragmentId, version: factLine, ...factOf }).from(accountKnowledge)
        .where(versions ? and(own, sql`not (${factLine} = any(string_to_array(${versions}, ' ')))`) : own);
      const facts: Known['facts'] = new Map([...had, ...news.map(({ id, version, ...fact }) => [id, { version, fact: Object.freeze(fact) }] as const)]);
      // more than there are: something the server had is gone. All of it anew
      if (had.size && facts.size > now!.n) { had = new Map(); continue; }
      kept = { digest: now!.digest, facts: new Map([...facts].sort(([a], [b]) => (a < b ? -1 : 1))) };
      break;
    }
  }
  known.delete(accountId);
  known.set(accountId, kept!);
  let all = 0;
  for (const k of known.values()) all += k.facts.size;
  for (const [id, k] of known) if (all > FACTS_KEPT && id !== accountId) { known.delete(id); all -= k.facts.size; }
  return new Map([...kept!.facts].map(([id, f]) => [id, f.fact]));
}

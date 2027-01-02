import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { keepBefore, type Kept } from './beforehand.ts';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface DbHandle {
  db: Db;
  kind: 'postgres' | 'pglite';
  close: () => Promise<void>;
}

const here = dirname(fileURLToPath(import.meta.url));

/** Locates the migrations folder from source (src/db), from the bundled dist, or via MIGRATIONS_DIR. */
export function migrationsFolder(): string {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const candidates = [resolve(here, '../../drizzle'), resolve(here, '../drizzle'), resolve(process.cwd(), 'drizzle')];
  const found = candidates.find((p) => existsSync(resolve(p, 'meta/_journal.json')));
  if (!found) throw new Error(`migrations folder not found (looked in ${candidates.join(', ')})`);
  return found;
}

/** Nothing answers yet: refused, name not known yet, or PostgreSQL itself still starting (57P03) or restarting (57P01). */
const NOT_YET = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', '57P01', '57P03']);

/** A hosted database can come up later than the server that was created with it. A wrong password or name still fails at once. */
async function untilReachable(ask: () => Promise<unknown>, waitMs: number): Promise<void> {
  const until = Date.now() + waitMs;
  for (let wait = 500; ; wait = Math.min(wait * 2, 5_000)) {
    try {
      await ask();
      return;
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      // no answer in time, or something in front of the database takes the call and has nobody to hand it to
      const silent = err instanceof Error && /timeout|terminated/.test(err.message);
      if (!(NOT_YET.has(code) || silent) || Date.now() + wait > until) throw err;
      console.warn(`database not reachable yet (${code || (err as Error).message}), asking again`);
      await new Promise((next) => { setTimeout(next, wait); });
    }
  }
}

/** Two waited for each other and PostgreSQL ended one of them (40P01), or one came too late (40001): nothing of it has happened. */
const BEATEN = new Set(['40P01', '40001']);

/**
 * Every row lock is `for no key update`: it keeps other writers out, but not those who only write a line that refers to the
 * row (an event about another character needs a key share on it, which `for update` would hold up). Where two still take
 * their rows in opposite order, the one PostgreSQL ends starts over here instead of failing the player's request. So the
 * work of a transaction must touch nothing but `tx` and its own variables.
 */
function startingOver(db: Db): Db {
  const once = db.transaction.bind(db);
  db.transaction = async (work, config) => {
    for (let tries = 1; ; tries++) {
      try {
        return await once(work, config);
      } catch (err) {
        const code = (err as { code?: string }).code ?? (err as { cause?: { code?: string } }).cause?.code ?? '';
        if (!BEATEN.has(code) || tries === 5) throw err;
        console.warn(`another transaction was in the way (${code}), trying again`);
        await new Promise((next) => { setTimeout(next, Math.random() * 60 * tries); });
      }
    }
  };
  return db;
}

const told = (kept: Kept | null) => { if (kept) console.log(`the tables are about to change: a copy of them is kept in ${kept.schema}`); };

/**
 * DATABASE_URL:
 *   postgres://… or postgresql://…   → node-postgres pool (production)
 *   pglite://memory                  → in-memory embedded Postgres (tests)
 *   pglite://./data/pglite           → on-disk embedded Postgres (local development)
 */
export async function openDb(url: string, opts: { migrate?: boolean; waitMs?: number } = {}): Promise<DbHandle> {
  const migrate = opts.migrate ?? true;
  if (url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const target = url.slice('pglite://'.length);
    let client: InstanceType<typeof PGlite>;
    if (target === 'memory' || target === '') {
      client = new PGlite();
    } else {
      const dir = resolve(process.cwd(), target);
      mkdirSync(dirname(dir), { recursive: true });
      client = new PGlite(dir);
    }
    const db = drizzle(client, { schema }) as unknown as Db;
    if (migrate) {
      told(await keepBefore({ query: async (text, params) => client.query<Record<string, unknown>>(text, params) }, migrationsFolder()));
      const { migrate: run } = await import('drizzle-orm/pglite/migrator');
      await run(db as never, { migrationsFolder: migrationsFolder() });
    }
    return { db, kind: 'pglite', close: () => client.close() };
  }
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const pg = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const pool = new pg.default.Pool({
      connectionString: url, max: 10, connectionTimeoutMillis: 10_000,
      // the database only sees a transaction at rest while a night's hunting is worked out in it, half a minute on a small
      // server: whatever the host's default is, it must not be ended for that
      onConnect: async (client) => { await client.query('set idle_in_transaction_session_timeout = 0'); },
    });
    // A connection the database closed (a restart, maintenance) is replaced by the next query; one lost in the middle of a
    // transaction fails that request only. Unheard, either event would end the process.
    const lost = (err: Error) => console.error(`database connection lost: ${err.message}`);
    pool.on('error', lost);
    pool.on('connect', (client) => { client.on('error', lost); });
    try {
      await untilReachable(() => pool.query('select 1'), opts.waitMs ?? 120_000);
    } catch (err) {
      await pool.end();
      throw err;
    }
    const db = startingOver(drizzle(pool, { schema }) as unknown as Db);
    if (migrate) {
      try {
        const one = await pool.connect();
        try { told(await keepBefore(one, migrationsFolder())); } finally { one.release(); }
      } catch (err) {
        await pool.end();
        throw err;
      }
      const { migrate: run } = await import('drizzle-orm/node-postgres/migrator');
      await run(db as never, { migrationsFolder: migrationsFolder() });
    }
    return { db, kind: 'postgres', close: () => pool.end() };
  }
  throw new Error('Unsupported DATABASE_URL scheme');
}

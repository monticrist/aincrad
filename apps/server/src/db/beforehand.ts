import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { Sql } from './backup.ts';

/**
 * Before the server changes the tables it lays a copy of every one of them beside them, in a schema of its own in the same database. So
 * there is a way back from a version that did harm, even where nobody made a backup first and the host makes none. It is no help when the
 * database itself is lost: for that there is `npm run db:backup`, which also writes such a copy into a file (`-- before`). If no copy can be
 * made the tables are not touched either, and the server does not start: the host goes on with the version before.
 */
export interface Kept { schema: string; /** the last migration it had */ migration: number; at: Date }

const FOR_MS = 14 * 24 * 3_600_000;
const NAME = /^before_(\d+)_(\d+)$/;
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The copies there are, the newest first. */
export async function keptCopies(db: Sql): Promise<Kept[]> {
  const { rows } = await db.query(`select nspname::text as name from pg_namespace where nspname like 'before%'`);
  return rows.flatMap((r) => {
    const schema = String(r.name), [, migration, seconds] = NAME.exec(schema) ?? [];
    return seconds ? [{ schema, migration: Number(migration), at: new Date(Number(seconds) * 1000) }] : [];
  }).sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** What the database was last brought up to; null for one that is new. */
async function lastMigration(db: Sql): Promise<number | null> {
  const { rows: [there] } = await db.query(`select to_regclass('drizzle.__drizzle_migrations') is not null as yes`);
  if (!there!.yes) return null;
  const { rows: [last] } = await db.query('select max(created_at)::text as at from drizzle.__drizzle_migrations');
  return last!.at === null ? null : Number(last!.at);
}

/**
 * Makes the copy if there are migrations to come, and lets go of those older than two weeks. `db` has to be one connection. All of a copy is
 * of one moment, and the game may go on meanwhile. Of a server that starts again and again only the last copy stays.
 */
export async function keepBefore(db: Sql, migrationsFolder: string, now = Date.now()): Promise<Kept | null> {
  const had = await lastMigration(db);
  if (had === null) return null;
  const copies = await keptCopies(db);
  for (const old of copies.filter((c) => now - c.at.getTime() > FOR_MS)) await db.query(`drop schema if exists ${quote(old.schema)} cascade`);
  if (!readMigrationFiles({ migrationsFolder }).some((m) => m.folderMillis > had)) return null;
  const schema = `before_${had}_${Math.floor(now / 1000)}`;
  await db.query('begin isolation level repeatable read');
  try {
    await db.query('set local statement_timeout = 0');
    for (const same of copies.filter((c) => c.migration === had)) await db.query(`drop schema if exists ${quote(same.schema)} cascade`);
    await db.query(`create schema ${quote(schema)}`);
    const { rows } = await db.query(`select tablename::text as name from pg_tables where schemaname = 'public' order by tablename`);
    for (const { name } of rows) await db.query(`create table ${quote(schema)}.${quote(String(name))} as table public.${quote(String(name))}`);
    await db.query('commit');
  } catch (err) {
    await db.query('rollback');
    throw err;
  }
  return { schema, migration: had, at: new Date(Math.floor(now / 1000) * 1000) };
}

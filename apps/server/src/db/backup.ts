import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { createGunzip, createGzip, type Gunzip } from 'node:zlib';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrationsFolder } from './client.ts';
import type { Kept } from './beforehand.ts';

/**
 * A copy of the whole game in one file, without PostgreSQL's own tools: for a host that makes none (Render's free plan), and to
 * move to another database. One gzipped text file, a row a line as PostgreSQL writes it (never read as numbers here, so that
 * none is rounded), after a first line that says which migrations it had. It holds password hashes and sessions: keep it private.
 */
export interface Sql { query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

/** how many rows, and what they come to, whatever order they are in */
export type Counted = Record<string, { rows: number; sum: string }>;

const LOTS = 200;
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
class Tally {
  rows = 0;
  private sum = 0n;
  add(line: string) {
    this.rows++;
    this.sum = (this.sum + BigInt(`0x${createHash('sha256').update(line).digest('hex').slice(0, 32)}`)) % (1n << 128n);
  }
  get result() { return { rows: this.rows, sum: this.sum.toString(16) }; }
}

async function tablesOf(db: Sql, schema = 'public'): Promise<string[]> {
  const { rows } = await db.query('select tablename from pg_tables where schemaname = $1 order by tablename', [schema]);
  return rows.map((r) => String(r.tablename));
}

/** The same row has to read the same everywhere, whatever the host has set; and no host may end the work between two questions. */
async function plainly(db: Sql) {
  for (const s of [`timezone = 'UTC'`, `bytea_output = 'hex'`, 'extra_float_digits = 1', 'idle_in_transaction_session_timeout = 0', 'statement_timeout = 0']) await db.query(`set ${s}`);
}

/** Lines end with \n and nothing else: node's own readline also breaks at U+2028, which a name may hold. */
async function* linesOf(text: AsyncIterable<string>): AsyncGenerator<string> {
  let rest = '';
  for await (const part of text) {
    const lines = (rest + part).split('\n');
    rest = lines.pop()!;
    yield* lines;
  }
  if (rest) yield rest;
}

/** Everything as it is at one moment, while the game goes on. Changes nothing. */
async function* rowsOf(db: Sql, each: (table: string) => void, schema = 'public'): AsyncGenerator<[table: string, row: string]> {
  for (const table of await tablesOf(db, schema)) {
    each(table);
    await db.query(`declare lines no scroll cursor for select row_to_json(t)::text as line from ${quote(schema)}.${quote(table)} t`);
    for (;;) {
      const { rows } = await db.query(`fetch ${LOTS} from lines`);
      for (const r of rows) yield [table, String(r.line)];
      if (rows.length < LOTS) break;
    }
    await db.query('close lines');
  }
}

/** `kept`: not the game as it is, but a copy the server made before it changed the tables (beforehand.ts). */
export async function backUp(db: Sql, file: string, kept?: Kept): Promise<Counted> {
  const zip = createGzip(), out = createWriteStream(file, { flags: 'wx', mode: 0o600 });
  const failed = new Promise<never>((_, no) => { out.on('error', no); zip.on('error', no); });
  failed.catch(() => {});
  zip.pipe(out);
  const write = async (line: string) => { if (!zip.write(`${line}\n`)) await Promise.race([once(zip, 'drain'), failed]); };
  const tally: Record<string, Tally> = {};
  await plainly(db);
  await db.query('begin isolation level repeatable read read only');
  try {
    const { rows } = await db.query('select created_at::text as at from drizzle.__drizzle_migrations order by created_at desc limit 1');
    await write(JSON.stringify({ aincrad: 1, migration: kept?.migration ?? Number(rows[0]!.at) }));
    for await (const [table, row] of rowsOf(db, (t) => { tally[t] = new Tally(); }, kept?.schema)) {
      tally[table]!.add(row);
      await write(`${table}\t${row}`);
    }
  } finally {
    await db.query('rollback');
  }
  const counted = Object.fromEntries(Object.entries(tally).map(([t, n]) => [t, n.result]));
  await write(JSON.stringify({ end: counted }));
  zip.end();
  await Promise.race([once(out, 'close'), failed]);
  // it is a backup only once it could be read again to its last line
  const read = await readBackup(file, async () => {});
  if (JSON.stringify(read) !== JSON.stringify(counted)) throw new Error('the file does not hold what was read');
  return counted;
}

/** Reads a file through and checks it against its own last line; `lot` gets the rows of one table at a time. */
export async function readBackup(file: string, lot: (table: string, rows: string[]) => Promise<void>, head?: (migration: number) => Promise<void>): Promise<Counted> {
  const tally: Record<string, Tally> = {};
  let end: Counted | undefined, first = true, table = '', rows: string[] = [];
  const flush = async () => { if (rows.length) await lot(table, rows); rows = []; };
  const source = createReadStream(file), text = source.pipe(createGunzip()).setEncoding('utf8') as Gunzip;
  source.on('error', (err) => text.destroy(err));
  for await (const line of linesOf(text)) {
    if (first) {
      const said = JSON.parse(line) as { aincrad?: number; migration: number };
      if (said.aincrad !== 1) throw new Error('not a backup of this game');
      await head?.(said.migration);
      first = false;
      continue;
    }
    if (line.startsWith('{')) { end = (JSON.parse(line) as { end: Counted }).end; continue; }
    const at = line.indexOf('\t'), of = line.slice(0, at), row = line.slice(at + 1);
    if (of !== table || rows.length >= LOTS) { await flush(); table = of; }
    (tally[of] ??= new Tally()).add(row);
    rows.push(row);
  }
  await flush();
  if (!end) throw new Error('the file is cut short');
  const seen = Object.fromEntries(Object.keys(end).map((t) => [t, (tally[t] ?? new Tally()).result]));
  if (JSON.stringify(seen) !== JSON.stringify(end)) throw new Error('the file is damaged');
  return end;
}

/**
 * Puts a backup into an empty database, all of it or nothing: the tables as they were at its last migration, then every row. The
 * server brings it up to date when it starts. Refuses a database in which there is anything.
 */
export async function restore(db: Sql, file: string): Promise<Counted> {
  if ((await tablesOf(db)).length) throw new Error('this database is not empty');
  await plainly(db);
  await db.query('begin');
  try {
    let keys: Record<string, unknown>[] = [];
    const counted = await readBackup(file, async (table, rows) => {
      const columns = Object.keys(JSON.parse(rows[0]!) as object).map(quote).join(', ');
      await db.query(`insert into public.${quote(table)} (${columns}) select ${columns} from json_populate_recordset(null::public.${quote(table)}, $1::json)`, [`[${rows.join(',')}]`]);
    }, async (migration) => {
      const all = readMigrationFiles({ migrationsFolder: migrationsFolder() }), had = all.filter((m) => m.folderMillis <= migration);
      if (all.every((m) => m.folderMillis !== migration)) throw new Error('made by another version of the game: use that one to restore it');
      await db.query('create schema if not exists drizzle');
      await db.query('create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)');
      for (const m of had) {
        for (const statement of m.sql) if (statement.trim()) await db.query(statement);
        await db.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)', [m.hash, m.folderMillis]);
      }
      // rows refer to rows of tables that come later: the ties are taken off, and put back when all of them are in
      keys = (await db.query(`select conrelid::regclass::text as t, conname as name, pg_get_constraintdef(oid) as def from pg_constraint
        where contype = 'f' and connamespace = 'public'::regnamespace`)).rows;
      for (const k of keys) await db.query(`alter table ${String(k.t)} drop constraint ${quote(String(k.name))}`);
      // and what the migrations themselves wrote is in the backup as well
      for (const table of await tablesOf(db)) await db.query(`delete from public.${quote(table)}`);
    });
    for (const k of keys) await db.query(`alter table ${String(k.t)} add constraint ${quote(String(k.name))} ${String(k.def)}`);
    const counters = await db.query(`select table_name as t, column_name as c from information_schema.columns where table_schema = 'public' and column_default like 'nextval(%'`);
    for (const { t, c } of counters.rows) {
      await db.query(`select setval(pg_get_serial_sequence($1, $2), greatest(1, (select coalesce(max(${quote(String(c))}), 1) from public.${quote(String(t))})))`, [`public.${quote(String(t))}`, String(c)]);
    }
    const now: Record<string, Tally> = {};
    for await (const [table, row] of rowsOf(db, (t) => { now[t] = new Tally(); })) now[table]!.add(row);
    for (const [table, was] of Object.entries(counted)) {
      if (JSON.stringify(now[table]?.result) !== JSON.stringify(was)) throw new Error(`${table} is not what it was`);
    }
    await db.query('commit');
    return counted;
  } catch (err) {
    await db.query('rollback');
    throw err;
  }
}

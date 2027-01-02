import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { backUp, readBackup, restore, type Sql } from '../src/db/backup.ts';
import { migrationsFolder, openDb } from '../src/db/client.ts';
import { keepBefore, keptCopies } from '../src/db/beforehand.ts';
import { seedWorld } from '../src/db/seed.ts';
import { settleNpcCareers } from '../src/services/npcCareer.ts';

/** A whole game goes into a file and comes out of it as it was: on the embedded database, and on PostgreSQL where there is one. */
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
const folder = mkdtempSync(join(process.cwd(), '.aincrad-restart-'));
const file = join(folder, 'game.gz');
const closing: (() => Promise<unknown>)[] = [];

/** an empty database, as `url` for the server and as plain questions for the backup */
async function empty(): Promise<{ sql: Sql; url: string; leave(): Promise<unknown> }> {
  const server = process.env.TEST_DATABASE_URL;
  if (!server) {
    const at = join(folder, randomUUID()), db = new PGlite(at);
    return { sql: { query: async (text, params) => db.query<Record<string, unknown>>(text, params) }, url: `pglite://${at}`, leave: () => db.close() };
  }
  const name = `aincrad_backup_${randomUUID().replaceAll('-', '')}`, admin = new pg.Client({ connectionString: server });
  await admin.connect();
  await admin.query(`create database ${name}`);
  closing.push(async () => { await admin.query(`drop database ${name}`); await admin.end(); });
  const url = Object.assign(new URL(server), { pathname: `/${name}` }).href, client = new pg.Client({ connectionString: url });
  await client.connect();
  return { sql: { query: (text, params) => client.query(text, params) }, url, leave: () => client.end() };
}

let t = Date.parse('2026-12-01T00:00:00Z');
let made: Awaited<ReturnType<typeof empty>>;
async function game(url: string) {
  const handle = await openDb(url);
  await seedWorld(handle.db);
  const app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
  const login = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: 'keeper' } });
  const headers = { cookie: `aincrad_session=${login.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  return {
    handle, get: async (path: string) => (await app.inject({ method: 'GET', url: path, headers })).json(),
    post: async (path: string, payload: object = {}) => { const r = await app.inject({ method: 'POST', url: path, payload, headers }); expect(r.statusCode, `${path} ${r.body}`).toBeLessThan(300); },
    leave: async () => { await app.close(); await handle.close(); },
  };
}

beforeAll(async () => {
  const start = await empty();
  await start.leave();
  const g = await game(start.url);
  await settleNpcCareers(g.handle.db, new Date(t));
  await g.post('/api/characters', { name: '지킴이', startingWeapon: 'oneHandedSword' });
  await g.post('/api/party', { name: '따옴표 "와" 탭\t조', role: 'striker' });
  await g.post('/api/party/hire', { npcId: 'npc-support-1' });
  await g.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced', restAt: 80, breakAt: 60, recoverIn: 'field' } });
  t += 30 * 60_000;
  await g.get('/api/dashboard');
  await g.leave();
  // read by a connection of its own, as the tool does
  if (process.env.TEST_DATABASE_URL) {
    const client = new pg.Client({ connectionString: start.url });
    await client.connect();
    made = { url: start.url, sql: { query: (text, params) => client.query(text, params) }, leave: () => client.end() };
  } else {
    const db = new PGlite(start.url.slice('pglite://'.length));
    made = { url: start.url, sql: { query: async (text, params) => db.query<Record<string, unknown>>(text, params) }, leave: () => db.close() };
  }
  closing.push(() => made.leave());
});
afterAll(async () => {
  for (const close of closing.reverse()) await close();
  rmSync(folder, { recursive: true, force: true });
});

it('comes back row for row, and the game goes on from it', async () => {
  // a line separator in a text, and a host that keeps another time
  await made.sql.query(`update parties set name = name || U&'\\2028' || '끝'`);
  await made.sql.query(`set timezone = 'Asia/Seoul'`);
  const kept = await backUp(made.sql, file);
  expect(kept.characters!.rows).toBe(1);
  expect(kept.character_events!.rows).toBeGreaterThan(2);
  const other = await empty();
  await other.sql.query(`set timezone = 'America/New_York'`);
  expect(await restore(other.sql, file)).toEqual(kept);
  await expect(restore(other.sql, file)).rejects.toThrow('not empty');
  await other.leave();
  const g = await game(other.url);
  const { character } = await g.get('/api/dashboard') as { character: { name: string; activity: { type: string } } };
  expect(character).toMatchObject({ name: '지킴이', activity: { type: 'hunting' } });
  // and new rows get numbers of their own
  await g.post('/api/activity/stop');
  await g.leave();
});

it('a file that is cut short, changed or somebody else\'s is refused, and leaves nothing behind', async () => {
  const text = gunzipSync(readFileSync(file)).toString();
  const bad = async (content: string) => { const at = join(folder, `${randomUUID()}.gz`); writeFileSync(at, gzipSync(content)); return at; };
  const cut = await bad(text.slice(0, text.lastIndexOf('{"end"')));
  await expect(readBackup(cut, async () => {})).rejects.toThrow('cut short');
  const changed = await bad(text.replace('지킴이', '남의것'));
  const target = await empty();
  await expect(restore(target.sql, changed)).rejects.toThrow('damaged');
  await expect(restore(target.sql, await bad('{"a":1}\n'))).rejects.toThrow('not a backup');
  // all or nothing: the same database still takes the right one
  expect((await restore(target.sql, file)).accounts!.rows).toBe(1);
  await target.leave();
});

/** the game as it was before there were letters between parties, with one account; and the last migration it had */
async function older() {
  const history = readMigrationFiles({ migrationsFolder: migrationsFolder() }), then = history.findIndex((m) => m.sql.some((s) => s.includes('CREATE TABLE "party_letters"')));
  const old = await empty();
  await old.sql.query('create schema drizzle');
  await old.sql.query('create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)');
  for (const m of history.slice(0, then)) {
    for (const s of m.sql) if (s.trim()) await old.sql.query(s);
    await old.sql.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)', [m.hash, m.folderMillis]);
  }
  await old.sql.query(`insert into accounts (display_name) values ('옛사람')`);
  return { ...old, migration: history[then - 1]!.folderMillis };
}
/** a look into a database nobody has open just now */
async function look<T>(url: string, at: (sql: Sql) => Promise<T>): Promise<T> {
  if (process.env.TEST_DATABASE_URL) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try { return await at({ query: (text, params) => client.query(text, params) }); } finally { await client.end(); }
  }
  const db = new PGlite(url.slice('pglite://'.length));
  try { return await at({ query: async (text, params) => db.query<Record<string, unknown>>(text, params) }); } finally { await db.close(); }
}

it('a copy of an older version is put back as that one had it, and brought up to date by the server', async () => {
  const old = await older();
  const at = join(folder, 'old.gz');
  await backUp(old.sql, at);
  await old.leave();
  const target = await empty();
  await restore(target.sql, at);
  await target.leave();
  const handle = await openDb(target.url);
  await handle.close();
  const target2 = process.env.TEST_DATABASE_URL ? null : new PGlite(target.url.slice('pglite://'.length));
  if (target2) {
    expect((await target2.query('select display_name from accounts')).rows).toEqual([{ display_name: '옛사람' }]);
    expect((await target2.query('select count(*)::int as n from party_letters')).rows).toEqual([{ n: 0 }]);
    await target2.close();
  }
});

it('the server lays a copy beside the tables before it changes them, and the way back is the same as from a file', async () => {
  const old = await older();
  await old.leave();
  await (await openDb(old.url)).close();
  const at = join(folder, 'before.gz');
  await look(old.url, async (sql) => {
    const copies = await keptCopies(sql);
    expect(copies).toMatchObject([{ migration: old.migration }]);
    // the version after it does harm
    await sql.query(`update accounts set display_name = '망가진 이름'`);
    expect((await backUp(sql, at, copies[0])).accounts!.rows).toBe(1);
  });
  const target = await empty();
  await restore(target.sql, at);
  expect((await target.sql.query('select display_name from accounts')).rows).toEqual([{ display_name: '옛사람' }]);
  await target.leave();
  await (await openDb(target.url)).close();

  // where nothing is to change no copy is made, and after two weeks it is let go
  await (await openDb(old.url)).close();
  await look(old.url, async (sql) => {
    expect(await keptCopies(sql)).toHaveLength(1);
    expect(await keepBefore(sql, migrationsFolder(), Date.now() + 13 * 86_400_000)).toBeNull();
    expect(await keptCopies(sql)).toHaveLength(1);
    await keepBefore(sql, migrationsFolder(), Date.now() + 15 * 86_400_000);
    expect(await keptCopies(sql)).toEqual([]);
  });
});

it('where no copy can be made nothing is changed, and of one version only the last copy stays', async () => {
  const old = await older();
  const full: Sql = { query: async (text, params) => { if (/^create table "before/.test(text)) throw new Error('disk full'); return old.sql.query(text, params); } };
  await expect(keepBefore(full, migrationsFolder())).rejects.toThrow('disk full');
  expect(await keptCopies(old.sql)).toEqual([]);
  const first = await keepBefore(old.sql, migrationsFolder(), Date.now() - 60_000), second = await keepBefore(old.sql, migrationsFolder());
  expect(second!.schema).not.toBe(first!.schema);
  expect(await keptCopies(old.sql)).toEqual([second]);
  await old.leave();
  // and a new game has nothing to keep
  const fresh = await empty();
  expect(await keepBefore(fresh.sql, migrationsFolder())).toBeNull();
  await fresh.leave();
  await (await openDb(fresh.url)).close();
  expect(await look(fresh.url, keptCopies)).toEqual([]);
});

import { expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrationsFolder } from '../src/db/client.ts';

const config = { migrationsFolder: migrationsFolder() };
const history = readMigrationFiles(config);

it('keeps new migration timestamps beyond the previous high-water mark', () => {
  for (let i = 12; i < history.length; i++) {
    expect(history[i]!.folderMillis).toBeGreaterThan(Math.max(...history.slice(0, i).map(m => m.folderMillis)));
  }
});

it('upgrades a database last started on 0009 without losing existing data', async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    // Use the real historical SQL and the same cutoff as the on-disk database.
    for (const migration of history.slice(0, 10)) {
      for (const statement of migration.sql) await pg.exec(statement);
    }
    await pg.exec(`
      CREATE SCHEMA drizzle;
      CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint);
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('0009', ${history[9]!.folderMillis});
      INSERT INTO npc_careers (npc_id, career, next_at, updated_at) VALUES ('sample', '{}', now(), now());
    `);
    await migrate(db, config);
    await migrate(db, config);
    await pg.query('SELECT account_id, seed, version, created_at FROM character_origins');
    await pg.query('SELECT plan FROM raids');
    expect((await pg.query('SELECT npc_id FROM npc_careers')).rows).toEqual([{ npc_id: 'sample' }]);
  } finally {
    await pg.close();
  }
});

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

it.each([history[9]!.folderMillis, 1797735600000, 1797803222895])('upgrades earlier migration cutoff %i without losing data', async cutoff => {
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
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('legacy', ${cutoff});
      INSERT INTO npc_careers (npc_id, career, next_at, updated_at) VALUES ('sample', '{}', now(), now());
    `);
    await migrate(db, config);
    await migrate(db, config);
    await pg.query('SELECT account_id, seed, version, created_at FROM character_origins');
    await pg.query('SELECT plan FROM raids');
    await pg.query('SELECT field_duty FROM party_members');
    expect((await pg.query('SELECT npc_id FROM npc_careers')).rows).toEqual([{ npc_id: 'sample' }]);
  } finally {
    await pg.close();
  }
});

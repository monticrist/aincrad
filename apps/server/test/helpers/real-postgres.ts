import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';

/**
 * TEST_DATABASE_URL=postgres://… npm test: the server tests on a PostgreSQL server, through the driver that is used in
 * production. Every in-memory database a test asks for becomes a database of its own there, dropped when the test closes it.
 * (Tests that keep a database in a folder, such as the restart test, stay on PGlite.)
 */
vi.mock('../../src/db/client.ts', async (original) => {
  const real = await original<typeof import('../../src/db/client.ts')>();
  const { default: pg } = await import('pg');
  const server = process.env.TEST_DATABASE_URL!;
  const ask = async (statement: string) => {
    const client = new pg.Client({ connectionString: server });
    await client.connect();
    try { await client.query(statement); } finally { await client.end(); }
  };
  const openDb: typeof real.openDb = async (url, opts) => {
    if (url !== 'pglite://memory') return real.openDb(url, opts);
    const name = `aincrad_${randomUUID().replaceAll('-', '')}`;
    await ask(`create database ${name}`);
    const target = new URL(server);
    target.pathname = `/${name}`;
    const handle = await real.openDb(target.href, opts);
    return { ...handle, close: async () => { await handle.close(); await ask(`drop database ${name}`); } };
  };
  return { ...real, openDb };
});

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

it('finds the towns that maps drawn before towns were hidden already lead to, and no others', async () => {
  const pg = new PGlite();
  try {
    const towns = history.findIndex((m) => m.sql.some((s) => s.includes('ADD COLUMN "town"')));
    for (const migration of history.slice(0, towns)) for (const statement of migration.sql) await pg.exec(statement);
    const account = async (name: string) => (await pg.query<{ id: string }>('INSERT INTO accounts (display_name) VALUES ($1) RETURNING id', [name])).rows[0]!;
    const mapper = await account('mapper'), beginner = await account('beginner');
    const know = (owner: string, fragment: string) => pg.query(
      `INSERT INTO account_knowledge (account_id, fragment_id, confidence, source) VALUES ($1, $2, 'observed', 'hunting')`, [owner, fragment]);
    for (const [area, n] of [['f1-horunka-forest', 3], ['f1-nepent-grove', 2], ['f1-labyrinth-outskirts', 2]] as const) {
      await know(mapper.id, `map:${area}:visited`);
      for (let i = 0; i < n; i++) await know(mapper.id, `map:${area}:${i}.1`);
    }
    await know(beginner.id, 'map:f1-horunka-forest:visited');
    for (const statement of history[towns]!.sql) await pg.exec(statement);
    const { rows } = await pg.query(`SELECT account_id, fragment_id, confidence, observations FROM account_knowledge WHERE fragment_id LIKE 'town:%'`);
    // two maps lead to Horunka, the third one is a cell short of Tolbana
    expect(rows).toEqual([{ account_id: mapper.id, fragment_id: 'town:f1-horunka:place', confidence: 'verified', observations: 1 }]);
  } finally {
    await pg.close();
  }
});

it('puts parties that kept their dead in order, and keeps what was agreed on with companions', async () => {
  const pg = new PGlite();
  try {
    const people = history.findIndex((m) => m.sql.some((s) => s.includes('CREATE TABLE "party_letters"')));
    for (const migration of history.slice(0, people)) for (const statement of migration.sql) await pg.exec(statement);
    const one = async (sql: string, values: unknown[]) => (await pg.query<{ id: string }>(sql, values)).rows[0]!.id;
    const person = async (name: string, dead = false) => {
      const account = await one('INSERT INTO accounts (display_name) VALUES ($1) RETURNING id', [name]);
      return one(`INSERT INTO characters (account_id, name, status, hp, max_hp, attributes, starting_weapon, rng_seed, died_at)
        VALUES ($1, $2, $3, $4, 100, '{}', 'dagger', 1, ${dead ? 'now()' : 'NULL'}) RETURNING id`, [account, name, dead ? 'dead' : 'alive', dead ? 0 : 50]);
    };
    let minute = 0;
    const party = async (leader: string, others: string[], npcs: string[], status = 'forming') => {
      const id = await one(`INSERT INTO parties (leader_character_id, name, status, tactics) VALUES ($1, 'p', $2, '{}') RETURNING id`, [leader, status]);
      for (const c of [leader, ...others]) await pg.query(`INSERT INTO party_members (party_id, character_id, role, joined_at) VALUES ($1, $2, 'tank', now() + make_interval(mins => $3))`, [id, c, minute++]);
      for (const n of npcs) await pg.query(`INSERT INTO party_members (party_id, npc_id, role, joined_at) VALUES ($1, $2, 'tank', now() + make_interval(mins => $3))`, [id, n, minute++]);
      return id;
    };
    const lead = await person('lead'), mate = await person('mate');
    const fine = await party(lead, [mate], ['npc-tank-2', 'npc-support-1']);
    const heir = await person('heir'), later = await person('later');
    const headless = await party(await person('gone', true), [heir, later, await person('fallen', true)], ['npc-tank-1']);
    const empty = await party(await person('alone', true), [], ['npc-tank-1']);
    const fighting = await party(await person('downed', true), [await person('fighter')], [], 'in_battle');
    for (const statement of history[people]!.sql) await pg.exec(statement);

    const state = async (id: string) => {
      const [p] = (await pg.query<Record<string, unknown>>('SELECT status, leader_character_id AS leader, purpose, entry, min_level, wanted FROM parties WHERE id = $1', [id])).rows;
      const ms = (await pg.query<{ who: string; fee: number | null }>('SELECT coalesce(npc_id, character_id::text) AS who, fee FROM party_members WHERE party_id = $1 ORDER BY joined_at', [id])).rows;
      return { ...p, members: ms.map((m) => m.who), fees: ms.flatMap((m) => m.fee ?? []) };
    };
    expect(await state(fine)).toEqual({ status: 'forming', leader: lead, purpose: 'hunt', entry: 'open', min_level: 1, wanted: [], members: [lead, mate, 'npc-tank-2', 'npc-support-1'], fees: [70, 30] });
    expect(await state(headless)).toMatchObject({ status: 'forming', leader: heir, members: [heir, later, 'npc-tank-1'], fees: [40] });
    expect(await state(empty)).toMatchObject({ status: 'disbanded', members: [] });
    // one in the middle of a battle is left as it is: the end of the battle sees to it
    expect(await state(fighting)).toMatchObject({ status: 'in_battle', members: [expect.any(String), expect.any(String)] });
    const met = (await pg.query<{ n: string; f: string }>(`SELECT a.display_name AS n, k.fragment_id AS f FROM account_knowledge k JOIN accounts a ON a.id = k.account_id WHERE k.fragment_id LIKE 'npc:%' ORDER BY 1, 2`)).rows;
    expect(met.filter((r) => ['lead', 'mate'].includes(r.n)).map((r) => `${r.n} ${r.f}`)).toEqual([
      'lead npc:npc-support-1:met', 'lead npc:npc-tank-2:met', 'mate npc:npc-support-1:met', 'mate npc:npc-tank-2:met',
    ]);
  } finally {
    await pg.close();
  }
});

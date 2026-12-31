import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, sql } from 'drizzle-orm';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db/client.ts';
import { readActivity, readCareers, readKnowledge, writeCareer } from '../src/db/kept.ts';
import { accountKnowledge, activities, characters, npcCareers } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

/** What the server keeps of its largest lines is always what the database has, to the order of the keys, whoever wrote it. */
const config = loadConfig({ AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
let t = Date.parse('2026-12-01T00:00:00Z'), app: FastifyInstance, handle: Awaited<ReturnType<typeof openDb>>, db: Db;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  db = handle.db;
  await seedWorld(db);
  app = await buildApp({ db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function hunter(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const headers = { cookie: `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  const post = async (url: string, payload: object = {}) => { const r = await app.inject({ method: 'POST', url, payload, headers }); expect(r.statusCode, r.body.slice(0, 200)).toBeLessThan(300); return r.json(); };
  await post('/api/dev/origin', { seed: 11 });
  await post('/api/characters', { name, startingWeapon: 'oneHandedSword' });
  await post('/api/opening', { answer: 'alone' });
  await post('/api/dev/character', { level: 8, items: { healingPotion: 40 } });
  await post('/api/party', { name: `${name} party`, role: 'striker' });
  for (const npcId of ['npc-tank-1', 'npc-support-1']) await post('/api/party/hire', { npcId });
  await post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced' }, acknowledgeRisk: true });
  const [ch] = await db.select().from(characters).where(eq(characters.name, name));
  return { ch: ch!, look: () => app.inject({ method: 'GET', url: '/api/dashboard?interest=stage', headers }).then((r) => r.json()) };
}
const plainActivity = async (id: string) => (await db.select().from(activities).where(eq(activities.characterId, id)))[0];
const plainKnowledge = async (id: string) => (await db.select().from(accountKnowledge).where(eq(accountKnowledge.accountId, id)).orderBy(asc(sql`${accountKnowledge.fragmentId} collate "C"`)))
  .map(({ accountId: _, fragmentId, ...fact }) => [fragmentId, fact]);

describe('what the server keeps of the database', () => {
  it('a hunt it has written itself reads as the database gives it back, at every step', async () => {
    const { ch, look } = await hunter('Kept');
    for (let i = 0; i < 12; i++) {
      t += 40_000;
      await look();
      const [kept, plain] = [await readActivity(db, ch.id), await plainActivity(ch.id)];
      expect(kept!.state.trace?.length).toBeGreaterThan(0);
      // as text: the order of the keys as well, which a hunt could come to depend on
      expect(JSON.stringify(kept!.state)).toBe(JSON.stringify(plain!.state));
      expect(kept).toEqual(plain);
      expect([...await readKnowledge(db, ch.accountId)]).toEqual(await plainKnowledge(ch.accountId));
    }
  });

  it('nobody who reads it changes what the next one reads', async () => {
    const { ch, look } = await hunter('Copy');
    t += 40_000;
    await look();
    (await readActivity(db, ch.id))!.state.trace = [];
    expect((await readActivity(db, ch.id))!.state.trace!.length).toBeGreaterThan(0);
    const facts = await readKnowledge(db, ch.accountId), n = facts.size;
    expect(n).toBeGreaterThan(0);
    facts.clear();
    expect((await readKnowledge(db, ch.accountId)).size).toBe(n);
  });

  it('it sees what others write, what is taken away, and forgets what came to nothing', async () => {
    const { ch, look } = await hunter('Other');
    t += 40_000;
    await look();
    const own = eq(accountKnowledge.accountId, ch.accountId), same = async () => {
      expect(await readActivity(db, ch.id)).toEqual(await plainActivity(ch.id));
      expect([...await readKnowledge(db, ch.accountId)]).toEqual(await plainKnowledge(ch.accountId));
    };
    await db.execute(sql`update activities set state = state - 'trace' where character_id = ${ch.id}`);
    expect((await readActivity(db, ch.id))!.state.trace).toBeUndefined();
    const [first] = await db.select().from(accountKnowledge).where(own).limit(1), one = and(own, eq(accountKnowledge.fragmentId, first!.fragmentId));
    await db.update(accountKnowledge).set({ observations: 77 }).where(one);
    expect((await readKnowledge(db, ch.accountId)).get(first!.fragmentId)!.observations).toBe(77);
    await same();

    await db.transaction(async (tx) => {
      await tx.update(accountKnowledge).set({ observations: 78 }).where(one);
      await tx.insert(accountKnowledge).values({ accountId: ch.accountId, fragmentId: 'map:nowhere:1.1', confidence: 'observed', source: 'field' });
      await tx.update(activities).set({ rngState: 5, state: { kills: { frenzyBoar: 1 } } }).where(eq(activities.characterId, ch.id));
      // inside it, what has been written so far
      expect((await readKnowledge(tx, ch.accountId)).get('map:nowhere:1.1')).toBeDefined();
      expect((await readActivity(tx, ch.id))!.state).toEqual({ kills: { frenzyBoar: 1 } });
      throw new Error('to nothing');
    }).catch(() => undefined);
    expect((await readKnowledge(db, ch.accountId)).has('map:nowhere:1.1')).toBe(false);
    await same();
    await db.delete(accountKnowledge).where(one);
    await same();
  });

  it('the careers are the whole table, with what a transaction took back and what is new in it', async () => {
    const plain = async () => new Map((await db.select().from(npcCareers)).map((r) => [r.npcId, r.career]));
    const before = await readCareers(db), [id, career] = [...before][0]!;
    expect(before).toEqual(await plain());
    const next = { ...career, activity: 'dead' as const };
    await db.transaction(async (tx) => { await writeCareer(tx, id, { career: next, nextAt: new Date(t), updatedAt: new Date(t) }); expect((await readCareers(tx)).get(id)!.activity).toBe('dead'); throw new Error('to nothing'); }).catch(() => undefined);
    expect((await readCareers(db)).get(id)!.activity).toBe(career.activity);
    await db.transaction((tx) => writeCareer(tx, id, { career: next, nextAt: new Date(t), updatedAt: new Date(t) }));
    const after = await readCareers(db);
    expect(JSON.stringify([...after].sort())).toBe(JSON.stringify([...await plain()].sort()));
    await db.delete(npcCareers).where(eq(npcCareers.npcId, id));
    expect((await readCareers(db)).has(id)).toBe(false);
  });
});

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import type { AttributeKey, DashboardResponse, WayId } from '@aincrad/shared';
import { BALANCE, getWay } from '@aincrad/game-data';
import { STARTING_POLICY, xpForNext } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characters, levelUpChoices } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { growthOptionsFor } from '../src/services/characters.ts';

/** Ways of fighting (A67): chosen every few levels, for good; the levels in between follow by themselves. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const HOUR = 3_600_000;
let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function born(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const post = async (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const me = async () => ((await app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie } })).json() as DashboardResponse).character!;
  const { id } = await me();
  const choose = async (choiceId: string, optionIndex: number) => { const r = await post('/api/character/growth', { choiceId, optionIndex }); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  const row = async () => (await handle.db.select().from(characters).where(eq(characters.id, id)))[0]!;
  return { id, me, post, choose, row, to: (level: number, more: object = {}) => post('/api/dev/character', { level, grow: true, ...more }) };
}
const grown = (before: Record<AttributeKey, number>, after: Record<AttributeKey, number>) =>
  Object.fromEntries((Object.keys(after) as AttributeKey[]).filter((k) => after[k] !== before[k]).map((k) => [k, after[k] - before[k]]));
const trained = (way: WayId, levels: number) => Object.fromEntries(getWay(way)!.trains.map((k) => [k, levels]));

describe('ways of fighting (A67)', () => {
  it('are asked for at the second level and every third from there, and catch up on the levels that waited', async () => {
    const p = await born('wayfarer');
    expect((await p.me()).ways).toEqual([]);
    await p.to(6);
    const before = await p.me(), [first, second] = before.pendingChoices;
    expect(before.pendingChoices.map((c) => [c.level, c.options, c.way!.offer.length, c.way!.due, c.way!.until])).toEqual([[2, [], 3, 3, 4], [5, [], 3, 2, 7]]);
    // looking again offers the same, and the later one has to wait
    expect((await p.me()).pendingChoices).toEqual(before.pendingChoices);
    expect(await p.choose(second!.id, 0)).toBe('choice_order');

    const way = first!.way!.offer[1]!;
    expect(await p.choose(first!.id, 1)).toBe('ok');
    expect(await p.choose(first!.id, 2)).toBe('choice_resolved');
    const after = await p.me();
    expect(after.ways).toEqual([{ id: way, level: 2 }]);
    expect(grown(before.attributes, after.attributes)).toEqual(trained(way, 3));
    // what is known now, or works against it, is offered no more
    const next = after.pendingChoices[0]!.way!.offer;
    expect(next).toHaveLength(3);
    expect(next).not.toContain(way);
    expect(next).not.toContain(getWay(way)!.against);
    expect(await p.choose(second!.id, 0)).toBe('ok');
    const done = await p.me();
    expect(done.pendingChoices).toEqual([]);
    expect(done.ways.map((w) => w.level)).toEqual([2, 5]);
    expect(done.recentEvents.filter((e) => e.type === 'growth_chosen').map((e) => e.payload.way)).toEqual([next[0], way]);
    const [kept] = await handle.db.select().from(levelUpChoices).where(eq(levelUpChoices.id, first!.id));
    expect(kept).toMatchObject({ kind: 'way', chosenIndex: 1, options: first!.way!.offer });
  });

  it('fight in the hunt at once, are counted, and go on training at the next level by themselves', async () => {
    const p = await born('stander');
    await p.to(5, { ways: ['heavy', 'again'], items: { healingPotion: 20 } });
    await handle.db.delete(levelUpChoices).where(eq(levelUpChoices.characterId, p.id));
    await handle.db.update(characters).set({ xp: xpForNext(5) - 40, hp: 9000, maxHp: 9000 }).where(eq(characters.id, p.id));
    const before = await p.row();
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { ...STARTING_POLICY, recoverIn: 'field' }, acknowledgeRisk: true })).statusCode).toBe(200);
    await handle.db.update(activities).set({ rngState: 71 }).where(eq(activities.characterId, p.id));
    t += 2 * HOUR;
    const c = await p.me();
    expect(c.level).toBe(6);
    expect(c.pendingChoices).toEqual([]);
    const gained = grown(before.attributes, c.attributes);
    for (const k of getWay('again')!.trains) expect(gained[k]).toBeGreaterThanOrEqual(1);
    expect(c.activity!.report!.ways!.find((w) => w.id === 'again')!.n).toBeGreaterThan(10);
    // the stage shows the last few rounds: should the hunter be making camp just now (A87), it is seen once it fights on
    const seen = async () => (await p.me()).activity!.stage!.bouts.flatMap((b) => b.ev).some((e) => e.k === 'hit' && e.way === 'again');
    let shown = await seen();
    for (let i = 0; i < 45 && !shown; i++) { t += 60_000; shown = await seen(); }
    expect(shown).toBe(true);
  });

  it('are trained by what a story or a training ground teaches as well', async () => {
    const p = await born('pupil');
    await p.to(2);
    const [choice] = (await p.me()).pendingChoices, way = choice!.way!.offer[0]!;
    expect(await p.choose(choice!.id, 0)).toBe('ok');
    const before = await p.me();
    expect((await p.post('/api/activity/start', { type: 'training', skillId: 'oneHandedSword' })).statusCode).toBe(200);
    t += 6 * HOUR;
    const after = await p.me();
    expect(after.level).toBeGreaterThan(2);
    const reached = Math.min(after.level, 4) - 2;
    for (const k of getWay(way)!.trains) expect(after.attributes[k]).toBeGreaterThanOrEqual(before.attributes[k] + reached);
  });

  it('wait for the living of before, who keep what their levels have brought them', async () => {
    const p = await born('veteran');
    const { rngSeed, attributes } = await p.row();
    // as it was before: a package at each level, one of them not chosen yet
    await handle.db.update(characters).set({ level: 6, ways: [] }).where(eq(characters.id, p.id));
    await handle.db.insert(levelUpChoices).values([2, 3, 4, 5, 6].map((level) => ({
      characterId: p.id, level, options: growthOptionsFor(rngSeed, level), ...(level < 6 && { status: 'resolved' as const, chosenIndex: 0 }),
    })));
    const migration = readFileSync(new URL('../drizzle/0033_ways.sql', import.meta.url), 'utf8');
    await handle.db.execute(sql.raw(migration.slice(migration.indexOf('INSERT INTO')).replace('WHERE', `WHERE c."id" = '${p.id}' AND`)));
    const open = (await p.me()).pendingChoices;
    expect(open.map((c) => [c.level, c.options.length, c.way?.offer.length, c.way?.due])).toEqual([[2, 0, 3, 0], [5, 0, 3, 0], [6, 3, undefined, undefined]]);
    // looked at twice, drawn once: the same is offered until one is chosen
    expect((await p.me()).pendingChoices).toEqual(open);
    for (const c of open.slice(0, 2)) expect(await p.choose(c.id, 0)).toBe('ok');
    expect((await p.me()).attributes).toEqual(attributes);
    const pkg = open[2]!.options[1]!;
    expect(await p.choose(open[2]!.id, 1)).toBe('ok');
    const now = await p.me();
    expect(grown(attributes, now.attributes)).toEqual(pkg.deltas);
    // the level still to come under the last way is its own again
    expect(now.ways.map((w) => w.level)).toEqual([2, 5]);
    expect(await handle.db.select().from(levelUpChoices).where(and(eq(levelUpChoices.characterId, p.id), eq(levelUpChoices.status, 'pending')))).toEqual([]);
  });

  it('come to an end: past the last of them each level brings a package again', async () => {
    const p = await born('elder'), last = BALANCE.ways.first + BALANCE.ways.every * BALANCE.ways.most;
    await handle.db.update(characters).set({ level: last - 2 }).where(eq(characters.id, p.id));
    await p.to(last);
    expect((await p.me()).pendingChoices.map((c) => [c.level, c.options.length, !!c.way])).toEqual([[last, 3, false]]);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, like } from 'drizzle-orm';
import type { DashboardResponse } from '@aincrad/shared';
import { BALANCE, CAKE_TOWN, enhancePlan, luckHelps } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characterEvents, characters, colLedger, inventoryItems, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { grantItem } from '../src/services/inventory.ts';

/** A costly cake, eaten before the anvil (A70): what it costs, whom it is shared with, and that its luck is spent by trying. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const { col: PRICE, tries: TRIES, luck: LUCK } = BALANCE.enhance.cake;
const t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  await handle.db.update(worldFloors).set({ state: 'open_unexplored' }).where(eq(worldFloors.floor, 2));
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function guest(name: string, { col = 50_000, town = CAKE_TOWN, floor = 2 } = {}) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  await post('/api/opening', { answer: 'alone' });
  const me = async () => ((await get('/api/dashboard')).json() as DashboardResponse).character!;
  const { id } = await me();
  await handle.db.update(characters).set({ col, level: 6, floor, town }).where(eq(characters.id, id));
  await handle.db.transaction(async (tx) => { await grantItem(tx, id, 'koboldScrap', 60); await grantItem(tx, id, 'ironSword', 1); });
  const cake = async () => { const r = await post('/api/character/life', { kind: 'cake' }); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  const sword = async () => (await me()).inventory.find((i) => i.itemId === 'ironSword')!;
  const enhance = async () => { const s = await sword(); return post('/api/character/life', { kind: 'enhance', id: s.id, by: 'town', extra: false, used: s.enhance!.used }); };
  const told = async () => (await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), like(characterEvents.type, 'cake_%')))).map((e) => [e.type, e.payload]);
  return { id, get, post, me, cake, sword, enhance, told };
}

describe('a cake that brings luck (A70)', () => {
  it('is baked in one town only, for whoever can pay, and not twice over', async () => {
    const away = await guest('CakeAway', { town: 'f2-marome' });
    expect((await away.me()).town.cake).toBeUndefined();
    expect(await away.cake()).toBe('invalid_request');
    const poor = await guest('CakePoor', { col: PRICE - 1 });
    expect((await poor.me()).town.cake).toBe(true);
    expect(await poor.cake()).toBe('insufficient_col');
    expect(await poor.me()).toMatchObject({ luck: 0, col: PRICE - 1 });
    const p = await guest('CakeOnce');
    expect(await p.cake()).toBe('ok');
    expect(await p.me()).toMatchObject({ luck: TRIES, col: 50_000 - PRICE });
    expect(await p.cake()).toBe('invalid_request');
    expect(await p.me()).toMatchObject({ luck: TRIES, col: 50_000 - PRICE });
    const lines = await handle.db.select().from(colLedger).where(and(eq(colLedger.characterId, p.id), eq(colLedger.cause, 'cake')));
    expect(lines.map((l) => [l.amount, l.times, l.floor])).toEqual([[-PRICE, 1, 2]]);
  });

  it('makes the next tries likelier, one by one, whichever way they go', async () => {
    const p = await guest('CakeLuck');
    expect(await p.cake()).toBe('ok');
    // the first level is as sure without it: luck is not wasted on it
    expect((await p.enhance()).statusCode).toBe(200);
    expect((await p.me()).luck).toBe(TRIES);
    for (let left = TRIES; left > 0; left--) {
      await handle.db.update(inventoryItems).set({ enhance: 1, enhanceUsed: 1 }).where(eq(inventoryItems.id, (await p.sword()).id));
      expect((await p.enhance()).statusCode).toBe(200);
      expect((await p.me()).luck).toBe(left - 1);
    }
    // a try that is refused costs no luck
    await handle.db.update(characters).set({ luck: 2, col: 0 }).where(eq(characters.id, p.id));
    expect((await p.enhance()).statusCode).not.toBe(200);
    expect((await p.me()).luck).toBe(2);
  });

  it('is shared with the players of the party who are in town, and with nobody else', async () => {
    const [host, here, far, full] = await Promise.all([guest('CakeHost'), guest('CakeHere'), guest('CakeFar', { town: 'f2-marome' }), guest('CakeFull')]);
    const stranger = await guest('CakeAlone');
    await host!.post('/api/party', { name: '케이크', role: 'striker' });
    const { party } = (await host!.get('/api/party')).json() as { party: { id: string } };
    await handle.db.update(characters).set({ luck: 1 }).where(eq(characters.id, full!.id));
    const { partyMembers } = await import('../src/db/schema.ts');
    for (const m of [here!, far!, full!]) await handle.db.insert(partyMembers).values({ partyId: party.id, characterId: m.id, role: 'striker' } as typeof partyMembers.$inferInsert);
    expect(await host!.cake()).toBe('ok');
    expect(await Promise.all([host!, here!, far!, full!, stranger].map(async (p) => (await p.me()).luck))).toEqual([TRIES, TRIES, 0, 1, 0]);
    expect((await here!.me()).col).toBe(50_000);
    expect(await here!.told()).toEqual([['cake_shared', { by: 'CakeHost', tries: TRIES }]]);
    expect(await host!.told()).toEqual([['cake_eaten', { cost: PRICE, tries: TRIES, shared: ['CakeHere'] }]]);
  });
});

describe('what it is worth', () => {
  it('adds what it says, never beyond what a try can be at most', () => {
    for (let level = 0; level < 8; level++) for (const prof of [0, 250, 1000]) {
      const w = { line: 'crafted' as const, floor: 2, level, used: level }, plain = enhancePlan(w, prof)!, lucky = enhancePlan(w, prof, false, true)!;
      expect(lucky.chance).toBeCloseTo(Math.min(BALANCE.enhance.maxChance, plain.chance + LUCK), 5);
      expect(lucky.chance > plain.chance).toBe(luckHelps(plain));
      expect({ ...lucky, chance: 0 }).toEqual({ ...plain, chance: 0 });
    }
  });
});

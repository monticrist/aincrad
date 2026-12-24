import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { WEAPON_TYPES, type DashboardResponse, type OriginView } from '@aincrad/shared';
import { STARTER_WEAPON, weaponSkillFor } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { characterOrigins, characterSkills, characters, inventoryItems } from '../src/db/schema.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date('2026-12-01T00:00:00Z') });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function session(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  expect(res.statusCode).toBe(200);
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  return {
    cookie,
    get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
    post: (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }),
    origin: async () => {
      const r = await app.inject({ method: 'GET', url: '/api/characters/origin', headers: { cookie } });
      expect(r.statusCode).toBe(200);
      return r.json() as OriginView;
    },
  };
}

describe('character origins (server-authoritative pending profile)', () => {
  it('reveals one profile per account that survives refresh, new sessions and other devices, without its seed', async () => {
    const a = await session('origin1');
    const first = await a.origin();
    expect(await a.origin()).toEqual(first);
    // Logging out and in again, or a second device, is a new session for the same account.
    await a.post('/api/auth/logout');
    const again = await session('origin1');
    expect(await again.origin()).toEqual(first);
    const raw = (await again.get('/api/characters/origin')).body;
    expect(raw).not.toMatch(/seed/i);
    expect(first.features).toHaveLength(2);
    expect(first.recommendations.map((r) => r.weapon).sort()).toEqual([...WEAPON_TYPES].sort());
    // Another account has its own profile and cannot address this one.
    const b = await session('origin2');
    expect(await b.origin()).not.toEqual(first);
    expect((await app.inject({ method: 'GET', url: '/api/characters/origin' })).statusCode).toBe(401);
  });

  it('keeps the profile through failed attempts, and creates exactly that character with any weapon', async () => {
    const taker = await session('origin3a');
    expect((await taker.post('/api/characters', { name: 'Taken', startingWeapon: 'rapier' })).statusCode).toBe(201);
    const p = await session('origin3');
    const revealed = await p.origin();
    // Invalid name, a name in use, and an injected profile all fail without touching the pending origin.
    expect((await p.post('/api/characters', { name: '!', startingWeapon: 'mace' })).statusCode).toBe(400);
    expect((await p.post('/api/characters', { name: 'Taken', startingWeapon: 'mace' })).statusCode).toBe(409);
    const injected = await p.post('/api/characters', { name: 'Chosen', startingWeapon: 'mace', attributes: { strength: 40 }, features: ['selfless', 'leader'] });
    expect(injected.statusCode).toBe(400);
    expect(await p.origin()).toEqual(revealed);
    // The least recommended weapon is allowed, at no cost.
    const weapon = revealed.recommendations.at(-1)!.weapon;
    const created = await p.post('/api/characters', { name: 'Chosen', startingWeapon: weapon });
    expect(created.statusCode).toBe(201);
    const ch = (created.json() as DashboardResponse).character!;
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
    expect(row!.attributes).toEqual(revealed.attributes);
    expect(ch.features?.slice(0, 2)).toEqual(revealed.features);
    expect(row!.startingWeapon).toBe(weapon);
    // Starter equipment and the weapon's skill, once each.
    const weapons = await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.itemId, STARTER_WEAPON[weapon])));
    expect(weapons).toHaveLength(1);
    const skills = await handle.db.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id));
    expect(skills.filter((s) => s.skillId === weaponSkillFor(weapon) && s.slot === 0)).toHaveLength(1);
    // The origin is consumed and cannot be read or reused while the character lives.
    expect(await handle.db.select().from(characterOrigins).where(eq(characterOrigins.accountId, row!.accountId))).toHaveLength(0);
    expect((await p.get('/api/characters/origin')).statusCode).toBe(409);
    expect((await p.post('/api/characters', { name: 'Second', startingWeapon: weapon })).statusCode).toBe(409);
  });

  it.each(WEAPON_TYPES)('equips the starter and slots the matching skill for %s', async (weapon) => {
    const index = WEAPON_TYPES.indexOf(weapon);
    const p = await session('weapon' + index);
    const created = await p.post('/api/characters', { name: 'Tester' + index, startingWeapon: weapon });
    expect(created.statusCode).toBe(201);
    const ch = (created.json() as DashboardResponse).character!;
    expect(ch.startingWeapon).toBe(weapon);
    const items = await handle.db.select().from(inventoryItems).where(eq(inventoryItems.characterId, ch.id));
    expect(items.filter(item => item.itemId === STARTER_WEAPON[weapon] && item.equippedSlot === 'weapon')).toHaveLength(1);
    const skills = await handle.db.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id));
    expect(skills.filter(s => s.slot === 0).map(s => s.skillId)).toEqual([weaponSkillFor(weapon)]);
  });

  it('creates at most one character and one starter kit under concurrent requests', async () => {
    const p = await session('origin4');
    const revealed = await p.origin();
    const results = await Promise.all(['RaceA', 'RaceB', 'RaceC'].map((name, i) =>
      p.post('/api/characters', { name, startingWeapon: (['dagger', 'spear', 'mace'] as const)[i] })));
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    const [account] = await handle.db.select({ accountId: characters.accountId }).from(characters).where(eq(characters.attributes, revealed.attributes));
    const living = await handle.db.select().from(characters).where(and(eq(characters.accountId, account!.accountId), eq(characters.status, 'alive')));
    expect(living).toHaveLength(1);
    expect(living[0]!.attributes).toEqual(revealed.attributes);
    const items = await handle.db.select().from(inventoryItems).where(eq(inventoryItems.characterId, living[0]!.id));
    expect(items.filter((x) => x.equippedSlot === 'weapon' || x.itemId === STARTER_WEAPON[living[0]!.startingWeapon as 'dagger'])).toHaveLength(1);
  });

  it('keeps a profile until it is drawn anew or lived out: the next adventurer after a permanent death has another', async () => {
    const p = await session('origin5');
    const revealed = await p.origin();
    const ch = ((await p.post('/api/characters', { name: 'Fated', startingWeapon: 'spear' })).json() as DashboardResponse).character!;
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(), hp: 0 }).where(eq(characters.id, ch.id));
    const next = await p.origin();
    expect(next).not.toEqual(revealed);
    expect(await p.origin()).toEqual(next);
    const [dead] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
    expect(dead!.attributes).toEqual(revealed.attributes);
  });

  it('leaves existing characters untouched', async () => {
    const p = await session('origin6');
    const ch = ((await p.post('/api/characters', { name: 'Elder', startingWeapon: 'dagger' })).json() as DashboardResponse).character!;
    const legacy = { ...ch.attributes, strength: 11, agility: 6 };
    await handle.db.update(characters).set({ attributes: legacy }).where(eq(characters.id, ch.id));
    const view = ((await p.get('/api/dashboard')).json() as DashboardResponse).character!;
    expect(view.attributes).toEqual(legacy);
  });
});

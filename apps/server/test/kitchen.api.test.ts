import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { BALANCE, growMinutes } from '@aincrad/game-data';
import type { DashboardResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { characters, characterSkills, colLedger, gardenPlots } from '../src/db/schema.ts';
import { killCharacter } from '../src/services/death.ts';
import { grantItem } from '../src/services/inventory.ts';

const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
const RYE = BALANCE.garden.crops.rye;
let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const life = (payload: unknown) => post('/api/character/life', payload);
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const me = async () => ((await app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie } })).json() as DashboardResponse).character!;
  const { id } = await me();
  const slot = (skillId: string, at: number | null) => handle.db.update(characterSkills).set({ slot: at }).where(and(eq(characterSkills.characterId, id), eq(characterSkills.skillId, skillId)));
  const skill = async (skillId: string) => (await handle.db.select().from(characterSkills).where(and(eq(characterSkills.characterId, id), eq(characterSkills.skillId, skillId))))[0]!;
  const count = async (itemId: string) => (await me()).inventory.filter((i) => i.itemId === itemId).reduce((n, i) => n + i.quantity, 0);
  const give = (itemId: string, n: number) => handle.db.transaction((tx) => grantItem(tx, id, itemId, n));
  return { id, post, life, me, slot, skill, count, give };
}

describe('the kitchen garden', () => {
  it('is paid for when sown, grows while its owner hunts, and is brought in once', async () => {
    const p = await player('Farmer');
    expect((await p.me()).garden).toBeNull();
    expect((await p.life({ kind: 'sow', id: 'rye', beds: 1, free: 2 })).statusCode).toBeGreaterThanOrEqual(400);
    expect((await p.life({ kind: 'learn', id: 'farming' })).statusCode).toBe(200);
    expect((await p.life({ kind: 'sow', id: 'rye', beds: 2, free: 2 })).json()).toMatchObject({ error: 'skill_not_slotted' });
    await p.slot('farming', 1);
    // what takes practice cannot be sown yet, and a crop is not something to be worked on
    expect((await p.life({ kind: 'sow', id: 'calmLeaf', beds: 1, free: 2 })).statusCode).toBeGreaterThanOrEqual(400);
    expect((await p.life({ kind: 'work', id: 'rye', count: 1 })).statusCode).toBeGreaterThanOrEqual(400);

    const { col } = await p.me();
    // the same order four times at once sows once
    const orders = await Promise.all([1, 2, 3, 4].map(() => p.life({ kind: 'sow', id: 'rye', beds: 2, free: 2 })));
    expect(orders.filter((r) => r.statusCode === 200)).toHaveLength(1);
    const after = await p.me();
    expect(after.col).toBe(col - 2 * RYE.col);
    expect(after.garden).toMatchObject({ beds: 2, sown: [{ bed: 0, crop: 'rye' }, { bed: 1, crop: 'rye' }] });
    expect((await handle.db.select().from(colLedger).where(and(eq(colLedger.characterId, p.id), eq(colLedger.cause, 'sow'))))[0]!.amount).toBe(-2 * RYE.col);

    expect((await p.life({ kind: 'harvest' })).json()).toMatchObject({ error: 'garden_unripe' });
    // it grows whatever its owner does, and is seen to back in town
    await p.post('/api/activity/start', { type: 'training', locationId: 'training-grounds', skillId: 'oneHandedSword' });
    t += growMinutes(RYE.hours, 0) * 60_000 - 60_000;
    expect((await p.life({ kind: 'harvest' })).json()).toMatchObject({ error: 'garden_unripe' });
    t += 60_000;
    const home = await Promise.all([1, 2, 3].map(() => p.life({ kind: 'harvest' })));
    expect(home.filter((r) => r.statusCode === 200)).toHaveLength(1);
    expect(await p.count('rye')).toBe(2 * RYE.bears);
    expect((await p.skill('farming')).proficiency).toBeGreaterThan(0);
    expect((await p.me()).garden!.sown).toEqual([]);
  });

  it('does not wither, keeps its beds without the skill in a slot, and is gone with its owner', async () => {
    const p = await player('Patient');
    await p.life({ kind: 'learn', id: 'farming' });
    await p.slot('farming', 1);
    await p.life({ kind: 'sow', id: 'rye', beds: 1, free: 2 });
    expect((await p.life({ kind: 'sow', id: 'rye', beds: 1, free: 2 })).json()).toMatchObject({ error: 'garden_stale' });
    await p.slot('farming', null);
    t += 9 * 86_400_000;
    expect((await p.life({ kind: 'harvest' })).statusCode).toBe(200);
    expect(await p.count('rye')).toBe(RYE.bears);
    await p.slot('farming', 1);
    await p.life({ kind: 'sow', id: 'rye', beds: 1, free: 2 });
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    await handle.db.transaction((tx) => killCharacter(tx, row!, 1, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 3 }, null, [], new Date(t)));
    expect(await handle.db.select().from(gardenPlots).where(eq(gardenPlots.characterId, p.id))).toEqual([]);
  });

  it('feeds the kitchen: rye becomes bread, cream goes on it, and it calms but does not heal', async () => {
    const p = await player('Baker');
    await p.give('boarMeat', 1);
    await p.life({ kind: 'learn', id: 'cooking' });
    await p.slot('cooking', 1);
    await p.give('rye', 2);
    await p.give('cream', 1);
    expect((await p.life({ kind: 'work', id: 'creamBread', count: 1 })).json()).toMatchObject({ error: 'insufficient_items' });
    expect((await p.life({ kind: 'work', id: 'blackBread', count: 1 })).statusCode).toBe(200);
    t += 5 * 60_000;
    expect(await p.count('blackBread')).toBe(3);
    expect((await p.life({ kind: 'work', id: 'creamBread', count: 1 })).statusCode).toBe(200);
    t += 60_000;
    expect(await p.count('creamBread')).toBe(1);
    expect(await p.count('cream')).toBe(0);
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    await handle.db.update(characters).set({ hp: 5, familiarity: { ...row!.familiarity, psyche: { stress: 50 } } }).where(eq(characters.id, p.id));
    expect((await p.life({ kind: 'eat', id: 'creamBread' })).statusCode).toBe(200);
    const fed = await p.me();
    expect(fed.stress).toBeCloseTo(26);
    expect(fed.hp).toBe(5);
    // the baker sells the plain loaf to whoever does not cook
    expect((await p.post('/api/shop/buy', { itemId: 'blackBread', quantity: 2 })).statusCode).toBe(200);
    expect((await p.life({ kind: 'eat', id: 'blackBread' })).statusCode).toBe(200);
  });
});

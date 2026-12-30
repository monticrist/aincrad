import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, like } from 'drizzle-orm';
import type { ChestView, DashboardResponse, HuntingPolicy, KnowledgeResponse } from '@aincrad/shared';
import { CHESTS, HUNTING_AREAS, chestId, chestsOn } from '@aincrad/game-data';
import { cellFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characterChests, characterEvents, characters, colLedger, inventoryItems } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';
import { addObservations } from '../src/services/knowledge.ts';

/** Chests (A68): found with the cell they are on, opened once by every character, and a sealed one only when the player says so. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const HOUR = 3_600_000, KEEP = 'f1-fallen-keep', FOREST = 'f1-horunka-forest';
const cellsOf = (areaId: string) => HUNTING_AREAS[areaId]!.map.flatMap((row, y) => [...row].map((_, x) => cellFragment(areaId, x, y)));
const sealed = chestsOn(KEEP).find((c) => c.sealed)!;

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
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  /** somebody nothing on these grounds can hurt much, and who has nothing left to learn from them */
  const born = async (as: string) => {
    expect((await post('/api/characters', { name: as, startingWeapon: 'spear' })).statusCode).toBe(201);
    await post('/api/opening', { answer: 'alone' });
    const [ch] = await handle.db.select().from(characters).where(eq(characters.name, as));
    await handle.db.update(characters).set({ level: 20, hp: 90_000, maxHp: 90_000, attributes: { ...ch!.attributes, strength: 60, agility: 60 } }).where(eq(characters.id, ch!.id));
    return ch!;
  };
  const ch = await born(name);
  const map = (ids: string[]) => handle.db.transaction((tx) => addObservations(tx, ch.accountId, Object.fromEntries(ids.map((id) => [id, 1])), 'hunting', new Date(t)));
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const knowledge = async () => (await get('/api/knowledge')).json() as KnowledgeResponse;
  const chests = async (areaId: string): Promise<ChestView[]> => (await knowledge()).areas.find((a) => a.id === areaId)?.chests ?? [];
  const hunt = async (areaId: string) => expect((await post('/api/activity/start', { type: 'hunting', areaId, policy: POLICY, acknowledgeRisk: true })).statusCode).toBe(200);
  const events = (id = ch.id) => handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), like(characterEvents.type, 'chest_%')));
  const has = async (itemId: string, id = ch.id) => (await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, id), eq(inventoryItems.itemId, itemId)))).reduce((n, i) => n + i.quantity, 0);
  return { ch, get, post, born, map, dash, knowledge, chests, hunt, events, has };
}

describe('chests (A68)', () => {
  it('are not told of before their cell is known, in no answer and by no error', async () => {
    const p = await player('ChestSecret');
    await p.map([...cellsOf(FOREST).filter((id) => !chestsOn(FOREST).some((c) => id === cellFragment(FOREST, c.x, c.y)))]);
    const body = JSON.stringify([await p.knowledge(), await p.dash(), (await p.get('/api/hunting')).json()]);
    for (const c of CHESTS) for (const word of [c.nameKo, c.noteKo, chestId(c)]) expect(body.includes(word), word).toBe(false);
    expect(await p.chests(FOREST)).toEqual([]);
    const refused = await Promise.all([chestId(sealed), 'f1-fallen-keep:0.0', 'nowhere'].map((id) => p.post(`/api/chests/${encodeURIComponent(id)}`, { go: true, acknowledgeRisk: true })));
    expect(refused.map((r) => [r.statusCode, r.json().error])).toEqual([1, 2, 3].map(() => [refused[0]!.statusCode, refused[0]!.json().error]));
    expect(refused[0]!.statusCode).toBe(404);
  });

  it('are opened in passing, once, and what was in them is there', async () => {
    const p = await player('ChestPlain');
    await p.map(cellsOf(FOREST));
    expect((await p.chests(FOREST)).map((c) => [c.sealed, c.state, c.noteKo])).toEqual([[false, 'shut', undefined], [false, 'shut', undefined]]);
    const before = await p.has('healingPotion');
    await p.hunt(FOREST);
    t += 8 * HOUR;
    const d = await p.dash(), used = d.character!.activity!.report!.potionsUsed;
    expect(d.character!.activity!.report!.chests!.sort()).toEqual(chestsOn(FOREST).map((c) => c.nameKo).sort());
    const told = await p.events();
    expect(told.map((e) => e.type)).toEqual(['chest_opened', 'chest_opened']);
    expect(told.map((e) => e.payload.got).sort()).toEqual(['회복 포션 3개', '90 콜'].sort());
    expect(await p.has('healingPotion')).toBe(before + 3 - used);
    expect((await p.chests(FOREST)).map((c) => [c.state, c.noteKo])).toEqual(chestsOn(FOREST).map((c) => ['open', c.noteKo]));

    // every Col is accounted for, and nobody finds the same chest twice
    const ledger = await handle.db.select().from(colLedger).where(eq(colLedger.characterId, p.ch.id));
    expect(ledger.find((l) => l.cause === 'chest')).toMatchObject({ amount: 90, times: 1, floor: 1 });
    const [now] = await handle.db.select().from(characters).where(eq(characters.id, p.ch.id));
    expect(ledger.reduce((n, l) => n + l.amount, 0)).toBe(now!.col);
    t += 8 * HOUR;
    await p.dash();
    expect(await p.events()).toHaveLength(2);
  });

  it('wait for a decision when they are sealed, and the note outlives whoever read it', async () => {
    const p = await player('ChestSealed'), id = encodeURIComponent(chestId(sealed));
    await p.map([...cellsOf(KEEP), `map:${KEEP}:visited`]);
    expect((await p.dash()).chest).toBeNull();
    await p.hunt(KEEP);
    t += HOUR;
    expect((await p.dash()).chest).toEqual({ areaId: KEEP, nameKo: sealed.nameKo });
    const mine = async () => (await p.chests(KEEP)).find((c) => c.sealed)!;
    expect(await mine()).toMatchObject({ state: 'shut', more: 1 });

    // left for now, it asks no more; and no risk, no going
    expect(((await p.post(`/api/chests/${id}`, { go: false })).json() as DashboardResponse).chest).toBeNull();
    expect((await p.post(`/api/chests/${id}`, { go: true })).statusCode).toBe(400);
    expect(await mine()).toMatchObject({ state: 'left' });
    t += 4 * HOUR;
    await p.dash();
    expect((await p.events()).some((e) => e.payload.chest === chestId(sealed))).toBe(false);

    // it is only tried in good health
    await handle.db.update(characters).set({ hp: 90_000 }).where(eq(characters.id, p.ch.id));
    expect((await p.post(`/api/chests/${id}`, { go: true, acknowledgeRisk: true })).statusCode).toBe(200);
    expect(await mine()).toMatchObject({ state: 'seek' });
    t += 6 * HOUR;
    await p.dash();
    const [told] = (await p.events()).filter((e) => e.payload.chest === chestId(sealed));
    expect(told).toMatchObject({ type: 'chest_opened', payload: { got: '길손의 스피어' } });
    expect(await p.has('road1Spear')).toBe(1);
    expect(await mine()).toEqual({ id: chestId(sealed), x: sealed.x, y: sealed.y, nameKo: sealed.nameKo, sealed: true, state: 'open', noteKo: sealed.noteKo });
    expect((await p.post(`/api/chests/${id}`, { go: true, acknowledgeRisk: true })).statusCode).toBe(404);

    // the next character finds it shut again, and knows what is written in it
    const [last] = await handle.db.select().from(characters).where(eq(characters.id, p.ch.id));
    await handle.db.transaction((tx) => killCharacter(tx, last!, last!.level, { monsterId: 'frenzyBoar', abilityId: null, damage: 1, hpBefore: 1 }, KEEP, [], new Date(t)));
    await p.post('/api/death/acknowledge');
    const next = await p.born('ChestHeir');
    expect(await mine()).toMatchObject({ state: 'shut', noteKo: sealed.noteKo });
    expect(await handle.db.select().from(characterChests).where(eq(characterChests.characterId, next.id))).toEqual([]);
  });
});

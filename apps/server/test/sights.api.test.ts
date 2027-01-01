import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingPolicy, KnowledgeResponse, QuestsResponse, SightView } from '@aincrad/shared';
import { HUNTING_AREAS, SIGHTS, sightId, sightsOn } from '@aincrad/game-data';
import { cellFragment, sightFragment, townFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characterEvents, characters, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';
import { addObservations } from '../src/services/knowledge.ts';

/** Places come upon (A77): found by walking there, told to nobody before, and kept by the account for good. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const HOUR = 3_600_000, FIELD = 'f1-west-field', PLAIN = 'f1-north-plain';
const cellsOf = (areaId: string) => HUNTING_AREAS[areaId]!.map.flatMap((row, y) => [...row].map((_, x) => cellFragment(areaId, x, y)));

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
  /** somebody nothing on these grounds can hurt much */
  expect((await post('/api/characters', { name, startingWeapon: 'spear' })).statusCode).toBe(201);
  await post('/api/opening', { answer: 'alone' });
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  await handle.db.update(characters).set({ level: 20, hp: 90_000, maxHp: 90_000, attributes: { ...ch!.attributes, strength: 60, agility: 60 } }).where(eq(characters.id, ch!.id));
  const learn = (ids: string[]) => handle.db.transaction((tx) => addObservations(tx, ch!.accountId, Object.fromEntries(ids.map((id) => [id, 1])), 'hunting', new Date(t)));
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const knowledge = async () => (await get('/api/knowledge')).json() as KnowledgeResponse;
  const sights = async (areaId: string): Promise<SightView[]> => (await knowledge()).areas.find((a) => a.id === areaId)?.sights ?? [];
  const hunt = async (areaId: string) => expect((await post('/api/activity/start', { type: 'hunting', areaId, policy: POLICY, acknowledgeRisk: true })).statusCode).toBe(200);
  /** the server rolls the dice of a hunt, so how many hours it takes to come upon a place is never the same */
  const huntUntil = async (areaId: string, done: (found: SightView[]) => boolean) => { for (let h = 0; h < 48 && !done(await sights(areaId)); h++) { t += HOUR; await dash(); } };
  const events = async (type = 'sight_found') => (await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, ch!.id), eq(characterEvents.type, type)))).map((e) => e.payload);
  return { ch: ch!, get, post, learn, dash, knowledge, sights, hunt, huntUntil, events };
}

describe('places on the map (A77)', () => {
  it('are not told of before one has stood there, though the whole map is known', async () => {
    const p = await player('SightSecret');
    await p.learn([`map:${FIELD}:visited`, `map:${PLAIN}:visited`, ...cellsOf(FIELD), ...cellsOf(PLAIN)]);
    const body = JSON.stringify([await p.knowledge(), await p.dash(), (await p.get('/api/hunting')).json(), (await p.get('/api/market')).json()]);
    for (const s of SIGHTS) for (const word of [s.nameKo, s.noteKo, sightId(s)]) expect(body.includes(word), word).toBe(false);
    expect(await p.sights(FIELD)).toEqual([]);
  });

  it('are found on an ordinary hunt, told of once, and leave what one knows from there', async () => {
    const p = await player('SightFinder');
    const all = sightsOn(PLAIN);
    await p.hunt(PLAIN);
    await p.huntUntil(PLAIN, (found) => found.length === all.length);
    const found = await p.sights(PLAIN);
    expect(found.map((s) => s.id).sort()).toEqual(all.map(sightId).sort());
    expect(found.find((s) => s.id === sightId(all[0]!))).toMatchObject({ look: 'sign', nameKo: all[0]!.nameKo, noteKo: all[0]!.noteKo, gaveKo: ['톨바나 가는 길을 알았다'] });
    expect(found.find((s) => s.id === sightId(all[1]!))!.gaveKo).toEqual(['뿔딱정벌레의 버릇을 짐작했다 — 뿔 들어올리기']);
    expect((await p.events()).map((e) => e.name).sort()).toEqual(all.map((s) => s.nameKo).sort());
    const r = (await p.dash()).character!.activity!;
    expect(JSON.stringify(r)).toContain(all[0]!.nameKo);
    // it counts among what is new of the ground, which is where one finds it
    expect((await p.knowledge()).recent.filter((x) => x.nameKo === '북문 대평원')).toHaveLength(1);
  });

  it('are where some stories begin: told of once one has stood there, taken up there or with whoever asks (A78)', async () => {
    const p = await player('SightTale'), quests = async () => ((await p.get('/api/quests')).json() as QuestsResponse).quests;
    const SIGN = 'f1-north-plain:4.0', TREE = 'f1-horunka-forest:3.4';
    await p.learn([`map:${PLAIN}:visited`, ...cellsOf(PLAIN), 'map:f1-horunka-forest:visited']);
    await p.dash();
    const before = JSON.stringify([await quests(), await p.knowledge(), await p.dash()]);
    for (const word of ['f1-signpost', '이정표의 말다툼', 'f1-eighteen', '열여덟 번째 나무']) expect(before.includes(word), word).toBe(false);
    await p.hunt(PLAIN);
    await p.huntUntil(PLAIN, (found) => found.some((s) => s.id === SIGN));
    expect((await p.sights(PLAIN)).find((s) => s.id === SIGN)!.story).toEqual({ id: 'f1-signpost', nameKo: '이정표의 말다툼' });
    const told = (await quests()).find((q) => q.id === 'f1-signpost')!;
    expect(told).toMatchObject({ status: 'available', steps: [], story: { giver: null, awayKo: null } });
    // nobody in a town has to be asked: it is taken up right there, and the hunt goes on
    expect((await p.post('/api/quests/f1-signpost/accept')).statusCode).toBe(200);
    expect((await quests()).find((q) => q.id === 'f1-signpost')!.status).toBe('active');
    expect((await p.dash()).character!.activity!.type).toBe('hunting');

    // the other has somebody who asks, and one has to go to them
    await p.learn([sightFragment(TREE)]);
    t += HOUR;
    await p.dash();
    const asked = (await quests()).find((q) => q.id === 'f1-eighteen')!;
    expect(asked).toMatchObject({ status: 'available', story: { giver: { nameKo: '나무꾼 구스타', townKo: '호른카 마을' } } });
    expect(asked.story!.awayKo).not.toBeNull();
    expect((await p.post('/api/quests/f1-eighteen/accept')).statusCode).not.toBe(200);
  });

  it('stay with the account when the character is gone, and are not found again', async () => {
    const p = await player('SightHeir');
    await p.learn([`map:${FIELD}:visited`, ...sightsOn(FIELD).map((s) => sightFragment(sightId(s)))]);
    await handle.db.transaction(async (tx) => killCharacter(tx, p.ch, 20, { kind: 'monster', monsterId: 'frenzyBoar' } as never, FIELD, [], new Date(t)));
    expect(await p.sights(FIELD)).toHaveLength(sightsOn(FIELD).length);
    expect((await p.post('/api/characters', { name: 'SightHeir2', startingWeapon: 'spear' })).statusCode).toBe(201);
    const [next] = await handle.db.select().from(characters).where(eq(characters.name, 'SightHeir2'));
    await p.post('/api/opening', { answer: 'alone' });
    await handle.db.update(characters).set({ level: 20, hp: 90_000, maxHp: 90_000 }).where(eq(characters.id, next!.id));
    await p.hunt(FIELD);
    for (let h = 0; h < 6; h++) { t += HOUR; await p.dash(); }
    expect(await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, next!.id), eq(characterEvents.type, 'sight_found')))).toEqual([]);
  });

  it('are not common knowledge once the floor is broken through, as its maps are', async () => {
    const was = await player('SightPioneer');
    await handle.db.transaction((tx) => addObservations(tx, was.ch.accountId, { ...Object.fromEntries(cellsOf(FIELD).map((id) => [id, 9])), ...Object.fromEntries(sightsOn(FIELD).map((s) => [sightFragment(sightId(s)), 9])), [townFragment('f1-tolbana')]: 1 }, 'hunting', new Date(t)));
    await handle.db.update(worldFloors).set({ state: 'boss_defeated', bossDefeatedAt: new Date(t) }).where(eq(worldFloors.floor, 1));
    const p = await player('SightLate');
    const field = (await p.knowledge()).areas.find((a) => a.id === FIELD)!;
    expect(field.explored).toBe(40);
    expect(field.sights).toEqual([]);
    expect(await was.sights(FIELD)).toHaveLength(sightsOn(FIELD).length);
  });
});

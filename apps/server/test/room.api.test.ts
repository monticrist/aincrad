import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, RoomView } from '@aincrad/shared';
import { CHESTS, QUESTS, roomIn } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battleParticipants, battles, characterEvents, characterQuests, characters, parties, raids } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

/** The room one stays in (A74): what stands in it is what has happened, and nothing is hinted at that has not. */
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret', AUTH_RATE_MAX: '60' } as NodeJS.ProcessEnv);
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
  const call = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const create = async (as: string) => {
    expect((await post('/api/characters', { name: as, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
    return ((await call('/api/dashboard')).json() as DashboardResponse).character!.id;
  };
  const me = { id: await create(name) };
  const [owner] = await handle.db.select({ id: characters.accountId }).from(characters).where(eq(characters.id, me.id));
  const happened = async (type: string, payload: Record<string, unknown>) => { t += 1000; await handle.db.insert(characterEvents).values({ characterId: me.id, type, payload, createdAt: new Date(t) }); };
  const room = async () => (await call('/api/room')).json() as RoomView;
  return { me, account: owner!.id, call, create, happened, room };
}

describe('the room one stays in (A74)', () => {
  it('is empty for whoever has just arrived, and there is none without a character', async () => {
    const p = await player('Roomone');
    const room = await p.room();
    expect(room).toEqual({ townKo: '시작의 도시', ...roomIn('f1-town-of-beginnings'), things: [] });
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.id, p.me.id));
    expect((await p.call('/api/room')).statusCode).toBeGreaterThanOrEqual(400);
    expect((await app.inject({ method: 'GET', url: '/api/room' })).statusCode).toBe(401);
  });

  it('has what came home, says how, and goes along from town to town', async () => {
    const p = await player('Roomtwo');
    const [first, second] = CHESTS;
    await p.happened('chest_opened', { chest: '0', name: first!.nameKo, areaId: first!.areaId });
    await p.happened('chest_opened', { chest: '1', name: second!.nameKo, areaId: second!.areaId });
    await p.happened('town_found', { town: 'f1-horunka' });
    await p.happened('tale_heard', { npcId: 'npc-tank-1', name: '바렌', part: 1, whole: false });
    await p.happened('hunt_withdrawn', { areaId: 'f1-west-field', town: 'f1-horunka', report: { chiefs: { 'frenzy-boar': 2 } } });
    await p.happened('hunt_withdrawn', { areaId: 'f1-west-field', town: 'f1-horunka', report: {} });
    const things = Object.fromEntries((await p.room()).things.map((x) => [x.kind, x]));
    expect(Object.keys(things).sort()).toEqual(['chest', 'horn', 'map']);
    expect(things.chest).toMatchObject({ n: 2 });
    expect(things.chest!.textKo).toContain(second!.nameKo);
    expect(things.map!.textKo).toContain('호른카 마을');
    expect(things.horn!.n).toBe(2);
    // half a tale leaves nothing yet; the whole of it does
    await p.happened('tale_heard', { npcId: 'npc-tank-1', name: '바렌', part: 3, whole: true });
    await p.happened('rock_layer', { questKo: '', layer: 1, layers: 3 });
    await p.happened('cake_shared', { by: '이웃', tries: 3 });
    await p.happened('incident_won', { incidentKo: '내려오는 발굽' });
    const more = await p.room();
    expect(more.things.map((x) => x.kind).sort()).toEqual(['chest', 'cup', 'horn', 'map', 'poster', 'ribbon', 'stone']);
    expect(more.things.find((x) => x.kind === 'cup')!.textKo).toContain('바렌');
    expect(more.things.find((x) => x.kind === 'ribbon')!.textKo).toContain('이웃');

    await handle.db.update(characters).set({ town: 'f1-tolbana' }).where(eq(characters.id, p.me.id));
    const away = await p.room();
    expect(away).toMatchObject({ townKo: '톨바나', ...roomIn('f1-tolbana') });
    expect(away.things).toEqual(more.things);
  });

  it('keeps a word of the stories seen through and of the meeting apart', async () => {
    const p = await player('Roomthree');
    const row = (questId: string, ending: string) => ({ characterId: p.me.id, questId, step: 'end', status: 'done' as const, ending, startedAt: new Date(t), updatedAt: new Date(t += 1000) });
    const story = QUESTS.find((q) => q.lead && q.endings?.length)!, meeting = QUESTS.find((q) => q.id === 'f1-strategy')!;
    await handle.db.insert(characterQuests).values([row(story.id, story.endings![0]!.id), row(meeting.id, meeting.endings![0]!.id)] as never);
    const { things } = await p.room();
    expect(things.map((x) => x.kind)).toEqual(['notes', 'plan']);
    expect(things[0]!.textKo).toContain(story.nameKo);
    expect(things[1]!.textKo).toContain(meeting.endings![0]!.nameKo);
  });

  it('remembers the raids one stood in and those of the account who went before', async () => {
    const p = await player('Roomfour');
    const [party] = await handle.db.insert(parties).values({ name: 'r', leaderCharacterId: p.me.id, tactics: {} } as never).returning();
    const [raid] = await handle.db.insert(raids).values({ leaderCharacterId: p.me.id, name: 'r', floor: 1, encounterId: 'f1-boss' }).returning();
    const fight = async (status: 'lost' | 'running') => {
      t += 1000;
      const [b] = await handle.db.insert(battles).values({ partyId: party!.id, raidId: raid!.id, encounterId: 'f1-boss', rulesVersion: 'x', init: {}, status, startedAt: new Date(t),
        endedAt: status === 'lost' ? new Date(t) : null, words: { u1: '돌아오면 밥부터 먹자.' } } as never).returning();
      await handle.db.insert(battleParticipants).values({ battleId: b!.id, characterId: p.me.id, accountId: p.account, unitId: 'u1' } as never);
    };
    await fight('running');
    expect((await p.room()).things).toEqual([]);
    await fight('lost');
    const { things } = await p.room();
    expect(things.map((x) => x.kind)).toEqual(['banner', 'candle']);
    expect(things[0]!.textKo).toContain('제1층');
    expect(things[1]!.textKo).toContain('돌아오면 밥부터 먹자.');
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t), deathAcknowledgedAt: new Date(t) }).where(eq(characters.id, p.me.id));
    await handle.db.delete(battles).where(eq(battles.status, 'running')); // it has no beginning, so it cannot be settled
    p.me.id = await p.create('Roomfive');
    const next = await p.room();
    expect(next.things.map((x) => x.kind)).toEqual(['plate']);
    expect(next.things[0]!.textKo).toContain('Roomfour');
  });
});

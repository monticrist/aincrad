import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingAreasResponse, MeetingResponse, MeetingView, QuestAdvanceResult, RaidPathResponse, RaidResponse } from '@aincrad/shared';
import { BALANCE, MEETING_QUIET, getQuest } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characterQuests, characters, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { lifeOf } from '../src/services/life.ts';

/** The meeting before the first boss (A72): when it is held, what it shows of whom, and what stays of what one said there. */
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret', AUTH_RATE_MAX: '60' } as NodeJS.ProcessEnv);
const QUEST = getQuest('f1-strategy')!, MIN = 60_000, HOUR = 60 * MIN;
let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, at: 'new' | 'meeting' = 'meeting') {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = async <T>(url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json() as T;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = () => get<DashboardResponse>('/api/dashboard');
  const { id } = (await dash()).character!;
  await handle.db.update(characters).set({ level: 6 }).where(eq(characters.id, id));
  const quest = (questId: string, row: Partial<typeof characterQuests.$inferInsert>) =>
    handle.db.insert(characterQuests).values({ characterId: id, questId, step: 'x', status: 'done', startedAt: new Date(t), updatedAt: new Date(t), ...row });
  if (at === 'meeting') await quest(QUEST.id, { step: 'meeting', status: 'active', branch: 'scout' });
  const meeting = async () => (await get<MeetingResponse>('/api/meeting')).meeting;
  const finish = async (branch?: string) => { const r = await post(`/api/quests/${QUEST.id}/advance`, branch ? { branch } : {}); return r.statusCode === 200 ? r.json() as QuestAdvanceResult : r.json().error as string; };
  const traces = async () => (await get<HuntingAreasResponse>('/api/hunting/areas')).towns.find((x) => x.id === 'f1-tolbana')?.traces ?? [];
  return { id, name, get, post, dash, quest, meeting, finish, traces };
}
const spoken = (m: MeetingView) => m.acts.map((a) => [a.sceneKo, ...a.lines.map((l) => l.textKo)].join(' ')).join(' ');

describe('the meeting before the first boss (A72)', () => {
  it('is held once the main quest has got there: the first page and the way to the raid lead to it', async () => {
    const p = await player('Met1', 'new');
    expect(await p.meeting()).toBeNull();
    expect((await p.dash()).meeting).toBe(false);
    await p.post(`/api/quests/${QUEST.id}/accept`);
    expect(await p.meeting()).toBeNull();
    await p.finish();
    await p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 5 });
    expect((await p.dash()).meeting).toBe(false);
    // the town it is held in is one that a newcomer has only heard of now
    const knows = async () => (await p.get<HuntingAreasResponse>('/api/hunting/areas')).towns.some((x) => x.id === 'f1-tolbana');
    expect(await knows()).toBe(false);
    expect(await p.finish('supply')).toMatchObject({ completed: false });
    expect(await knows()).toBe(true);
    expect((await p.dash()).character!.recentEvents.some((e) => e.type === 'town_found' && e.payload.town === 'f1-tolbana')).toBe(true);

    expect((await p.dash()).meeting).toBe(true);
    const path = await p.get<RaidPathResponse>('/api/raid-path');
    expect(path.steps.find((s) => s.id === 'quest')).toMatchObject({ scene: 'meeting' });
    const m = (await p.meeting())!;
    expect(m).toMatchObject({ over: false, opened: false, awayKo: null, board: [], result: null });
    expect(m.acts.map((a) => a.id)).toEqual(['door', 'known', 'apart']);
    expect(spoken(m)).toContain('Met1이(가) 가져온 회복 포션');
    expect(m.benches.map((b) => b.nameKo)).toEqual([null, '톨바나']);
    expect(m.benches[1]!.people).not.toContain(m.speakers.chair);
    for (const secret of ['koboldLord', '일루팡', '코볼트']) expect(JSON.stringify(m)).not.toContain(secret);
  });

  it('keeps what one said: in the town, in the account of a life, and by the fire before the raid', async () => {
    const p = await player('Met2');
    expect(await p.finish('nonsense')).toBe('quest_branch');
    expect((await p.meeting())!.over).toBe(false);
    const done = await p.finish('names');
    expect(done).toMatchObject({ completed: true });
    const ending = QUEST.endings!.find((e) => e.id === 'names')!;
    expect(await p.meeting()).toMatchObject({ over: true, acts: [], answers: [], result: { titleKo: ending.nameKo, textKo: ending.textKo, saidKo: '옆에 앉은 사람 이름부터 물읍시다.' } });
    expect((await p.dash()).meeting).toBe(false);
    expect((await p.dash()).character!.recentEvents.find((e) => e.type === 'quest_done')!.payload).toMatchObject({ endingKo: ending.nameKo });
    expect((await lifeOf(handle.db, p.id)).stories).toEqual([{ nameKo: QUEST.nameKo, endingKo: ending.nameKo, traceKo: ending.trace.textKo }]);
    expect(await p.finish('back')).toBe('quest_done');

    await p.post('/api/party', { name: '이름조', role: 'striker' });
    expect((await p.post('/api/raid', { name: '이름대' })).statusCode).toBe(200);
    const slot = BALANCE.raid.booking.slotMinutes * MIN, hour = Math.ceil((t + 6 * HOUR) / slot) * slot;
    expect((await p.post('/api/raid/book', { startsAt: new Date(hour).toISOString(), acknowledgeRisk: true })).statusCode).toBe(200);
    const lines = (await p.get<RaidResponse>('/api/raid')).raid!.eve!.lines.map((l) => l.id);
    expect(lines).toContain('met-names');
    expect(lines).not.toContain('met-back');
    expect((await p.post('/api/raid/words', { line: 'met-back' })).json().error).toBe('invalid_request');
    expect((await p.post('/api/raid/words', { line: 'met-names' })).statusCode).toBe(200);
    // a raid that gathers is something the next one at the meeting hears of
    const other = await player('Met3');
    expect((await other.meeting())!.gathering).toBe(1);
  });

  it('is over as well for whoever only listened, and leaves no mark of them', async () => {
    const p = await player('Met4');
    expect(await p.finish()).toMatchObject({ completed: true });
    expect((await p.meeting())!.result).toMatchObject({ saidKo: null, titleKo: null, textKo: MEETING_QUIET });
    expect(await p.traces()).toEqual([]);
    expect((await lifeOf(handle.db, p.id)).stories).toEqual([]);
    // so are those who finished the quest before the meeting was a scene
    const old = await player('Met5', 'new');
    await old.quest(QUEST.id, { step: 'report' });
    expect(await old.meeting()).toMatchObject({ over: true, result: { titleKo: null } });
  });

  it('fills with the towns that stand by the player, and tells of the one who came back only to who found them', async () => {
    const p = await player('Met6');
    const alone = (await p.meeting())!, count = (m: MeetingView) => m.benches.reduce((n, b) => n + b.people.length, 0);
    expect(spoken(alone)).toContain('여섯은 아직 돌아오지 않았습니다');
    expect(alone.benches.flatMap((b) => b.people)).not.toContain('테온');
    await p.quest('f1-runaway', { ending: 'home' });
    await p.quest('f1-medicine', { ending: getQuest('f1-medicine')!.endings![0]!.id });
    await p.quest('f1-witness', { ending: 'six' });
    await p.post('/api/party', { name: '계단조', role: 'striker' });
    const m = (await p.meeting())!;
    expect(count(m)).toBeGreaterThan(count(alone) + 11);
    expect(spoken(m)).toContain('오늘 이 계단에 앉아 있습니다');
    expect(m.benches.find((b) => b.nameKo === '톨바나')!.people).toContain('테온');
  });

  it('is for looking at only from another floor, and has nothing to settle once the boss has fallen', async () => {
    const p = await player('Met7');
    await handle.db.update(worldFloors).set({ bossDefeatedAt: new Date(t) }).where(eq(worldFloors.floor, 1));
    const m = (await p.meeting())!;
    expect(m).toMatchObject({ opened: true, answers: [] });
    expect(m.acts.map((a) => a.id)).toEqual(['opened']);
    await handle.db.update(characters).set({ floor: 2 }).where(eq(characters.id, p.id));
    expect((await p.meeting())!.awayKo).toContain('제1층');
    expect((await p.dash()).meeting).toBe(false);
    expect(await p.finish()).toBe('other_floor');
    await handle.db.update(characters).set({ floor: 1 }).where(eq(characters.id, p.id));
    expect(await p.finish()).toMatchObject({ completed: true });
    expect((await p.meeting())!.result!.closeKo).toContain('위층');
  });
});

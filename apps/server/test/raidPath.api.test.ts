import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, KnowledgeResponse, QuestAdvanceResult, QuestsResponse, RaidPathResponse } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, QUESTS } from '@aincrad/game-data';
import { Rng, maxHpFor, startingAttributes } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characters, characterEvents, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { grantItem } from '../src/services/inventory.ts';
import { addObservations, knowledgeMap, learnBossTraces } from '../src/services/knowledge.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const LAB = 'f1-labyrinth-outskirts';
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, level = 1) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const { id } = ((await get('/api/dashboard')).json() as DashboardResponse).character!;
  const [row] = await handle.db.update(characters).set({ level }).where(eq(characters.id, id)).returning();
  const path = async () => (await get('/api/raid-path')).json() as RaidPathResponse;
  /** maps the first `n` cells of the labyrinth outskirts, as a survey would */
  const survey = (n: number) => handle.db.transaction(async (tx) => {
    const w = HUNTING_AREAS[LAB]!.map[0]!.length;
    await addObservations(tx, row!.accountId, Object.fromEntries(Array.from({ length: n }, (_, i) => [`map:${LAB}:${i % w}.${Math.floor(i / w)}`, 1])), 'hunting', new Date(t));
    return learnBossTraces(tx, row!.accountId, HUNTING_AREAS[LAB]!, new Date(t));
  });
  /** buys it at the shop and puts it on */
  const wear = async (itemId: string) => {
    expect((await post('/api/shop/buy', { itemId, quantity: 1 })).statusCode).toBe(200);
    const inventoryId = ((await get('/api/dashboard')).json() as DashboardResponse).character!.inventory.find((i) => i.itemId === itemId)!.id;
    expect((await post('/api/inventory/equip', { inventoryId })).statusCode).toBe(200);
  };
  return { get, post, id, accountId: row!.accountId, path, survey, wear };
}
const step = (p: RaidPathResponse, id: string) => p.steps.find((s) => s.id === id)!;

describe('raid path: hunting → exploration → growth → raid', () => {
  it('points at the one thing to do next, from the quest to the raid, without naming the boss', async () => {
    const p = await player('path1');
    let v = await p.path();
    expect(v.steps.map((s) => s.id)).toEqual(['hunt', 'gear', 'explore', 'growth', 'quest', 'party', 'raid']);
    expect(v.steps.filter((s) => s.required).map((s) => s.id)).toEqual(['quest', 'party', 'raid']);
    expect(v.next).toBe('quest');
    await p.post('/api/quests/f1-strategy/accept');
    expect((await p.path()).next).toBe('hunt'); // the first step wants a level
    await handle.db.update(characters).set({ level: 3 }).where(eq(characters.id, p.id));
    // the floor's coat fits now and the starting Col pays for it: that comes before the quest
    expect((await p.path()).next).toBe('gear');
    await p.wear('leatherCoat');
    v = await p.path();
    expect([v.next, step(v, 'gear').done]).toEqual(['quest', false]); // the weapon is still a beginner's
    await p.post('/api/quests/f1-strategy/advance');
    await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 5));
    await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
    expect(((await p.post('/api/quests/f1-strategy/advance')).json() as QuestAdvanceResult).completed).toBe(true);
    await handle.db.update(characters).set({ level: 8, col: 0 }).where(eq(characters.id, p.id));
    await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', BALANCE.raid.pathPotions));
    v = await p.path();
    expect([step(v, 'quest').done, step(v, 'hunt').done, step(v, 'growth').done]).toEqual([true, true, true]);
    expect(v.next).toBe('explore');
    await p.survey(30);
    v = await p.path();
    expect(v.next).toBe('hunt'); // everything else is ready, and the iron sword is not paid for
    expect(step(v, 'gear').factKo).toContain('900');
    await handle.db.update(characters).set({ col: 900 }).where(eq(characters.id, p.id));
    expect((await p.path()).next).toBe('gear');
    await p.wear('ironSword');
    v = await p.path();
    expect([v.next, step(v, 'gear').done]).toEqual(['party', true]);
    await p.post('/api/party', { name: '선봉', role: 'striker' });
    expect(step(await p.path(), 'party').done).toBe(false); // a party of one is not a party yet
    await p.post('/api/party/hire', { npcId: 'npc-tank-1' });
    expect((await p.path()).next).toBe('raid');
    expect((await p.post('/api/raid', { name: '공략대' })).statusCode).toBe(200);
    // a raid without an hour is not set yet
    expect((await p.path()).next).toBe('raid');
    expect((await p.post('/api/raid/book', { startsAt: new Date(t + 60 * 60_000).toISOString(), acknowledgeRisk: true })).statusCode).toBe(200);
    v = await p.path();
    expect(v.next).toBeNull();
    for (const secret of ['코볼트', '일루팡', 'kobold', 'lordSweep']) expect(JSON.stringify(v)).not.toContain(secret);
  });

  it('a cleared floor points onward instead of at its boss', async () => {
    const p = await player('path2');
    const [f1] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 1));
    const [f2] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 2));
    try {
      await handle.db.update(worldFloors).set({ state: 'boss_defeated', bossDefeatedAt: new Date(t) }).where(eq(worldFloors.floor, 1));
      await handle.db.update(worldFloors).set({ state: 'open_unexplored', openedAt: new Date(t) }).where(eq(worldFloors.floor, 2));
      expect(await p.path()).toEqual({ floor: 1, openFloor: 2, cleared: true, next: null, steps: [] });
    } finally {
      await handle.db.update(worldFloors).set(f1!).where(eq(worldFloors.floor, 1));
      await handle.db.update(worldFloors).set(f2!).where(eq(worldFloors.floor, 2));
    }
  });
});

describe('boss traces (A37): exploration feeds the raid', () => {
  it('mapping the labyrinth approach reveals the boss mark by mark, once, and opens a raid tactic', async () => {
    const p = await player('trace1');
    const boss = async () => Object.fromEntries([...await knowledgeMap(handle.db, p.accountId, ['monster:koboldLord:'])].map(([id, f]) => [id.split(':').slice(2).join(':'), f.confidence]));
    expect((await p.survey(9)).added).toBe(0);
    expect(await boss()).toEqual({});
    expect((await p.survey(10)).added).toBe(2);
    expect(await boss()).toEqual({ sighted: 'observed' });
    const preempt = async () => {
      const r = await p.post('/api/party/directive', { category: 'mechanic', directiveId: 'preempt', encounterId: 'f1-boss' });
      return r.statusCode === 200 ? 'ok' : r.json().error;
    };
    await p.post('/api/party', { name: '정찰', role: 'striker' });
    expect(await preempt()).toBe('directive_locked');
    await p.survey(20);
    expect(await preempt()).toBe('ok');
    await p.survey(30);
    expect(await boss()).toEqual({ sighted: 'observed', 'ability:lordSweep': 'inferred', 'ability:lordCleave': 'inferred', 'ability:lordOverhead': 'inferred' });
    expect(await p.survey(30)).toMatchObject({ added: 0, upgraded: 0 });
  });

  it('a real survey hunt finds them and counts them in its report', async () => {
    const p = await player('trace2', 10);
    // who the scout is and how the hunt goes are both rolled: pin the two, so that one scout lasts the same every time
    const attributes = startingAttributes('oneHandedSword', new Rng(11)), maxHp = maxHpFor(10, attributes);
    await handle.db.update(characters).set({ attributes, hp: maxHp, maxHp, rngSeed: 11 }).where(eq(characters.id, p.id));
    await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 30));
    const policy = { potionAt: 60, disengageAt: 50, retreatAt: 0, crystalAt: null, swordSkills: 'balanced', engage: 'scout', scoutFocus: 'area' };
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: LAB, policy, acknowledgeRisk: true })).statusCode).toBe(200);
    await handle.db.update(activities).set({ rngState: 2 }).where(eq(activities.characterId, p.id));
    for (let i = 0; i < 12; i++) { t += 60_000; await p.get('/api/dashboard'); }
    const cells = [...(await knowledgeMap(handle.db, p.accountId, [`map:${LAB}:`])).keys()].filter((k) => !k.endsWith('visited')).length;
    expect(cells).toBeGreaterThanOrEqual(10);
    const k = await knowledgeMap(handle.db, p.accountId, ['monster:koboldLord:']);
    expect(k.get('monster:koboldLord:sighted')?.source).toBe('exploration');
    expect(((await p.get('/api/knowledge')).json() as KnowledgeResponse)).toBeTruthy();
  });
});

describe('the vanguard branch can be finished by hunting', () => {
  it('counts kills in the labyrinth from hunts started after accepting, ended or running', async () => {
    const need = 12;
    const p = await player('van1', 5);
    const branch = async () => ((await p.get('/api/quests')).json() as QuestsResponse).quests[0]!.steps.find((s) => s.state === 'current')!.branches!.find((b) => b.id === 'vanguard')!.requirement;
    const ended = (startedAt: number, kills: number, areaId = LAB) => handle.db.insert(characterEvents).values({
      characterId: p.id, type: 'hunt_withdrawn', payload: { areaId, startedAt, report: { kills: { ruinKoboldTrooper: kills } } }, createdAt: new Date(t),
    });
    await p.post('/api/quests/f1-strategy/accept');
    const accepted = t;
    await p.post('/api/quests/f1-strategy/advance');
    t += 60_000;
    await ended(accepted - 1000, 50); // began before the quest
    await ended(accepted + 1000, 50, 'f1-west-field'); // elsewhere
    expect(await branch()).toMatchObject({ met: false, progressKo: `0/${need}` });
    await ended(accepted + 1000, 5);
    expect(await branch()).toMatchObject({ met: false, progressKo: `5/${need}` });
    expect((await p.post('/api/quests/f1-strategy/advance', { branch: 'vanguard' })).json().error).toBe('quest_unmet');
    await handle.db.insert(activities).values({
      characterId: p.id, type: 'hunting', params: { areaId: LAB } as never, state: { kills: { ruinKoboldTrooper: 7 } }, startedAt: new Date(t), checkpointAt: new Date(t), rngState: 1,
      totals: { xp: 0, proficiency: 0, bouts: 0, col: 0 },
    });
    expect(await branch()).toMatchObject({ met: true, progressKo: `${need}/${need}` });
    expect((await p.post('/api/quests/f1-strategy/advance', { branch: 'vanguard' })).statusCode).toBe(200);
  });

  it('no quest asks for a battle the game no longer starts', () => {
    const kinds = (of: typeof QUESTS) => new Set(of.flatMap((q) => q.steps.flatMap((s) => [s.requirement, ...(s.branches ?? []).map((b) => b.requirement)])).flatMap((r) => (r ? [r.kind] : [])));
    expect(kinds(QUESTS.filter((q) => !q.lead))).toEqual(new Set(['level', 'knowledge', 'deliver', 'kills']));
    // a story asks for what a hunt does by itself, for a visit (A46), or for a rock to be struck while one is away (A69)
    expect(kinds(QUESTS.filter((q) => q.lead))).toEqual(new Set(['search', 'map', 'slay', 'quarry', 'wait', 'meet', 'deliver', 'strike']));
  });
});

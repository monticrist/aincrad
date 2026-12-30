import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingPolicy, QuestAdvanceResult, QuestsResponse } from '@aincrad/shared';
import { BALANCE, getQuest } from '@aincrad/game-data';
import { blowMs, layerBlows, questFragment, type StrikeGoal } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characterQuests, characters, characterSkills, inventoryItems, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { loadHuntState, settleOverdue } from '../src/services/activity.ts';
import { mergeObservations } from '../src/services/knowledge.ts';

/** A rock struck with bare hands while nobody looks, and the skill it teaches (A69). */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const ROCK = 'f2-rock', TARAN = 'f2-taran', HOUR = 3_600_000;
const quest = getQuest(ROCK)!, goal = quest.steps.find((s) => s.id === 'rock')!.requirement as StrikeGoal, LAYER = layerBlows(goal);
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  await handle.db.update(worldFloors).set({ state: 'open_unexplored' }).where(eq(worldFloors.floor, 2));
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

/** somebody who has come up to the rock and stands in the town below it */
async function before(name: string, { level = 12, town = TARAN as string | null, step = 'rock' } = {}) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const says = async (url: string, payload?: unknown) => { const r = await post(url, payload); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  await post('/api/opening', { answer: 'alone' });
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  const { id, accountId } = ch!;
  await handle.db.update(characters).set({ level, floor: 2, town, hp: 40, maxHp: 50_000 }).where(eq(characters.id, id));
  await handle.db.transaction((tx) => mergeObservations(tx, accountId, { [questFragment.lead(ROCK)]: 1 }, 'exploration', new Date(t)));
  await handle.db.insert(characterQuests).values({ characterId: id, questId: ROCK, step, status: 'active', startedAt: new Date(t), updatedAt: new Date(t), opened: [{ step, at: t }] });
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const strike = async () => (await dash()).character!.activity?.strike;
  const story = async () => ((await get('/api/quests')).json() as QuestsResponse).quests.find((q) => q.id === ROCK)!;
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), eq(characterEvents.type, type))).orderBy(asc(characterEvents.id)));
  const go = () => says('/api/activity/start', { type: 'strike', questId: ROCK });
  const skill = async () => (await dash()).character!.skills.find((s) => s.skillId === 'martialArts');
  return { id, accountId, get, post, says, dash, strike, story, told, go, skill, every: blowMs(ch!.attributes) };
}
const have = async (id: string) => (await handle.db.select().from(characterQuests).where(eq(characterQuests.characterId, id)))[0]!;

describe('a rock and bare hands (A69)', () => {
  it('is struck only where it stands, only at that step, and by nobody who never heard of it', async () => {
    const p = await before('RockAway', { town: 'f2-marome' });
    expect(await p.go()).toBe('quest_away');
    expect((await p.story()).story!.awayKo).toContain('타란');
    const early = await before('RockEarly', { step: 'climb' });
    expect(await early.go()).toBe('not_found');
    expect(await early.says('/api/activity/start', { type: 'strike', questId: 'f2-nothing' })).toBe('not_found');
    await handle.db.delete(characterQuests).where(eq(characterQuests.characterId, early.id));
    expect(await early.go()).toBe('not_found');
  });

  it('comes off in layers while one is away, keeps what came off and closes over what was begun', async () => {
    const p = await before('RockLeaver');
    const fresh = (await p.story()).steps.at(-1)!.requirement!;
    expect(fresh).toMatchObject({ met: false, share: 0, fills: 'strike', strike: { layer: 1, layers: 3, have: 0, need: LAYER, everyMs: p.every, on: false } });
    expect((await p.dash()).quests!.going[0]).toMatchObject({ questId: ROCK, ready: true });
    expect(await p.go()).toBe('ok');
    expect(await p.go()).toBe('activity_busy');
    expect((await p.dash()).quests!.going[0]!.ready).toBe(false);
    // reported it cannot be: only striking fills it
    expect(await p.says(`/api/quests/${ROCK}/advance`)).toBe('quest_unmet');
    t += 40 * p.every + 10;
    const { character } = await p.dash();
    expect(character!.activity).toMatchObject({ type: 'training', locationNameKo: '타란 뒤 벼랑', strike: { layer: 1, have: 40, on: true, asideKo: quest.steps[1]!.asidesKo![0] } });
    // it is a town's own ground: one is well again there
    expect(character!.hp).toBe(character!.maxHp);
    t += LAYER * p.every;
    expect(await p.strike()).toMatchObject({ layer: 2, have: 40 });
    expect((await p.told('rock_layer')).map((e) => e.payload)).toEqual([{ questKo: quest.nameKo, layer: 1, layers: 3 }]);
    // home for the night: the crack closes, the layer that is off stays off
    expect(await p.says('/api/activity/stop')).toBe('ok');
    expect((await p.dash()).character!.activity).toBeNull();
    expect((await p.story()).steps.at(-1)!.requirement).toMatchObject({ progressKo: `3겹 중 2겹째 0/${LAYER.toLocaleString('ko-KR')}번`, strike: { layer: 2, have: 0, on: false } });
    expect(await p.go()).toBe('ok');
    expect(await p.strike()).toMatchObject({ layer: 2, have: 0 });
    // whoever goes hunting from the rock leaves it too
    t += 5 * p.every;
    expect(await p.strike()).toMatchObject({ layer: 2, have: 5 });
    expect(await p.says('/api/activity/start', { type: 'hunting', areaId: 'f2-savanna', policy: POLICY, acknowledgeRisk: true })).toBe('ok');
    expect((await p.story()).steps.at(-1)!.requirement).toMatchObject({ strike: { layer: 2, have: 0, on: false } });
  });

  it('comes to the same however often one looks in, to the blow and to the minute', async () => {
    const run = async (name: string, step: number) => {
      const from = t, p = await before(name);
      expect(await p.go()).toBe('ok');
      for (let done = 0; done < 7 * HOUR; done += step) { t += step; await p.dash(); }
      const row = await have(p.id), layers = (await p.told('rock_layer')).map((e) => e.createdAt.getTime() - from);
      t = from;
      return { have: row.have, layers, every: p.every };
    };
    const a = await run('RockOnce', 7 * HOUR), b = await run('RockOften', 7 * HOUR / 60);
    // two characters are not built alike: what each did is measured by its own hand
    for (const r of [a, b]) {
      expect(r.have).toBe(Math.min(3 * LAYER, Math.floor((7 * HOUR) / r.every)));
      expect(r.layers).toEqual([1, 2, 3].map((n) => n * LAYER * r.every).filter((at) => at <= 7 * HOUR));
    }
  }, 60_000);

  it('teaches whoever takes it apart, into a slot that is free, and at once of use', async () => {
    const p = await before('RockBreaker');
    expect(await p.go()).toBe('ok');
    // private work: the worker leaves it alone until its owner comes back
    t += 3 * LAYER * p.every + 10;
    await settleOverdue(handle.db, new Date(t));
    expect((await have(p.id)).have).toBe(0);
    expect((await p.dash()).character!.activity).toBeNull();
    expect((await p.told('rock_layer')).map((e) => (e.payload as { layer: number }).layer)).toEqual([1, 2, 3]);
    expect(await p.skill()).toBeUndefined();
    expect((await p.story()).steps.at(-1)).toMatchObject({ nameKo: quest.steps[2]!.nameKo, state: 'current' });
    const r = (await p.post(`/api/quests/${ROCK}/advance`, { branch: 'rest' })).json() as QuestAdvanceResult;
    expect(r).toMatchObject({ completed: true });
    expect(r.rewardKo).toContain('엑스트라 스킬 「체술」');
    const [taught] = await p.told('skill_taught');
    expect(taught!.payload).toEqual({ skillId: 'martialArts', slotted: true });
    const rows = await handle.db.select().from(characterSkills).where(eq(characterSkills.characterId, p.id));
    const mine = rows.find((s) => s.skillId === 'martialArts')!;
    expect(rows.filter((s) => s.slot === mine.slot)).toHaveLength(1);
    // the hunt knows of it
    expect(await p.says('/api/activity/start', { type: 'hunting', areaId: 'f2-savanna', policy: POLICY, acknowledgeRisk: true })).toBe('ok');
    const [ch] = await handle.db.select().from(characters).where(eq(characters.id, p.id)), [act] = await handle.db.select().from(activities).where(eq(activities.characterId, p.id));
    expect((await handle.db.transaction((tx) => loadHuntState(tx, ch!, act!)))!.state.martialArts).toMatchObject({ id: 'martialArts', proficiency: 0 });
    t += 2 * HOUR;
    expect((await p.skill())!.proficiency).toBeGreaterThan(0);
    // its last weapon is gone: it hunts on, and says so
    await handle.db.delete(inventoryItems).where(and(eq(inventoryItems.characterId, p.id), eq(inventoryItems.equippedSlot, 'weapon')));
    const had = (await p.skill())!.proficiency;
    t += HOUR;
    expect((await p.dash()).character!.activity).toMatchObject({ type: 'hunting', phase: 'hunting', weaponCall: 'fists' });
    expect((await p.skill())!.proficiency).toBeGreaterThan(had);
    expect(BALANCE.proficiency.max).toBeGreaterThan((await p.skill())!.proficiency);
  });

  it('is learnt without a slot too when none is free', async () => {
    const p = await before('RockFull', { level: 3, step: 'core' });
    const used = await handle.db.select().from(characterSkills).where(eq(characterSkills.characterId, p.id));
    const free = [0, 1].filter((slot) => !used.some((s) => s.slot === slot));
    for (const slot of free) await handle.db.insert(characterSkills).values({ characterId: p.id, skillId: ['smithing', 'cooking'][slot]!, slot });
    expect(await p.says(`/api/quests/${ROCK}/advance`, { branch: 'raise' })).toBe('ok');
    expect((await p.told('skill_taught'))[0]!.payload).toEqual({ skillId: 'martialArts', slotted: false });
    expect((await handle.db.select().from(characterSkills).where(and(eq(characterSkills.characterId, p.id), eq(characterSkills.skillId, 'martialArts'))))[0]!.slot).toBeNull();
  });
});

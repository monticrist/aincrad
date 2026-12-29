import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingAreasResponse, HuntingPolicy, PartyResponse, QuestAdvanceResult, QuestsResponse } from '@aincrad/shared';
import { BALANCE, ERRANDS, getErrand, type ErrandDef } from '@aincrad/game-data';
import { Rng, errandFragment, startingAttributes, townFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterErrands, characterEvents, characters, inventoryItems } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';
import { grantItem } from '../src/services/inventory.ts';
import { knowledgeMap, mergeObservations } from '../src/services/knowledge.ts';
import { devOpenFloors } from '../src/services/travel.ts';

/** Errands (A49): what one is told of, what the pack holds for them, and what waits for the player. Their numbers are errands.test's. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const CITY = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel';
const WEST = 'f1-west-field', WIND = 'f1-wind-grassland';
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const BOUT = BALANCE.hunting.boutSeconds * 1000, MINUTE = 60_000, HOUR = 60 * MINUTE;
const [THREAD, CLAPPERS, BLANKETS] = [getErrand('f1-thread')!, getErrand('f1-clappers')!, getErrand('f1-blankets')!];

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const heard = (...ids: string[]) => Object.fromEntries(ids.map((id) => [errandFragment(id), 1]));

async function player(name: string, level = 12) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const says = async (url: string, payload?: unknown) => { const r = await post(url, payload); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const { id } = (await dash()).character!;
  const [{ accountId }] = await handle.db.select().from(characters).where(eq(characters.id, id)) as [typeof characters.$inferSelect];
  // nobody dies or turns back here: how a hunt goes is not the subject
  await handle.db.update(characters).set({ level, attributes: startingAttributes('oneHandedSword', new Rng(11)), hp: 50_000, maxHp: 50_000, rngSeed: 11 }).where(eq(characters.id, id));
  const learn = (facts: Record<string, number>) => handle.db.transaction((tx) => mergeObservations(tx, accountId, facts, 'exploration', new Date(t)));
  const field = async () => (await get('/api/hunting/areas')).json() as HuntingAreasResponse;
  const hunt = async (areaId: string) => {
    expect(await says('/api/activity/start', { type: 'hunting', areaId, policy: POLICY, acknowledgeRisk: true })).toBe('ok');
    await handle.db.update(activities).set({ rngState: 4242 }).where(eq(activities.characterId, id));
  };
  /** walks back to a town and arrives */
  const home = async (town?: string) => {
    if ((await dash()).character!.activity) expect(await says('/api/activity/stop', town ? { town } : {})).toBe('ok');
    for (let i = 0; i < 12 && (await dash()).character!.activity; i++) t += 8 * BOUT;
    expect((await dash()).character!.activity).toBeNull();
  };
  /** as if it had walked there: how one gets to a town is towns.api.test's subject */
  const stand = (town: string) => handle.db.update(characters).set({ town: town === CITY ? null : town }).where(eq(characters.id, id));
  const quests = async () => (await get('/api/quests')).json() as QuestsResponse;
  const errand = async (errandId: string) => (await quests()).errands.find((e) => e.id === errandId);
  const act = (errandId: string, what: 'take' | 'hand' | 'leave') => says(`/api/errands/${errandId}/${what}`);
  const hand = async (errandId: string) => {
    const r = await post(`/api/errands/${errandId}/hand`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as QuestAdvanceResult;
  };
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, id)).orderBy(asc(characterEvents.id)))
    .filter((e) => e.type === type).map((e) => ({ ...(e.payload as Record<string, unknown>), at: e.createdAt.getTime() }) as { errandId: string; at: number } & Record<string, unknown>);
  const has = async (itemId: string) => (await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, id), eq(inventoryItems.itemId, itemId)))).reduce((n, i) => n + i.quantity, 0);
  const give = (itemId: string, n: number) => handle.db.transaction((tx) => grantItem(tx, id, itemId, n));
  const facts = async () => [...(await knowledgeMap(handle.db, accountId, ['errand:'])).keys()].sort();
  return { id, accountId, get, post, says, dash, learn, field, hunt, home, stand, quests, errand, act, hand, told, has, give, facts };
}

describe('an errand is told of, not listed (A49)', () => {
  it('shows a newcomer none, and says no more of them than of invented ones', async () => {
    const p = await player('newcomer', 1);
    const { errands, askedHere } = await p.quests();
    // that people here ask for things is no secret; who does, and for what, is
    expect({ errands, askedHere }).toEqual({ errands: [], askedHere: true });
    const bodies = await Promise.all(['/api/quests', '/api/dashboard', '/api/hunting/areas', '/api/knowledge', '/api/market', '/api/raid-path'].map(async (u) => (await p.get(u)).body));
    for (const body of bodies) for (const e of ERRANDS) { expect(body).not.toContain(e.nameKo); expect(body).not.toContain(e.id); expect(body).not.toContain(e.giver.nameKo); }
    for (const id of [THREAD.id, 'f1-nothing']) for (const what of ['take', 'hand', 'leave'] as const) expect(await p.act(id, what), `${id} ${what}`).toBe('not_found');
    expect((await p.dash()).quests).toMatchObject({ errands: [], newErrands: 0 });
  });

  it('is told of on coming into the town with something of it in the pack, by one person at a time', async () => {
    const p = await player('carrier');
    await p.give('wormSilk', 1);
    await p.give('beetleShell', 1);
    // what people of other towns have a use for is not spoken of here
    await p.give('nepenthesSap', 3);
    expect((await p.quests()).errands).toEqual([]);
    await p.hunt(WEST);
    await p.home();
    expect(await p.told('errand_heard')).toEqual([{ errandId: 'f1-thread', errandKo: '첫 싸움에 입을 옷', giverKo: '시장 골목의 재단사', at: expect.any(Number) }]);
    expect(await p.errand('f1-thread')).toMatchObject({
      taken: false, isNew: true, ready: false, lots: 0, toldBy: null, awayKo: null, thanksKo: null, asksKo: THREAD.visits[0]!.asksKo, giver: { townKo: '시작의 도시' }, payKo: '90 콜',
    });
    expect((await p.dash()).quests).toMatchObject({ errands: [], newErrands: 1 });
    expect(await p.says('/api/quests/seen')).toBe('ok');
    expect((await p.errand('f1-thread'))!.isNew).toBe(false);
    expect((await p.dash()).quests!.newErrands).toBe(0);
    await p.hunt(WEST);
    await p.home();
    expect((await p.told('errand_heard')).map((e) => e.errandId)).toEqual(['f1-thread', 'f1-clappers']);
    await p.hunt(WEST);
    await p.home();
    expect((await p.quests()).errands.map((e) => e.id)).toEqual(['f1-thread', 'f1-clappers']);
  });

  it('is not told of to whoever comes with nothing for it, however full the pack', async () => {
    const p = await player('stranger');
    await p.learn({ [`map:${WIND}:visited`]: 1 });
    await p.hunt(WIND);
    t += 3 * HOUR;
    await p.home(CITY);
    // stings and fangs, and nobody in this town has a use for either
    expect(await p.has('waspSting')).toBeGreaterThan(0);
    expect(await p.has('wolfFang')).toBeGreaterThan(0);
    expect(await p.told('errand_heard')).toEqual([]);
    expect(await p.facts()).toEqual([]);
  });

  it("one companion's word is enough for the party, and what is taken on it stays one's own", async () => {
    const [guide, friend] = [await player('guide'), await player('friend')];
    await guide.learn({ ...heard('f1-thread'), 'monster:greenWorm:drop:wormSilk': 1, [`monster:greenWorm:habitat:${WEST}`]: 1 });
    const party = (await guide.post('/api/party', { name: '재봉', role: 'tank' })).json() as PartyResponse;
    const join = () => friend.says(`/api/party/${party.party!.id}/join`, { role: 'striker' });
    expect(await join()).toBe('ok');
    expect(await friend.errand('f1-thread')).toMatchObject({ toldBy: 'guide', isNew: false, taken: false, awayKo: null, foundKo: ['시작의 도시 서쪽 평원'] });
    expect((await friend.dash()).quests!.newErrands).toBe(0);
    expect(await friend.says('/api/party/leave')).toBe('ok');
    expect(await friend.errand('f1-thread')).toBeUndefined();
    expect(await friend.act('f1-thread', 'take')).toBe('not_found');
    expect(await join()).toBe('ok');
    expect(await friend.act('f1-thread', 'take')).toBe('ok');
    expect(await friend.says('/api/party/leave')).toBe('ok');
    expect(await friend.errand('f1-thread')).toMatchObject({ toldBy: null, taken: true, foundKo: [] });
    expect(await friend.facts()).toEqual([errandFragment('f1-thread')]);
  });
});

describe('an errand is filled by whatever a hunt brings home (A49)', () => {
  it('while nobody is there, and then it waits without losing anything', async () => {
    const p = await player('sleeper');
    await p.learn({ ...heard('f1-blankets'), [townFragment(RAZEL)]: 1, [`map:${WIND}:visited`]: 1 });
    await p.stand(RAZEL);
    expect(await p.act('f1-blankets', 'take')).toBe('ok');
    expect(await p.act('f1-blankets', 'take')).toBe('ok'); // taking on what one has taken on changes nothing
    expect(await p.told('errand_taken')).toHaveLength(1);
    expect((await p.dash()).quests!.errands).toEqual([{ id: 'f1-blankets', nameKo: '밤번의 담요', giver: { nameKo: '담요장이 유디트', townKo: '라젤 마을' }, lots: 0, ready: false,
      items: [{ itemId: 'waspSting', nameKo: '말벌의 독침', have: 0, need: 15 }] }]);
    // where it comes from is said once it has been seen there
    expect((await p.errand('f1-blankets'))!.foundKo).toEqual([]);
    expect((await p.field()).areas.every((a) => a.errands === undefined)).toBe(true);
    await p.hunt(WIND);
    const from = t;
    t += 9 * HOUR;
    const [mark] = (await p.dash()).quests!.errands;
    expect(mark!.lots).toBeGreaterThanOrEqual(2);
    expect(mark!.items[0]!.have).toBe(await p.has('waspSting'));
    // it is said once, as of the moment it happened
    const filled = await p.told('errand_filled');
    expect(filled).toEqual([{ errandId: 'f1-blankets', errandKo: '밤번의 담요', townKo: '라젤 마을', at: expect.any(Number) }]);
    expect(filled[0]!.at).toBeGreaterThan(from);
    expect(filled[0]!.at).toBeLessThan(from + 6 * HOUR);
    expect((filled[0]!.at - from) % BOUT).toBe(0);
    // full, but nobody to hand it to out here
    expect(mark!.ready).toBe(false);
    expect(await p.act('f1-blankets', 'hand')).toBe('quest_away');
    expect(await p.errand('f1-blankets')).toMatchObject({ foundKo: ['바람결 초원'], awayKo: '라젤 마을에 서 있을 때 건네줄 수 있습니다.' });
    const field = await p.field();
    expect(field.areas.filter((a) => a.errands).map((a) => [a.id, a.errands!.map((e) => e.id)])).toEqual([[WIND, ['f1-blankets']]]);
    expect(field.towns.filter((x) => x.errands).map((x) => [x.id, x.errands!.map((e) => e.lots)])).toEqual([[RAZEL, [mark!.lots]]]);
    // a day later there is only more of it
    t += 24 * HOUR;
    expect((await p.dash()).quests!.errands[0]!.lots).toBeGreaterThan(mark!.lots);
    expect(await p.told('errand_filled')).toHaveLength(1);
  });

  it('comes out the same however often one looks in', async () => {
    const run = async (name: string, step: number) => {
      const p = await player(name);
      await p.learn({ ...heard('f1-thread'), [`map:${WIND}:visited`]: 1 });
      expect(await p.act('f1-thread', 'take')).toBe('ok');
      const from = t;
      await p.hunt(WEST);
      for (let done = 0; done < 4 * HOUR; done += step) { t += step; await p.dash(); }
      return { silk: await p.has('wormSilk'), filled: (await p.told('errand_filled')).map((e) => e.at - from) };
    };
    const [often, once] = [await run('oftenseen', 10 * MINUTE), await run('seenonce', 4 * HOUR)];
    expect(often).toEqual(once);
    expect(once.filled).toHaveLength(1);
  });
});

describe('only handing it over takes the player (A49)', () => {
  it('takes every full lot at once, repays it, and goes on with what is left', async () => {
    const p = await player('tailor');
    await p.learn(heard('f1-thread', 'f1-clappers'));
    await p.give('wormSilk', 9);
    // what has not been taken on cannot be handed over, however much of it there is
    expect(await p.act('f1-thread', 'hand')).toBe('not_found');
    expect(await p.act('f1-thread', 'take')).toBe('ok');
    expect(await p.act('f1-thread', 'hand')).toBe('quest_unmet');
    await p.give('wormSilk', 24);
    expect(await p.errand('f1-thread')).toMatchObject({ lots: 3, ready: true, payKo: '90 콜', payAllKo: '270 콜' });
    expect((await p.dash()).quests!.errands[0]).toMatchObject({ lots: 3, ready: true });
    const { col } = (await p.dash()).character!;
    const r = await p.hand('f1-thread');
    expect(r.rewardKo).toBe('270 콜');
    expect(await p.has('wormSilk')).toBe(3);
    expect((await p.dash()).character!.col).toBe(col + 270);
    expect(await p.told('errand_handed')).toEqual([{ errandId: 'f1-thread', errandKo: '첫 싸움에 입을 옷', payKo: '270 콜', at: t }]);
    // it is still taken on, and somebody has something new to say
    expect(r.quests.errands.find((e) => e.id === 'f1-thread')).toMatchObject({ taken: true, lots: 0, ready: false, thanksKo: THREAD.visits[0]!.thanksKo, asksKo: THREAD.visits[1]!.asksKo });
    expect(await p.act('f1-thread', 'hand')).toBe('quest_unmet');
    // goods come home as goods
    expect(await p.act('f1-clappers', 'take')).toBe('ok');
    await p.give('beetleShell', 2 * CLAPPERS.wants.beetleShell!);
    expect((await p.hand('f1-clappers')).rewardKo).toBe('180 콜 · 잔불 꼬치 6개');
    expect(await p.has('emberSkewer')).toBe(6);
  });

  it('tells a small story to whoever comes back, leaves something in the town, and keeps no tally', async () => {
    const p = await player('regular');
    await p.learn({ ...heard('f1-blankets'), [townFragment(RAZEL)]: 1 });
    await p.stand(RAZEL);
    expect(await p.act('f1-blankets', 'take')).toBe('ok');
    const traces = async () => (await p.field()).towns.find((x) => x.id === RAZEL)!.traces ?? [];
    const seen: (string | null)[][] = [];
    for (let i = 0; i < 5; i++) {
      expect(await traces()).toEqual(i < 3 ? [] : [BLANKETS.traceKo]);
      await p.give('waspSting', 15);
      const { asksKo } = (await p.errand('f1-blankets'))!;
      await p.hand('f1-blankets');
      seen.push([asksKo, (await p.errand('f1-blankets'))!.thanksKo]);
    }
    expect(seen).toEqual([0, 1, 2, 2, 2].map((i) => [BLANKETS.visits[i]!.asksKo, BLANKETS.visits[i]!.thanksKo]));
    const [row] = await handle.db.select().from(characterErrands).where(eq(characterErrands.characterId, p.id));
    expect(row).toMatchObject({ taken: true, visits: 3 });
    // put down, it is out of the way; taken up again, it goes on where it was
    expect(await p.act('f1-blankets', 'leave')).toBe('ok');
    expect(await p.act('f1-blankets', 'leave')).toBe('not_found');
    expect((await p.dash()).quests).toMatchObject({ errands: [], newErrands: 0 });
    await p.give('waspSting', 15);
    expect(await p.errand('f1-blankets')).toMatchObject({ taken: false, isNew: false, thanksKo: BLANKETS.visits[2]!.thanksKo });
    expect(await p.act('f1-blankets', 'hand')).toBe('not_found');
    expect(await p.has('waspSting')).toBe(15);
    expect(await p.act('f1-blankets', 'take')).toBe('ok');
    expect(await p.errand('f1-blankets')).toMatchObject({ taken: true, lots: 1, ready: true });
  });

  it('is done where it was asked for, and nowhere else', async () => {
    const p = await player('traveller');
    await p.learn({ ...heard('f1-thread'), [townFragment(HORUNKA)]: 1 });
    await p.stand(HORUNKA);
    expect(await p.act('f1-thread', 'take')).toBe('quest_away');
    expect((await p.errand('f1-thread'))!.awayKo).toBe('시작의 도시에 서 있을 때 맡을 수 있습니다.');
    await p.stand(CITY);
    expect(await p.act('f1-thread', 'take')).toBe('ok');
    await p.give('wormSilk', 10);
    await p.stand(HORUNKA);
    expect(await p.act('f1-thread', 'hand')).toBe('quest_away');
    expect((await p.dash()).quests!.errands[0]).toMatchObject({ lots: 1, ready: false });
    // sold in the meantime, it is no longer full, and that is all there is to it
    const [silk] = await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, p.id), eq(inventoryItems.itemId, 'wormSilk')));
    expect(await p.says('/api/shop/sell', { inventoryId: silk!.id, quantity: 4 })).toBe('ok');
    expect((await p.dash()).quests!.errands[0]).toMatchObject({ lots: 0, items: [{ have: 6, need: 10 }] });
  });

  it('survives its bearer: the next character knows of it and is asked anew', async () => {
    const p = await player('mortal');
    await p.learn(heard('f1-thread'));
    expect(await p.act('f1-thread', 'take')).toBe('ok');
    await p.give('wormSilk', 10);
    await p.hand('f1-thread');
    await handle.db.transaction(async (tx) => {
      const [ch] = await tx.select().from(characters).where(eq(characters.id, p.id));
      await killCharacter(tx, ch!, ch!.level, { kind: 'monster' } as never, WEST, [], new Date(t));
    });
    expect(await p.says('/api/death/acknowledge')).toBe('ok');
    expect((await p.post('/api/characters', { name: 'heir', startingWeapon: 'rapier' })).statusCode).toBe(201);
    expect(await p.errand('f1-thread')).toMatchObject({ taken: false, thanksKo: null, asksKo: THREAD.visits[0]!.asksKo, lots: 0 });
    expect((await p.dash()).quests!.errands).toEqual([]);
  });

  it('belongs to its floor, and is heard of on stepping out of the gate as well', async () => {
    const p = await player('climber');
    await p.learn(heard('f1-thread'));
    expect(await p.act('f1-thread', 'take')).toBe('ok');
    await p.give('wormSilk', 10);
    await p.give('beetleShell', 1);
    await devOpenFloors(handle.db, 4, new Date(t));
    expect(await p.says('/api/travel', { floor: 4 })).toBe('ok');
    expect((await p.quests()).askedHere).toBe(true);
    // a floor on which nobody asks for anything: every floor there is has had errands since A60, so its own are taken away here
    const all = ERRANDS as ErrandDef[], kept = [...all];
    all.splice(0, all.length, ...kept.filter((e) => e.floor !== 4));
    const up = await p.quests();
    all.splice(0, all.length, ...kept);
    expect(up.askedHere).toBe(false);
    expect(up.errands).toMatchObject([{ id: 'f1-thread', lots: 1, ready: false, awayKo: '제1층의 의뢰입니다. 그 층에서 건네줄 수 있습니다.' }]);
    expect(await p.act('f1-thread', 'hand')).toBe('quest_away');
    expect(await p.told('errand_heard')).toEqual([]);
    expect(await p.says('/api/travel', { floor: 1 })).toBe('ok');
    expect((await p.told('errand_heard')).map((e) => e.errandId)).toEqual(['f1-clappers']);
    expect((await p.hand('f1-thread')).rewardKo).toBe('90 콜');
  });
});

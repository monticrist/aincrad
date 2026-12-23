import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingAreasResponse, HuntingPolicy, MarketResponse, PartyResponse, QuestAdvanceResult, QuestsResponse } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, MONSTERS, QUESTS, getQuest } from '@aincrad/game-data';
import { Rng, questFragment, startingAttributes, townFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characterQuests, characters, inventoryItems } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';
import { grantItem } from '../src/services/inventory.ts';
import { knowledgeMap, mergeObservations } from '../src/services/knowledge.ts';

const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const CITY = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel', MEDAI = 'f1-medai', TOLBANA = 'f1-tolbana';
const WEST = 'f1-west-field', WIND = 'f1-wind-grassland', MARSH = 'f1-reed-marsh';
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const BOUT = BALANCE.hunting.boutSeconds * 1000, MINUTE = 60_000, HOUR = 60 * MINUTE;
const STORIES = QUESTS.filter((q) => q.lead);

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const cells = (area: string, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`map:${area}:${i % 8}.${Math.floor(i / 8)}`, 1]));
const lead = (...ids: string[]) => Object.fromEntries(ids.map((id) => [questFragment.lead(id), 1]));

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
  const set = (v: Partial<typeof characters.$inferInsert>) => handle.db.update(characters).set(v).where(eq(characters.id, id));
  const learn = (facts: Record<string, number>) => handle.db.transaction((tx) => mergeObservations(tx, accountId, facts, 'exploration', new Date(t)));
  const field = async () => (await get('/api/hunting/areas')).json() as HuntingAreasResponse;
  const hunt = async (areaId: string, policy: Partial<HuntingPolicy> = {}) => {
    expect(await says('/api/activity/start', { type: 'hunting', areaId, policy: { ...POLICY, ...policy }, acknowledgeRisk: true })).toBe('ok');
    await handle.db.update(activities).set({ rngState: 4242 }).where(eq(activities.characterId, id));
  };
  /** walks back to a town and arrives */
  const home = async (town?: string) => {
    if ((await dash()).character!.activity) expect(await says('/api/activity/stop', town ? { town } : {})).toBe('ok');
    for (let i = 0; i < 12 && (await dash()).character!.activity; i++) t += 8 * BOUT;
    expect((await dash()).character!.activity).toBeNull();
  };
  /** as if it had walked there: how one gets to a town is towns.api.test's subject */
  const stand = (town: string) => set({ town: town === CITY ? null : town });
  const quests = async () => (await get('/api/quests')).json() as QuestsResponse;
  const quest = async (questId: string) => (await quests()).quests.find((q) => q.id === questId);
  const act = async (questId: string, what: string, payload?: unknown) => {
    const r = await post(`/api/quests/${questId}/${what}`, payload);
    return r.statusCode === 200 ? 'ok' : r.json().error as string;
  };
  const advance = async (questId: string, branch?: string) => {
    const r = await post(`/api/quests/${questId}/advance`, branch ? { branch } : {});
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as QuestAdvanceResult;
  };
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, id)).orderBy(asc(characterEvents.id)))
    .filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);
  const has = async (itemId: string) => (await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, id), eq(inventoryItems.itemId, itemId)))).reduce((n, i) => n + i.quantity, 0);
  const give = (itemId: string, n: number) => handle.db.transaction((tx) => grantItem(tx, id, itemId, n));
  const facts = async (prefix: string) => [...(await knowledgeMap(handle.db, accountId, [prefix])).keys()].sort();
  return { id, name, accountId, get, post, says, dash, set, learn, field, hunt, home, stand, quests, quest, act, advance, told, has, give, facts };
}
type Player = Awaited<ReturnType<typeof player>>;
/** hunts on, a quarter of an hour at a time, until something is so */
async function until(p: Player, so: () => Promise<boolean>, hours = 12) {
  for (let i = 0; i < hours * 4; i++) { if (await so()) return; t += 15 * MINUTE; await p.dash(); }
  throw new Error(`not within ${hours} hours`);
}

describe('stories are come upon, not listed (A46)', () => {
  it('shows a newcomer the main quest alone, and says no more of the others than of invented ones', async () => {
    const p = await player('newcomer', 1);
    const { quests, notices } = await p.quests();
    expect(quests.map((q) => q.id)).toEqual(['f1-strategy']);
    expect(quests[0]!.story).toBeUndefined();
    expect(notices).toEqual([]);
    const bodies = await Promise.all(['/api/quests', '/api/dashboard', '/api/hunting/areas', '/api/knowledge', '/api/market', '/api/raid-path'].map(async (u) => (await p.get(u)).body));
    for (const body of bodies) for (const q of STORIES) { expect(body).not.toContain(q.nameKo); expect(body).not.toContain(q.id); }
    for (const id of [STORIES[0]!.id, 'f1-nothing']) {
      for (const [what, payload] of [['accept'], ['advance'], ['read'], ['publish'], ['copy'], ['pursue', { seek: false }]] as const) expect(await p.act(id, what, payload), what).toBe('not_found');
    }
    expect((await p.dash()).quests).toEqual({ going: [], leads: 0, newLeads: 0, errands: [], newErrands: 0 });
  });

  it('tells one new story when one comes into a town, and marks it until it was looked at', async () => {
    const p = await player('wanderer');
    await p.learn({ [`map:${WEST}:visited`]: 1, ...cells(WEST, 2) });
    await p.hunt(WEST);
    t += 2 * MINUTE;
    // out in the field nobody tells one anything
    expect((await p.quests()).quests).toHaveLength(1);
    await p.home();
    expect(await p.told('quest_lead')).toEqual([{ questId: 'f1-runaway', questKo: getQuest('f1-runaway')!.nameKo }]);
    const heard = (await p.quest('f1-runaway'))!;
    expect(heard).toMatchObject({ status: 'available', steps: [], story: { isNew: true, giver: { nameKo: '미오', townKo: '시작의 도시' }, awayKo: null, toldBy: null, arcKo: null, ready: false } });
    expect((await p.dash()).quests).toMatchObject({ leads: 1, newLeads: 1 });
    expect((await p.field()).towns[0]!.stories).toEqual(['서문을 나간 아이']);
    expect(await p.says('/api/quests/seen')).toBe('ok');
    expect((await p.quest('f1-runaway'))!.story!.isNew).toBe(false);
    expect((await p.dash()).quests).toMatchObject({ leads: 1, newLeads: 0 });
    // the next time one comes by, the next one
    await p.hunt(WEST);
    await p.home();
    expect((await p.told('quest_lead')).map((e) => e.questId)).toEqual(['f1-runaway', 'f1-fisher']);
  });

  it('is found on the ground itself while hunting there, by what one carries, and after another story', async () => {
    const p = await player('finder');
    await p.learn({ [`map:${WIND}:visited`]: 1, [`map:${WEST}:visited`]: 1, ...cells(WEST, 3), ...cells(WIND, 6), ...lead('f1-runaway', 'f1-fisher') });
    await p.hunt(WIND);
    t += 30 * MINUTE;
    await p.dash();
    expect((await p.told('quest_lead')).map((e) => e.questId)).toEqual(['f1-grey-muzzle']);
    await p.give('koboldScrap', 1);
    await p.home(CITY);
    expect((await p.told('quest_lead')).map((e) => e.questId)).toEqual(['f1-grey-muzzle', 'f1-forge']);
    // the cart is only spoken of once the child is back
    await handle.db.insert(characterQuests).values({ characterId: p.id, questId: 'f1-runaway', step: 'road', status: 'done', startedAt: new Date(t), updatedAt: new Date(t), ending: 'home' });
    await p.hunt(WEST);
    await p.home(CITY);
    expect((await p.told('quest_lead')).at(-1)!.questId).toBe('f1-supply');
  });
});

describe('a story goes on while one hunts (A46)', () => {
  it('opens scenes and fills goals while nobody is there, waits at the fork, and leaves something behind', async () => {
    const p = await player('rescuer');
    await p.learn(lead('f1-runaway'));
    await p.hunt(WEST);
    expect(await p.act('f1-runaway', 'accept')).toBe('quest_away');
    expect((await p.quest('f1-runaway'))!.story!.awayKo).toContain('시작의 도시');
    await p.home();
    expect(await p.act('f1-runaway', 'accept')).toBe('ok');
    expect(await p.act('f1-runaway', 'accept')).toBe('quest_done');
    let q = (await p.quest('f1-runaway'))!;
    expect(q.status).toBe('active');
    expect(q.steps).toHaveLength(1); // nothing is said of what comes after, not even that there is more
    expect(q.steps[0]).toMatchObject({ nameKo: '덤불 속의 목검', state: 'current', requirement: { labelKo: '서쪽 평원에서 루카 찾기', met: false, progressKo: '0/15분', share: 0 } });
    // what fills by itself cannot be reported
    expect(await p.act('f1-runaway', 'advance')).toBe('quest_unmet');
    expect((await p.field()).areas.find((a) => a.id === WEST)!.stories).toEqual([{ questId: 'f1-runaway', nameKo: '서문을 나간 아이', stepKo: '서쪽 평원에서 루카 찾기', progressKo: '0/15분', share: 0 }]);

    await p.hunt(WEST);
    t += 5 * MINUTE;
    expect((await p.dash()).quests!.going[0]).toMatchObject({ stepKo: '서쪽 평원에서 루카 찾기', ready: false, unread: 0 });
    expect((await p.quest('f1-runaway'))!.steps[0]!.requirement!.progressKo).toMatch(/^[345]\/15분$/);
    // away for the night: everything up to the choice has happened by morning, once, and no further
    t += 8 * HOUR;
    const glance = (await p.dash()).quests!;
    expect(glance.going[0]).toMatchObject({ questId: 'f1-runaway', ready: true, unread: 2, stepKo: '갈림길에서 고르기' });
    q = (await p.quest('f1-runaway'))!;
    expect(q.steps.map((s) => [s.nameKo, s.state, Boolean(s.isNew)])).toEqual([['덤불 속의 목검', 'done', false], ['바위 위의 아이', 'done', true], ['형이 서 있던 언덕', 'current', true]]);
    expect(q.story).toMatchObject({ ready: true, unread: 2 });
    expect(await p.told('quest_scene')).toEqual(['바위 위의 아이', '형이 서 있던 언덕'].map((sceneKo) => ({ questId: 'f1-runaway', questKo: '서문을 나간 아이', sceneKo })));
    // the night was settled at once, its result written down before its scenes; the news tells it as it happened, the last first
    const news = (await p.dash()).character!.recentEvents.filter((e) => e.type === 'hunt_settled' || e.type === 'quest_scene');
    expect(news.slice(0, 3).map((e) => e.payload.sceneKo ?? e.type)).toEqual(['hunt_settled', '형이 서 있던 언덕', '바위 위의 아이']);
    expect(await p.says('/api/quests/f1-runaway/read')).toBe('ok');
    expect((await p.quest('f1-runaway'))!.story!.unread).toBe(0);

    expect(await p.act('f1-runaway', 'advance')).toBe('quest_branch');
    expect(await p.act('f1-runaway', 'advance', { branch: 'nowhere' })).toBe('quest_branch');
    // a choice can be made out in the field; the way back has to be walked
    await p.advance('f1-runaway', 'hill');
    expect(await p.act('f1-runaway', 'advance')).toBe('quest_away');
    q = (await p.quest('f1-runaway'))!;
    expect(q.steps.at(-2)).toMatchObject({ state: 'done', chosenKo: '언덕까지 같이 간다' });
    expect(q.steps.at(-1)).toMatchObject({ state: 'current', actionKo: '루카와 함께 들어가기', requirement: { met: false } });
    await p.home();
    const before = { potions: await p.has('healingPotion'), col: (await p.dash()).character!.col };
    const r = await p.advance('f1-runaway');
    expect(r).toMatchObject({ completed: true, rewardKo: '경험치 90 · 120 콜 · 회복 포션 2개' });
    expect(await p.has('healingPotion')).toBe(before.potions + 2);
    expect((await p.dash()).character!.col).toBe(before.col + 120);
    q = (await p.quest('f1-runaway'))!;
    expect(q).toMatchObject({ status: 'done', story: { ending: { nameKo: '소리 내어 읽은 이름' }, otherEndings: [], awayKo: null } });
    expect(await p.told('quest_done')).toEqual([expect.objectContaining({ questKo: '서문을 나간 아이', endingKo: '소리 내어 읽은 이름' })]);
    const [city] = (await p.field()).towns;
    expect(city!.traces).toEqual(['서문 명판 앞에 낡은 방패가 기대어 있다. 누군가 매일 흙을 닦는다.']);
    expect(await p.act('f1-runaway', 'advance')).toBe('quest_done');
    // the end of one is where the next is heard of, in the town it ended in
    expect((await p.told('quest_lead')).map((e) => e.questId)).toEqual(['f1-fisher', 'f1-supply']);
  });

  it('comes out the same however often one looks in', async () => {
    const run = async (name: string, step: number) => {
      const p = await player(name);
      await p.learn(lead('f1-runaway'));
      expect(await p.act('f1-runaway', 'accept')).toBe('ok');
      const from = t;
      await p.hunt(WEST);
      for (let done = 0; done < 40 * MINUTE; done += step) { t += step; await p.dash(); }
      const [row] = await handle.db.select().from(characterQuests).where(eq(characterQuests.characterId, p.id));
      return { step: row!.step, have: row!.have, opened: row!.opened.map((o) => [o.step, o.at - from]) };
    };
    expect(await run('oftenseen', 2 * MINUTE)).toEqual(await run('seenonce', 40 * MINUTE));
  });

  it('hunts on around a creature the player chose to spare, and says for whose sake once it is known by name', async () => {
    const p = await player('shepherd');
    await p.learn({ ...lead('f1-grey-muzzle'), [`map:${WIND}:visited`]: 1, ...cells(WIND, 6), [townFragment(RAZEL)]: 1 });
    await p.stand(RAZEL);
    expect(await p.act('f1-grey-muzzle', 'accept')).toBe('ok');
    const open = async () => (await p.quest('f1-grey-muzzle'))!.steps.at(-1)!;
    const kills = async () => (await p.dash()).character!.activity!.report!.kills.reduce((all, k) => ({ wolves: all.wolves + (k.id === 'direWolf' ? k.count : 0), all: all.all + k.count }), { wolves: 0, all: 0 });
    const known = async () => (await p.field()).areas.find((a) => a.id === WIND)!.knownMonsters.map((m) => [m.id, m.sparedFor]);
    await p.hunt(WIND);
    expect((await open()).requirement!.fills).toBe('look');
    await until(p, async () => (await open()).branches !== null);
    // up to here wolves are hunted like anything else
    const before = await kills();
    expect(before.wolves).toBeGreaterThan(0);
    expect((await known()).every(([, story]) => story === undefined)).toBe(true);
    await p.advance('f1-grey-muzzle', 'spare');
    expect((await open()).requirement).toMatchObject({ fills: 'spare', progressKo: '0/30분' });
    expect((await known()).filter(([, story]) => story !== undefined)).toEqual([['direWolf', '잿빛주둥이']]);
    const from = t;
    await until(p, async () => (await open()).id === 'report');
    // an ordinary hunt goes on meanwhile, and the watch does not start over again and again
    expect(t - from).toBeLessThanOrEqual(75 * MINUTE);
    const after = await kills();
    expect(after.wolves - before.wolves).toBeLessThanOrEqual(1);
    expect(after.all - before.all).toBeGreaterThan(20);
    expect((await known()).every(([, story]) => story === undefined)).toBe(true);
    // one who has not met the creature is not told that there is one to spare
    const q = await player('stranger');
    await q.learn({ ...lead('f1-windmill'), [`map:f1-windmill-vale:visited`]: 1, ...cells('f1-windmill-vale', 4), [townFragment(TOLBANA)]: 1 });
    await q.stand(TOLBANA);
    await q.act('f1-windmill', 'accept');
    await handle.db.update(characterQuests).set({ step: 'guard', have: 0 }).where(eq(characterQuests.characterId, q.id));
    expect((await q.get('/api/hunting/areas')).body).not.toContain('sparedFor');
    expect((await q.get('/api/hunting/areas')).body).not.toContain('valeCrow');
  });

  it('lets time pass by itself where one only has to wait, and takes what is handed over', async () => {
    const p = await player('patient');
    await p.learn(lead('f1-fisher'));
    expect(await p.act('f1-fisher', 'accept')).toBe('ok');
    expect(await p.act('f1-fisher', 'advance')).toBe('quest_unmet');
    await p.give('riverTrout', 6);
    expect((await p.quest('f1-fisher'))!.steps[0]!.requirement).toMatchObject({ met: true, progressKo: '5/5' });
    await p.advance('f1-fisher');
    expect(await p.has('riverTrout')).toBe(1);
    expect((await p.quest('f1-fisher'))!.steps[1]!.requirement).toMatchObject({ progressKo: '20분 남음', share: 0 });
    t += 12 * MINUTE;
    expect((await p.quest('f1-fisher'))!.steps[1]!.requirement).toMatchObject({ progressKo: '8분 남음', share: 0.6 });
    t += 9 * MINUTE;
    expect((await p.dash()).quests!.going[0]).toMatchObject({ ready: true, unread: 1, stepKo: '저수지에 함께 앉기' });
    // there is one way for it to end, and it stays with the account
    await p.advance('f1-fisher');
    expect(await p.facts('quest:f1-fisher:')).toEqual(['quest:f1-fisher:ending:three', 'quest:f1-fisher:lead', 'quest:f1-fisher:step:fire', 'quest:f1-fisher:step:guest', 'quest:f1-fisher:step:seat']);
  });

  it('repays the medicine with a weapon of the kind one fights with', async () => {
    const p = await player('healer');
    await p.stand(HORUNKA);
    await p.learn({ ...lead('f1-medicine'), [townFragment(HORUNKA)]: 1 });
    expect(await p.act('f1-medicine', 'accept')).toBe('ok');
    expect(await p.facts('monster:littleNepenthes:ability:')).toEqual(['monster:littleNepenthes:ability:flower', 'monster:littleNepenthes:ability:fruit']);
    await p.give('nepenthesOvule', 1);
    await p.advance('f1-medicine');
    t += 30 * MINUTE;
    const q = (await p.quest('f1-medicine'))!;
    expect(q.steps.at(-1)).toMatchObject({ nameKo: '약 한 그릇', requirement: { met: true } });
    expect((await p.advance('f1-medicine')).rewardKo).toBe('경험치 120 · 어닐 블레이드');
    expect(await p.has('annealSword')).toBe(1);
  });
});

describe('named monsters (A47)', () => {
  it('show themselves only to whoever went after them, and hold up nothing else', async () => {
    const p = await player('stalker');
    await p.learn({ ...lead('f1-grey-muzzle'), [`map:${WEST}:visited`]: 1, [`map:${WIND}:visited`]: 1, ...cells(WEST, 3), [townFragment(RAZEL)]: 1 });
    await p.stand(RAZEL);
    expect(await p.act('f1-grey-muzzle', 'accept')).toBe('ok');
    expect(await p.act('f1-grey-muzzle', 'pursue', { seek: true, acknowledgeRisk: true })).toBe('quest_unmet');
    await p.hunt(WIND);
    await until(p, async () => (await p.quest('f1-grey-muzzle'))!.steps.at(-1)!.branches !== null);
    await p.advance('f1-grey-muzzle', 'hunt');
    let q = (await p.quest('f1-grey-muzzle'))!;
    expect(q.story!.quarry).toEqual({ seeking: false, areaKo: '바람결 초원', monsterKo: '잿빛주둥이' });
    expect(q.steps.at(-1)!.requirement).toMatchObject({ progressKo: '아직 쫓지 않음' });
    t += 3 * HOUR;
    await p.dash();
    expect(await p.facts('monster:greyMuzzle:')).toEqual([]);
    // the danger is accepted in as many words, or not at all
    expect(await p.act('f1-grey-muzzle', 'pursue', { seek: true })).toBe('invalid_request');
    expect(await p.act('f1-grey-muzzle', 'pursue', { seek: true, acknowledgeRisk: true })).toBe('ok');
    await until(p, async () => (await p.quest('f1-grey-muzzle'))!.steps.at(-1)!.id === 'pelt');
    expect(await p.facts('monster:greyMuzzle:sighted')).toHaveLength(1);
    expect(await p.has('wolfFang')).toBeGreaterThan(0);
    const [row] = await handle.db.select().from(characterQuests).where(eq(characterQuests.characterId, p.id));
    expect(row).toMatchObject({ step: 'pelt', seeking: false, have: 0 });
    q = (await p.quest('f1-grey-muzzle'))!;
    expect(q.story!.quarry).toBeNull();
    await p.home(RAZEL);
    expect((await p.advance('f1-grey-muzzle')).completed).toBe(true);
  });
});

describe('a story with a clock (A46)', () => {
  it('goes on without the player when the hours run out, and ends otherwise', async () => {
    const p = await player('latecomer');
    await p.learn({ ...lead('f1-three-days'), [townFragment(MEDAI)]: 1 });
    await p.stand(MEDAI);
    const heard = (await p.quest('f1-three-days'))!;
    // what it asks for is said before one takes it on
    expect(heard.story).toMatchObject({ limitHours: 72, deadline: null, level: 5, party: 2 });
    expect(await p.act('f1-three-days', 'accept')).toBe('ok');
    const begun = t;
    expect((await p.quest('f1-three-days'))!.story!.deadline).toBe(new Date(begun + 72 * HOUR).toISOString());
    await p.give('slimeCore', 4);
    await p.advance('f1-three-days');
    t = begun + 71 * HOUR;
    expect((await p.quest('f1-three-days'))!.steps.at(-1)!.id).toBe('reeds');
    t = begun + 80 * HOUR;
    const q = (await p.quest('f1-three-days'))!;
    expect(q.steps.at(-1)).toMatchObject({ nameKo: '어두워진 이름', state: 'current', isNew: true });
    expect(q.story!.deadline).toBeNull();
    const [row] = await handle.db.select().from(characterQuests).where(eq(characterQuests.characterId, p.id));
    expect(row!.stepAt.getTime()).toBe(begun + 72 * HOUR);
    const end = await p.advance('f1-three-days', 'home');
    expect(end.completed).toBe(true);
    expect((await p.quest('f1-three-days'))!.story!.ending!.nameKo).toBe('둑 위의 사람');
  });
});

describe('what is known of a story can be passed on (A46)', () => {
  /** a story lived to its end, as the account remembers it */
  const lived = (q = getQuest('f1-well')!, ending = 'stones') => ({ ...lead(q.id), ...Object.fromEntries(q.steps.map((s) => [questFragment.step(q.id, s.id), 1])), [questFragment.ending(q.id, ending)]: 1 });

  it("one companion's word is enough for the party, and is gone with them", async () => {
    const [guide, friend] = [await player('guide'), await player('friend')];
    await guide.learn(lived());
    for (const p of [guide, friend]) await p.stand(RAZEL);
    const party = (await guide.post('/api/party', { name: '우물가', role: 'tank' })).json() as PartyResponse;
    expect(await friend.says(`/api/party/${party.party!.id}/join`, { role: 'striker' })).toBe('ok');
    let q = (await friend.quest('f1-well'))!;
    expect(q.story).toMatchObject({ toldBy: 'guide', isNew: false, record: 0, awayKo: null });
    // the way ahead by what it takes, never by what is seen there
    expect(q.steps.map((s) => [s.nameKo, s.state, s.textKo, s.requirement!.labelKo, s.requirement!.progressKo])).toEqual([
      ['모래 섞인 물', 'upcoming', '', '메마른 단구에서 일어서는 흙먼지 흩기', '처치 10'], ['맑아진 우물', 'upcoming', '', '라젤의 우물로 돌아가기', null],
      ['다섯 번', 'upcoming', '', '갈림길에서 고르기', null]]);
    expect(q.story!.otherEndings).toEqual([{ nameKo: '문을 잡고 있던 사람들', rewardKo: '경험치 150 · 170 콜 · 회복 포션 2개' }]);
    expect(await friend.facts('quest:')).toEqual([]);
    expect(await friend.says('/api/party/leave')).toBe('ok');
    expect(await friend.quest('f1-well')).toBeUndefined();
    expect(await friend.act('f1-well', 'accept')).toBe('not_found');
    // taken up while they are together, it stays one's own
    expect(await friend.says(`/api/party/${party.party!.id}/join`, { role: 'striker' })).toBe('ok');
    expect(await friend.act('f1-well', 'accept')).toBe('ok');
    expect(await friend.says('/api/party/leave')).toBe('ok');
    q = (await friend.quest('f1-well'))!;
    expect(q).toMatchObject({ status: 'active', story: { toldBy: null, record: 2 } });
    expect(q.steps).toHaveLength(1);
  });

  it('the market sells it without naming it to whoever has not heard of it', async () => {
    const [seller, buyer] = [await player('teller'), await player('listener')];
    await buyer.set({ col: 5000 });
    expect(await seller.says('/api/market/info', { subjectKind: 'quest', subjectId: 'f1-well', price: 50 })).toBe('not_found');
    await seller.learn(lived());
    const mine = (await seller.get('/api/market')).json() as MarketResponse;
    expect(mine.sellableSubjects).toContainEqual({ kind: 'quest', id: 'f1-well', nameKo: '우물지기', fragments: 5 });
    const listed = (await seller.post('/api/market/info', { subjectKind: 'quest', subjectId: 'f1-well', price: 50 })).json() as MarketResponse;
    const { id } = listed.myInfoListings[0]!;
    const seen = (await buyer.get('/api/market')).body;
    expect(seen).not.toContain('우물지기');
    expect(seen).not.toContain('f1-well');
    const offer = (JSON.parse(seen) as MarketResponse).infoListings.find((l) => l.id === id)!;
    expect(offer).toMatchObject({ subjectKind: 'quest', subjectKo: '아직 듣지 못한 이야기에 대한 정보' });
    const bought = (await buyer.post(`/api/market/info/${id}/buy`)).json();
    expect(bought.result).toMatchObject({ newFragments: 5, quest: { nameKo: '우물지기', lines: expect.arrayContaining(['실마리와 의뢰인', '과정: 맑아진 우물', '결말: 문을 잡고 있던 사람들']) }, monster: null, area: null });
    const q = (await buyer.quest('f1-well'))!;
    expect(q.story).toMatchObject({ toldBy: null, isNew: true, record: 5 });
    expect(q.story!.awayKo).toContain('라젤');
    expect((await buyer.get('/api/market')).body).toContain('「우물지기」 이야기');
  });

  it('the notice board keeps what somebody put their name to, for anybody to copy', async () => {
    const [author, reader] = [await player('scribe'), await player('passerby')];
    expect(await author.act('f1-letters', 'publish')).toBe('not_found');
    await author.learn(lived(getQuest('f1-letters')!, 'door'));
    await author.hunt(WEST);
    expect(await author.act('f1-letters', 'publish')).toBe('not_in_town');
    await author.home();
    expect(await author.act('f1-letters', 'publish')).toBe('ok');
    expect(await author.act('f1-letters', 'publish')).toBe('nothing_new');
    expect((await author.quest('f1-letters'))!.story).toMatchObject({ record: 5, posted: 5 });

    const { quests, notices } = await reader.quests();
    expect(quests.map((q) => q.id)).toEqual(['f1-strategy']); // the board is there to be read, not forced on anyone
    expect(notices).toEqual([{ questId: 'f1-letters', nameKo: '마지막 한 통', giver: { nameKo: '오린', townKo: '호른카 마을' }, steps: 3, endings: 1, authors: ['scribe'], fresh: 5 }]);
    expect(JSON.stringify(notices)).not.toContain('하임'); // nor does it give the story away
    expect(await reader.act('f1-letters', 'copy')).toBe('ok');
    expect(await reader.act('f1-letters', 'copy')).toBe('nothing_new');
    const q = (await reader.quest('f1-letters'))!;
    expect(q.steps.every((s) => s.state === 'upcoming' && s.textKo === '')).toBe(true);
    expect(q.story!.otherEndings.map((e) => e.nameKo)).toEqual(['백 걸음']);
    // the ending one was told of is shown at the choice that leads to it, and only there
    await reader.stand(HORUNKA);
    await reader.learn({ [townFragment(HORUNKA)]: 1 });
    expect(await reader.act('f1-letters', 'accept')).toBe('ok');
    await handle.db.update(characterQuests).set({ step: 'heim', opened: [{ step: 'heim', at: t }] }).where(eq(characterQuests.characterId, reader.id));
    const fork = (await reader.quest('f1-letters'))!.steps[0]!.branches!;
    expect(fork.map((b) => b.endsKo ?? null)).toEqual(['알려진 결말 「백 걸음」 · 경험치 140 · 180 콜', null]);
  });

  it('survives its bearer: the next character knows of it and begins it anew', async () => {
    const p = await player('mortal');
    await p.learn(lead('f1-runaway'));
    expect(await p.act('f1-runaway', 'accept')).toBe('ok');
    await handle.db.transaction(async (tx) => {
      const [ch] = await tx.select().from(characters).where(eq(characters.id, p.id));
      await killCharacter(tx, ch!, ch!.level, { kind: 'monster' } as never, WEST, [], new Date(t));
    });
    expect(await p.says('/api/death/acknowledge')).toBe('ok');
    expect((await p.post('/api/characters', { name: 'heir', startingWeapon: 'rapier' })).statusCode).toBe(201);
    const q = (await p.quest('f1-runaway'))!;
    expect(q.status).toBe('available');
    expect(q.steps.map((s) => [s.nameKo, s.state])).toEqual([['덤불 속의 목검', 'upcoming']]);
    expect(await p.act('f1-runaway', 'accept')).toBe('ok');
  });
});

/** what the texts of this file stand on */
it('the fixtures still mean what they say', () => {
  expect(MONSTERS['greyMuzzle']!.named).toEqual({});
  for (const id of [WEST, WIND, MARSH]) expect(HUNTING_AREAS[id]).toBeDefined();
  expect(TOLBANA).toBe('f1-tolbana');
});

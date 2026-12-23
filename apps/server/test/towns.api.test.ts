import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { asc, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingAreasResponse, HuntingPolicy, KnowledgeResponse, MarketResponse, PartyResponse } from '@aincrad/shared';
import { BALANCE, FLOORS, HUNTING_AREAS, getNpc } from '@aincrad/game-data';
import { Rng, startingAttributes, townFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characters, npcCareers, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { knowledgeMap, mergeObservations } from '../src/services/knowledge.ts';

const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const CITY = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel', MEDAI = 'f1-medai', TOLBANA = 'f1-tolbana';
const FOREST = 'f1-horunka-forest', GROVE = 'f1-nepent-grove', OUTSKIRTS = 'f1-labyrinth-outskirts', PLAIN = 'f1-north-plain';
/** Stays out whatever happens: these tests are about where one walks, not about when one turns back. */
const POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const BOUT = BALANCE.hunting.boutSeconds * 1000;

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const cells = (area: string, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`map:${area}:${i}.0`, 1]));
const place = (...towns: string[]) => Object.fromEntries(towns.map((town) => [townFragment(town), 1]));

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const says = async (url: string, payload?: unknown) => { const r = await post(url, payload); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const { id } = (await dash()).character!;
  const [{ accountId }] = await handle.db.select().from(characters).where(eq(characters.id, id)) as [typeof characters.$inferSelect];
  // nobody dies or turns back here: the rolls of a real start are not the subject
  const attributes = startingAttributes('oneHandedSword', new Rng(11));
  await handle.db.update(characters).set({ level: 12, attributes, hp: 50_000, maxHp: 50_000, rngSeed: 11 }).where(eq(characters.id, id));
  const set = (v: Partial<typeof characters.$inferInsert>) => handle.db.update(characters).set(v).where(eq(characters.id, id));
  const learn = (facts: Record<string, number>) => handle.db.transaction((tx) => mergeObservations(tx, accountId, facts, 'exploration', new Date(t)));
  const field = async () => (await get('/api/hunting/areas')).json() as HuntingAreasResponse;
  const go = (type: 'hunting' | 'travel', to: string, policy = POLICY) =>
    says('/api/activity/start', { type, ...(type === 'hunting' ? { areaId: to } : { town: to }), policy, acknowledgeRisk: true });
  const recall = (town?: string) => says('/api/activity/stop', town ? { town } : {});
  /** the hunt in progress, with a pinned random state so that it goes the same way every time */
  const act = async () => (await dash()).character!.activity;
  const pin = (rngState = 4242) => handle.db.update(activities).set({ rngState }).where(eq(activities.characterId, id));
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, id)).orderBy(asc(characterEvents.id)))
    .filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);
  return { id, name, accountId, get, post, says, dash, set, learn, field, go, recall, act, pin, told };
}
type Player = Awaited<ReturnType<typeof player>>;
const walk = (bouts: number) => { t += bouts * BOUT; };
const townIds = async (p: Player) => (await p.field()).towns.map((x) => x.id);

describe('towns are found, not given (A44)', () => {
  it('a newcomer knows the city alone: no other town is named anywhere, and asking for one says no more than an invented name', async () => {
    const p = await player('newcomer');
    expect((await p.dash()).character!.town).toEqual({ id: CITY, nameKo: '시작의 도시', safeZone: true });
    const { towns, areas } = await p.field();
    expect(towns).toEqual([expect.objectContaining({ id: CITY, here: true, bouts: 0, via: null })]);
    for (const a of areas) expect(a.towns.map((x) => x.id)).toEqual([CITY]);
    // (the quest board spreads the rumour of a meeting in Tolbana; where that is, it does not say)
    const bodies = await Promise.all(['/api/hunting/areas', '/api/dashboard', '/api/knowledge', '/api/market', '/api/raid-path'].map(async (u) => (await p.get(u)).body));
    for (const body of bodies) {
      for (const town of FLOORS[1]!.towns.slice(1)) expect(body).not.toMatch(new RegExp(`"${town.id}"|${town.nameKo}`));
    }
    for (const town of [HORUNKA, TOLBANA, 'f1-nowhere', 'f2-urbus']) expect(await p.go('travel', town)).toBe('town_unknown');
    expect(await p.act()).toBeNull();
  });

  it('mapping a ground shows its towns; the map of one who has it, bought at the market, shows them too', async () => {
    const p = await player('surveyor');
    await p.go('hunting', FOREST, { ...POLICY, engage: 'scout', scoutFocus: 'area' });
    await p.pin();
    for (let i = 0; i < 8 && !(await p.told('town_found')).length; i++) { walk(8); await p.dash(); }
    expect(await p.told('town_found')).toEqual([{ town: HORUNKA, by: 'map', areaId: FOREST }]);
    expect((await p.dash()).character!.recentEvents.find((e) => e.type === 'town_found')!.payload).toMatchObject({ townKo: '호른카 마을' });
    expect((await p.act())!.recall.map((x) => x.id)).toEqual([HORUNKA, CITY]);
    // the retreat now goes to the village at the edge of the forest, not to the city
    await p.recall();
    expect((await p.act())!.walk).toMatchObject({ kind: 'home', town: HORUNKA, toKo: '호른카 마을' });
    walk(8);
    expect((await p.dash()).character).toMatchObject({ activity: null, town: { id: HORUNKA } });

    const buyer = await player('reader');
    await buyer.set({ col: 5000 });
    const listing = ((await p.post('/api/market/info', { subjectKind: 'area', subjectId: FOREST, price: 5 })).json() as MarketResponse).myInfoListings[0]!;
    expect(await townIds(buyer)).toEqual([CITY]);
    expect(await buyer.says(`/api/market/info/${listing.id}/buy`)).toBe('ok');
    expect(await townIds(buyer)).toEqual([CITY, HORUNKA]);
    expect(await buyer.told('town_found')).toEqual([{ town: HORUNKA, by: 'map', areaId: FOREST }]);
  });
});

describe('walking between towns and to the grounds (A44)', () => {
  it('goes to a known town on foot, arrives rested, and hunts from there', async () => {
    const p = await player('walker');
    await p.learn({ ...place(HORUNKA), [`map:${FOREST}:visited`]: 1, ...cells(FOREST, 4) });
    await p.set({ hp: 30_000 });
    const { towns, areas } = await p.field();
    const horunka = towns.find((x) => x.id === HORUNKA)!;
    expect(horunka).toMatchObject({ here: false, via: { nameKo: HUNTING_AREAS[FOREST]!.nameKo } });
    // from the city the grove is a walk; from the village at its edge one is there at once
    expect(areas.find((a) => a.id === GROVE)!.approachBouts).toBeGreaterThan(0);
    expect(await p.go('travel', HORUNKA)).toBe('ok');
    await p.pin();
    expect(await p.act()).toMatchObject({ phase: 'returning', walk: { kind: 'trip', town: HORUNKA, bouts: horunka.bouts } });
    expect(await p.told('activity_started')).toEqual([expect.objectContaining({ activity: 'travel', town: HORUNKA })]);
    expect(await p.says('/api/shop/buy', { itemId: 'healingPotion', quantity: 1 })).toBe('not_in_town');
    walk(horunka.bouts - 1);
    expect((await p.act())!.walk!.bouts).toBe(1);
    walk(3);
    expect((await p.dash()).character).toMatchObject({ activity: null, town: { id: HORUNKA }, hp: 50_000 }); // set out with 30,000
    expect((await p.told('hunt_withdrawn'))[0]).toMatchObject({ town: HORUNKA, travelTo: HORUNKA });
    expect((await p.field()).areas.find((a) => a.id === GROVE)!.approachBouts).toBe(0);
    expect((await p.field()).towns[0]).toMatchObject({ id: HORUNKA, here: true });
    expect(await p.go('travel', HORUNKA)).toBe('town_unknown'); // it is here already
  });

  it('one press on a far ground: the walk comes first and the hunt begins by itself', async () => {
    const p = await player('farhand');
    const far = (await p.field()).areas.find((a) => a.id === OUTSKIRTS)!;
    expect(far.approachBouts).toBeGreaterThan(BALANCE.hunting.travel.nearBouts);
    expect(await p.go('hunting', OUTSKIRTS)).toBe('ok');
    await p.pin();
    expect(await p.act()).toMatchObject({ phase: 'approach', walk: { kind: 'out', bouts: far.approachBouts, town: null }, recall: [{ id: CITY, bouts: 1 }] });
    walk(far.approachBouts);
    const there = (await p.act())!;
    expect(there).toMatchObject({ phase: 'hunting', walk: null });
    expect(there.totals.bouts).toBe(far.approachBouts);
    // second thoughts right after setting out cost only what was walked
    const q = await player('second');
    await q.go('hunting', OUTSKIRTS);
    await q.pin();
    walk(3);
    await q.recall();
    expect((await q.act())!.walk).toMatchObject({ kind: 'home', town: CITY, bouts: 3 });
  });

  it('the danger shown while out is the one the list shows, and it follows what has been seen', async () => {
    const p = await player('cautious');
    const both = async () => [(await p.act())!.risk, (await p.field()).areas.find((a) => a.id === OUTSKIRTS)!.risk];
    expect(await p.go('hunting', OUTSKIRTS)).toBe('ok');
    await p.pin();
    expect(await both()).toEqual(['high', 'high']);
    walk((await p.act())!.walk!.bouts + 5);
    expect((await p.act())!.phase).toBe('hunting');
    // a level 12 hunter has now met what lives there
    expect(await both()).toEqual(['uncertain', 'uncertain']);
  });

  it('a recall goes to the nearest known town, or to the one that is named; that can be changed on the way', async () => {
    const p = await player('homebound');
    await p.learn({ ...place(TOLBANA), ...cells(PLAIN, 4) });
    await p.go('hunting', PLAIN);
    await p.pin();
    walk(1);
    expect((await p.act())!.recall.map((x) => x.id)).toEqual([CITY, TOLBANA]);
    // a town one has not heard of, one that does not exist and one without a road from here are all the same
    for (const town of [MEDAI, 'f1-nowhere', RAZEL]) expect(await p.recall(town)).toBe('town_unknown');
    expect((await p.act())!.phase).toBe('hunting');
    expect(await p.recall(TOLBANA)).toBe('ok');
    const road = HUNTING_AREAS[PLAIN]!.roads.find((r) => r.town === TOLBANA)!.bouts;
    expect((await p.act())!.walk!.town).toBe(TOLBANA);
    expect(road - (await p.act())!.walk!.bouts).toBeLessThanOrEqual(1);
    walk(2);
    // a plain recall changes nothing any more; naming the city turns round, back over what was walked
    expect(await p.recall()).toBe('ok');
    expect((await p.act())!.walk!.town).toBe(TOLBANA);
    expect(await p.recall(CITY)).toBe('ok');
    expect((await p.act())!.walk).toMatchObject({ kind: 'home', town: CITY });
    walk(14);
    expect((await p.dash()).character).toMatchObject({ activity: null, town: { id: CITY } });
    expect((await p.told('hunt_recall')).map((e) => e.town)).toEqual([TOLBANA, CITY]);
  });

  it('a village without the crime-prevention code heals the body, not the nerves', async () => {
    const p = await player('uneasy');
    await p.learn(place(RAZEL));
    const strain = async () => {
      const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
      return row!.familiarity.psyche;
    };
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    await p.set({ hp: 20_000, familiarity: { ...row!.familiarity, psyche: { stress: 60 } } });
    expect(await p.go('travel', RAZEL)).toBe('ok');
    await p.pin();
    walk(12);
    const there = (await p.dash()).character!;
    expect(there).toMatchObject({ activity: null, town: { id: RAZEL, safeZone: false } });
    expect(there.hp).toBe(there.maxHp);
    expect((await strain())!.safeSince).toBeUndefined();
    const before = there.stress!;
    t += 3 * 60 * 60_000;
    expect((await p.dash()).character!.stress).toBe(before);
    // training there is not training in a safe zone either
    await p.says('/api/activity/start', { type: 'training', skillId: 'oneHandedSword' });
    expect((await p.act())!.risk).toBe('low');
    // back behind the code they settle
    expect(await p.go('travel', CITY)).toBe('ok');
    await p.pin();
    walk(12);
    expect((await p.dash()).character!.town.id).toBe(CITY);
    t += 60 * 60_000;
    expect((await p.dash()).character!.stress).toBeLessThan(before);
  });

  it('the gate leads from any town to the gate town of another floor', async () => {
    const p = await player('gatekeeper');
    const second = eq(worldFloors.floor, 2);
    await handle.db.update(worldFloors).set({ state: 'open_unexplored' }).where(second);
    try {
      await p.set({ town: HORUNKA });
      expect(await p.says('/api/travel', { floor: 2 })).toBe('ok');
      expect((await p.dash()).character).toMatchObject({ floor: 2, town: { id: FLOORS[2]!.towns[0]!.id, nameKo: FLOORS[2]!.towns[0]!.nameKo } });
      expect(await p.says('/api/travel', { floor: 1 })).toBe('ok');
      expect((await p.dash()).character!.town.id).toBe(CITY);
    } finally {
      await handle.db.update(worldFloors).set({ state: 'locked' }).where(second);
    }
  });

  it('once a floor is cleared everybody knows its towns', async () => {
    const p = await player('latecomer');
    const first = eq(worldFloors.floor, 1);
    await handle.db.update(worldFloors).set({ bossDefeatedAt: new Date(t) }).where(first);
    try {
      expect((await townIds(p)).sort()).toEqual(FLOORS[1]!.towns.map((x) => x.id).sort());
      expect((await knowledgeMap(handle.db, p.accountId)).size).toBe(0);
    } finally {
      await handle.db.update(worldFloors).set({ bossDefeatedAt: null }).where(first);
    }
  });
});

describe('what one member of a party knows, all of them can use (A44)', () => {
  const together = async (a: Player, b: Player, name: string) => {
    expect(await a.says('/api/party', { name, role: 'striker' })).toBe('ok');
    const { id } = ((await a.get('/api/party')).json() as PartyResponse).party!;
    expect(await b.says(`/api/party/${id}/join`, { role: 'support' })).toBe('ok');
  };

  it('towns, ways and monsters another player has found: marked as told, good for the hunt, gone with that player', async () => {
    const p = await player('listener'), guide = await player('guide');
    await guide.learn({
      ...place(HORUNKA), [`map:${FOREST}:visited`]: 1, ...cells(FOREST, 6), 'monster:forestWolf:sighted': 1, 'monster:littleNepenthes:sighted': 3,
    });
    const rules: HuntingPolicy = { ...POLICY, monsterRules: [{ monsterId: 'forestWolf', mode: 'guard' }] };
    expect(await p.go('hunting', GROVE)).toBe('area_unknown');
    expect(await p.go('hunting', FOREST, rules)).toBe('monster_not_sighted');
    await together(p, guide, '길잡이조');

    const { towns, areas } = await p.field();
    expect(towns.find((x) => x.id === HORUNKA)).toMatchObject({ toldBy: 'guide' });
    expect(towns[0]!.toldBy).toBeUndefined();
    const grove = areas.find((a) => a.id === GROVE)!, forest = areas.find((a) => a.id === FOREST)!;
    expect(grove).toMatchObject({ toldBy: 'guide', visited: false });
    expect(forest.toldBy).toBeUndefined(); // that one lies open to everybody
    expect(forest.visited).toBe(false);
    expect(forest.knownMonsters.find((m) => m.id === 'forestWolf')).toMatchObject({ toldBy: 'guide' });
    // the archive holds what one has seen for oneself
    const archive = (await p.get('/api/knowledge')).json() as KnowledgeResponse;
    expect(archive.monsters).toEqual([]);
    expect(archive.areas.map((a) => a.id)).not.toContain(GROVE);
    expect((await p.dash()).knowledge.fragments).toBe(0);

    // the guide stays in town, and the word is as good
    expect(await p.go('hunting', GROVE, rules)).toBe('ok');
    await p.pin();
    expect((await p.act())!.recall.map((x) => x.id)).toContain(HORUNKA);
    walk((await p.act())!.walk!.bouts + 4);
    expect((await p.act())!.phase).toBe('hunting');
    await p.recall();
    expect((await p.act())!.walk).toMatchObject({ town: HORUNKA });
    walk(12);
    expect((await p.dash()).character).toMatchObject({ activity: null, town: { id: HORUNKA } });

    // on one's own again: what one has seen stays, the rest was the guide's
    expect(await p.says('/api/party/leave')).toBe('ok');
    const alone = await p.field();
    expect(alone.towns.map((x) => x.id)).toEqual([HORUNKA, CITY]);
    expect(alone.towns.every((x) => !x.toldBy)).toBe(true);
    expect(alone.areas.find((a) => a.id === GROVE)).toMatchObject({ visited: true });
    expect(alone.areas.flatMap((a) => a.knownMonsters).every((m) => !m.toldBy)).toBe(true);
    // the kept order about wolves no longer stands in the way, and a new one still needs a sighting
    if (!(await knowledgeMap(handle.db, p.accountId)).has('monster:forestWolf:sighted')) {
      expect(await p.go('hunting', FOREST, { ...rules, monsterRules: [...rules.monsterRules!, { monsterId: 'forestWasp', mode: 'guard' }] })).toBe('monster_not_sighted');
    }
    expect(await p.go('hunting', FOREST, rules)).toBe('ok');
  });

  it('a hired adventurer tells what it has learned in its own career', async () => {
    const p = await player('employer');
    expect(await p.says('/api/party', { name: '고용조', role: 'striker' })).toBe('ok');
    expect(await p.says('/api/party/hire', { npcId: 'npc-tank-1' })).toBe('ok');
    expect(await townIds(p)).toEqual([CITY]);
    const [row] = await handle.db.select().from(npcCareers).where(eq(npcCareers.npcId, 'npc-tank-1'));
    const { career } = row!;
    const taught = (knowledge: Record<string, 'verified'>, activity = career.activity) => handle.db.update(npcCareers)
      .set({ career: { ...career, activity, hunt: { ...career.hunt, knowledge } } }).where(eq(npcCareers.npcId, 'npc-tank-1'));
    await taught({ [townFragment(MEDAI)]: 'verified', 'map:f1-east-pass:visited': 'verified' });
    expect((await p.field()).towns.find((x) => x.id === MEDAI)).toMatchObject({ toldBy: getNpc('npc-tank-1')!.nameKo });
    expect(await p.go('travel', MEDAI)).toBe('ok');
    await p.pin();
    walk(12);
    expect((await p.dash()).character!.town.id).toBe(MEDAI);
    await taught(career.hunt.knowledge as Record<string, 'verified'>);
    // now it is the employer who knows the place
    expect((await p.field()).towns.find((x) => x.id === MEDAI)).not.toHaveProperty('toldBy');
  });
});

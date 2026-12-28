import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, FloorsResponse, HuntingAreaView, PartyResponse, QuestsResponse, RaidPathResponse, RaidResponse, ShopItemView } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battleParticipants, characterQuests, characters, raids, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { keepAppointments } from '../src/services/raid.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const MIN = 60_000;
let t = Date.parse('2026-12-01T00:03:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const POLICY = { potionAt: 60, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const open = (floor: number, on = true) => handle.db.update(worldFloors).set({ state: on ? 'open_unexplored' : 'locked' }).where(eq(worldFloors.floor, floor));

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = async (url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json();
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  /** what the server says to a request it refuses, or 'ok' */
  const says = async (url: string, payload: unknown = {}) => { const r = await post(url, payload); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const { id } = ((await get('/api/dashboard')) as DashboardResponse).character!;
  return {
    id, get, post, says,
    set: (v: Partial<typeof characters.$inferInsert>) => handle.db.update(characters).set(v).where(eq(characters.id, id)),
    travel: (floor: number) => says('/api/travel', { floor }),
    hunt: (areaId: string) => says('/api/activity/start', { type: 'hunting', areaId, policy: POLICY, acknowledgeRisk: true }),
    buy: (itemId: string) => says('/api/shop/buy', { itemId, quantity: 1 }),
    dash: async () => (await get('/api/dashboard')) as DashboardResponse,
    floor: async () => ((await get('/api/dashboard')) as DashboardResponse).character!.floor,
    floors: async () => (await get('/api/floors')) as FloorsResponse,
    areas: async () => ((await get('/api/hunting/areas')) as { areas: HuntingAreaView[] }).areas,
    shop: async () => (await get('/api/shop')) as { floor: number; items: ShopItemView[] },
    quests: async () => ((await get('/api/quests')) as QuestsResponse).quests,
    party: async () => (await get('/api/party')) as PartyResponse,
    raid: async () => (await get('/api/raid')) as RaidResponse,
    path: async () => (await get('/api/raid-path')) as RaidPathResponse,
  };
}

describe('each player chooses the floor they stand on (A43)', () => {
  it('only open floors can be reached, and a floor still shut is not described', async () => {
    const p = await player('gate1');
    expect(await p.floors()).toMatchObject({ here: 1, floors: [{ floor: 1, cleared: false, hasBoss: true, gearLevel: 5 }] });
    expect(await p.travel(2)).toBe('floor_locked');
    for (const floor of [0, 1.5, 101, '1']) expect(await p.says('/api/travel', { floor })).toBe('invalid_request');
    expect(await p.floor()).toBe(1);
    await open(2);
    const { floors } = await p.floors();
    expect(floors.map((f) => f.floor)).toEqual([2, 1]);
    // higher up one needs more: that is what the choice is about
    for (const k of ['levelCap', 'gearLevel'] as const) expect(floors[0]![k]!).toBeGreaterThan(floors[1]![k]!);
    expect(await p.travel(2)).toBe('ok');
    expect(await p.floors()).toMatchObject({ here: 2, floors: [{ floor: 2, players: 1 }, { floor: 1 }] });
    expect(await p.travel(3)).toBe('floor_locked');
    expect(await p.travel(1)).toBe('ok');
  });

  it('hunting grounds, shop and quests are those of the floor one stands on, and nobody else moves along', async () => {
    const p = await player('place1'), other = await player('place2');
    await p.set({ col: 9000 });
    const floorsOf = async () => new Set((await p.areas()).map((a) => a.floor));
    expect(await floorsOf()).toEqual(new Set([1]));
    expect(await p.hunt('f2-savanna')).toBe('other_floor');
    expect((await p.quests()).map((q) => q.id)).toEqual(['f1-strategy']);
    expect(await p.buy('steelSword')).toBe('not_for_sale');

    expect(await p.travel(2)).toBe('ok');
    expect([await p.floor(), await other.floor()]).toEqual([2, 1]);
    expect(await floorsOf()).toEqual(new Set([2]));
    expect(new Set((await other.areas()).map((a) => a.floor))).toEqual(new Set([1]));
    const shop = await p.shop();
    expect(shop.floor).toBe(2);
    expect(new Set(shop.items.flatMap((i) => i.gear?.floor ?? []))).toEqual(new Set([2]));
    // what keeps one alive is sold everywhere, last floor's gear is not
    expect([await p.buy('healingPotion'), await p.buy('steelSword'), await p.buy('ironSword')]).toEqual(['ok', 'ok', 'not_for_sale']);
    // the first floor's grounds and quest are the first floor's; a floor nobody has opened is not admitted to
    expect(await p.hunt('f1-west-field')).toBe('other_floor');
    expect(await p.hunt('f3-mist')).toBe('area_unknown');
    const here = await p.quests();
    expect(here.length).toBeGreaterThan(0);
    expect(here.every((q) => q.floor === 2)).toBe(true);
    expect(await p.says('/api/quests/f1-strategy/accept')).toBe('other_floor');
  });

  it('a quest under way on another floor stays in the log and goes on there', async () => {
    const p = await player('quest1');
    expect(await p.says('/api/quests/f1-strategy/accept')).toBe('ok');
    await p.travel(2);
    const log = await p.quests();
    expect(log.filter((q) => q.floor === 1)).toMatchObject([{ id: 'f1-strategy', floor: 1, status: 'active' }]);
    expect(log.filter((q) => q.floor !== 1).every((q) => q.floor === 2 && q.status === 'available')).toBe(true);
    expect(await p.says('/api/quests/f1-strategy/advance')).toBe('other_floor');
    await p.travel(1);
    expect(await p.says('/api/quests/f1-strategy/advance')).not.toBe('other_floor');
  });

  it('whoever is out hunting walks home before the gate takes them anywhere; training goes on', async () => {
    const p = await player('walk1');
    await p.set({ level: 12, hp: 5000, maxHp: 5000 });
    expect(await p.says('/api/activity/start', { type: 'training', skillId: 'oneHandedSword' })).toBe('ok');
    expect(await p.travel(2)).toBe('ok');
    expect((await p.dash()).character).toMatchObject({ floor: 2, activity: { type: 'training' } });
    expect(await p.hunt('f2-savanna')).toBe('ok');
    t += MIN;
    expect(await p.travel(1)).toBe('not_in_town');
    await p.post('/api/activity/stop');
    expect((await p.dash()).character!.activity!.phase).toBe('returning');
    expect(await p.travel(1)).toBe('not_in_town');
    // the walk is over: the request itself settles it
    t += (HUNTING_AREAS['f2-savanna']!.roads[0]!.bouts * BALANCE.hunting.boutSeconds * 1000) + 2 * MIN;
    expect(await p.travel(1)).toBe('ok');
    expect((await p.dash()).character).toMatchObject({ floor: 1, activity: null });
  });

  it('a party is where its leader stands, and says who stands elsewhere', async () => {
    const lead = await player('lead1'), mate = await player('mate1');
    await lead.post('/api/party', { name: '이동조', role: 'striker' });
    const listed = async (p: typeof mate) => (await p.party()).openParties.find((o) => o.name === '이동조');
    expect(await listed(mate)).toBeDefined();
    await lead.travel(2);
    expect(await listed(mate)).toBeUndefined();
    await mate.travel(2);
    const { id } = (await listed(mate))!;
    expect(await mate.says(`/api/party/${id}/join`, { role: 'tank' })).toBe('ok');
    await lead.says('/api/party/hire', { npcId: (await lead.party()).npcs[0]!.id });
    await mate.travel(1);
    expect(Object.fromEntries((await lead.party()).party!.members.map((m) => [m.kind === 'npc' ? 'npc' : m.name, m.floor]))).toEqual({ lead1: 2, mate1: 1, npc: null });
  });

  it('a raid is formed and joined on its floor, waited for on any, and fought where its boss is', async () => {
    const [lead, second, away] = await Promise.all(['raid1', 'raid2', 'raid3'].map(player)) as [Awaited<ReturnType<typeof player>>, Awaited<ReturnType<typeof player>>, Awaited<ReturnType<typeof player>>];
    for (const p of [lead, second, away]) {
      await p.set({ level: 6 });
      await p.post('/api/party', { name: `${p.id.slice(0, 4)}조`, role: 'striker' });
      await handle.db.insert(characterQuests).values({ characterId: p.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    }
    expect(await lead.says('/api/raid', { name: '모이는 공략대' })).toBe('ok');
    const { id } = (await lead.raid()).raid!;

    // the second floor has no boss raid yet, and does not show the first floor's
    await away.travel(2);
    expect(await away.raid()).toMatchObject({ floor: 2, hasBoss: false, raid: null, openRaids: [], floorCleared: false, timetable: null });
    expect((await away.raid()).createBlockedKo).toContain('준비 중');
    expect(await away.says('/api/raid', { name: '이른 공략대' })).toBe('no_boss_yet');
    expect(await away.says(`/api/raid/${id}/join`)).toBe('other_floor');
    expect(await away.path()).toEqual({ floor: 2, openFloor: 2, cleared: false, next: null, steps: [] });

    // once in, one may go where one likes: the raid and its timetable stay at hand
    expect(await second.says(`/api/raid/${id}/join`)).toBe('ok');
    await second.travel(2);
    const hour = Math.ceil((t + 10 * MIN) / (30 * MIN)) * 30 * MIN;
    expect(await lead.says('/api/raid/book', { startsAt: new Date(hour).toISOString(), acknowledgeRisk: true })).toBe('ok');
    const seen = await second.raid();
    expect(seen).toMatchObject({ floor: 1, hasBoss: true, raid: { id, floor: 1, startsAt: new Date(hour).toISOString() } });
    expect(seen.timetable!.booked).toHaveLength(1);
    // even the raid leader can be elsewhere until the hour comes
    await lead.travel(2);
    t = hour;
    await keepAppointments(handle.db, new Date(t));
    expect((await handle.db.select().from(raids).where(eq(raids.id, id)))[0]!.status).toBe('in_battle');
    const fighters = (await handle.db.select({ id: battleParticipants.characterId }).from(battleParticipants)).map((x) => x.id);
    expect(fighters.sort()).toEqual([lead.id, second.id].sort());
    expect([await lead.floor(), await second.floor(), await away.floor()]).toEqual([1, 1, 2]);
    // nobody leaves a fight through a gate
    expect(await lead.travel(2)).toBe('in_battle');
  });
});

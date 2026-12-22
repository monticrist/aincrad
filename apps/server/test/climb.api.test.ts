import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { BattleView, ClimbResponse, DashboardResponse, RaidResponse } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battles, characters, climbMerits, firstDiscoveries, floorClears, inventoryItems } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { recordDiscoveries } from '../src/services/climb.ts';
import { grantItem } from '../src/services/inventory.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const P = BALANCE.climb.points;
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, level = 6) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const { id } = ((await get('/api/dashboard')).json() as DashboardResponse).character!;
  await handle.db.update(characters).set({ level }).where(eq(characters.id, id));
  const climb = async (floor?: number) => (await get(`/api/climb${floor ? `?floor=${floor}` : ''}`)).json() as ClimbResponse;
  return { get, post, id, name, climb };
}
const find = (p: Awaited<ReturnType<typeof player>>, ids: string[]) =>
  handle.db.transaction((tx) => recordDiscoveries(tx, p.id, 1, ids, new Date(t)));

describe('one floor is one race (A39)', () => {
  it('a new character sees the limits of this floor and the next, and an empty race', async () => {
    const p = await player('limits', 1);
    const c = await p.climb();
    expect(c.frontier).toMatchObject({ floor: 1, cleared: false, hasBoss: true });
    expect(c.growth.here.levelCap).toBeLessThan(c.growth.next!.levelCap);
    expect(c.growth.xpRate).toBe(100);
    await handle.db.update(characters).set({ level: c.growth.here.levelCap }).where(eq(characters.id, p.id));
    expect((await p.climb()).growth.xpRate).toBeLessThan(100);
    expect(c).toMatchObject({ standings: [], me: null, racers: 0, attempts: [], monument: [] });
  });

  it('only the first to record a fact on the server is counted, and nobody is told which fact it was', async () => {
    const a = await player('scoutA'), b = await player('scoutB');
    expect(await find(a, ['map:f1-test:0.0', 'map:f1-test:1.0', 'map:f1-test:1.0', 'monster:koboldLord:sighted'])).toBe(3);
    expect(await find(b, ['map:f1-test:0.0', 'map:f1-test:2.0'])).toBe(1);
    expect(await find(a, ['map:f1-test:0.0'])).toBe(0);
    const c = await b.climb();
    expect(c.standings.filter((s) => s.name.startsWith('scout')).map((s) => [s.name, s.discoveries])).toEqual([['scoutA', 3], ['scoutB', 1]]);
    expect(c.me).toMatchObject({ name: 'scoutB', points: P.discovery, isMe: true });
    expect(JSON.stringify(c)).not.toMatch(/map:|monster:|koboldLord|일루팡/);
  });

  it('a real hunt counts what it was first to find', async () => {
    const p = await player('hunter', 8);
    await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 30));
    const policy = { potionAt: 60, disengageAt: 50, retreatAt: 0, crystalAt: null, swordSkills: 'balanced', engage: 'scout', scoutFocus: 'area' };
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy, acknowledgeRisk: true })).statusCode).toBe(200);
    for (let i = 0; i < 4; i++) { t += 60_000; await p.get('/api/dashboard'); }
    const [m] = await handle.db.select().from(climbMerits).where(eq(climbMerits.characterId, p.id));
    expect(m!.discoveries).toBeGreaterThan(0);
    expect(await handle.db.$count(firstDiscoveries, eq(firstDiscoveries.characterId, p.id))).toBe(m!.discoveries);
  });

  it('a raid that brings the boss down: contribution, the Last Attack bonus, the monument and the closed race', async () => {
    const lead = await player('lead'), other = await player('other');
    expect((await lead.post('/api/raid/last-attack', { seek: true })).json().error).toBe('not_in_raid');
    for (const [p, npc, party] of [[lead, 'npc-tank-1', '첫째'], [other, 'npc-support-1', '둘째']] as const) {
      await p.post('/api/party', { name: party, role: 'striker' });
      await p.post('/api/party/hire', { npcId: npc });
    }
    await lead.post('/api/quests/f1-strategy/accept');
    await lead.post('/api/quests/f1-strategy/advance');
    await handle.db.transaction((tx) => grantItem(tx, lead.id, 'healingPotion', 5));
    await lead.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
    await lead.post('/api/quests/f1-strategy/advance');
    const raid = ((await lead.post('/api/raid', { name: '공략대' })).json() as RaidResponse).raid!;
    expect((await other.post(`/api/raid/${raid.id}/join`)).statusCode).toBe(200);
    // each player's own choice: nobody else's view or character changes
    expect(raid.seeksLast).toBe(false);
    expect(((await lead.post('/api/raid/last-attack', { seek: true })).json() as RaidResponse).raid!.seeksLast).toBe(true);
    expect(((await other.get('/api/raid')).json() as RaidResponse).raid!.seeksLast).toBe(false);

    const { battleId } = (await lead.post('/api/raid/start', { acknowledgeRisk: true })).json() as { battleId: string };
    expect((await lead.post('/api/raid/last-attack', { seek: false })).json().error).toBe('battle_running');
    const [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    const init = row!.init;
    expect(init.combatants.filter((c) => c.seeksLast).map((c) => c.characterId)).toEqual([lead.id]);
    expect(init.combatants.filter((c) => c.kind === 'npc').every((c) => !c.seeksLast)).toBe(true);
    // the ending is the subject: a boss almost beaten, which only the leader has a technique to finish
    for (const c of init.combatants) {
      if (c.kind === 'monster') Object.assign(c, { atk: 1, hp: c.monsterId === 'koboldLord' ? 40 : 1 });
      else if (c.characterId !== lead.id) Object.assign(c, { atk: 0, skills: [] });
    }
    for (const c of Object.values(init.summons)) Object.assign(c, { atk: 1, hp: 1 });
    // (another seed: the server already holds the first ticks of the battle as it was)
    init.seed += 1;
    await handle.db.update(battles).set({ init }).where(eq(battles.id, battleId));
    const colBefore = ((await other.get('/api/dashboard')).json() as DashboardResponse).character!.col;
    t += 1_300_000;
    const view = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(view.status).toBe('won');
    expect(view.report!.lastAttack).toEqual({ nameKo: 'lead', kind: 'player', mine: true });
    const parts = view.report!.units.map((u) => u.contribution!);
    expect(parts.map((x) => x.rank).sort()).toEqual([1, 2, 3, 4]);
    expect(((await other.get(`/api/battles/${battleId}`)).json() as BattleView).report!.lastAttack!.mine).toBe(false);

    // one bonus, to the one who landed it
    const coats = await handle.db.select().from(inventoryItems).where(eq(inventoryItems.itemId, 'coatOfMidnight'));
    expect(coats.map((x) => x.characterId)).toEqual([lead.id]);
    // everyone is paid; the boss's own Col follows the part played
    const paid = (await handle.db.select({ r: battles.result }).from(battles).where(eq(battles.id, battleId)))[0]!.r!.rewards;
    expect(paid[lead.id]!.col).toBeGreaterThan(paid[other.id]!.col);
    expect(((await other.get('/api/dashboard')).json() as DashboardResponse).character!.col).toBe(colBefore + paid[other.id]!.col);

    // the next floor is a new race; the finished one can still be looked at
    const now = await other.climb();
    expect(now.frontier).toMatchObject({ floor: 2, cleared: false, hasBoss: false });
    expect(now.standings).toEqual([]);
    const past = await other.climb(1);
    expect(past.frontier.cleared).toBe(true);
    expect(past.floors).toEqual([{ floor: 2, cleared: false }, { floor: 1, cleared: true }]);
    expect(past.standings[0]).toMatchObject({ name: 'lead', lastAttack: true, raids: 1 });
    expect(past.standings.find((s) => s.isMe)!.points).toBeGreaterThanOrEqual(P.clear);
    expect(past.attempts).toHaveLength(1);
    expect(past.attempts[0]).toMatchObject({ raidName: '공략대', leaderName: 'lead', status: 'won', bossHpLeft: 0 });
    // a floor nobody has opened is not there to be looked at
    expect((await other.climb(3)).frontier.floor).toBe(2);

    const stone = past.monument[0]!;
    expect(stone).toMatchObject({ floor: 1, record: { raidName: '공략대', attempts: 1, lastAttack: { name: 'lead', kind: 'player' } } });
    expect(stone.record!.names.map((n) => n.name)).toEqual(['lead', 'other']);
    expect(JSON.stringify(past)).not.toMatch(/koboldLord|일루팡|characterId/);

    // nothing more to win here: finds on a cleared floor are not counted, and the names stay for good, struck through
    expect(await find(other, ['map:f1-test:9.9'])).toBe(0);
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.id, lead.id));
    const later = await other.climb(1);
    expect(later.monument[0]!.record!.names.map((n) => n.fallen)).toEqual([true, false]);
    expect(later.standings[0]).toMatchObject({ name: 'lead', fallen: true });
    expect(await handle.db.$count(floorClears, and(eq(floorClears.floor, 1)))).toBe(1);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { BattleView, ClimbResponse, DashboardResponse, PartyResponse, RaidResponse } from '@aincrad/shared';
import { getMonster } from '@aincrad/game-data';
import { runCombat } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battles, characterQuests, characters, floorClears, inventoryItems, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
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
type Player = Awaited<ReturnType<typeof player>>;

/** Books the next free hour, waits for it, and returns the battle the raid set out into (A41). */
async function setOut(lead: Player) {
  const { timetable } = (await lead.get('/api/raid')).json() as RaidResponse;
  expect((await lead.post('/api/raid/book', { startsAt: timetable!.from, acknowledgeRisk: true })).statusCode).toBe(200);
  t = Date.parse(timetable!.from);
  return ((await lead.get('/api/raid')).json() as RaidResponse).raid!.battleId!;
}
/** The ending is the subject: a boss almost beaten, which only one character has a technique to finish, and nobody has to leave. */
async function stageWin(battleId: string, finisher: string) {
  const [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
  const init = row!.init;
  for (const c of init.combatants) {
    if (c.side === 'ally') Object.assign(c, { hp: 5000, maxHp: 5000 });
    if (c.kind === 'monster') Object.assign(c, { atk: 1, hp: c.monsterId === 'koboldLord' ? 40 : 1 });
    else if (c.characterId !== finisher) Object.assign(c, { atk: 0, skills: [] });
  }
  for (const c of Object.values(init.summons)) Object.assign(c, { atk: 1, hp: 1 });
  // (another seed: the server already holds the first ticks of the battle as it was; and one with which the finisher gets
  // the technique in before time is up, as in four battles of five: eight lost in a row mean that something is wrong)
  let tries = 0;
  do init.seed += 1; while (runCombat(init, [], init.maxTicks).state.outcome !== 'won' && ++tries < 8);
  expect(tries).toBeLessThan(8);
  await handle.db.update(battles).set({ init }).where(eq(battles.id, battleId));
  return init;
}

describe('the climb: who broke through (A39, A40)', () => {
  it('a new character sees the limits of this floor and the next, and nobody through yet', async () => {
    const p = await player('limits', 1);
    const c = await p.climb();
    expect(c.frontier).toMatchObject({ floor: 1, cleared: false, hasBoss: true });
    expect(c.growth.here.levelCap).toBeLessThan(c.growth.next!.levelCap);
    expect(c.growth.xpRate).toBe(100);
    await handle.db.update(characters).set({ level: c.growth.here.levelCap }).where(eq(characters.id, p.id));
    expect((await p.climb()).growth.xpRate).toBeLessThan(100);
    expect(c).toMatchObject({ attempts: [], booked: [], monument: [] });
    // climbing is not a contest between characters: nobody is ranked
    expect(Object.keys(c).sort()).toEqual(['attempts', 'booked', 'floors', 'frontier', 'growth', 'monument']);
  });

  it('a raid that brings the boss down: the Last Attack bonus, equal pay, and a stone that names its leaders', async () => {
    const lead = await player('lead'), other = await player('other'), member = await player('member');
    expect((await lead.post('/api/raid/last-attack', { seek: true })).json().error).toBe('not_in_raid');
    for (const [p, npc, party] of [[lead, 'npc-tank-1', '첫째'], [other, 'npc-support-1', '둘째']] as const) {
      await p.post('/api/party', { name: party, role: 'striker' });
      await p.post('/api/party/hire', { npcId: npc });
    }
    const otherParty = ((await other.get('/api/party')).json() as PartyResponse).party!.id;
    expect((await member.post(`/api/party/${otherParty}/join`, { role: 'striker' })).statusCode).toBe(200);
    await handle.db.insert(characterQuests).values({ characterId: lead.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    const raid = ((await lead.post('/api/raid', { name: '공략대' })).json() as RaidResponse).raid!;
    expect((await other.post(`/api/raid/${raid.id}/join`)).statusCode).toBe(200);
    // each player's own choice: nobody else's view or character changes
    expect(raid.seeksLast).toBe(false);
    expect(((await member.post('/api/raid/last-attack', { seek: true })).json() as RaidResponse).raid!.seeksLast).toBe(true);
    expect(((await other.get('/api/raid')).json() as RaidResponse).raid!.seeksLast).toBe(false);

    // a first try that comes to nothing: the raid must book the room again
    const lost = await setOut(lead);
    expect((await member.post('/api/raid/last-attack', { seek: false })).json().error).toBe('battle_running');
    const [row] = await handle.db.select().from(battles).where(eq(battles.id, lost));
    expect(row!.init.combatants.filter((c) => c.seeksLast).map((c) => c.characterId)).toEqual([member.id]);
    expect(row!.init.combatants.filter((c) => c.kind === 'npc').every((c) => !c.seeksLast)).toBe(true);
    await handle.db.update(battles).set({ init: { ...row!.init, seed: row!.init.seed + 1, maxTicks: 50 } }).where(eq(battles.id, lost));
    t += 60_000;
    expect(((await lead.get('/api/raid')).json() as RaidResponse).raid).toMatchObject({ status: 'forming', startsAt: null, battleId: null });

    const battleId = await setOut(lead);
    const init = await stageWin(battleId, member.id);
    expect(init.combatants.filter((c) => c.partyId)).toHaveLength(5);
    t += 1_300_000;
    const view = (await member.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(view.status).toBe('won');
    expect(view.report!.lastAttack).toEqual({ nameKo: 'member', kind: 'player', mine: true });
    // the part each one played is a share, not a place
    const parts = view.report!.units.map((u) => u.contribution!);
    expect(parts).toHaveLength(5);
    expect(parts.every((x) => typeof x === 'number')).toBe(true);
    expect(((await other.get(`/api/battles/${battleId}`)).json() as BattleView).report!.lastAttack!.mine).toBe(false);

    // one bonus, to the one who landed it; the boss's own Col is the same for everyone
    const coats = await handle.db.select().from(inventoryItems).where(eq(inventoryItems.itemId, 'coatOfMidnight'));
    expect(coats.map((x) => x.characterId)).toEqual([member.id]);
    const paid = (await handle.db.select({ r: battles.result }).from(battles).where(eq(battles.id, battleId)))[0]!.r!.rewards;
    expect(new Set([lead, other, member].map((p) => paid[p.id]!.col)).size).toBe(1);

    // the next floor stands open; the finished one can still be looked at
    const now = await other.climb();
    expect(now.frontier).toMatchObject({ floor: 2, cleared: false, hasBoss: false });
    const past = await other.climb(1);
    expect(past.frontier.cleared).toBe(true);
    expect(past.floors).toEqual([{ floor: 2, cleared: false }, { floor: 1, cleared: true }]);
    expect(past.growth.here).toMatchObject({ floor: 1 });
    expect(past.attempts.map((x) => x.status)).toEqual(['won', 'timeout']);
    expect(past.attempts[0]).toMatchObject({ raidName: '공략대', leaderName: 'lead', bossHpLeft: 0 });
    expect(past.booked).toEqual([]);
    // a floor nobody has opened is not there to be looked at
    expect((await other.climb(3)).frontier.floor).toBe(2);

    // two parties: their leaders are named, and the Last Attack beside them; the rest of the raid is not
    const stone = past.monument[0]!;
    expect(stone).toMatchObject({ floor: 1, record: { raidName: '공략대', attempts: 2, parties: 2, lastAttack: { name: 'member', kind: 'player', isMe: false } } });
    expect(stone.record!.names).toEqual([
      { name: 'lead', party: '첫째', raidLeader: true, npc: false, fallen: false, isMe: false },
      { name: 'other', party: '둘째', raidLeader: false, npc: false, fallen: false, isMe: true },
    ]);
    expect(JSON.stringify(past)).not.toMatch(/koboldLord|일루팡|characterId/);

    // whoever was not there may look back at the fight that opened the floor, and at no other (A65)
    const stranger = await player('stranger');
    expect(stone.record!.battleId).toBe(battleId);
    expect((await stranger.get(`/api/battles/${lost}`)).statusCode).toBe(404);
    const seen = (await stranger.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(seen).toMatchObject({ onlooker: true, status: 'won', isLeader: false, partyId: null, directives: [], report: { mine: null, lastAttack: { nameKo: 'member', mine: false } } });
    expect(seen.operation ?? null).toBeNull();
    expect(seen.frames.length).toBeGreaterThan(10);
    expect(seen.units.every((u) => !u.isMe)).toBe(true);
    // the boss is a thing of the past; what stood beside it still lives elsewhere, and is named to those who have met it
    expect(seen.units.find((u) => u.boss)!.nameKo).toBe('일루팡 더 코볼트 로드');
    expect(seen.units.filter((u) => u.side === 'enemy' && !u.boss).every((u) => u.nameKo === '미확인 적')).toBe(true);
    const sentinel = getMonster('ruinKoboldSentinel')!;
    expect(JSON.stringify(seen)).not.toContain(sentinel.nameKo);
    expect(seen.events.some((e) => e.discovery)).toBe(false);
    expect((await stranger.post(`/api/battles/${battleId}/command`, { category: 'defense', directiveId: 'guard' })).statusCode).toBeGreaterThanOrEqual(400);
    // whoever was there sees it as before
    expect(((await other.get(`/api/battles/${battleId}`)).json() as BattleView).onlooker).toBeUndefined();

    // the names stay for good, struck through once their bearer dies
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.id, member.id));
    const later = (await other.climb(1)).monument[0]!.record!;
    expect(later.names.map((n) => n.fallen)).toEqual([false, false]);
    expect(later.lastAttack).toMatchObject({ name: 'member', fallen: true });
    expect(await handle.db.$count(floorClears, eq(floorClears.floor, 1))).toBe(1);
  });

  it('one party that does it alone is named to the last member, hired adventurers too', async () => {
    const solo = await player('solo');
    await solo.post('/api/party', { name: '단독', role: 'striker' });
    await solo.post('/api/party/hire', { npcId: 'npc-striker-1' });
    // the floor stands again for this case only
    await handle.db.delete(floorClears);
    await handle.db.update(worldFloors).set({ state: 'open_unexplored', bossDefeatedAt: null }).where(eq(worldFloors.floor, 1));
    await handle.db.insert(characterQuests).values({ characterId: solo.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    await solo.post('/api/raid', { name: '한 파티' });
    const battleId = await setOut(solo);
    await stageWin(battleId, solo.id);
    t += 1_300_000;
    expect(((await solo.get(`/api/battles/${battleId}`)).json() as BattleView).status).toBe('won');
    const { record } = (await solo.climb(1)).monument[0]!;
    expect(record!.parties).toBe(1);
    expect(record!.names.map((n) => [n.name, n.npc, n.raidLeader])).toEqual([['solo', false, true], ['리안', true, false]]);
  });
});

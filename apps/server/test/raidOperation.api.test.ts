import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { BattleView, DashboardResponse, PartyResponse, QuestAdvanceResult, RaidResponse } from '@aincrad/shared';
import { OPERATION_RULES_VERSION, isOrder, runCombat } from '@aincrad/game-engine';
import { BALANCE } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { battles, characters } from '../src/db/schema.ts';
import { grantItem } from '../src/services/inventory.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

let t = new Date('2026-12-01T00:00:00Z').getTime();
const advanceSec = (s: number) => { t += s * 1000; };
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, level = 6, on = () => app) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => on().inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => on().inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16), startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const d = (await get('/api/dashboard')).json() as DashboardResponse;
  const id = d.character!.id;
  await handle.db.update(characters).set({ level }).where(eq(characters.id, id));
  return { get, post, id };
}

async function finishQuest(p: Awaited<ReturnType<typeof player>>) {
  await p.post('/api/quests/f1-strategy/accept');
  await p.post('/api/quests/f1-strategy/advance');
  await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 5));
  await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
  const r = (await p.post('/api/quests/f1-strategy/advance')).json() as QuestAdvanceResult;
  expect(r.completed).toBe(true);
}

const rid = (n: number) => `req-${n}-abcdefgh`;

describe('raid operation (R1): party missions and positioning orders', () => {
  it('leaders plan missions within their authority; the plan is frozen into a combat-0.9 battle; orders are authorized, validated, idempotent and replayable', async () => {
    let currentApp = app;
    const on = () => currentApp;
    const lead = await player('op1', 6, on);
    const other = await player('op2', 6, on);
    const member = await player('op3', 6, on);
    const third = await player('op4', 6, on);
    await lead.post('/api/party', { name: '선봉', role: 'striker' });
    await lead.post('/api/party/hire', { npcId: 'npc-tank-1' });
    await other.post('/api/party', { name: '유격', role: 'striker' });
    await other.post('/api/party/hire', { npcId: 'npc-support-1' });
    const otherParty = ((await other.get('/api/party')).json() as PartyResponse).party!.id;
    await member.post(`/api/party/${otherParty}/join`, { role: 'tank' });
    await third.post('/api/party', { name: '예비', role: 'striker' });
    await third.post('/api/party/hire', { npcId: 'npc-tank-1' });
    const thirdParty = ((await third.get('/api/party')).json() as PartyResponse).party!.id;
    await finishQuest(lead);
    const created = (await lead.post('/api/raid', { name: '작전대' })).json() as RaidResponse;
    expect((await other.post(`/api/raid/${created.raid!.id}/join`)).statusCode).toBe(200);
    expect((await third.post(`/api/raid/${created.raid!.id}/join`)).statusCode).toBe(200);

    // the authored template applies until someone edits it: first party on the boss, second on the guards, third in reserve
    const rr = await lead.get('/api/raid');
    let raid = (rr.json() as RaidResponse).raid!;
    const leadParty = raid.parties.find((p) => p.isMine)!.id;
    expect(raid.operation!.isDefault).toBe(true);
    expect(raid.operation!.issues).toEqual([]);
    expect(raid.operation!.plan.parties[leadParty]!.map((s) => s.kind)).toEqual(['engageBoss']);
    const second = Object.keys(raid.operation!.plan.parties).find((id) => raid.operation!.plan.parties[id]![0]!.kind === 'clearAdds')!;
    const reserve = Object.keys(raid.operation!.plan.parties).find((id) => raid.operation!.plan.parties[id]![0]!.kind === 'hold')!;
    expect(new Set([second, reserve])).toEqual(new Set([otherParty, thirdParty]));
    expect(Object.values(raid.operation!.editLockKo).every((x) => x === null)).toBe(true);
    const ov = ((await other.get('/api/raid')).json() as RaidResponse).raid!;
    expect(ov.operation!.editLockKo[otherParty]).toBeNull();
    expect(ov.operation!.editLockKo[leadParty]).toBe('레이드 리더나 그 파티의 파티장만 바꿀 수 있습니다');
    const mv = ((await member.get('/api/raid')).json() as RaidResponse).raid!;
    expect(Object.values(mv.operation!.editLockKo).every((x) => x !== null)).toBe(true);

    // authority over the plan
    const hold = [{ id: 'o-hold', kind: 'hold', destination: { kind: 'zone', zoneId: 'rally' } }];
    expect((await other.post('/api/raid/plan', { partyId: leadParty, steps: hold })).json().error).toBe('not_raid_leader');
    expect((await member.post('/api/raid/plan', { partyId: otherParty, steps: hold })).json().error).toBe('not_raid_leader');
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: null })).json().error).toBe('not_raid_leader');
    // invalid plans are refused whole
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: [{ id: 'x', kind: 'hold' }] })).json().error).toBe('plan_invalid');
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: [{ id: 'x', kind: 'move', destination: { kind: 'zone', zoneId: 'vault' } }] })).json().error).toBe('plan_invalid');
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: [{ id: 'x', kind: 'reinforce', reinforce: otherParty }] })).json().error).toBe('plan_invalid');
    expect((await lead.post('/api/raid/plan', { partyId: leadParty, steps: [{ id: 'x', kind: 'eval("1")' }] })).statusCode).toBe(400);
    // a party leader edits their own party: clear the guards, then join the boss's south flank, then fight the boss
    const mine = [
      { id: 'g-adds', kind: 'clearAdds' },
      { id: 'g-flank', kind: 'move', destination: { kind: 'relative', ref: 'boss', sector: 'flankS', distance: 3 }, arrival: { quorum: 'all' } },
      { id: 'g-boss', kind: 'engageBoss' },
    ];
    raid = ((await other.post('/api/raid/plan', { partyId: otherParty, steps: mine })).json() as RaidResponse).raid!;
    expect(raid.operation!.isDefault).toBe(false);
    expect(raid.operation!.plan.parties[otherParty]!.map((s) => s.id)).toEqual(['g-adds', 'g-flank', 'g-boss']);
    // the raid leader assigns the reserve: hold the rally point, reinforce the first party once the guards are down
    const reserveSteps = [
      { id: 'r-hold', kind: 'hold', destination: { kind: 'zone', zoneId: 'rally' }, arrival: { quorum: 'majority' } },
      { id: 'r-join', kind: 'reinforce', reinforce: leadParty, start: [{ kind: 'missionComplete', missionId: 'g-adds' }] },
    ];
    raid = ((await lead.post('/api/raid/plan', { partyId: thirdParty, steps: reserveSteps })).json() as RaidResponse).raid!;
    expect(raid.operation!.issues).toEqual([]);

    // start: the plan is frozen into the battle under the operation rules
    const started = await lead.post('/api/raid/start', { acknowledgeRisk: true });
    expect(started.statusCode).toBe(200);
    const battleId = started.json().battleId as string;
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: mine })).json().error).toBe('battle_running');
    let [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    expect(row!.rulesVersion).toBe(OPERATION_RULES_VERSION);
    expect(row!.init.rulesVersion).toBe(OPERATION_RULES_VERSION);
    expect(row!.init.operation!.plan.parties[otherParty]!.map((s) => s.id)).toEqual(['g-adds', 'g-flank', 'g-boss']);
    expect(row!.init.operation!.plan.parties[thirdParty]!.map((s) => s.id)).toEqual(['r-hold', 'r-join']);
    expect(row!.init.operation!.enemyClass).toEqual({ koboldLord: 'boss', ruinKoboldSentinel: 'add' });

    advanceSec(5);
    // the battle view carries every party's mission, destination and progress
    let lv = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(lv.operation!.parties).toHaveLength(3);
    const og = lv.operation!.parties.find((p) => p.partyId === otherParty)!;
    expect(og.current!.kind).toBe('clearAdds');
    expect(['mobilizing', 'executing']).toContain(og.current!.state);
    expect(og.current!.remaining).toBeGreaterThan(0);
    expect(og.missions.map((m) => m.state)).toEqual([og.current!.state, 'pending', 'pending']);
    expect(og.missions[1]!.waitingKo).toContain('앞 임무 완료');
    const rv = lv.operation!.parties.find((p) => p.partyId === thirdParty)!;
    expect(rv.missions[1]!.waitingKo).toContain('「잡몹 정리」 완료');
    expect(lv.operation!.parties.every((p) => p.orderLockKo === null)).toBe(true);
    // a viewer who has not sighted the boss learns nothing new from the operation view
    const memberView = (await member.get(`/api/battles/${battleId}`)).json() as BattleView;
    const opJson = JSON.stringify(memberView.operation);
    for (const secret of ['koboldLord', 'ruinKoboldSentinel', 'enemyClass', '일루팡', 'lordSweep', 'lordLeap']) expect(opJson).not.toContain(secret);
    expect(memberView.operation!.parties.every((p) => p.orderLockKo !== null)).toBe(true);
    const otherView = (await other.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(otherView.operation!.parties.find((p) => p.partyId === otherParty)!.orderLockKo).toBeNull();
    expect(otherView.operation!.parties.find((p) => p.partyId === leadParty)!.orderLockKo).toBe('다른 파티에는 레이드 리더만 명령할 수 있습니다');

    // orders: authority
    const toRally = { kind: 'move', destination: { kind: 'zone', zoneId: 'rally' } };
    expect((await member.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: toRally, requestId: rid(1) })).json().error).toBe('not_leader');
    expect((await other.post(`/api/battles/${battleId}/order`, { partyId: leadParty, order: toRally, requestId: rid(2) })).json().error).toBe('not_raid_leader');
    // orders: validation (no teleport-by-coordinates outside the room, no unknown zones, no self-reinforcement)
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: { kind: 'move', destination: { kind: 'point', x: 99, y: 5 } }, requestId: rid(3) })).json().error).toBe('order_invalid');
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: { kind: 'move', destination: { kind: 'zone', zoneId: 'vault' } }, requestId: rid(4) })).json().error).toBe('order_invalid');
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: { kind: 'reinforce', reinforce: otherParty }, requestId: rid(5) })).json().error).toBe('order_invalid');
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: 'not-a-party', order: toRally, requestId: rid(6) })).json().error).toBe('order_invalid');
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: { kind: 'hold' }, requestId: rid(7) })).json().error).toBe('order_invalid');
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: toRally, requestId: 'x' })).statusCode).toBe(400);

    // a party leader orders their own party (short relay), the raid leader orders another (longer relay)
    const tick0 = lv.currentTick;
    const own = (await other.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: toRally, requestId: rid(10) })).json();
    expect(own.atTick).toBe(tick0 + 1 + BALANCE.raid.operation.orderTicks.party - 1);
    // idempotent retry: accepted once
    const again = (await other.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: toRally, requestId: rid(10) })).json();
    expect(again).toEqual({ ...own, duplicate: true });
    const reinforce = (await lead.post(`/api/battles/${battleId}/order`, { partyId: thirdParty, order: { kind: 'reinforce', reinforce: otherParty }, requestId: rid(11) })).json();
    expect(reinforce.atTick).toBe(tick0 + BALANCE.raid.operation.orderTicks.raid);
    // two parties may not be sent to chase each other
    expect((await other.post(`/api/battles/${battleId}/order`, { partyId: otherParty, order: { kind: 'reinforce', reinforce: thirdParty }, requestId: rid(12) })).json().error).toBe('order_conflict');
    [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    expect(row!.commands.filter(isOrder)).toHaveLength(2);

    lv = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(lv.operation!.orders.map((o) => [o.partyId, o.status, o.issuerRole])).toEqual([[otherParty, 'pending', 'party'], [thirdParty, 'pending', 'raid']]);
    advanceSec(3);
    lv = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(lv.operation!.orders.every((o) => o.status === 'applied')).toBe(true);
    const g = lv.operation!.parties.find((p) => p.partyId === otherParty)!;
    // the old mission and its queue were aborted; the order is the party's mission now and it is walking there
    expect(g.missions.find((m) => m.id === 'g-adds')!.state).toBe('aborted');
    expect(g.missions.find((m) => m.id === 'g-adds')!.reason).toBe('superseded');
    const ordered = g.missions.find((m) => m.source === 'order')!;
    expect(ordered.kind).toBe('move');
    expect(ordered.destinationKo).toBe('집결지');
    // it either is still walking or has really arrived (then the party stands there)
    expect(ordered.state === 'mobilizing' || (ordered.state === 'completed' && ordered.arrivedAt !== null)).toBe(true);
    expect(ordered.activatedAt).toBe(own.atTick);
    expect(lv.events.some((e) => e.k === 'order' && e.party === otherParty)).toBe(true);
    expect(lv.events.some((e) => e.k === 'mission' && e.missionState === 'aborted' && e.reason === 'superseded')).toBe(true);
    const reserveNow = lv.operation!.parties.find((p) => p.partyId === thirdParty)!;
    expect(reserveNow.current!.kind).toBe('reinforce');
    expect(reserveNow.current!.destinationKo).toBe('유격 곁');

    // restart: a fresh server process (new caches) on the same database serves the same battle, tick for tick
    const before = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    currentApp = await buildApp({ db: handle.db, config, now: () => new Date(t) });
    const after = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(after.currentTick).toBe(before.currentTick);
    expect(after.events).toEqual(before.events);
    expect(after.frames).toEqual(before.frames);
    expect(after.operation).toEqual(before.operation);
    // and the stored snapshot + seed + accepted commands alone reproduce it
    [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    const replay = runCombat(row!.init, row!.commands, after.currentTick);
    const served = new Map(after.operation!.parties.flatMap((p) => p.missions.map((m) => [m.id, m.state] as const)));
    expect(new Map(replay.state.op!.missions.map((m) => [m.id, m.state] as const))).toEqual(served);

    // the fight settles in one transaction as before
    advanceSec(400);
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');
    expect(end.report).not.toBeNull();
    expect(end.operation!.parties.every((p) => p.orderLockKo === '전투가 끝나 명령할 수 없습니다')).toBe(true);
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: leadParty, order: toRally, requestId: rid(20) })).json().error).toBe('battle_over');
    await currentApp.close();
    currentApp = app;

    // a battle without a plan takes no orders (old battles keep their behaviour)
    await handle.db.update(battles).set({ status: 'running', init: { ...row!.init, operation: undefined, rulesVersion: 'combat-0.8' } }).where(eq(battles.id, battleId));
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: leadParty, order: toRally, requestId: rid(21) })).json().error).toBe('no_operation');
    const legacy = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(legacy.operation).toBeNull();
  });
});

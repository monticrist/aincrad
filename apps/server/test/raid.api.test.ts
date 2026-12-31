import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, like } from 'drizzle-orm';
import type { BattleView, DashboardResponse, PartyResponse, PresetApplyResult, PresetsResponse, QuestAdvanceResult, QuestsResponse, RaidResponse } from '@aincrad/shared';
import { CALIBRATION_RULES_VERSION, isOrder, runCombat } from '@aincrad/game-engine';
import { BALANCE, BOSS_PATTERNS } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { accountKnowledge, battleReplays, battles, characterEvents, characters, parties, partyMembers, worldFloors } from '../src/db/schema.ts';
import { grantItem } from '../src/services/inventory.ts';
import { clearFloor, keepReplays } from '../src/services/battle.ts';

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

async function player(name: string, level = 1) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16), startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const d = (await get('/api/dashboard')).json() as DashboardResponse;
  const id = d.character!.id;
  if (level > 1) await handle.db.update(characters).set({ level }).where(eq(characters.id, id));
  return { get, post, id, cookie };
}

/** Walks the floor-1 quest to the end through the supply branch. */
async function finishQuest(p: Pick<Awaited<ReturnType<typeof player>>, 'post' | 'id'>) {
  await p.post('/api/quests/f1-strategy/accept');
  await p.post('/api/quests/f1-strategy/advance');
  await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 5));
  await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
  const r = (await p.post('/api/quests/f1-strategy/advance')).json() as QuestAdvanceResult;
  expect(r.completed).toBe(true);
}

/** Books the next free hour, waits for it, and returns the battle the raid set out into (A41). */
async function setOut(lead: Pick<Awaited<ReturnType<typeof player>>, 'get' | 'post'>) {
  const { timetable } = (await lead.get('/api/raid')).json() as RaidResponse;
  expect((await lead.post('/api/raid/book', { startsAt: timetable!.from, acknowledgeRisk: true })).statusCode).toBe(200);
  t = Date.parse(timetable!.from);
  return ((await lead.get('/api/raid')).json() as RaidResponse).raid!.battleId!;
}

describe('floor quest', () => {
  it('branches, checks requirements, consumes deliveries and hides the road ahead', async () => {
    const p = await player('q1');
    let q = (await (await p.get('/api/quests')).json()) as QuestsResponse;
    expect(q.quests[0]!.status).toBe('available');
    // upcoming steps carry their name only
    expect(q.quests[0]!.steps.every((s) => s.textKo === '' && s.branches === null)).toBe(true);
    await p.post('/api/quests/f1-strategy/accept');
    expect((await p.post('/api/quests/f1-strategy/accept')).json().error).toBe('quest_done');
    expect((await p.post('/api/quests/f1-strategy/advance')).json().error).toBe('quest_unmet');
    await handle.db.update(characters).set({ level: 3 }).where(eq(characters.id, p.id));
    expect((await p.post('/api/quests/f1-strategy/advance')).statusCode).toBe(200);

    q = (await (await p.get('/api/quests')).json()) as QuestsResponse;
    const step = q.quests[0]!.steps.find((s) => s.state === 'current')!;
    expect(step.branches!.map((b) => b.id)).toEqual(['scout', 'supply', 'vanguard']);
    // the scout requirement names no monster
    expect(JSON.stringify(step)).not.toContain('코볼트');
    expect((await p.post('/api/quests/f1-strategy/advance')).json().error).toBe('quest_branch');
    expect((await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' })).json().error).toBe('quest_unmet');
    await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 5));
    const col0 = (await (await p.get('/api/dashboard')).json() as DashboardResponse).character!.col;
    const r = (await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' })).json() as QuestAdvanceResult;
    expect(r.rewardKo).toContain('400 콜');
    const dash = (await (await p.get('/api/dashboard')).json()) as DashboardResponse;
    expect(dash.character!.col).toBe(col0 + 400);
    q = r.quests;
    expect(q.quests[0]!.steps.find((s) => s.id === 'prepare')!.chosenKo).toBe('보급');
    const done = (await p.post('/api/quests/f1-strategy/advance')).json() as QuestAdvanceResult;
    expect(done.completed).toBe(true);
    expect(done.quests.quests[0]!.status).toBe('done');
  });
});

/* Raid Operation R1 runs before the floor-clearing test below (a cleared floor takes no new raids). */

async function opPlayer(name: string, level = 6, on = () => app) {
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

const rid = (n: number) => `req-${n}-abcdefgh`;

describe('raid operation (R1): party missions and positioning orders', () => {
  it('leaders plan missions within their authority; the plan is frozen into a combat-0.9 battle; orders are authorized, validated, idempotent and replayable', async () => {
    let currentApp = app;
    const on = () => currentApp;
    const lead = await opPlayer('op1', 6, on);
    const other = await opPlayer('op2', 6, on);
    const member = await opPlayer('op3', 6, on);
    const third = await opPlayer('op4', 6, on);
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

    // the authored template applies until someone edits it: first party on the boss, second on the guards, third on the boss too
    const rr = await lead.get('/api/raid');
    let raid = (rr.json() as RaidResponse).raid!;
    const leadParty = raid.parties.find((p) => p.isMine)!.id;
    expect(raid.operation!.isDefault).toBe(true);
    expect(raid.operation!.issues).toEqual([]);
    expect(raid.operation!.plan.parties[leadParty]!.map((s) => s.kind)).toEqual(['engageBoss']);
    const second = Object.keys(raid.operation!.plan.parties).find((id) => raid.operation!.plan.parties[id]![0]!.kind === 'clearAdds')!;
    const reserve = Object.keys(raid.operation!.plan.parties).find((id) => id !== leadParty && raid.operation!.plan.parties[id]![0]!.kind === 'engageBoss')!;
    // the inner passages the guards come through can be posted
    expect(raid.operation!.zones.map((z) => z.id)).toEqual(expect.arrayContaining(['rally', 'gateNorth', 'gateSouth']));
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
    const battleId = await setOut(lead);
    expect((await other.post('/api/raid/plan', { partyId: otherParty, steps: mine })).json().error).toBe('battle_running');
    let [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    // a floor boss raid runs the paced combat-1.9 fight, led by each party's own leader where that leader fights
    expect(row!.rulesVersion).toBe(CALIBRATION_RULES_VERSION);
    expect(row!.init.rulesVersion).toBe(CALIBRATION_RULES_VERSION);
    expect(row!.init.maxTicks).toBe(BALANCE.combat.calibration.pacing.maxTicks);
    expect(row!.init.combatants.find((c) => c.monsterId === 'koboldLord')!.bossBasic).toBeDefined();
    for (const p of [leadParty, otherParty, thirdParty]) {
      expect(row!.init.combatants.find((c) => c.id === row!.init.partyLeaders![p])).toMatchObject({ partyId: p, kind: 'player' });
    }
    expect(row!.init.combatants.find((c) => c.monsterId === 'koboldLord')!.patterns!.map((p) => p.id)).toContain('lordCrusher');
    expect(row!.init.combatants.filter((c) => c.side === 'ally').every((c) => c.attributes)).toBe(true);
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
    advanceSec(800);
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');
    expect(end.report).not.toBeNull();
    expect(end.operation!.parties.every((p) => p.orderLockKo === '전투가 끝나 명령할 수 없습니다')).toBe(true);
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: leadParty, order: toRally, requestId: rid(20) })).json().error).toBe('battle_over');
    // R1.6: what the raid saw of the boss's patterns reached the account archive through the usual evidence path,
    // with confidence by observation count; patterns it never saw stay out of every payload
    const [done] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    const seen = runCombat(done!.init, done!.commands, done!.init.maxTicks).state.observations;
    const archive = JSON.stringify((await lead.get('/api/knowledge')).json());
    const view = JSON.stringify(end);
    let observedPatterns = 0;
    for (const p of BOSS_PATTERNS.koboldLord!) {
      if (p.id === 'lordSweep') continue; // also a listed ability with its own slot (and quest knowledge)
      const n = seen[`monster:koboldLord:ability:${p.id}`] ?? 0;
      if (n > 0) observedPatterns++;
      expect(archive.includes(p.nameKo)).toBe(n > 0);
      if (n < BALANCE.knowledge.thresholds.ability[0]) expect(archive.includes(p.factKo)).toBe(false);
      // the battle view names a pattern only through events that happened in front of everyone; facts never
      expect(view.includes(p.factKo)).toBe(false);
    }
    expect(observedPatterns).toBeGreaterThan(0);
    // contribution records (R6) travel with the report of a combat-1.0 battle
    expect(end.report!.units.every((u) => u.bossCombat && u.bossCombat.parryAttempts >= u.bossCombat.parrySuccesses)).toBe(true);
    await currentApp.close();
    currentApp = app;

    // a battle without a plan takes no orders (old battles keep their behaviour)
    await handle.db.update(battles).set({ status: 'running', init: { ...row!.init, operation: undefined, rulesVersion: 'combat-0.8' } }).where(eq(battles.id, battleId));
    expect((await lead.post(`/api/battles/${battleId}/order`, { partyId: leadParty, order: toRally, requestId: rid(21) })).json().error).toBe('no_operation');
    const legacy = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(legacy.operation).toBeNull();
  });
});

describe('raids', () => {
  it('quest-gated raid with a command hierarchy, presets and a shared battle', async () => {
    const lead = await player('r1', 6);
    const other = await player('r2', 6);
    const member = await player('r3', 6);
    await lead.post('/api/party', { name: '첫째', role: 'striker' });
    await lead.post('/api/party/hire', { npcId: 'npc-tank-1' });
    await other.post('/api/party', { name: '둘째', role: 'striker' });
    await other.post('/api/party/hire', { npcId: 'npc-support-1' });
    const otherParty = ((await other.get('/api/party')).json() as PartyResponse).party!.id;
    await member.post(`/api/party/${otherParty}/join`, { role: 'tank' });

    let raid = (await lead.get('/api/raid')).json() as RaidResponse;
    expect(raid.createBlockedKo).toContain('퀘스트');
    expect((await lead.post('/api/raid', { name: '공략대' })).json().error).toBe('quest_required');
    await finishQuest(lead);
    raid = (await lead.post('/api/raid', { name: '공략대' })).json() as RaidResponse;
    expect(raid.raid!.isRaidLeader).toBe(true);
    expect(raid.raid!.directives.map((d) => d.category)).toEqual(['formation', 'mechanic', 'withdrawal']);
    // the boss is unnamed until sighted (the quest's meeting step grants the sighting)
    expect(raid.raid!.encounter.enemies.map((e) => e.nameKo)).toContain('일루팡 더 코볼트 로드');

    const otherView = (await other.get('/api/raid')).json() as RaidResponse;
    expect(JSON.stringify(otherView)).not.toContain('일루팡');
    expect((await member.post(`/api/raid/${raid.raid!.id}/join`)).json().error).toBe('not_leader');
    expect((await other.post(`/api/raid/${raid.raid!.id}/join`)).statusCode).toBe(200);

    // hierarchy: raid categories belong to the raid leader only
    expect((await other.post('/api/party/directive', { category: 'formation', directiveId: 'spread' })).json().error).toBe('not_raid_leader');
    expect((await other.post('/api/raid/directive', { category: 'formation', directiveId: 'spread' })).json().error).toBe('not_raid_leader');
    expect((await lead.post('/api/raid/directive', { category: 'offense', directiveId: 'focus' })).json().error).toBe('invalid_request');
    expect((await lead.post('/api/raid/directive', { category: 'formation', directiveId: 'spread' })).statusCode).toBe(200);
    const op = (await other.get('/api/party')).json() as PartyResponse;
    expect(op.party!.directives.find((d) => d.category === 'formation')!.active).toBe('spread');
    expect(op.party!.lockReasons.formation).toBe('레이드 리더만 변경할 수 있습니다');
    expect((await other.post('/api/party/directive', { category: 'defense', directiveId: 'guard' })).statusCode).toBe(200);
    expect((await other.post('/api/party/leave')).json().error).toBe('in_raid');

    // presets: raid categories are skipped for a party leader in a raid
    const ps = (await other.post('/api/presets', { name: '방어형' })).json() as PresetsResponse;
    expect(ps.presets[0]!.tactics.defense).toBe('guard');
    await other.post('/api/party/directive', { category: 'defense', directiveId: 'evade' });
    await lead.post('/api/raid/directive', { category: 'formation', directiveId: 'tight' });
    const applied = (await other.post('/api/party/preset', { presetId: ps.presets[0]!.id })).json() as PresetApplyResult;
    expect(applied.applied).toEqual(['defense']);
    expect(applied.skipped.map((s) => s.category)).toEqual(['formation']);

    // a plain party battle is refused while in a raid; the boss is raid-only
    // ordinary party skirmishes are hunting now (A32); only the raid stages a battle
    expect((await other.post('/api/party/battle', { encounterId: 'f1-e1', acknowledgeRisk: true })).json().error).toBe('hunt_together');
    expect((await lead.post('/api/party/battle', { encounterId: 'f1-boss', acknowledgeRisk: true })).json().error).toBe('raid_required');
    const battleId = await setOut(lead);

    advanceSec(3);
    const lv = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(lv.raid!.isRaidLeader).toBe(true);
    expect(lv.raid!.parties).toHaveLength(2);
    expect(lv.lockReasons.formation).toBeUndefined();
    const ov = (await other.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(ov.lockReasons.formation).toBe('레이드 리더만 변경할 수 있습니다');
    expect(ov.lockReasons.offense).toBeUndefined();
    const mv = (await member.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(mv.lockReasons.offense).toBe('파티장만 변경할 수 있습니다');
    // boss HP is an observable fraction; its stats never leave the server
    expect(JSON.stringify(mv)).not.toContain('"hp":');
    expect((await other.post(`/api/battles/${battleId}/command`, { category: 'formation', directiveId: 'line' })).json().error).toBe('not_raid_leader');
    expect((await member.post(`/api/battles/${battleId}/command`, { category: 'offense', directiveId: 'focus' })).json().error).toBe('not_leader');
    expect((await other.post(`/api/battles/${battleId}/command`, { category: 'offense', directiveId: 'focus' })).statusCode).toBe(200);
    expect((await lead.post(`/api/battles/${battleId}/command`, { category: 'withdrawal', directiveId: 'together' })).statusCode).toBe(200);
    const [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    expect(row!.commands.map((c) => ('scope' in c ? c.scope.kind : c.kind))).toEqual(['party', 'raid']);

    advanceSec(800);
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');
    const ps2 = await handle.db.select().from(parties).where(eq(parties.id, otherParty));
    expect(['forming', 'disbanded']).toContain(ps2[0]!.status);
    const [f1] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 1));
    if (end.status === 'won') expect(f1!.bossDefeatedAt).not.toBeNull();
    else expect(f1!.bossDefeatedAt).toBeNull();

    // it is written down as it went, so the next server shows it without fighting it again: that would come out differently now
    await keepReplays(handle.db);
    const lookBack = async () => {
      vi.resetModules();
      const next = await (await import('../src/app.ts')).buildApp({ db: handle.db, config, now: () => new Date(t) });
      const view = (await next.inject({ method: 'GET', url: `/api/battles/${battleId}`, headers: { cookie: lead.cookie } })).json() as BattleView;
      await next.close();
      return view;
    };
    await handle.db.update(battles).set({ init: { ...row!.init, seed: row!.init.seed + 1 } }).where(eq(battles.id, battleId));
    expect(await lookBack()).toEqual(end);
    // a battle from before anything was written down is worked out again, and comes out the same
    await handle.db.delete(battleReplays);
    expect((await lookBack()).events).not.toEqual(end.events);
    await handle.db.update(battles).set({ init: row!.init }).where(eq(battles.id, battleId));
    expect(await lookBack()).toEqual(end);
  });

  it('says how few it is before it sets out and first of all afterwards, and tells a death in it as it was (A61)', async () => {
    const p = await player('few1', 6);
    await handle.db.update(characters).set({ huntingPolicy: { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' } }).where(eq(characters.id, p.id));
    await p.post('/api/party', { name: '적은 파티', role: 'striker' });
    await finishQuest(p);
    const alike = async () => ((await p.get('/api/raid')).json() as RaidResponse).raid!.strength;
    expect((await p.post('/api/raid', { name: '적은 공략대' })).statusCode).toBe(200);
    const before = await alike();
    expect(before).toMatchObject({ people: 1, full: 48, thin: true });
    // frail enough that the first blow is the last: what is told of it is the subject, not how one gets there
    await handle.db.update(characters).set({ hp: 40, maxHp: 40 }).where(eq(characters.id, p.id));
    const battleId = await setOut(p);
    advanceSec(800);
    const end = (await p.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('won');
    expect(end.report!.causes[0]).toBe('numbers');
    expect(end.report!.headcount).toEqual({ people: 1, full: 48 });
    expect(end.report!.mine!.died).toBe(true);
    const { death } = (await p.get('/api/dashboard')).json() as DashboardResponse;
    const { cause, finalLog } = death!;
    expect(cause.hpBefore).toBeGreaterThan(0);
    expect(cause.hpBefore).toBeLessThanOrEqual(40);
    expect(cause.damage).toBeGreaterThanOrEqual(cause.hpBefore);
    expect(cause.monsterName).not.toBe('unknown');
    // the blow it died of is the last of those it was told with
    expect(finalLog.at(-2)).toBe(`${cause.monsterName}${cause.abilityName ? `의 ${cause.abilityName}` : ''}에 ${cause.damage} 피해`);
    expect(finalLog.at(-1)).toContain('토벌 중 쓰러짐');
    expect(finalLog[0]).toContain('48명을 기준으로');
    // how it went on without them, and where that can be read: by the dead as by whoever comes after
    expect(death!.raid).toEqual({ battleId, floor: 1, won: false, bossLeft: expect.any(Number) });
    expect(death!.raid!.bossLeft).toBeGreaterThan(0);
    expect((await p.get(`/api/battles/${battleId}`)).statusCode).toBe(200);
    await p.post('/api/death/acknowledge');
    await p.post('/api/characters', { name: 'fewLater', startingWeapon: 'rapier' });
    expect(((await p.get('/api/party')).json() as PartyResponse).recentBattles.map((b) => b.id)).toContain(battleId);
    // the next raid no larger than this one hears of it
    const next = await player('few2', 6);
    await next.post('/api/party', { name: '다음 파티', role: 'striker' });
    await finishQuest(next);
    await next.post('/api/raid', { name: '다음 공략대' });
    expect(((await next.get('/api/raid')).json() as RaidResponse).raid!.strength.lostAlike).toBe(before.lostAlike + 1);
  });

  it('says what an attack one knows would take, in words until it is known better, and nothing of the others', async () => {
    const p = await player('blows', 6);
    await handle.db.update(characters).set({ huntingPolicy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced' }, maxHp: 500, hp: 500 }).where(eq(characters.id, p.id));
    await p.post('/api/party', { name: '묻는 파티', role: 'striker' });
    await finishQuest(p);
    await p.post('/api/raid', { name: '묻는 공략대' });
    const blows = async () => ((await p.get('/api/raid')).json() as RaidResponse).raid!.blows;
    const [me] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    const learn = (id: string, confidence: 'observed' | 'verified') => handle.db.insert(accountKnowledge)
      .values({ accountId: me!.accountId, fragmentId: `monster:koboldLord:ability:${id}`, confidence, observations: 1, source: 'battle' })
      .onConflictDoUpdate({ target: [accountKnowledge.accountId, accountKnowledge.fragmentId], set: { confidence } });
    await handle.db.delete(accountKnowledge).where(and(eq(accountKnowledge.accountId, me!.accountId), like(accountKnowledge.fragmentId, 'monster:koboldLord:ability:%')));
    expect(await blows()).toEqual({ retreatAt: 25, known: [] });
    await learn('lordCleave', 'observed');
    expect(await blows()).toEqual({ retreatAt: 25, known: [{ nameKo: '전방 휩쓸기', share: null, band: expect.any(String), over: expect.any(Boolean) }] });
    await learn('lordCleave', 'verified');
    await learn('lordSlash', 'verified');
    const { known } = await blows();
    expect(known.map((b) => b.nameKo)).toEqual(['전방 휩쓸기', '도끼 휘두르기']);
    for (const b of known) { expect(b.share! % 5).toBe(0); expect(b.over).toBe(b.share! >= 25); }
  });

  it('capacity (A34): a party holds 6; a party saved under the old limit keeps its 7 members but cannot enter a raid', async () => {
    const cap = BALANCE.capacity;
    expect([cap.partyMembers, cap.raidParties, cap.raidMembers]).toEqual([6, 8, 48]);
    const lead = await player('cap1', 6);
    await lead.post('/api/party', { name: '정원', role: 'striker' });
    for (const npcId of ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2']) {
      expect((await lead.post('/api/party/hire', { npcId })).statusCode).toBe(200);
    }
    expect((await lead.post('/api/party/hire', { npcId: 'npc-support-2' })).json().error).toBe('party_full');
    let pr = (await lead.get('/api/party')).json() as PartyResponse;
    expect(pr.party!.members).toHaveLength(6);
    expect(pr.party!.maxMembers).toBe(6);
    // a party persisted with 7 members before the limit changed
    await handle.db.insert(partyMembers).values({ partyId: pr.party!.id, npcId: 'npc-support-2', role: 'support' });
    await finishQuest(lead);
    expect((await lead.post('/api/raid', { name: '정원 초과' })).json().raid.parties[0].notReadyKo).toBe('6명을 넘는 파티');
    expect(await setOut(lead)).toBeNull();
    // nobody was removed
    pr = (await lead.get('/api/party')).json() as PartyResponse;
    expect(pr.party!.members).toHaveLength(7);
    expect((await lead.post('/api/raid/leave')).statusCode).toBe(200);
  });

  it('opens the next floor exactly once, then refuses new boss raids and speeds up the cleared floor', async () => {
    const p = await player('r4', 6);
    await finishQuest(p);
    const at = new Date(t);
    await handle.db.transaction((tx) => clearFloor(tx, 1, '00000000-0000-0000-0000-000000000000', [p.id], at));
    await handle.db.transaction((tx) => clearFloor(tx, 1, '00000000-0000-0000-0000-000000000000', [p.id], at));
    const floors = await handle.db.select().from(worldFloors);
    expect(floors.find((f) => f.floor === 1)!.state).toBe('boss_defeated');
    expect(floors.find((f) => f.floor === 2)!.state).toBe('open_unexplored');
    const events = await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, p.id));
    expect(events.filter((e) => e.type === 'floor_cleared')).toHaveLength(1);
    await p.post('/api/party', { name: '늦은', role: 'tank' });
    expect((await p.post('/api/raid', { name: '늦은 공략' })).json().error).toBe('boss_defeated');
    expect(((await p.get('/api/quests')).json() as QuestsResponse).floorCleared).toBe(true);
  });
});

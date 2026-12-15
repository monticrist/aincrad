import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { BattleView, DashboardResponse, PartyResponse, PresetApplyResult, PresetsResponse, QuestAdvanceResult, QuestsResponse, RaidResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { battles, characterEvents, characters, parties, worldFloors } from '../src/db/schema.ts';
import { grantItem } from '../src/services/inventory.ts';
import { clearFloor } from '../src/services/battle.ts';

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
  return { get, post, id };
}

/** Walks the floor-1 quest to the end through the supply branch. */
async function finishQuest(p: Awaited<ReturnType<typeof player>>) {
  await p.post('/api/quests/f1-strategy/accept');
  await p.post('/api/quests/f1-strategy/advance');
  await handle.db.transaction((tx) => grantItem(tx, p.id, 'healingPotion', 5));
  await p.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
  const r = (await p.post('/api/quests/f1-strategy/advance')).json() as QuestAdvanceResult;
  expect(r.completed).toBe(true);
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
    expect((await other.post('/api/raid/start', { acknowledgeRisk: true })).json().error).toBe('not_raid_leader');
    const started = await lead.post('/api/raid/start', { acknowledgeRisk: true });
    expect(started.statusCode).toBe(200);
    const battleId = started.json().battleId as string;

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

    advanceSec(400);
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');
    const ps2 = await handle.db.select().from(parties).where(eq(parties.id, otherParty));
    expect(['forming', 'disbanded']).toContain(ps2[0]!.status);
    const [f1] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 1));
    if (end.status === 'won') expect(f1!.bossDefeatedAt).not.toBeNull();
    else expect(f1!.bossDefeatedAt).toBeNull();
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

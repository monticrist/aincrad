import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { BattleView, ClimbResponse, DashboardResponse, PartyResponse, QuestsResponse, RaidPathResponse, RaidResponse } from '@aincrad/shared';
import { BALANCE, BOSS_PATTERNS, COMPANY_TOWNS, COMPANY_WORDS, QUESTS, getMonster } from '@aincrad/game-data';
import { getTown, runCombat } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battles, characterEvents, characterQuests, characters, raids } from '../src/db/schema.ts';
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

const HORUNKA = 'f1-horunka', TOLBANA = 'f1-tolbana', { size } = BALANCE.raid.companies, FULL = BALANCE.capacity.raidParties;
const storyIn = (town: string) => QUESTS.find((q) => q.giver?.town === town && COMPANY_WORDS[q.id])!;

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const headers = { cookie: `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  const get = async <T>(url: string) => (await app.inject({ method: 'GET', url, headers })).json() as T;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const { id } = (await get<DashboardResponse>('/api/dashboard')).character!;
  await handle.db.update(characters).set({ level: 6 }).where(eq(characters.id, id));
  const done = (questId: string, ending?: string) => handle.db.insert(characterQuests).values({
    characterId: id, questId, step: 'end', status: 'done', startedAt: new Date(t), updatedAt: new Date(t), ...(ending && { ending }) });
  const raid = async () => (await get<RaidResponse>('/api/raid')).raid!;
  expect((await post('/api/party', { name: `${name} 파티`, role: 'striker' })).statusCode).toBe(200);
  return { name, id, get, post, done, raid };
}
type Player = Awaited<ReturnType<typeof player>>;
const call = (p: Player, town: string, along = true) => p.post('/api/raid/town', { town, along });
async function gathers(name: string) {
  const lead = await player(name);
  await lead.done('f1-strategy');
  expect((await lead.post('/api/raid', { name: `${name} 공략대` })).statusCode).toBe(200);
  return lead;
}
async function setOut(lead: Player) {
  const { timetable } = await lead.get<RaidResponse>('/api/raid');
  expect((await lead.post('/api/raid/book', { startsAt: timetable!.from, acknowledgeRisk: true })).statusCode).toBe(200);
  t = Date.parse(timetable!.from);
  const answer = await lead.get<RaidResponse>('/api/raid');
  expect(answer.raid, JSON.stringify(answer)).toBeTruthy();
  const { battleId } = answer.raid!;
  const [row] = await handle.db.select().from(battles).where(eq(battles.id, battleId!));
  return row!;
}

describe('the towns that go along to the boss (A64)', () => {
  it('a town stands by whoever has seen one of its stories through, and by nobody else', async () => {
    const lead = await gathers('towns1');
    let r = await lead.raid();
    // the gate town is known to everybody, and has no reason to come; of the others one has not even heard
    expect(r).toMatchObject({ companies: [], aloof: ['시작의 도시'] });
    expect((await call(lead, HORUNKA)).json().error).toBe('town_unwilling');
    expect((await call(lead, 'f2-urbus')).json().error).toBe('town_unwilling');
    expect((await lead.get<RaidPathResponse>('/api/raid-path')).steps.find((s) => s.id === 'party')!.factKo).not.toContain('마을');

    const story = storyIn(HORUNKA);
    await lead.done(story.id, story.endings![0]!.id);
    r = await lead.raid();
    expect(r.companies).toMatchObject([{ town: HORUNKA, nameKo: '호른카 마을', coming: false, word: COMPANY_WORDS[story.id] }]);
    expect(r.companies[0]!.people).toHaveLength(size);
    // a name, and what somebody does who is not for hire: never what they can do
    for (const p of r.companies[0]!.people) expect(Object.keys(p).sort()).toEqual(['nameKo', 'trade']);
    expect((await lead.get<RaidPathResponse>('/api/raid-path')).steps.find((s) => s.id === 'party')!.factKo).toContain('함께 갈 마을 1곳');
    // the story itself says so, at its end
    expect((await lead.get<QuestsResponse>('/api/quests')).quests.find((q) => q.id === story.id)!.story!.standsKo).toBe('호른카 마을');

    const alone = r.strength.people;
    expect((await call(lead, HORUNKA)).statusCode).toBe(200);
    expect((await call(lead, HORUNKA)).statusCode).toBe(200);
    r = await lead.raid();
    expect(r.strength.people).toBe(alone + size);
    expect(r.parties.map((p) => [p.name, p.company, p.members])).toEqual([['towns1 파티', undefined, 1], ['호른카 마을 사람들', true, size]]);
    // they have a part in the plan, and the raid leader may write it
    const theirs = r.parties[1]!.id;
    expect(r.operation!.plan.parties[theirs]!.length).toBeGreaterThan(0);
    expect(r.operation!.editLockKo[theirs]).toBeNull();
    expect((await lead.post('/api/raid/plan', { partyId: theirs, steps: r.operation!.plan.parties[theirs] })).statusCode).toBe(200);
    // sent home again, they stay
    expect((await call(lead, HORUNKA, false)).statusCode).toBe(200);
    expect((await lead.raid()).parties).toHaveLength(1);
  });

  it('nobody stands in two places, only the raid leader asks, and a town leaves with whoever it came for', async () => {
    const lead = await gathers('towns2'), friend = await player('towns3');
    await friend.done(storyIn(TOLBANA).id);
    await friend.post('/api/dev/knowledge', { counts: { 'town:f1-tolbana:place': 1 } });
    const { raid } = (await friend.post(`/api/raid/${(await lead.raid()).id}/join`)).json() as RaidResponse;
    expect(raid!.companies.map((c) => c.town)).toEqual([TOLBANA]);
    expect((await call(friend, TOLBANA)).json().error).toBe('not_raid_leader');
    // it stands by a friend: that is enough
    expect((await call(lead, TOLBANA)).statusCode).toBe(200);
    const names = async () => (await lead.raid()).companies[0]!.people.map((p) => p.nameKo);
    expect(await names()).toContain('브람');
    await friend.post('/api/dev/character', { level: 8, col: 100_000 });
    const hired = await friend.post('/api/party/hire', { npcId: 'npc-tolbana-1' });
    const people = (await friend.get<PartyResponse>('/api/party')).party!.members.map((m) => m.name);
    if (hired.statusCode === 200) for (const n of await names()) expect(people).not.toContain(n);
    else expect(hired.json().error).toBeTruthy();
    expect((await friend.post('/api/raid/leave')).statusCode).toBe(200);
    expect(await lead.raid()).toMatchObject({ companies: [], parties: [{ name: 'towns2 파티' }] });
  });

  it('the boss is as strong before a few as before a full raid', async () => {
    const lead = await gathers('towns6'), boss = async () => {
      const { init } = await setOut(lead);
      return init.combatants.find((c) => c.monsterId === 'koboldLord')!.maxHp;
    };
    const { hp } = getMonster('koboldLord')!, C = BALANCE.combat;
    expect(await boss()).toBe(Math.round(hp * C.monsterHpScale * (1 + BALANCE.raid.bossHpPerExtraParty * (FULL - 1)) * 0.87 * C.calibration.pacing.bossHp));
    t += 800_000;
    await lead.get('/api/dashboard');
  });

  it('seven towns and a party are a full raid; a party of players takes the place of the town asked last', async () => {
    const lead = await gathers('towns4');
    for (const town of COMPANY_TOWNS) { await lead.done(storyIn(town).id); expect((await call(lead, town)).statusCode, town).toBe(200); }
    let r = await lead.raid();
    expect(r.parties).toHaveLength(FULL);
    expect(r.strength).toMatchObject({ people: 1 + COMPANY_TOWNS.length * size, thin: false });
    // no two people of all these bear one name
    const everybody = r.companies.flatMap((c) => c.people.map((p) => p.nameKo));
    expect(new Set(everybody).size).toBe(everybody.length);

    const guest = await player('towns5');
    expect((await guest.post(`/api/raid/${r.id}/join`)).statusCode).toBe(200);
    r = await lead.raid();
    expect(r.parties).toHaveLength(FULL);
    expect(r.companies.filter((c) => !c.coming).map((c) => c.town)).toEqual([COMPANY_TOWNS.at(-1)]);
    const [told] = (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, lead.id))).filter((e) => e.type === 'raid_joined');
    expect(told!.payload).toEqual({ party: 'towns5 파티', stays: '톨바나 사람들' });
    expect((await call(lead, COMPANY_TOWNS.at(-1)!)).json().error).toBe('raid_full');

    const row = await setOut(lead);
    const allies = row.init.combatants.filter((c) => c.side === 'ally');
    expect(allies).toHaveLength(2 + (COMPANY_TOWNS.length - 1) * size);
    // in the order they were asked: behind the parties of the players
    const towns = [...new Set(allies.map((c) => c.partyId!))].slice(2).map((id) => row.init.companies![id]!);
    expect(towns).toEqual(COMPANY_TOWNS.slice(0, -1).map((x) => `${getTown(x)!.nameKo} 사람들`));
    expect(new Set(allies.map((c) => c.partyId)).size).toBe(FULL);
    expect(Object.keys(row.init.operation!.plan.parties)).toHaveLength(FULL);
    const v = await lead.get<BattleView>(`/api/battles/${row.id}`);
    expect(v.raid!.parties.map((p) => p.name)).toEqual(['towns4 파티', 'towns5 파티', ...towns]);
    for (const p of BOSS_PATTERNS.koboldLord!) expect(JSON.stringify(v)).not.toContain(p.factKo);
    // a raid leader may send them somewhere in the fight, as any party
    expect(v.operation!.parties.every((p) => p.orderLockKo === null)).toBe(true);

    // it ends well: those who walked ahead of their town stand on the monument
    const init = row.init;
    for (const c of init.combatants) {
      if (c.side === 'ally') Object.assign(c, { hp: 5000, maxHp: 5000 });
      else Object.assign(c, { atk: 1, hp: c.monsterId === 'koboldLord' ? 40 : 1 });
    }
    for (const c of Object.values(init.summons)) Object.assign(c, { atk: 1, hp: 1 });
    let tries = 0;
    do init.seed += 1; while (runCombat(init, [], init.maxTicks).state.outcome !== 'won' && ++tries < 8);
    expect(tries).toBeLessThan(8);
    await handle.db.update(battles).set({ init }).where(eq(battles.id, row.id));
    t += 800_000;
    expect((await lead.get<BattleView>(`/api/battles/${row.id}`)).status).toBe('won');
    const { record } = (await lead.get<ClimbResponse>('/api/climb?floor=1')).monument[0]!;
    expect(record).toMatchObject({ parties: FULL });
    expect(record!.names.map((n) => [n.party, n.npc])).toEqual([['towns4 파티', false], ['towns5 파티', false], ...towns.map((x) => [x, true])]);
    // nobody is called to a boss that no longer stands
    expect((await handle.db.select().from(raids).where(eq(raids.id, r.id)))[0]!.status).not.toBe('forming');
    expect((await lead.get<QuestsResponse>('/api/quests')).quests.find((q) => q.id === storyIn(HORUNKA).id)!.story!.standsKo).toBeNull();
  }, 60_000);
});

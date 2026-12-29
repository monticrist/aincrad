import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { NPC_ADVENTURERS, getNpc } from '@aincrad/game-data';
import { createNpcCareer, npcFee } from '@aincrad/game-engine';
import type { NpcHireView, PartyResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { accountKnowledge, characters, npcCareers, partyMembers } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { settleNpcCareers } from '../src/services/npcCareer.ts';

/** What a player is told of the companions (A53): people of the towns they know, and no more than they can know. */
const config = loadConfig({
  AUTH_RATE_MAX: '100', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
  await settleNpcCareers(handle.db, new Date(t));
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, level = 1) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const headers = { cookie: `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers });
  const says = async (url: string, payload: unknown = {}) => { const r = await post(url, payload); return r.statusCode < 300 ? 'ok' : (r.json() as { error: string }).error; };
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  await handle.db.update(characters).set({ level, col: 5000 }).where(eq(characters.id, ch!.id));
  const raw = async () => (await app.inject({ method: 'GET', url: '/api/party', headers })).body;
  const people = async () => (JSON.parse(await raw()) as PartyResponse).npcs;
  const learn = (...ids: string[]) => post('/api/dev/knowledge', { counts: Object.fromEntries(ids.map((id) => [id, 1])) });
  return { id: ch!.id, accountId: ch!.accountId, post, says, raw, people, learn, party: async () => (JSON.parse(await raw()) as PartyResponse).party };
}
const of = (list: NpcHireView[], id: string) => list.find((n) => n.id === id);
const grow = async (id: string, level: number, proficiency: number) => {
  const career = createNpcCareer(getNpc(id)!);
  career.hunt.level = level;
  career.hunt.weaponSkill!.proficiency = proficiency;
  await handle.db.update(npcCareers).set({ career }).where(eq(npcCareers.npcId, id));
};

describe('meeting companions', () => {
  it('a newcomer meets those of the gate town, and is not told that there are others', async () => {
    const p = await player('MeNew');
    const list = await p.people();
    expect(list.map((n) => n.id)).toEqual(NPC_ADVENTURERS.filter((n) => n.home === 'f1-town-of-beginnings').map((n) => n.id));
    const body = await p.raw();
    for (const n of NPC_ADVENTURERS.filter((x) => x.home !== 'f1-town-of-beginnings')) expect(body, n.nameKo).not.toContain(n.id);
    expect(await p.says('/api/party', { name: '첫 파티', role: 'striker' })).toBe('ok');
    // and asking for one by its id says nothing either
    expect(await p.says('/api/party/hire', { npcId: 'npc-t-bram' })).toBe('not_found');
    expect(await p.says('/api/party/hire', { npcId: 'npc-nobody' })).toBe('not_found');
    expect(await p.says('/api/party/hire', { npcId: 'npc-u-den' })).toBe('not_found');
  });

  it('finding a town is meeting its people; one member of the party knowing it is enough', async () => {
    const p = await player('MeTown', 8), mate = await player('MeMate', 8);
    await p.learn('town:f1-tolbana:place');
    expect(of(await p.people(), 'npc-t-bram')).toMatchObject({ nameKo: '브람', home: { id: 'f1-tolbana', nameKo: '톨바나' }, way: 'front' });
    expect(of(await mate.people(), 'npc-t-bram')).toBeUndefined();
    await p.says('/api/party', { name: '톨바나조', role: 'striker' });
    await mate.says(`/api/party/${(await p.party())!.id}/join`, { role: 'tank' });
    expect(of(await mate.people(), 'npc-t-bram')).toBeDefined();
    expect(await p.says('/api/party/hire', { npcId: 'npc-t-bram' })).toBe('ok');
  });

  it('of a stranger only what can be told by looking: a guess that holds, and none of the numbers', async () => {
    const p = await player('MeGuess', 5);
    const n = of(await p.people(), 'npc-tank-2')!;
    expect(n.known).toBe(false);
    if (n.known) throw new Error();
    expect(n.levelFrom).toBeLessThanOrEqual(5);
    expect(n.levelTo).toBeGreaterThanOrEqual(5);
    for (const secret of ['level', 'attributes', 'proficiency', 'hp', 'skills', 'career', 'features', 'leadership', 'plan', 'supplies']) expect(n, secret).not.toHaveProperty(secret);
    // asked again it is the same: nothing here is drawn
    expect(await p.people()).toEqual(await p.people());
  });

  it('having gone out with one is knowing it, for good and for everybody who was there', async () => {
    const p = await player('MeKnow', 5), mate = await player('MeKnowMate', 5), late = await player('MeKnowLate', 5);
    await p.says('/api/party', { name: '사귐조', role: 'striker' });
    const id = (await p.party())!.id;
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await p.says('/api/party/hire', { npcId: 'npc-tank-2' });
    await late.says(`/api/party/${id}/join`, { role: 'tank' });
    for (const x of [p, mate, late]) expect(of(await x.people(), 'npc-tank-2')).toMatchObject({ known: true, level: 5, hired: true });
    await p.says('/api/party/disband');
    for (const x of [p, mate, late]) expect(of(await x.people(), 'npc-tank-2')).toMatchObject({ known: true, level: 5, hired: false });
    const facts = await handle.db.select().from(accountKnowledge).where(and(eq(accountKnowledge.accountId, late.accountId), eq(accountKnowledge.fragmentId, 'npc:npc-tank-2:met')));
    expect(facts).toMatchObject([{ confidence: 'verified' }]);
  });
});

describe('hiring companions', () => {
  it('nobody follows a leader far below them, and what they are has nothing to do with who asks', async () => {
    await grow('npc-striker-2', 9, 300);
    const low = await player('HiLow', 4), high = await player('HiHigh', 5), top = await player('HiTop', 12);
    for (const p of [low, high, top]) await p.says('/api/party', { name: '고용조', role: 'striker' });
    expect(of(await low.people(), 'npc-striker-2')!.unwilling).toBe(true);
    expect(await low.says('/api/party/hire', { npcId: 'npc-striker-2' })).toBe('companion_unwilling');
    expect(await high.says('/api/party/hire', { npcId: 'npc-striker-2' })).toBe('ok');
    expect(await top.says('/api/party/hire', { npcId: 'npc-striker-2' })).toBe('ok');
    const seen = (await Promise.all([high, top].map((p) => p.people()))).map((l) => of(l, 'npc-striker-2')!);
    const { attributes, level, hp } = seen[0]! as Extract<NpcHireView, { known: true }>;
    expect(seen[1]).toMatchObject({ attributes, level, hp });
  });

  it('asks what it is worth now, and keeps to what was agreed on', async () => {
    const p = await player('HiFee', 8), later = await player('HiFeeLater', 8);
    await grow('npc-striker-1', 4, 100);
    const n = getNpc('npc-striker-1')!;
    await p.says('/api/party', { name: '약속조', role: 'striker' });
    const asked = of(await p.people(), n.id)!.fee;
    expect(asked).toBe(npcFee(4, 100, n.features));
    await p.says('/api/party/hire', { npcId: n.id });
    await grow('npc-striker-1', 7, 280);
    expect((await p.party())!.totalFee).toBe(asked);
    expect(of(await p.people(), n.id)!.fee).toBe(asked);
    expect(of(await later.people(), n.id)!.fee).toBeGreaterThan(asked);
    const [row] = await handle.db.select().from(partyMembers).where(eq(partyMembers.npcId, n.id));
    expect(row!.fee).toBe(asked);
  });

  it('one who died is remembered by who knew it and gone for the others', async () => {
    const knew = await player('HiKnew', 5), other = await player('HiOther', 5);
    await knew.learn('npc:npc-b-ode:met');
    const career = createNpcCareer(getNpc('npc-b-ode')!);
    career.activity = 'dead';
    await handle.db.update(npcCareers).set({ career }).where(eq(npcCareers.npcId, 'npc-b-ode'));
    expect(of(await knew.people(), 'npc-b-ode')).toMatchObject({ known: true, career: { activity: 'dead' } });
    expect(of(await other.people(), 'npc-b-ode')).toBeUndefined();
    await knew.says('/api/party', { name: '추모조', role: 'striker' });
    expect(await knew.says('/api/party/hire', { npcId: 'npc-b-ode' })).toBe('not_found');
  });

  it('goes on with its own life once a party lets it go, no sooner than it is due', async () => {
    const id = 'npc-b-tabi', p = await player('HiLife', 5);
    await p.says('/api/party', { name: '생활조', role: 'striker' });
    await p.says('/api/party/hire', { npcId: id });
    const row = async () => (await handle.db.select().from(npcCareers).where(eq(npcCareers.npcId, id)))[0]!;
    const steps = async () => (await row()).career.steps;
    const before = await steps();
    for (let i = 0; i < 5; i++) { t += 60_000; await settleNpcCareers(handle.db, new Date(t)); }
    expect(await steps()).toBe(before);
    await p.says('/api/party/disband');
    // a day out, then a long stay at home, which is entered in one step when it is over: in between there is nothing to do
    const from = t;
    while (!(await row()).career.home) { t += 60_000; await settleNpcCareers(handle.db, new Date(t)); }
    const { nextAt, career } = await row();
    expect(nextAt.getTime()).toBe(t + (1 + career.home!) * 60_000);
    t = nextAt.getTime() - 60_000;
    await settleNpcCareers(handle.db, new Date(t));
    expect(await steps()).toBe(career.steps);
    t += 60_000;
    await settleNpcCareers(handle.db, new Date(t));
    // it has lived exactly the minutes that went by
    expect(await steps() - before).toBe((t - from) / 60_000);
  });
});

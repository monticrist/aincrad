import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { DashboardResponse, EveningAct, EveningResponse, PartyResponse } from '@aincrad/shared';
import { BALANCE, EVE_WORDS, TALES, getNpc } from '@aincrad/game-data';
import { createNpcCareer, taleFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { accountKnowledge, characterEvents, characters, npcCareers, parties, type ActivityState } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { answeredWords } from '../src/services/evening.ts';
import { lifeOf } from '../src/services/life.ts';

/** An evening after a hunt with companions (A73): when there is one, who tells what, and what stays of it. */
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret', AUTH_RATE_MAX: '60' } as NodeJS.ProcessEnv);
const MIN = 60_000, TOWN = 'f1-town-of-beginnings', BAREN = 'npc-tank-1', KAEL = 'npc-striker-1', SERA = 'npc-support-1';
let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = async <T>(url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json() as T;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const create = async (as: string) => { expect((await post('/api/characters', { name: as, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201); return (await get<DashboardResponse>('/api/dashboard')).character!.id; };
  const me = { id: await create(name) };
  /** a hunt that has just ended, written down the way the settlement does it */
  const cameHome = async (npcs: string[], minutes = 90, more: { type?: string; town?: string; travelTo?: string; report?: Partial<ActivityState>; reason?: string } = {}) => {
    t += minutes * MIN;
    await handle.db.insert(characterEvents).values({
      characterId: me.id, type: more.type ?? 'hunt_withdrawn', createdAt: new Date(t),
      payload: {
        areaId: 'f1-west-field', town: more.town ?? TOWN, ...(more.travelTo && { travelTo: more.travelTo }), startedAt: t - minutes * MIN, reason: more.reason ?? 'player',
        report: { minHpFraction: 0.6, companions: npcs.map((id) => ({ key: `npc:${id}`, name: getNpc(id)!.nameKo, kind: 'npc' })), ...more.report },
      },
    });
  };
  const evening = async () => (await get<EveningResponse>('/api/evening')).evening;
  const act = async (what: EveningAct) => { const r = await post('/api/evening', what); return { status: r.statusCode, body: r.json() as EveningResponse & { error?: string } }; };
  const mark = async () => (await get<DashboardResponse>('/api/dashboard')).evening;
  const die = async () => { await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t), deathAcknowledgedAt: new Date(t) } as never).where(eq(characters.id, me.id)); };
  return { me, name, get, post, create, cameHome, evening, act, mark, die };
}

describe('an evening at the inn (A73)', () => {
  it('waits after a hunt with companions that was long enough, in the town one has come back to', async () => {
    const p = await player('Eva1');
    expect(await p.evening()).toBeNull();
    expect(await p.mark()).toBeNull();
    expect(await p.act({ do: 'stay' })).toMatchObject({ status: 409, body: { error: 'evening_over' } });
    // alone, too short, only a walk, or ended somewhere else: nobody sits down
    await p.cameHome([]);
    expect(await p.evening()).toBeNull();
    await p.cameHome([BAREN], BALANCE.evening.leastMinutes - 1);
    expect(await p.evening()).toBeNull();
    await p.cameHome([BAREN], 90, { travelTo: TOWN });
    expect(await p.evening()).toBeNull();
    await p.cameHome([BAREN], 90, { town: 'f1-tolbana' });
    expect(await p.mark()).toBeNull();

    await p.cameHome([BAREN, KAEL], 90);
    expect(await p.mark()).toEqual({ at: 'table', townKo: '시작의 도시', people: ['바렌', getNpc(KAEL)!.nameKo] });
    // gone as soon as one is out again
    await p.post('/api/activity/start', { type: 'training', skillId: 'oneHandedSword' });
    expect(await p.evening()).toBeNull();
    expect((await p.act({ do: 'stay' })).status).toBe(409);
    await p.post('/api/activity/stop');
    expect(await p.evening()).not.toBeNull();
  });

  it('speaks of what the record of the hunt says, and sends nothing of a tale before it is told', async () => {
    const p = await player('Eva2');
    await p.cameHome([BAREN, KAEL, SERA], 10 * 60, { report: { minHpFraction: 0.124, restingAllies: [`npc:${SERA}`], chiefs: { frenzyBoar: 1 } } });
    const e = (await p.evening())!;
    expect(e).toMatchObject({ townKo: '시작의 도시', minutes: 600, over: false, tale: null, early: [getNpc(SERA)!.nameKo] });
    // whoever went to bed says nothing, and is spoken of
    expect(e.people).not.toContain(getNpc(SERA)!.nameKo);
    expect(e.talk.map((l) => l.who).sort()).toEqual([...e.people].sort());
    const sent = JSON.stringify([e, await p.get('/api/dashboard'), await p.get('/api/party')]);
    for (const id of [BAREN, KAEL, SERA]) for (const part of TALES[id]!.parts) { expect(sent).not.toContain(part.titleKo); expect(sent).not.toContain(part.textKo); }
    // the same evening is the same, however often one looks
    expect(await p.evening()).toEqual(e);
  });

  it('does not begin with what was said the evening before, though the days are alike', async () => {
    const p = await player('EvaWeek'), alike = { switches: 40, potionsUsed: 14, newFragments: 12, partyPsyche: { protections: 3 }, campReport: { rests: 2, breaks: 0, found: 1 }, chests: ['x'] } as unknown as Partial<ActivityState>;
    const said: string[][] = [];
    for (let i = 0; i < 12; i++) {
      await p.cameHome([BAREN, KAEL, SERA], 600, { report: alike });
      const talk = (await p.evening())!.talk;
      expect(talk).toHaveLength(3);
      said.push(talk.map((l) => l.textKo));
    }
    for (let i = 1; i < said.length; i++) expect(said[i]!.filter((x) => said[i - 1]!.includes(x)), `evening ${i}`).toEqual([]);
    expect(new Set(said.flat()).size).toBeGreaterThan(12);
  });

  it('one who stays is told one part an evening, and the last part asks something', async () => {
    const p = await player('Eva3'), tale = TALES[BAREN]!;
    await p.cameHome([BAREN]);
    expect((await p.evening())!.stays).toBe('바렌');
    // nothing to answer yet
    expect((await p.act({ do: 'answer', answer: 'a' })).status).toBe(400);
    const one = (await p.act({ do: 'stay' })).body.evening!;
    expect(one).toMatchObject({ over: true, stays: null, tale: { who: '바렌', titleKo: tale.parts[0]!.titleKo, before: [], answers: [], replyKo: null } });
    expect(JSON.stringify(one)).not.toContain(tale.parts[1]!.titleKo);
    // to ask again changes nothing, and there is nothing to answer in the middle of it
    expect((await p.act({ do: 'stay' })).body.evening).toEqual(one);
    expect((await p.act({ do: 'leave' })).body.evening).toEqual(one);
    expect((await p.act({ do: 'answer', answer: 'a' })).status).toBe(400);
    expect(await p.mark()).toBeNull();
    const heard = (await p.get<DashboardResponse>('/api/dashboard')).character!.recentEvents.filter((x) => x.type === 'tale_heard');
    expect(heard.map((x) => x.payload)).toMatchObject([{ name: '바렌', titleKo: tale.parts[0]!.titleKo, whole: false }]);

    await p.cameHome([BAREN]);
    expect((await p.act({ do: 'stay' })).body.evening!.tale).toMatchObject({ titleKo: tale.parts[1]!.titleKo, before: [{ titleKo: tale.parts[0]!.titleKo }] });
    await p.cameHome([BAREN]);
    const three = (await p.act({ do: 'stay' })).body.evening!.tale!;
    expect(three.answers).toEqual(tale.answers.map(({ id, textKo }) => ({ id, textKo })));
    expect(JSON.stringify(three)).not.toContain(tale.answers[0]!.replyKo);
    expect((await p.act({ do: 'answer', answer: 'z' })).status).toBe(400);
    expect((await p.act({ do: 'answer', answer: 'b' })).body.evening!.tale).toMatchObject({ answers: [], saidKo: tale.answers[1]!.textKo, replyKo: tale.answers[1]!.replyKo });
    // what is said is said
    expect((await p.act({ do: 'answer', answer: 'a' })).body.evening!.tale!.saidKo).toBe(tale.answers[1]!.textKo);
    expect((await lifeOf(handle.db, p.me.id)).heard).toEqual(['바렌']);

    // heard out: there is still supper, but nobody stays up
    await p.cameHome([BAREN]);
    expect(await p.evening()).toMatchObject({ stays: null, tale: null, over: false });
    expect((await p.act({ do: 'stay' })).status).toBe(400);
    expect((await p.act({ do: 'leave' })).body.evening).toMatchObject({ over: true, tale: null });
    expect(await p.mark()).toBeNull();
  });

  it('one may only listen; that is remembered as well', async () => {
    const p = await player('Eva4'), tale = TALES[KAEL]!;
    const [{ accountId }] = await handle.db.select({ accountId: characters.accountId }).from(characters).where(eq(characters.id, p.me.id)) as [{ accountId: string }];
    await handle.db.insert(accountKnowledge).values([1, 2].map((n) => ({ accountId, fragmentId: taleFragment.part(KAEL, n), observations: 1, confidence: 'verified' as const, source: 'party', acquiredAt: new Date(t), changedAt: new Date(t) })));
    await p.cameHome([KAEL]);
    await p.act({ do: 'stay' });
    expect((await p.act({ do: 'answer', answer: null })).body.evening!.tale).toMatchObject({ answers: [], saidKo: null, replyKo: tale.quietKo });
    expect(await handle.db.select().from(accountKnowledge).where(and(eq(accountKnowledge.accountId, accountId), eq(accountKnowledge.fragmentId, taleFragment.said(KAEL, 'a'))))).toEqual([]);
  });

  it('what was told is known to whoever comes after, stands on the companion\'s card and comes back by the fire', async () => {
    const p = await player('Eva5'), tale = TALES[BAREN]!;
    for (let i = 0; i < 3; i++) { await p.cameHome([BAREN]); await p.act({ do: 'stay' }); }
    await p.act({ do: 'answer', answer: 'a' });
    await p.post('/api/party', { name: 'Evening', role: 'tank' });
    expect((await p.post('/api/party/hire', { npcId: BAREN })).statusCode).toBe(200);
    const card = async (get = p.get) => (await get<PartyResponse>('/api/party')).npcs.find((n) => n.id === BAREN);
    expect(await card()).toMatchObject({ known: true, tale: { parts: tale.parts, saidKo: tale.answers[0]!.textKo, replyKo: tale.answers[0]!.replyKo, leftKo: null } });
    const [party] = await handle.db.select({ id: parties.id }).from(parties).where(eq(parties.leaderCharacterId, p.me.id));
    const own = (await answeredWords(handle.db, [party!.id])).get(party!.id)!;
    expect(own.get(BAREN)).toBe(tale.answers[0]!.eveKo);
    expect(own.get(BAREN)).not.toBe(EVE_WORDS[BAREN]);
    expect(own.has(KAEL)).toBe(false);
    await p.post('/api/party/leave');

    // the next character of this account: the companion says whose place it was, and does not begin again
    const before = p.name;
    await p.die();
    p.me.id = await p.create('Evanew');
    await p.cameHome([BAREN]);
    const e = (await p.evening())!;
    expect(e.talk[0]!.textKo).toContain(before);
    expect(e.stays).toBeNull();
    await p.cameHome([BAREN]);
    expect((await p.evening())!.talk[0]!.textKo).not.toContain(before);

    // dead: nobody sits there any more, and what is left of them stands on the card
    const row = { career: { ...createNpcCareer(getNpc(BAREN)!), activity: 'dead' as const }, nextAt: new Date(t + 1e10), updatedAt: new Date(t) };
    await handle.db.insert(npcCareers).values({ npcId: BAREN, ...row }).onConflictDoUpdate({ target: npcCareers.npcId, set: row });
    expect(await p.evening()).toBeNull();
    expect(await p.mark()).toBeNull();
    expect(await card()).toMatchObject({ tale: { leftKo: tale.leftKo } });
    await handle.db.delete(npcCareers).where(eq(npcCareers.npcId, BAREN));
  });

  it('out hunting for an hour, one is told who has something to say, and nothing of what', async () => {
    const p = await player('Eva6');
    await handle.db.update(characters).set({ level: 20, hp: 900, maxHp: 900 }).where(eq(characters.id, p.me.id));
    await p.post('/api/party', { name: 'Road', role: 'striker' });
    expect((await p.post('/api/party/hire', { npcId: KAEL })).statusCode).toBe(200);
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true, policy: { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced' } })).statusCode).toBe(200);
    expect(await p.mark()).toBeNull();
    t += (BALANCE.evening.leastMinutes + 1) * MIN;
    const d = await p.get<DashboardResponse>('/api/dashboard');
    expect(d.character!.activity!.type).toBe('hunting');
    expect(d.evening).toEqual({ at: 'road', whoKo: getNpc(KAEL)!.nameKo });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, PartyResponse, QuestsResponse } from '@aincrad/shared';
import { BALANCE, OPENING_STORY, getNpc, getQuest } from '@aincrad/game-data';
import { STARTING_POLICY, createNpcCareer, questFragment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characterQuests, characters, npcCareers } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';

/** The first quarter of an hour (A61): somebody asks a new character along, and what follows is a party, a story and a hunt like any other. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const WEST = 'f1-west-field', MIO = getQuest(OPENING_STORY)!.beside!.who[0]!;
const MINUTE = 60_000, BOUT = BALANCE.hunting.boutSeconds * 1000;

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function newcomer(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const says = async (url: string, payload?: unknown) => { const r = await post(url, payload); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  const born = async (as = name) => expect((await post('/api/characters', { name: as, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  await born();
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const row = async () => (await handle.db.select().from(characters).where(eq(characters.id, (await dash()).character!.id)))[0]!;
  /** nobody dies here: how a hunt goes is not the subject. The hunt is one that is known to bring boars. */
  const sure = async () => {
    const { id } = await row();
    await handle.db.update(characters).set({ hp: 50_000, maxHp: 50_000 }).where(eq(characters.id, id));
    await handle.db.update(activities).set({ rngState: 4242 }).where(eq(activities.characterId, id));
  };
  const story = async () => ((await get('/api/quests')).json() as QuestsResponse).quests.find((q) => q.id === OPENING_STORY)!;
  const until = async (step: string) => {
    for (let i = 0; i < 40; i++) {
      if ((await dash()).opening!.quest!.steps.at(-1)!.id === step) return;
      t += MINUTE;
    }
    throw new Error(`not at ${step}`);
  };
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, (await row()).id))).filter((e) => e.type === type).length;
  return { get, post, says, dash, row, sure, story, until, told, born };
}

describe('the first quarter of an hour (A61)', () => {
  it('goes from the gate to the parting in an ordinary party, story and hunt', async () => {
    const p = await newcomer('OpenOne');
    const met = (await p.dash()).opening!;
    expect(met).toMatchObject({ phase: 'meet', nameKo: '미오', areaId: WEST, risk: 'low', quest: null });
    expect(met.saysKo).toContain('미오');

    expect(await p.says('/api/opening', { answer: 'together' })).toBe('ok');
    let d = await p.dash();
    expect(d.character!.activity).toMatchObject({ type: 'hunting', areaId: WEST });
    expect(d.character!.huntingPolicy).toEqual(STARTING_POLICY);
    expect(d.character!.activity!.companions!.map((c) => c.name)).toEqual(['미오']);
    expect(d.opening).toMatchObject({ phase: 'together', nameKo: '미오' });
    expect(d.opening!.quest!.steps.at(-1)!.id).toBe('sword');
    expect(d.opening!.saysKo).toBeTruthy();
    // two of them, and nobody else is let in unasked
    const { party } = (await p.get('/api/party')).json() as PartyResponse;
    expect(party!.members).toHaveLength(2);
    expect(((await (await newcomer('OpenEye')).get('/api/party')).json() as PartyResponse).openParties).toEqual([]);
    // asked again, the same answer changes nothing
    expect(await p.says('/api/opening', { answer: 'together' })).toBe('opening_over');

    await p.sure();
    const out = t;
    await p.until('brother');
    // told much sooner than to whoever looks alone: the first choice belongs to the first sitting
    expect(t - out).toBeLessThanOrEqual(15 * MINUTE);
    const before = (await p.dash()).character!;
    expect(before.level).toBe(1);
    expect(await p.says(`/api/quests/${OPENING_STORY}/advance`, { branch: 'hill' })).toBe('ok');
    d = await p.dash();
    // the first growth comes with the first choice, and the way chosen turns the hunt home
    expect(d.character!.level).toBe(2);
    expect(d.character!.pendingChoices).toHaveLength(1);
    expect(d.opening!.grownKo).toBeTruthy();
    expect(d.character!.activity!.walk).toMatchObject({ kind: 'home' });
    expect(await p.says(`/api/quests/${OPENING_STORY}/advance`)).toBe('quest_away');
    for (let i = 0; i < 4 && (await p.dash()).character!.activity; i++) t += 8 * BOUT;
    expect(await p.says(`/api/quests/${OPENING_STORY}/advance`)).toBe('ok');

    d = await p.dash();
    expect(d.opening).toMatchObject({ phase: 'farewell' });
    expect(d.opening!.quest!.story!.ending!.textKo).toContain('루카');
    expect((await p.story()).status).toBe('done');
    // going out again ends it, and Mio is still there
    expect(await p.says('/api/activity/start', { type: 'hunting', areaId: WEST, policy: STARTING_POLICY, acknowledgeRisk: true })).toBe('ok');
    d = await p.dash();
    expect(d.opening).toBeNull();
    expect(d.character!.activity!.companions!.map((c) => c.name)).toEqual(['미오']);
    expect(await p.says('/api/opening', { answer: 'rest' })).toBe('opening_over');
  });

  it('is turned down with one word: the child is heard of, and the story waits as it is for whoever looks alone', async () => {
    const p = await newcomer('OpenTwo');
    expect(await p.says('/api/opening', { answer: 'rest' })).toBe('opening_over');
    expect(await p.says('/api/opening', { answer: 'alone' })).toBe('ok');
    const d = await p.dash();
    expect(d.opening).toBeNull();
    expect(d.character!.activity).toBeNull();
    expect((await p.story()).status).toBe('available');
    expect(await p.told('quest_lead')).toBe(1);
    expect(await p.says(`/api/quests/${OPENING_STORY}/accept`)).toBe('ok');
    const [run] = await handle.db.select().from(characterQuests).where(eq(characterQuests.characterId, d.character!.id));
    expect(run!.opened[0]).not.toHaveProperty('by');
    expect((await p.story()).steps.at(-1)!.requirement!.progressKo).toBe('0/15분');
  });

  it('goes on as a story like any other for whoever lets go of the hand on the way', async () => {
    const p = await newcomer('OpenThree');
    await p.says('/api/opening', { answer: 'together' });
    expect(await p.says('/api/opening', { answer: 'alone' })).toBe('ok');
    const d = await p.dash();
    expect(d.opening).toBeNull();
    expect(d.character!.activity).toMatchObject({ type: 'hunting' });
    // Mio is in it still, for she is at one's side; and nobody hears of it as if it were new
    expect((await p.story()).steps.at(-1)!.requirement!.progressKo).toBe('0/3분');
    expect(await p.told('quest_lead')).toBe(0);
  });

  it('is asked by somebody else once Mio is dead, under their own name', async () => {
    const career = createNpcCareer(getNpc(MIO)!), was = structuredClone(career);
    career.activity = 'dead';
    await handle.db.update(npcCareers).set({ career }).where(eq(npcCareers.npcId, MIO));
    const p = await newcomer('OpenFour');
    const other = getNpc(getQuest(OPENING_STORY)!.beside!.who[1]!)!.nameKo;
    expect((await p.dash()).opening).toMatchObject({ phase: 'meet', nameKo: other });
    expect(await p.says('/api/opening', { answer: 'together' })).toBe('ok');
    const { opening, character } = await p.dash();
    expect(character!.activity!.companions!.map((c) => c.name)).toEqual([other]);
    expect(JSON.stringify(opening)).toContain(other);
    expect(JSON.stringify(opening)).not.toContain('미오');
    await handle.db.update(npcCareers).set({ career: was }).where(eq(npcCareers.npcId, MIO));
  });

  it('meets the next character of an account too, who has to say that it knows the ground', async () => {
    const p = await newcomer('OpenFive');
    await p.says('/api/opening', { answer: 'together' });
    for (let i = 0; i < 20; i++) { t += MINUTE; await p.dash(); }
    const first = await p.row();
    await handle.db.transaction((tx) => killCharacter(tx, first, 1, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 3 }, WEST, [], new Date(t)));
    expect((await p.dash()).opening).toBeNull();
    await p.post('/api/death/acknowledge');
    await p.born('OpenFiveB');
    const met = (await p.dash()).opening!;
    // what the first one saw there is known now, and it is more than hearsay
    expect(met).toMatchObject({ phase: 'meet', risk: 'uncertain' });
    expect(await p.says('/api/opening', { answer: 'together' })).toBe('risk_not_acknowledged');
    expect((await p.dash()).opening!.phase).toBe('meet');
    expect(await p.says('/api/opening', { answer: 'together', acknowledgeRisk: true })).toBe('ok');
    expect((await p.dash()).opening).toMatchObject({ phase: 'together' });
  });

  it('remembers whoever went out of that gate before: on the plaque, and by who walked with them (A66)', async () => {
    const p = await newcomer('PlaqueOne');
    expect((await p.dash()).opening!.mournsKo).toBeNull();
    const traces = async () => ((await p.get('/api/hunting/areas')).json() as { towns: { id: string; traces?: string[] }[] }).towns.find((x) => x.id === 'f1-town-of-beginnings')!.traces ?? [];
    expect(await traces()).toEqual([]);
    await p.says('/api/opening', { answer: 'together' });
    await p.sure();
    await p.until('brother');
    await p.says(`/api/quests/${OPENING_STORY}/advance`, { branch: 'home' });
    for (let i = 0; i < 4 && (await p.dash()).character!.activity; i++) t += 8 * BOUT;
    expect(await p.says(`/api/quests/${OPENING_STORY}/advance`)).toBe('ok');
    const first = await p.row();
    await handle.db.insert(characterQuests).values({ characterId: first.id, questId: 'f1-post', step: getQuest('f1-post')!.steps[0]!.id, startedAt: new Date(t), updatedAt: new Date(t) });
    const kill = async (ch: typeof first) => handle.db.transaction((tx) => killCharacter(tx, ch, ch.level, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 3 }, WEST, [], new Date(t)));
    await kill(first);

    // what it did is told before what it lost
    const told = (await p.dash()).death!.life, home = getQuest(OPENING_STORY)!.endings!.find((e) => e.id === 'home')!;
    expect(told).toMatchObject({
      stories: [{ nameKo: getQuest(OPENING_STORY)!.nameKo, endingKo: home.nameKo, traceKo: home.trace.textKo }],
      unfinished: [getQuest('f1-post')!.nameKo], helped: [], troubles: [], bosses: [], engravedBy: getNpc(MIO)!.nameKo,
    });

    // Mio has not forgotten, and the name stands inside the gate
    await p.post('/api/death/acknowledge');
    await p.born('PlaqueTwo');
    const met = (await p.dash()).opening!;
    expect(met.mournsKo).toContain('PlaqueOne.');
    expect(met.mournsKo).not.toContain('{name}');
    expect(await traces()).toEqual([expect.stringContaining('‘PlaqueOne’의 이름이 있다')]);

    // who turned her down is on the plaque like everybody, and no companion of hers
    await p.says('/api/opening', { answer: 'alone' });
    await kill(await p.row());
    expect((await p.dash()).death!.life).toMatchObject({ stories: [], unfinished: [], engravedBy: null });
    await p.post('/api/death/acknowledge');
    await p.born('PlaqueThree');
    expect((await p.dash()).opening!.mournsKo).toContain('PlaqueOne.');
    expect(await traces()).toEqual([expect.stringContaining('‘PlaqueTwo’, ‘PlaqueOne’의 이름이 있다')]);
    // somebody else's dead are nobody else's to read
    expect((await (await newcomer('PlaqueEye')).dash()).opening!.mournsKo).toBeNull();
  });

  it('is over for whoever goes out by itself without a word, and the child is heard of on the way back', async () => {
    const p = await newcomer('OpenSeven');
    expect(await p.says('/api/activity/start', { type: 'hunting', areaId: WEST, policy: STARTING_POLICY, acknowledgeRisk: true })).toBe('ok');
    expect((await p.dash()).opening).toBeNull();
    await p.sure();
    // it is heard of by whoever has two cells of the plain on the map: after ten minutes one in five has not, after an hour everybody has
    t += 60 * MINUTE;
    await p.dash();
    expect(await p.says('/api/activity/stop')).toBe('ok');
    for (let i = 0; i < 6 && (await p.dash()).character!.activity; i++) t += 8 * BOUT;
    expect((await p.dash()).opening).toBeNull();
    expect((await p.story()).status).toBe('available');
  });

  it('says nothing of a character from before there was such a thing', async () => {
    const p = await newcomer('OpenSix');
    await handle.db.update(characters).set({ opening: null }).where(eq(characters.id, (await p.row()).id));
    expect((await p.dash()).opening).toBeNull();
    expect(await p.says('/api/opening', { answer: 'together' })).toBe('opening_over');
    expect(questFragment.lead(OPENING_STORY)).toBeTruthy();
  });
});

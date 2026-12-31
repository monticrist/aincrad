import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, like } from 'drizzle-orm';
import type { AwayView, DashboardResponse, HuntingPolicy, PartyResponse, StageEventView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { closestMoment } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { absences, accountKnowledge, activities, characterEvents, characters } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';

/** Coming back after having been away (A62): the fight that came nearest to a death, and what the time has come to. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const SAFE: HuntingPolicy = { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced' };
const RECKLESS: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'aggressive' };
const WEST = 'f1-west-field', MINUTE = 60_000, HOUR = 60 * MINUTE, A = BALANCE.hunting.away;

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

/** `hp`: with a great deal of it a hunt neither ends in a death nor in a retreat; null for what it has by itself. */
async function player(name: string, hp: number | null = 50_000) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = async (url: string, payload: unknown = {}) => { const r = await app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }); expect(r.statusCode, `${url} ${r.body}`).toBeLessThan(300); return r.json(); };
  await post('/api/dev/origin', { seed: 11 });
  await post('/api/characters', { name, startingWeapon: 'oneHandedSword' });
  await post('/api/opening', { answer: 'alone' });
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  if (hp) await handle.db.update(characters).set({ hp, maxHp: hp }).where(eq(characters.id, ch!.id));
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const away = async () => ((await get('/api/away')).json() as { away: AwayView | null }).away;
  const hunt = async (policy = SAFE, areaId = WEST) => {
    await post('/api/activity/start', { type: 'hunting', areaId, policy, acknowledgeRisk: true });
    await handle.db.update(activities).set({ rngState: 4242 }).where(eq(activities.characterId, ch!.id));
  };
  const row = async () => (await handle.db.select().from(absences).where(eq(absences.characterId, ch!.id)))[0];
  return { id: ch!.id, accountId: ch!.accountId, get, post, dash, away, hunt, row };
}
const names = (ev: StageEventView[]) => ev.flatMap((e) => ('ability' in e && e.ability ? [e.ability] : []));

describe('coming back after having been away (A62)', () => {
  it('tells the fight that came nearest to a death, and what the hunt has come to since', async () => {
    const p = await player('AwayOne');
    await p.hunt();
    expect((await p.dash()).away).toBeNull();
    const from = t;
    t += 3 * HOUR;
    const d = await p.dash(), report = d.character!.activity!.report!;
    expect(d.away).toEqual({ from: new Date(from).toISOString(), until: new Date(t).toISOString() });

    const told = (await p.away())!;
    expect(told).toMatchObject({ ...d.away, areaKo: '시작의 도시 서쪽 평원', ending: null });
    expect(told.sums).toMatchObject({ minutes: 180, xp: d.character!.activity!.totals.xp, col: d.character!.activity!.totals.col, potions: report.potionsUsed });
    expect(told.sums.kills).toBe(report.kills.reduce((n, k) => n + k.count, 0));
    // one bout, as it was fought within the absence, and it holds the moment it was chosen for
    expect(told.stage.bouts).toHaveLength(1);
    const [bout] = told.stage.bouts, at = Date.parse(bout!.at);
    expect(at).toBeGreaterThanOrEqual(from);
    expect(at).toBeLessThan(t);
    const moment = closestMoment(bout!)!, kept = (await p.row())!;
    expect(moment.who).toBe(0);
    expect(moment.peril).toBeCloseTo(kept.peril, 5);

    // it is there until it has been read, also for whoever looks again
    t += MINUTE;
    expect((await p.dash()).away).toEqual(d.away);
    expect(((await p.post('/api/away/read')) as DashboardResponse).away).toBeNull();
    expect(await p.away()).toBeNull();
    expect((await p.dash()).character!.activity).not.toBeNull();
    await p.post('/api/away/read');
  });

  it('names an ability only to an account that has made it out', async () => {
    const p = await player('AwayTwo');
    await p.hunt();
    t += 2 * HOUR;
    await p.dash();
    const known = names((await p.away())!.stage.bouts[0]!.ev);
    expect(known.length).toBeGreaterThan(0);
    await handle.db.delete(accountKnowledge).where(and(eq(accountKnowledge.accountId, p.accountId), like(accountKnowledge.fragmentId, '%:ability:%')));
    const body = (await p.get('/api/away')).body;
    expect(new Set(names((JSON.parse(body) as { away: AwayView }).away.stage.bouts[0]!.ev))).toEqual(new Set(['특수 공격']));
    expect(body).not.toMatch(/charge|frenzyBoar|돌진/);
  });

  it('has nothing to tell of a short absence, nor of a hunt that was watched', async () => {
    const p = await player('AwayThree');
    await p.hunt();
    t += (A.afterMinutes - 3) * MINUTE;
    expect((await p.dash()).away).toBeNull();
    expect(await p.row()).toBeUndefined();
    for (let i = 0; i < 12; i++) {
      t += 5 * MINUTE;
      expect((await p.dash()).away).toBeNull();
    }
    expect(await p.row()).toBeUndefined();
    expect(await p.away()).toBeNull();
  });

  it('goes on into the next absence while nobody has read it, and ends with the next setting out', async () => {
    const p = await player('AwayFour');
    await p.hunt();
    t += 2 * HOUR;
    const first = (await p.dash()).away!, sums = (await p.away())!.sums, peril = (await p.row())!.peril;
    t += HOUR;
    const second = (await p.dash()).away!, more = (await p.away())!.sums;
    expect(second.from).toBe(first.from);
    expect(Date.parse(second.until) - Date.parse(first.until)).toBe(HOUR);
    expect(more.minutes).toBe(sums.minutes + 60);
    expect(more.kills).toBeGreaterThan(sums.kills);
    expect((await p.row())!.peril).toBeGreaterThanOrEqual(peril);

    // called home: what is told stays, until one sets out again
    await p.post('/api/activity/stop');
    for (let i = 0; i < 60 && (await p.dash()).character!.activity; i++) t += MINUTE;
    expect((await p.dash()).away).toEqual(second);
    await p.hunt();
    expect((await p.dash()).away).toBeNull();
    expect(await p.row()).toBeUndefined();
  });

  it('names what was found and done in that time, the rarest first, each once, and nothing of before', async () => {
    const p = await player('AwayFinds'), log = (type: string, payload: Record<string, unknown>, at: number) => handle.db.insert(characterEvents).values({ characterId: p.id, type, payload, createdAt: new Date(at) });
    await log('sight_found', { name: '전에 본 곳' }, t - HOUR);
    await p.hunt();
    const from = t;
    t += 2 * HOUR;
    await p.dash();
    const own = (await p.away())!.finds;
    expect(own.map((f) => f.nameKo)).not.toContain('전에 본 곳');
    for (const name of ['갈라진 바위', '갈라진 바위']) await log('sight_found', { name }, from + HOUR);
    await log('town_found', { town: 'f1-tolbana', by: 'map' }, from + HOUR);
    await log('beast_met', { nameKo: '달아난 짐승', won: false }, from + HOUR);
    await log('beast_met', { nameKo: '등나무', won: true }, from + HOUR);
    const { finds } = (await p.away())!, mine = finds.filter((f) => !own.some((x) => x.nameKo === f.nameKo));
    expect(mine).toEqual([{ k: 'town', nameKo: '톨바나' }, { k: 'wound', nameKo: '등나무' }, { k: 'place', nameKo: '갈라진 바위' }]);
  });

  it('says how the hunt came to its end', async () => {
    const p = await player('AwayFive', null);
    await p.hunt({ ...SAFE, potionAt: 60, restAt: 90, recoverIn: 'town' }, 'f1-east-pass');
    t += 8 * HOUR;
    const d = await p.dash();
    expect(d.character!.activity).toBeNull();
    expect(d.away).not.toBeNull();
    const told = (await p.away())!, [end] = await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, p.id), eq(characterEvents.type, 'hunt_withdrawn')));
    expect(told.ending).toMatchObject({ how: 'withdrawn', townKo: '시작의 도시', reason: (end!.payload as { reason: string }).reason });
    expect(Date.parse(told.ending!.at)).toBe(end!.createdAt.getTime());
    expect(told.sums.minutes).toBeLessThan(480);
  });

  it('is told whoever the hunt was worked out by', async () => {
    const lead = await player('AwaySix'), mate = await player('AwaySeven');
    await lead.post('/api/party', { name: '함께', role: 'striker' });
    await lead.post('/api/party/notice', { purpose: 'hunt', entry: 'open', areaId: null, minLevel: 1, roles: [] });
    const { openParties } = (await mate.get('/api/party')).json() as PartyResponse;
    await mate.post(`/api/party/${openParties.find((x) => x.name === '함께')!.id}/join`, { role: 'tank' });
    await mate.hunt();
    const from = t;
    // the leader looks in all the while, and whatever that settles was still unseen by the one who is away
    for (let i = 0; i < 12; i++) { t += 5 * MINUTE; await lead.dash(); await lead.get('/api/party'); }
    expect((await lead.dash()).away).toBeNull();
    const d = await mate.dash();
    expect(d.away).toEqual({ from: new Date(from).toISOString(), until: new Date(t).toISOString() });
    expect((await mate.away())!.sums.minutes).toBe(60);
  });

  it('keeps the last fight of a character for the page that tells of its death', async () => {
    const p = await player('AwayEight', 60);
    await p.hunt(RECKLESS, 'f1-labyrinth-outskirts');
    let d = await p.dash();
    // looked at all the while: a death is told all the same
    for (let i = 0; i < 600 && d.character; i++) { t += MINUTE; d = await p.dash(); }
    expect(d.character).toBeNull();
    expect(d.away).toBeNull();
    expect(d.death!.scene).toBe(true);
    const told = (await p.away())!, [bout] = told.stage.bouts;
    expect(bout!.ev.at(-1)!.k).toBe('dead');
    expect(closestMoment(bout!)).toMatchObject({ who: 0, low: 0, peril: 2 });
    expect(told).toMatchObject({ areaKo: d.death!.areaName, until: d.death!.diedAt });
    await p.post('/api/death/acknowledge');
    expect(await p.away()).toBeNull();
    expect(await p.row()).toBeUndefined();
  });

  it('does not take an old hunt nobody had read of for the last fight of a character that fell elsewhere', async () => {
    const p = await player('AwayNine');
    await p.hunt();
    t += 2 * HOUR;
    expect((await p.dash()).away).not.toBeNull();
    // as in a raid: no hunt has written this death down
    const [ch] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    await handle.db.transaction((tx) => killCharacter(tx, ch!, ch!.level, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 5 } as never, WEST, [], new Date(t)));
    expect((await p.dash()).death!.scene).toBe(false);
    expect(await p.away()).toBeNull();
    await p.post('/api/death/acknowledge');
    expect(await p.row()).toBeUndefined();
  });
});

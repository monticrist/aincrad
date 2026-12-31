import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingPolicy } from '@aincrad/shared';
import { STARTING_POLICY, attitudeOf, withAttitude } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characters } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

/** How one goes out (A63): a rough hunt is only begun by whoever says that they know, and what it has met is told. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const WEST = 'f1-west-field', HOUR = 3_600_000, rough = withAttitude(STARTING_POLICY, 'rough');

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
  const post = async (url: string, payload: unknown = {}) => { const r = await app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }); return { code: r.statusCode, body: r.json() }; };
  await post('/api/dev/origin', { seed: 11 });
  await post('/api/characters', { name, startingWeapon: 'oneHandedSword' });
  await post('/api/opening', { answer: 'alone' });
  await post('/api/dev/character', { level: 4, items: { healingPotion: 60 } });
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  const go = (policy: HuntingPolicy, acknowledgeRisk = false) => post('/api/activity/start', { type: 'hunting', areaId: WEST, policy, acknowledgeRisk });
  return { id: ch!.id, get, post, go, dash: () => get<DashboardResponse>('/api/dashboard') };
}

describe('how one goes out (A63)', () => {
  it('asks for a word before anybody looks for trouble on a ground that asks for none otherwise', async () => {
    const p = await player('AttitudeOne');
    for (const policy of [rough, { ...STARTING_POLICY, groupSearch: 'packs' as const }]) expect(await p.go(policy)).toMatchObject({ code: 409, body: { error: 'risk_not_acknowledged' } });
    expect((await p.go(withAttitude(STARTING_POLICY, 'careful'))).code).toBe(200);
    expect((await p.dash()).character!.activity!.risk).toBe('low');
    // in the middle of a hunt the same is asked again, and nothing has changed until it is said
    const change = (policy: HuntingPolicy, acknowledgeRisk?: boolean) => p.post('/api/hunting/policy', { policy, acknowledgeRisk });
    expect(await change(rough)).toMatchObject({ code: 409, body: { error: 'risk_not_acknowledged' } });
    expect(attitudeOf((await p.dash()).character!.activity!.policy!)).toBe('careful');
    expect((await change(rough, true)).code).toBe(200);
    // the ground is what it was; hunting there like this is not
    const c = (await p.dash()).character!;
    expect(c.activity!.risk).toBe('uncertain');
    expect(attitudeOf(c.huntingPolicy!)).toBe('rough');
    // the way back to a quieter hunt is never asked about
    expect((await change(STARTING_POLICY)).code).toBe(200);
    expect((await p.dash()).character!.activity!.risk).toBe('low');
  });

  it('tells of the leaders that fell: in the report, in the feed and to whoever comes back', async () => {
    const p = await player('AttitudeTwo');
    // nobody dies of it here: what is looked at is the account of it
    await handle.db.update(characters).set({ hp: 50_000, maxHp: 50_000 }).where(eq(characters.id, p.id));
    expect((await p.go(rough, true)).code).toBe(200);
    await handle.db.update(activities).set({ rngState: 4242 }).where(eq(activities.characterId, p.id));
    t += 6 * HOUR;
    const report = (await p.dash()).character!.activity!.report!;
    const n = report.chiefs!.reduce((sum, x) => sum + x.count, 0);
    expect(n).toBeGreaterThan(0);
    // they are counted among what was defeated as well
    for (const x of report.chiefs!) expect(report.kills.find((k) => k.id === x.id)!.count).toBeGreaterThanOrEqual(x.count);
    const { away } = await p.get<{ away: { sums: { chiefs?: number } } }>('/api/away');
    expect(away.sums.chiefs).toBe(n);
    const feed = await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, p.id));
    expect(feed.filter((e) => e.type === 'hunt_settled').map((e) => (e.payload as { chiefs?: number }).chiefs)).toEqual([n]);
  });

  it('says nothing of leaders to whoever leaves them alone', async () => {
    const p = await player('AttitudeThree');
    // far above the ground: at level 4 one in a hundred such nights ends in a death, which is not the subject here
    await p.post('/api/dev/character', { level: 20 });
    await p.go(STARTING_POLICY);
    t += 6 * HOUR;
    expect((await p.dash()).character!.activity!.report).not.toHaveProperty('chiefs');
  });
});

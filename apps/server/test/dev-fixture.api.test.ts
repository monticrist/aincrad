import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DashboardResponse, KnowledgeResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';

/**
 * Dev-only fixtures that make a QA character reproducible under the normal rules: a pinned origin (attributes, features,
 * character seed) and a pinned hunt random state. The e2e death test uses DEATH_SEED; if a rule change alters these
 * outcomes, these tests fail first and the e2e seeds must be re-chosen (search with the same route sequence).
 */
export const DEATH_SEED = 9;
const PANIC_SEED = 38;
const WITHDRAW_SEED = 7;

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

let n = 0;
async function account() {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `fixture${++n}` } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const get = async (url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json();
  const dash = async () => await get('/api/dashboard') as DashboardResponse;
  return { get, post, dash };
}

/** The e2e scenario through the API: pinned character, every safety threshold at 0, crystal off, labyrinth outskirts. */
async function recklessHunt(seed: number) {
  const p = await account();
  expect((await p.post('/api/dev/origin', { seed })).statusCode).toBe(200);
  expect((await p.post('/api/characters', { name: `F${seed}x${n}`, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const policy = { ...(await p.dash()).character!.huntingPolicy, potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null };
  const start = await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-labyrinth-outskirts', policy, acknowledgeRisk: true });
  expect(start.statusCode).toBe(200);
  expect((await p.post('/api/dev/advance', { minutes: 60, rngState: seed })).statusCode).toBe(200);
  return { p, d: await p.dash() };
}

describe('dev fixtures', () => {
  it('a pinned origin and hunt seed reproduce the same death through the normal combat rules', async () => {
    const a = await recklessHunt(DEATH_SEED);
    const b = await recklessHunt(DEATH_SEED);
    for (const { d } of [a, b]) {
      expect(d.character).toBeNull();
      expect(d.death).not.toBeNull();
      // Killed by a real monster blow, with knowledge left to carry over.
      expect(d.death!.cause.monsterName).toBeTruthy();
      expect(d.death!.cause.damage).toBeGreaterThanOrEqual(d.death!.cause.hpBefore);
      expect(d.death!.retained.fragments).toBeGreaterThan(0);
    }
    const { characterId: _a, characterName: _an, livedMs: _al, ...first } = a.d.death!;
    const { characterId: _b, characterName: _bn, livedMs: _bl, ...second } = b.d.death!;
    expect(second).toEqual(first);
  });

  it('refuses to reseed a hunt that has already settled bouts, and to re-pin a living character', async () => {
    const p = await account();
    expect((await p.post('/api/dev/origin', { seed: 5 })).statusCode).toBe(200);
    expect((await p.post('/api/characters', { name: `Fpin${n}`, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
    expect((await p.post('/api/dev/origin', { seed: 6 })).json().error).toBe('living_character_exists');
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: (await p.dash()).character!.huntingPolicy })).statusCode).toBe(200);
    // pinned too: an unpinned first minute could end the hunt (or the character) and make this test flaky
    expect((await p.post('/api/dev/advance', { minutes: 1, rngState: 5 })).statusCode).toBe(200);
    const settled = await p.dash();
    expect(settled.character!.activity).not.toBeNull();
    expect(settled.character!.activity!.totals.bouts).toBeGreaterThan(0);
    expect((await p.post('/api/dev/advance', { minutes: 1, rngState: 7 })).json().error).toBe('invalid_request');
  });

  it('knowledge given to an account counts as if seen, takes only facts there can be, and exists only with dev login', async () => {
    const p = await account();
    const give = (counts: Record<string, number>) => p.post('/api/dev/knowledge', { counts });
    expect((await give({ 'monster:frenzyBoar:sighted': 1, 'monster:frenzyBoar:interval': 1 })).statusCode).toBe(200);
    expect((await give({ 'monster:frenzyBoar:interval': 2 })).statusCode).toBe(200);
    const { monsters } = await p.get('/api/knowledge') as KnowledgeResponse;
    expect(monsters.map((m) => m.id)).toEqual(['frenzyBoar']);
    expect(monsters[0]!.slots.find((s) => s.key === 'interval')).toMatchObject({ state: 'inferred', observations: 3 });
    expect((await give({ 'monster:frenzyBoar:nonsense': 1 })).json().error).toBe('invalid_request');
    const live = await buildApp({ db: handle.db, config: { ...config, devLoginEnabled: false }, now: () => new Date(t) });
    expect((await live.inject({ method: 'POST', url: '/api/dev/knowledge', payload: { counts: {} } })).statusCode).toBe(404);
    await live.close();
  });
});

describe('autonomous withdrawal with every safety threshold at zero', () => {
  // Phases 12-13: the character's own nerve, not the policy. Thresholds of 0 never guarantee a fight to the death.
  it.each([
    ['panic flight', PANIC_SEED, 'panicEscapes'],
    ['rational withdrawal', WITHDRAW_SEED, 'rationalWithdrawals'],
  ] as const)('%s brings the character back alive', async (_label, seed, counter) => {
    const { d } = await recklessHunt(seed);
    expect(d.death).toBeNull();
    expect(d.character!.status).toBe('alive');
    expect(d.character!.activity).toBeNull();
    const ended = d.character!.recentEvents[0]! as unknown as { type: string; payload: { reason: string; report: { psyche: Record<string, number> } } };
    expect(ended.type).toBe('hunt_withdrawn');
    expect(ended.payload.reason).toBe('fled');
    expect(ended.payload.report.psyche[counter]).toBeGreaterThan(0);
  });
});

import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { HUNTING_AREAS } from '@aincrad/game-data';
import { STARTING_POLICY, worldStepAt, worldStepStart, type WorldState } from '@aincrad/game-engine';
import { type DashboardResponse } from '@aincrad/shared';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { openDb } from '../../src/db/client.ts';
import { seedWorld } from '../../src/db/seed.ts';
import { characterEvents, characters, colLedger, worldSteps } from '../../src/db/schema.ts';

const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
export const HOUR = 3_600_000, CITY = 'f1-town-of-beginnings', FIELD = 'f1-west-field';

/** A server of its own, at the very beginning of a step of the world. */
export async function world(name: string, base = worldStepAt(Date.parse('2026-10-01T00:00:00Z'))) {
  let t = worldStepStart(base);
  const handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  const app: FastifyInstance = await buildApp({ db: handle.db, config, now: () => new Date(t) });
  const { db } = handle;
  /** how things stand in a step, decided beforehand */
  const decide = (step: number, part: Partial<WorldState>) => db.insert(worldSteps).values({ floor: 1, step, state: quiet(part) });
  async function player(who: string) {
    const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `${name} ${who}` } });
    const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
    const send = async (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
    const post = async (url: string, payload: unknown = {}) => {
      const r = await send(url, payload);
      if (r.statusCode >= 400) throw new Error(`${url} ${r.statusCode} ${r.body}`);
      return r.json();
    };
    await post('/api/characters', { name: who, startingWeapon: 'oneHandedSword' });
    const get = async <T,>(url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json() as T;
    const dash = () => get<DashboardResponse>('/api/dashboard');
    const { id } = (await dash()).character!;
    const set = (v: Partial<typeof characters.$inferInsert>) => db.update(characters).set(v).where(eq(characters.id, id));
    const row = async () => (await db.select().from(characters).where(eq(characters.id, id)))[0]!;
    const hunt = (areaId = FIELD) => post('/api/activity/start', { type: 'hunting', areaId, policy: STARTING_POLICY, acknowledgeRisk: true });
    const col = async (cause: string) => (await db.select().from(colLedger).where(and(eq(colLedger.characterId, id), eq(colLedger.cause, cause)))).reduce((n, l) => n + l.amount, 0);
    const events = async (type: string) => db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), eq(characterEvents.type, type)));
    return { id, post, send, get, dash, set, row, hunt, col, events };
  }
  return {
    app, db, base, decide, player, now: () => new Date(t), at: (step: number, hours = 0) => { t = worldStepStart(step) + hours * HOUR; }, later: (hours: number) => { t += hours * HOUR; },
    close: async () => { await app.close(); await handle.close(); },
  };
}
export const quiet = (part: Partial<WorldState> = {}): WorldState => ({
  pressure: Object.fromEntries(Object.values(HUNTING_AREAS).filter((a) => a.floor === 1).map((a) => [a.id, 20])), going: [], after: [], recent: [], coming: [], trader: { town: null }, ...part,
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type DbHandle } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { characters } from '../src/db/schema.ts';
import { settleOverdue } from '../src/services/activity.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

class Clock {
  t = new Date('2026-12-01T00:00:00Z').getTime();
  now = () => new Date(this.t);
  advance(minutes: number) {
    this.t += minutes * 60_000;
  }
}

async function setup(url = 'pglite://memory') {
  const handle = await openDb(url);
  await seedWorld(handle.db);
  const clock = new Clock();
  const app = await buildApp({ db: handle.db, config, now: clock.now });
  return { handle, clock, app };
}

async function login(app: FastifyInstance, name: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  expect(res.statusCode).toBe(200);
  const c = res.cookies.find((x) => x.name === 'aincrad_session');
  expect(c?.httpOnly).toBe(true);
  return `aincrad_session=${c!.value}`;
}

function req(app: FastifyInstance, cookie: string) {
  return {
    get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
    post: (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }),
  };
}

// Isolate the on-disk PGlite close/reopen regression in its own Vitest worker.
// The assertions are unchanged; a platform crash remains a test failure.
describe('on-disk settlement integrity', () => {
  it('resumes offline progression after a server restart (on-disk database)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aincrad-'));
    const url = `pglite://${join(dir, 'db').replaceAll('\\', '/')}`;
    let handle: DbHandle | null = null;
    try {
      const first = await setup(url);
      const api = req(first.app, await login(first.app, 'restart'));
      await api.post('/api/characters', { name: 'Restarter', startingWeapon: 'spear' });
      await api.post('/api/activity/start', { type: 'training', skillId: 'spear', swordSkillId: 'spearLineThrust' });
      const startedAt = first.clock.t;
      await first.app.close();
      await first.handle.close();

      // "Server down" for 2 hours, then a fresh process opens the same database; the worker runs first.
      handle = await openDb(url);
      const later = new Date(startedAt + 120 * 60_000);
      expect(await settleOverdue(handle.db, later)).toBe(1);
      expect(await settleOverdue(handle.db, later)).toBe(0); // idempotent
      const [row] = await handle.db.select().from(characters).where(eq(characters.name, 'Restarter'));
      expect(row!.level).toBeGreaterThanOrEqual(2);
      expect(row!.familiarity.weapons.spear?.use?.seen).toBe(120);
      expect(row!.familiarity.swordSkills?.spearLineThrust?.seen).toBe(120);
    } finally {
      await handle?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

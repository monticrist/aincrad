import { afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';

const base = {
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5180', SESSION_SECRET: 'test-secret-test-secret',
} as Record<string, string>;
const opened: { app: FastifyInstance; close: () => Promise<void> }[] = [];

async function make(extra: Record<string, string>) {
  const handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  const app = await buildApp({ db: handle.db, config: loadConfig({ ...base, ...extra } as NodeJS.ProcessEnv), now: () => new Date() });
  opened.push({ app, close: handle.close });
  return app;
}
afterAll(async () => { for (const o of opened) { await o.app.close(); await o.close(); } });

const lanHost = '192.168.0.23:5180';
const login = (app: FastifyInstance, payload: object, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: '/api/auth/dev-login', payload, headers });

describe('LAN QA access', () => {
  it('rejects LAN origins unless ALLOW_LAN is on', async () => {
    const app = await make({});
    const res = await login(app, { name: 'qa1' }, { origin: `http://${lanHost}`, host: lanHost });
    expect(res.statusCode).toBe(403);
  });

  it('accepts a same-host origin with ALLOW_LAN, but never a foreign origin', async () => {
    const app = await make({ ALLOW_LAN: 'true' });
    expect((await login(app, { name: 'qa2' }, { origin: `http://${lanHost}`, host: lanHost })).statusCode).toBe(200);
    // a page on another site posting to this server (Host differs from Origin) is still refused
    expect((await login(app, { name: 'qa3' }, { origin: 'http://evil.example', host: lanHost })).statusCode).toBe(403);
    expect((await login(app, { name: 'qa4' }, { origin: 'http://192.168.0.99:5180', host: lanHost })).statusCode).toBe(403);
  });

  it('requires the access code for dev login when one is set', async () => {
    const app = await make({ ALLOW_LAN: 'true', DEV_ACCESS_CODE: 'K7M2QX' });
    const me = await app.inject({ method: 'GET', url: '/api/me' });
    expect(me.json().devAccessCodeRequired).toBe(true);
    const missing = await login(app, { name: 'qa5' });
    expect(missing.statusCode).toBe(403);
    expect(missing.json().error).toBe('access_code_invalid');
    expect((await login(app, { name: 'qa5', accessCode: 'WRONG1' })).statusCode).toBe(403);
    expect((await login(app, { name: 'qa5', accessCode: 'K7M2QX' })).statusCode).toBe(200);
  });

  it('never enables dev login in production, LAN or not', () => {
    expect(() => loadConfig({
      ...base, NODE_ENV: 'production', ALLOW_LAN: 'true', SESSION_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgres://u:p@db/x',
    } as NodeJS.ProcessEnv)).toThrow(/DEV_LOGIN/);
  });
});

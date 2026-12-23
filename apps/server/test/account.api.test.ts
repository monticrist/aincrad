import { afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, MeResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { hashPassword, passwordMatches, weakPassword } from '../src/auth/password.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db/client.ts';
import { accounts, authIdentities } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

/** Accounts with a name and a password of their own: what a public server is entered with when Google is not set up. */
const PRODUCTION = {
  NODE_ENV: 'production', SESSION_SECRET: 'a-long-enough-session-secret-for-production-0123456789', DATABASE_URL: 'postgres://user:pw@db/aincrad',
  RENDER_EXTERNAL_URL: 'https://aincrad-game.onrender.com', AUTH_RATE_MAX: '1000',
};
const config = (env: Record<string, string>) => loadConfig(env as unknown as NodeJS.ProcessEnv);
const opened: { app: FastifyInstance; close: () => Promise<void> }[] = [];
async function make(env: Record<string, string> = {}): Promise<{ app: FastifyInstance; db: Db }> {
  const handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  const app = await buildApp({ db: handle.db, config: config({ ...PRODUCTION, ...env }), now: () => new Date() });
  opened.push({ app, close: handle.close });
  return { app, db: handle.db };
}
afterAll(async () => { for (const o of opened) { await o.app.close(); await o.close(); } });

const send = (app: FastifyInstance, url: string, payload: object = {}, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload, headers });
const cookieOf = (res: Awaited<ReturnType<typeof send>>) => `aincrad_session=${res.cookies.find((c) => c.name === 'aincrad_session')?.value}`;
const me = async (app: FastifyInstance, cookie: string) => (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json() as MeResponse;
const SECRET = 'seven swords and a lake';

describe('accounts with a password', () => {
  it('lets somebody make an account, leave and come back to the same character', async () => {
    const { app, db } = await make();
    const made = await send(app, '/api/auth/register', { name: '여울_7', password: SECRET });
    expect(made.statusCode).toBe(201);
    const first = await me(app, cookieOf(made));
    expect(first.account?.displayName).toBe('여울_7');
    expect((await send(app, '/api/characters', { name: '여울이', startingWeapon: 'rapier' }, { cookie: cookieOf(made) })).statusCode).toBe(201);
    await send(app, '/api/auth/logout', {}, { cookie: cookieOf(made) });
    expect((await me(app, cookieOf(made))).account).toBeNull();

    const back = await send(app, '/api/auth/login', { name: ' 여울_7 ', password: SECRET });
    expect(back.statusCode).toBe(200);
    expect((await me(app, cookieOf(back))).account?.id).toBe(first.account!.id);
    const dash = (await app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie: cookieOf(back) } })).json() as DashboardResponse;
    expect(dash.character?.name).toBe('여울이');

    // what is kept is a salted hash, and it is told to nobody
    const [row] = await db.select().from(authIdentities).where(eq(authIdentities.accountId, first.account!.id));
    expect(row).toMatchObject({ provider: 'password', subject: '여울_7' });
    expect(row!.secretHash).toMatch(/^scrypt\$16384\$8\$5\$/);
    expect(row!.secretHash).not.toContain(SECRET);
    expect(JSON.stringify([made.json(), first, dash])).not.toContain('scrypt');
  });

  it('gives a name to whoever is first, in whatever case it is typed, and leaves no empty account behind', async () => {
    const { app, db } = await make();
    const both = await Promise.all(['Ember', 'eMBER'].map((name) => send(app, '/api/auth/register', { name, password: SECRET })));
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.statusCode === 409)!.json().error).toBe('login_taken');
    expect((await send(app, '/api/auth/register', { name: 'EMBER', password: SECRET })).json().error).toBe('login_taken');
    expect(await db.select().from(accounts)).toHaveLength(1);
    expect((await send(app, '/api/auth/login', { name: 'ember', password: SECRET })).statusCode).toBe(200);
  });

  it('says the same about a wrong password and a name nobody has', async () => {
    const { app } = await make();
    await send(app, '/api/auth/register', { name: 'ember', password: SECRET });
    const wrong = await send(app, '/api/auth/login', { name: 'ember', password: 'seven swords' });
    const nobody = await send(app, '/api/auth/login', { name: 'cinder', password: SECRET });
    expect([wrong.statusCode, wrong.json()]).toEqual([nobody.statusCode, nobody.json()]);
    expect(wrong.json().error).toBe('login_failed');
    for (const body of [{}, { name: 'ember' }, { name: 'ember', password: '' }, { name: ['ember'], password: SECRET }, null]) {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
      expect(res.json().error, JSON.stringify(body)).toBe('login_failed');
    }
  });

  it('asks for a name one can type and a password that is not everybody\'s', async () => {
    const { app, db } = await make();
    const refused = async (name: string, password: string) => (await send(app, '/api/auth/register', { name, password })).json().error;
    for (const name of ['a', 'two words', 'x'.repeat(21), 'semi;colon', '']) expect(await refused(name, SECRET), name).toBe('login_name_invalid');
    expect(await refused('ember', 'short')).toBe('password_length');
    expect(await refused('ember', 'x'.repeat(129))).toBe('password_length');
    for (const weak of ['12345678', 'Password1', 'ember123', 'aaaaaaaa']) expect(await refused('ember', weak), weak).toBe('password_weak');
    expect(weakPassword('ember in the long grass', 'ember')).toBe(false);
    expect(await db.select().from(accounts)).toHaveLength(0);
  });

  it('pauses a name after ten wrong passwords wherever they come from, and nobody else', async () => {
    const { app } = await make();
    for (const name of ['ember', 'cinder']) await send(app, '/api/auth/register', { name, password: SECRET });
    // coming back often is no guessing
    for (let i = 0; i < 12; i++) expect((await send(app, '/api/auth/login', { name: 'ember', password: SECRET })).statusCode).toBe(200);
    for (let i = 0; i < 10; i++) {
      const name = ['ember', ' EMBER', 'ｅｍｂｅｒ'][i % 3]; // one account, however it is written
      const res = await send(app, '/api/auth/login', { name, password: `guess number ${i}` }, { 'x-forwarded-for': `198.51.100.${i}` });
      expect(res.json().error).toBe('login_failed');
    }
    const next = await send(app, '/api/auth/login', { name: 'ember', password: SECRET }, { 'x-forwarded-for': '203.0.113.9' });
    expect(next.statusCode).toBe(429);
    expect(next.json().error).toBe('login_paused');
    expect((await send(app, '/api/auth/login', { name: 'cinder', password: SECRET })).statusCode).toBe(200);
  });

  it('can be switched off', async () => {
    const { app } = await make({ PASSWORD_LOGIN: 'false' });
    expect((await me(app, '')).passwordLoginAvailable).toBe(false);
    for (const url of ['/api/auth/register', '/api/auth/login']) expect((await send(app, url, { name: 'ember', password: SECRET })).statusCode, url).toBe(404);
  });

  it('keeps old passwords valid when hashing is made costlier, and tells different Hangul spellings of one password as one', async () => {
    const cheap = 'scrypt$1024$8$1$c2FsdHNhbHRzYWx0c2FsdA$';
    const { scryptSync } = await import('node:crypto');
    const key = scryptSync(SECRET, Buffer.from('saltsaltsaltsalt'), 32, { N: 1024, r: 8, p: 1 }).toString('base64url');
    expect(await passwordMatches(SECRET, cheap + key)).toBe(true);
    expect(await passwordMatches(`${SECRET}.`, cheap + key)).toBe(false);
    const stored = await hashPassword('호수의 검'.normalize('NFC'));
    expect(await passwordMatches('호수의 검'.normalize('NFD'), stored)).toBe(true);
    expect(await passwordMatches('anything at all', null)).toBe(false);
  });
});

describe('a server in production', () => {
  it('knows its address on Render, and its own setting goes first', () => {
    expect(config(PRODUCTION)).toMatchObject({ PUBLIC_ORIGIN: 'https://aincrad-game.onrender.com', secureCookies: true, passwordLoginEnabled: true, devLoginEnabled: false });
    expect(config({ ...PRODUCTION, PUBLIC_ORIGIN: '' }).PUBLIC_ORIGIN).toBe('https://aincrad-game.onrender.com');
    expect(config({ ...PRODUCTION, PUBLIC_ORIGIN: 'https://play.example' }).PUBLIC_ORIGIN).toBe('https://play.example');
    expect(() => config({ ...PRODUCTION, RENDER_EXTERNAL_URL: '' })).toThrow(/PUBLIC_ORIGIN/);
    // away from production nothing changes
    expect(config({}).PUBLIC_ORIGIN).toBe('http://localhost:5180');
  });

  it('can be played without Google and has none of the test shortcuts', async () => {
    const { app } = await make();
    expect(app.server.keepAliveTimeout).toBe(120_000); // the proxy in front lets go of a connection first
    expect(await me(app, '')).toMatchObject({ account: null, passwordLoginAvailable: true, googleLoginAvailable: false, devLoginAvailable: false });
    const made = await send(app, '/api/auth/register', { name: 'ember', password: SECRET }, { origin: 'https://aincrad-game.onrender.com' });
    const session = made.cookies.find((c) => c.name === 'aincrad_session')!;
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });
    const cookie = cookieOf(made);
    expect((await send(app, '/api/characters', { name: 'Ember', startingWeapon: 'oneHandedSword' }, { cookie })).statusCode).toBe(201);
    for (const [url, body] of [['/api/auth/dev-login', { name: 'ember' }], ['/api/dev/advance', { minutes: 60 }], ['/api/dev/character', { level: 50 }],
      ['/api/dev/floor', { frontier: 5 }], ['/api/dev/knowledge', { counts: {} }], ['/api/dev/origin', { seed: 1 }], ['/api/dev/raid-lab/run', {}]] as const) {
      expect((await send(app, url, body, { cookie })).statusCode, url).toBe(404);
    }
    // another site cannot act in the player's name
    expect((await send(app, '/api/auth/logout', {}, { cookie, origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await send(app, '/api/auth/register', { name: 'cinder', password: SECRET }, { origin: 'https://evil.example' })).statusCode).toBe(403);
  });
});

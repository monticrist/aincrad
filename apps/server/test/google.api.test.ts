import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { KEPT_DAYS, type MeResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { forgetOld } from '../src/auth/sessions.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db/client.ts';
import { accounts, auditLog, authIdentities, sessions } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';

/** Signing in with Google, against a Google of our own: the same questions are asked of it, and its answers are really signed. */
const ORIGIN = 'https://saotrpg.test', CLIENT = 'client-id.apps.googleusercontent.com', SECRET = 'seven swords and a lake';
const ENV = {
  NODE_ENV: 'production', SESSION_SECRET: 'a-long-enough-session-secret-for-production-0123456789', DATABASE_URL: 'postgres://user:pw@db/aincrad',
  PUBLIC_ORIGIN: ORIGIN, AUTH_RATE_MAX: '1000', SIGNUPS_PER_DAY: '1000', GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
};
const opened: { app: FastifyInstance; close: () => Promise<void> }[] = [];
async function make(env: Record<string, string> = {}): Promise<{ app: FastifyInstance; db: Db }> {
  const handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  const app = await buildApp({ db: handle.db, config: loadConfig({ ...ENV, ...env } as unknown as NodeJS.ProcessEnv), now: () => new Date() });
  opened.push({ app, close: handle.close });
  return { app, db: handle.db };
}
let key: CryptoKey, stranger: CryptoKey, jwk: JWK;
beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  key = pair.privateKey as CryptoKey;
  stranger = (await generateKeyPair('RS256')).privateKey as CryptoKey;
  jwk = { ...await exportJWK(pair.publicKey), kid: 'k1', alg: 'RS256', use: 'sig' };
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => { for (const o of opened) { await o.app.close(); await o.close(); } });

type Answer = { sub: string; nonce?: string; aud?: string; by?: CryptoKey };
/** Google as the server sees it; `asked` keeps what the server sent to have the code exchanged. */
function google(answer: (nonce: string) => Answer, nonce: string) {
  const asked: URLSearchParams[] = [];
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    if (String(url).endsWith('/certs')) return Response.json({ keys: [jwk] });
    asked.push(new URLSearchParams(String(init?.body)));
    const a = answer(nonce);
    const id_token = await new SignJWT({ nonce: a.nonce ?? nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject(a.sub)
      .setIssuer('https://accounts.google.com').setAudience(a.aud ?? CLIENT).setIssuedAt().setExpirationTime('5m').sign(a.by ?? key);
    return Response.json({ id_token });
  });
  return asked;
}
type Res = Awaited<ReturnType<FastifyInstance['inject']>>;
const jar = (...all: Res[]) => all.flatMap((r) => r.cookies).filter((c) => c.value).map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join('; ');
const sessionOf = (r: Res) => r.cookies.find((c) => c.name === 'aincrad_session')?.value;
const meOf = async (app: FastifyInstance, cookie = '') => (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json() as MeResponse;
const register = (app: FastifyInstance, name: string) => app.inject({ method: 'POST', url: '/api/auth/register', payload: { name, password: SECRET } });

/** The whole way: to Google, and back with a code. */
async function through(app: FastifyInstance, answer: string | ((nonce: string) => Answer), { link = false, cookie = '', state }: { link?: boolean; cookie?: string; state?: string } = {}) {
  const start = await app.inject({ method: 'GET', url: `/api/auth/google/start${link ? '?link=1' : ''}`, headers: { cookie } });
  if (!start.headers.location?.toString().startsWith('https://accounts.google.com/')) return { start, back: start, asked: [], to: new URLSearchParams() };
  const to = new URL(String(start.headers.location)).searchParams;
  const asked = google(typeof answer === 'string' ? () => ({ sub: answer }) : answer, to.get('nonce')!);
  const back = await app.inject({ method: 'GET', url: `/api/auth/google/callback?code=abc&state=${state ?? to.get('state')}`, headers: { cookie: [cookie, jar(start)].filter(Boolean).join('; ') } });
  return { start, back, asked, to };
}

describe('signing in with Google', () => {
  it('makes an account the first time and finds it again, and asks for nothing but who it is', async () => {
    const { app, db } = await make();
    const { back, asked, to } = await through(app, 'g-1');
    expect(to.get('scope')).toBe('openid');
    expect(to.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
    // the code is of use only to whoever began: the verifier belongs to the challenge
    expect(createHash('sha256').update(asked[0]!.get('code_verifier')!).digest('base64url')).toBe(to.get('code_challenge'));
    expect(back.headers.location).toBe('/');
    const who = await meOf(app, `aincrad_session=${sessionOf(back)}`);
    expect(who.account).toMatchObject({ ways: ['google'] });
    const again = await through(app, 'g-1');
    expect((await meOf(app, `aincrad_session=${sessionOf(again.back)}`)).account!.id).toBe(who.account!.id);
    expect((await meOf(app, `aincrad_session=${sessionOf((await through(app, 'g-2')).back)}`)).account!.id).not.toBe(who.account!.id);
    expect((await db.select().from(accounts)).map((a) => a.email)).toEqual([null, null]);
  });

  it('lets nobody in with an answer that is not Google\'s, not for this game or not for this try', async () => {
    const { app, db } = await make();
    for (const [answer, more] of [
      [() => ({ sub: 'g-1', by: stranger }), {}], [() => ({ sub: 'g-1', aud: 'another-game' }), {}], [() => ({ sub: 'g-1', nonce: 'old' }), {}], [() => ({ sub: 'g-1' }), { state: 'made-up' }],
    ] as const) {
      const { back } = await through(app, answer, more);
      expect(back.headers.location).toBe('/login?error=oauth');
      expect(sessionOf(back)).toBeUndefined();
    }
    expect(await db.select().from(authIdentities)).toEqual([]);
  });

  it('ties an account with a password to Google, which then leads to the same one', async () => {
    const { app } = await make({ PASSWORD_SIGNUP: 'true' });
    const cookie = `aincrad_session=${sessionOf(await register(app, 'ember'))}`, mine = (await meOf(app, cookie)).account!;
    expect(mine.ways).toEqual(['password']);
    expect((await through(app, 'g-1', { link: true, cookie })).back.headers.location).toBe('/account?google=linked');
    expect((await meOf(app, cookie)).account).toMatchObject({ id: mine.id, ways: ['google', 'password'] });
    expect((await meOf(app, `aincrad_session=${sessionOf((await through(app, 'g-1')).back)}`)).account!.id).toBe(mine.id);
    // the password still opens it
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { name: 'ember', password: SECRET } })).statusCode).toBe(200);

    // one Google account belongs to one account here, and an account here to one of Google's
    const other = `aincrad_session=${sessionOf(await register(app, 'cinder'))}`;
    expect((await through(app, 'g-1', { link: true, cookie: other })).back.headers.location).toBe('/account?google=taken');
    expect((await meOf(app, other)).account!.ways).toEqual(['password']);
    expect((await through(app, 'g-9', { link: true, cookie })).back.headers.location).toBe('/account?google=already');
    expect((await meOf(app, `aincrad_session=${sessionOf((await through(app, 'g-9')).back)}`)).account!.id).not.toBe(mine.id);
  });

  it('gives an account nobody has played on up for the one that is to be kept, and never one with a character', async () => {
    const { app, db } = await make({ PASSWORD_SIGNUP: 'true' });
    const old = `aincrad_session=${sessionOf(await register(app, 'ember'))}`, mine = (await meOf(app, old)).account!;
    // the button of Google was pressed first: an empty account came of it
    const empty = (await meOf(app, `aincrad_session=${sessionOf((await through(app, 'g-1')).back)}`)).account!;
    expect(empty.id).not.toBe(mine.id);
    expect((await through(app, 'g-1', { link: true, cookie: old })).back.headers.location).toBe('/account?google=linked');
    expect((await meOf(app, `aincrad_session=${sessionOf((await through(app, 'g-1')).back)}`)).account!.id).toBe(mine.id);
    expect((await db.select({ id: accounts.id }).from(accounts)).map((a) => a.id)).toEqual([mine.id]);

    const played = `aincrad_session=${sessionOf((await through(app, 'g-2')).back)}`;
    expect((await app.inject({ method: 'POST', url: '/api/characters', payload: { name: '여울', startingWeapon: 'dagger' }, headers: { cookie: played } })).statusCode).toBe(201);
    const other = `aincrad_session=${sessionOf(await register(app, 'cinder'))}`;
    expect((await through(app, 'g-2', { link: true, cookie: other })).back.headers.location).toBe('/account?google=taken');
    expect((await meOf(app, played)).account!.ways).toEqual(['google']);
  });

  it('ties nothing for somebody who is not signed in, or who is another one by the time they come back', async () => {
    const { app, db } = await make({ PASSWORD_SIGNUP: 'true' });
    expect((await through(app, 'g-1', { link: true })).start.headers.location).toBe('/login');
    const [a, b] = [await register(app, 'ember'), await register(app, 'cinder')].map((r) => `aincrad_session=${sessionOf(r)}`);
    const start = await app.inject({ method: 'GET', url: '/api/auth/google/start?link=1', headers: { cookie: a! } }), to = new URL(String(start.headers.location)).searchParams;
    google(() => ({ sub: 'g-1' }), to.get('nonce')!);
    const back = await app.inject({ method: 'GET', url: `/api/auth/google/callback?code=abc&state=${to.get('state')}`, headers: { cookie: `${b}; ${jar(start)}` } });
    expect(back.headers.location).toBe('/account?google=failed');
    expect((await db.select().from(authIdentities)).filter((i) => i.provider === 'google')).toEqual([]);
  });
});

describe('making accounts with a password', () => {
  it('ends once there is Google, and whoever has one still comes in', async () => {
    const before = await make({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' });
    expect(await meOf(before.app)).toMatchObject({ googleLoginAvailable: false, passwordLoginAvailable: true, passwordSignUpAvailable: true });
    expect((await register(before.app, 'ember')).statusCode).toBe(201);
    // the same world with the keys set
    const after = await buildApp({ db: before.db, config: loadConfig(ENV as unknown as NodeJS.ProcessEnv), now: () => new Date() });
    opened.push({ app: after, close: async () => undefined });
    expect(await meOf(after)).toMatchObject({ googleLoginAvailable: true, passwordLoginAvailable: true, passwordSignUpAvailable: false });
    const refused = await register(after, 'cinder');
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('signup_closed');
    expect((await after.inject({ method: 'POST', url: '/api/auth/login', payload: { name: 'ember', password: SECRET } })).statusCode).toBe(200);
  });

  it('goes on for a few a day from one address until then', async () => {
    const { app } = await make({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', SIGNUPS_PER_DAY: '2' });
    const from = (name: string, ip: string) => app.inject({ method: 'POST', url: '/api/auth/register', payload: { name, password: SECRET }, headers: { 'x-forwarded-for': ip } });
    expect((await from('one', '203.0.113.7')).statusCode).toBe(201);
    expect((await from('two', '203.0.113.7')).statusCode).toBe(201);
    const third = await from('three', '203.0.113.7');
    expect(third.statusCode).toBe(429);
    expect(third.json().error).toBe('signup_limit');
    expect((await from('three', '203.0.113.8')).statusCode).toBe(201);
  });
});

describe('what is kept of whoever plays (A83)', () => {
  it('forgets the address somebody came from after the days the privacy page names, and nothing else', async () => {
    const { app, db } = await make({ PASSWORD_SIGNUP: 'true' }), day = 86_400_000;
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', payload: { name: 'ember', password: SECRET }, headers: { 'x-forwarded-for': '203.0.113.7' } })).statusCode).toBe(201);
    const kept = async () => (await db.select({ ip: auditLog.ip, action: auditLog.action }).from(auditLog)).filter((r) => r.action === 'auth.register');
    const [{ ip } = { ip: null }] = await kept();
    expect(ip).toBeTruthy();
    await forgetOld(db, new Date(Date.now() + (KEPT_DAYS.address - 1) * day));
    expect(await kept()).toEqual([{ ip, action: 'auth.register' }]);
    await forgetOld(db, new Date(Date.now() + (KEPT_DAYS.address + 1) * day));
    expect(await kept()).toEqual([{ ip: null, action: 'auth.register' }]);
    // the session ran out long before
    expect(await db.select().from(sessions)).toEqual([]);
  });

  it('tells everybody where to write to, if there is an address', async () => {
    expect(await meOf((await make({})).app)).toMatchObject({ contact: null });
    expect(await meOf((await make({ CONTACT_EMAIL: ' keeper@example.com ' })).app)).toMatchObject({ contact: 'keeper@example.com' });
    expect(() => loadConfig({ ...ENV, CONTACT_EMAIL: 'nowhere' } as unknown as NodeJS.ProcessEnv)).toThrow();
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse, InviteView, ReportView } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db/client.ts';
import { accountDays, accounts, characterEvents, characters, doorDays } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { dayOf, writeVisits } from '../src/services/visits.ts';

/** A link to call somebody with, and what is written down of how many come and how far they get (A81). */
const env = { AUTH_RATE_MAX: '200', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv;
const config = loadConfig(env), DAY = 86_400_000;
let t = Date.parse('2026-12-01T03:00:00Z'), app: FastifyInstance, handle: Awaited<ReturnType<typeof openDb>>, db: Db;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  db = handle.db;
  await seedWorld(db);
  app = await buildApp({ db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function person(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const headers = { cookie: `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  const call = async (method: 'GET' | 'POST', url: string, payload?: object) => { const r = await app.inject({ method, url, headers, ...(payload && { payload }) }); return { status: r.statusCode, body: r.json() }; };
  const id = (await call('GET', '/api/me')).body.account.id as string;
  return {
    id, name, get: async <T,>(url: string) => (await call('GET', url)).body as T, call,
    born: (invite?: string) => call('POST', '/api/characters', { name, startingWeapon: 'oneHandedSword', ...(invite !== undefined && { invite }) }),
    link: async () => (await call('GET', '/api/invites')).body as InviteView,
    events: async () => (await db.select({ type: characterEvents.type, payload: characterEvents.payload }).from(characterEvents).innerJoin(characters, eq(characters.id, characterEvents.characterId)).where(eq(characters.name, name)))
      .filter((e) => /^invited|^party_invited/.test(e.type)),
    invitedBy: async () => (await db.select({ by: accounts.invitedBy }).from(accounts).where(eq(accounts.id, id)))[0]!.by,
  };
}

describe('the link one calls somebody with', () => {
  it('stays the same, says who it is of while they live, and nothing to whoever guesses', async () => {
    const host = await person('Host');
    await host.born();
    const [a, b] = await Promise.all([host.link(), host.link()]);
    expect(a.code).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    expect(b).toEqual({ code: a.code, came: [] });
    const asked = await app.inject({ method: 'GET', url: `/api/invites/${a.code}` });
    expect(asked.json()).toEqual({ name: 'Host' });
    for (const code of ['aaaaaaaa', 'x', `${a.code}%20`, "';--aaaa"]) expect((await app.inject({ method: 'GET', url: `/api/invites/${encodeURIComponent(code)}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/invites' })).statusCode).toBe(401);
  });

  it('whoever comes by it is known to have, both hear of it, and a party with room in it asks them in', async () => {
    const host = await person('Caller'), guest = await person('Guest');
    await host.born();
    await host.call('POST', '/api/opening', { answer: 'alone' });
    await host.call('POST', '/api/party', { name: 'Callers', role: 'striker' });
    const { code } = await host.link();
    expect((await guest.born(code)).status).toBe(201);
    expect(await guest.invitedBy()).toBe(host.id);
    expect((await host.link()).came).toEqual([{ name: 'Guest', level: 1, alive: true }]);
    expect(await host.events()).toEqual([{ type: 'invited_came', payload: { name: 'Guest' } }]);
    expect(await guest.events()).toEqual([{ type: 'invited_by', payload: { name: 'Caller' } }, { type: 'party_invited', payload: { name: 'Caller', party: 'Callers' } }]);
    expect((await guest.get<DashboardResponse>('/api/dashboard')).partyLetters).toBe(1);
  });

  it('without a party, with a dead caller or with a link of nobody one is here all the same', async () => {
    const lone = await person('Lone');
    await lone.born();
    const { code } = await lone.link(), first = await person('First');
    expect((await first.born(code)).status).toBe(201);
    expect((await first.events()).map((e) => e.type)).toEqual(['invited_by']);
    await db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.name, 'Lone'));
    expect((await app.inject({ method: 'GET', url: `/api/invites/${code}` })).statusCode).toBe(404);
    const second = await person('Second');
    expect((await second.born(code)).status).toBe(201);
    expect(await second.invitedBy()).toBe(lone.id);
    expect(await second.events()).toEqual([]);
    for (const [name, wrong] of [['Third', 'zzzzzzzz'], ['Fourth', 'not a link']] as const) {
      const p = await person(name);
      expect((await p.born(wrong)).status).toBe(201);
      expect(await p.invitedBy()).toBeNull();
    }
  });

  it('nobody calls themself, is called twice, or once they have already lived here', async () => {
    const a = await person('Self'), b = await person('Twice'), c = await person('Other');
    const code = (await a.link()).code, other = (await c.link()).code;
    await a.born(code);
    expect(await a.invitedBy()).toBeNull();
    await b.born();
    await db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.name, 'Twice'));
    expect((await b.call('POST', '/api/characters', { name: 'TwiceAgain', startingWeapon: 'oneHandedSword', invite: other })).status).toBe(201);
    expect(await b.invitedBy()).toBeNull();
  });
});

describe('what is written down of those who come', () => {
  it('the days somebody was there and for how many minutes, once a minute, and nobody at the door by name', async () => {
    const p = await person('Counted');
    await p.born();
    await writeVisits(db, new Date(t), true);
    const at = async () => (await db.select().from(accountDays).where(eq(accountDays.accountId, p.id))).sort((a, b) => a.day.localeCompare(b.day)).map((d) => [d.day, d.minutes]);
    const door = async () => (await db.select().from(doorDays)).filter((d) => d.day === dayOf(new Date(t)) && d.door === 'front').reduce((n, d) => n + d.n, 0);
    for (let i = 0; i < 8; i++) { t += 15_000; await p.get('/api/dashboard'); }
    expect(await at()).toEqual([]);
    const minute = 60_000;
    await writeVisits(db, new Date(t += minute));
    const [[day, minutes]] = await at() as [[string, number]];
    expect(day).toBe('2026-12-01');
    expect(minutes).toBeGreaterThanOrEqual(2);
    expect(minutes).toBeLessThanOrEqual(3);
    // not again before a minute is over, unless the server ends
    await p.get('/api/dashboard');
    await writeVisits(db, new Date(t + 1000));
    expect(await at()).toEqual([[day, minutes]]);
    await writeVisits(db, new Date(t + 1000), true);
    expect(await at()).toEqual([[day, minutes + 1]]);
    // a day begins when it does in Korea
    t = Date.parse('2026-12-01T15:00:30Z');
    await p.get('/api/dashboard');
    const before = await door();
    await app.inject({ method: 'GET', url: '/api/me' });
    await app.inject({ method: 'GET', url: '/api/me' });
    await p.get('/api/me');
    await writeVisits(db, new Date(t), true);
    expect(await at()).toEqual([[day, minutes + 1], ['2026-12-02', 1]]);
    expect(await door() - before).toBe(2);
  });

  it('is told only to whoever runs the game, adds up, and names nobody', async () => {
    const p = await person('Reader');
    expect((await p.call('GET', '/api/report')).status).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/report' })).statusCode).toBe(401);
    // the database writes by its own clock when an account was made, not by the one of the tests
    await db.update(accounts).set({ createdAt: new Date('2026-12-01T03:00:00Z') });
    const mine = await buildApp({ db, config: loadConfig({ ...env, ADMIN_ACCOUNTS: ` ${p.id.toUpperCase()} , 00000000-0000-4000-8000-000000000000` }), now: () => new Date(t) });
    try {
      const res = await mine.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: 'Reader' } });
      const headers = { cookie: `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
      expect((await mine.inject({ method: 'GET', url: '/api/me', headers })).json().account.role).toBe('admin');
      const r = (await mine.inject({ method: 'GET', url: '/api/report', headers })).json() as ReportView;
      const [people] = [await db.select().from(accounts)], n = (k: string) => r.steps.find((s) => s.k === k)!.n;
      expect(r.people).toBe(people.length);
      expect(n('account')).toBe(people.length);
      expect(n('character')).toBeLessThan(people.length);
      expect(n('hunt')).toBe(0);
      expect(r.days).toHaveLength(14);
      // Guest and Counted had the game on their screen, and two of all came by a link
      expect(r.days[0]).toMatchObject({ day: '2026-12-02', fresh: 0, players: 1, back: 1, minutes: 1 });
      expect(r.days[1]).toMatchObject({ day: '2026-12-01', fresh: people.length, invited: people.filter((p) => p.invitedBy).length, players: 2, back: 0 });
      expect(r.days[1]!.links).toBeGreaterThan(0);
      expect(r.steps.every((s) => s.stopped === 0)).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/Reader|Counted|Host|Guest|[0-9a-f]{8}-/);
      t += 30 * DAY;
      const later = (await mine.inject({ method: 'GET', url: '/api/report', headers })).json() as ReportView;
      // everybody has stopped somewhere, and each at one step only
      expect(later.steps.reduce((sum, s) => sum + s.stopped, 0)).toBe(people.length);
    } finally {
      await mine.close();
    }
  });
});

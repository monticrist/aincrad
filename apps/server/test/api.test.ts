import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { DashboardResponse } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb, type DbHandle } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { characters, levelUpChoices } from '../src/db/schema.ts';
import { settleAccount, settleOverdue } from '../src/services/activity.ts';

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

describe('auth and authorization', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => { ctx = await setup(); });
  afterAll(async () => { await ctx.app.close(); await ctx.handle.close(); });

  it('rejects unauthenticated game requests', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/dashboard' });
    expect(res.statusCode).toBe(401);
    const post = await ctx.app.inject({ method: 'POST', url: '/api/characters', payload: { name: 'abc', startingWeapon: 'rapier' } });
    expect(post.statusCode).toBe(401);
  });

  it('rejects forged sessions and cross-origin mutations', async () => {
    const forged = await ctx.app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie: 'aincrad_session=forged' } });
    expect(forged.statusCode).toBe(401);
    const cookie = await login(ctx.app, 'origin-test');
    const res = await ctx.app.inject({
      method: 'POST', url: '/api/activity/stop', payload: {}, headers: { cookie, origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('reports the logged-in account and logs out', async () => {
    const cookie = await login(ctx.app, 'kirito-dev');
    const me = await req(ctx.app, cookie).get('/api/me');
    expect(me.json().account.displayName).toBe('kirito-dev');
    await req(ctx.app, cookie).post('/api/auth/logout');
    expect((await req(ctx.app, cookie).get('/api/dashboard')).statusCode).toBe(401);
  });

  it('refuses dev login when disabled and production misconfiguration', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', DEV_LOGIN: 'true', SESSION_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgres://x' } as NodeJS.ProcessEnv)).toThrow();
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40), DATABASE_URL: 'pglite://memory' } as NodeJS.ProcessEnv)).toThrow();
  });
});

describe('characters', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => { ctx = await setup(); });
  afterAll(async () => { await ctx.app.close(); await ctx.handle.close(); });

  it('creates a character with account ≠ character id and starting skills', async () => {
    const cookie = await login(ctx.app, 'a1');
    const res = await req(ctx.app, cookie).post('/api/characters', { name: '아스나', startingWeapon: 'rapier' });
    expect(res.statusCode).toBe(201);
    const d = res.json() as DashboardResponse;
    const me = (await req(ctx.app, cookie).get('/api/me')).json();
    expect(d.character!.id).not.toBe(me.account.id);
    expect(d.character!.level).toBe(1);
    expect(d.character!.skills.find((s) => s.skillId === 'rapier')!.slot).toBe(0);
    expect(d.character!.skills.find((s) => s.skillId === 'rapier')!.unlockedSwordSkills).toEqual(['linear']);
    expect(d.world.frontier).toBe(1);
  });

  it('allows only one living character per account', async () => {
    const cookie = await login(ctx.app, 'a2');
    expect((await req(ctx.app, cookie).post('/api/characters', { name: 'Alpha', startingWeapon: 'dagger' })).statusCode).toBe(201);
    const second = await req(ctx.app, cookie).post('/api/characters', { name: 'Beta', startingWeapon: 'mace' });
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('living_character_exists');
  });

  it('enforces the single-living rule in the database itself (race-safe)', async () => {
    const cookie = await login(ctx.app, 'a3');
    const d = (await req(ctx.app, cookie).post('/api/characters', { name: 'Gamma', startingWeapon: 'spear' })).json() as DashboardResponse;
    const [row] = await ctx.handle.db.select().from(characters).where(eq(characters.id, d.character!.id));
    await expect(ctx.handle.db.insert(characters).values({
      accountId: row!.accountId, name: 'Gamma2', startingWeapon: 'spear', attributes: row!.attributes,
      rngSeed: 1, hp: 10, maxHp: 10,
    })).rejects.toThrow();
  });

  it('rejects duplicate living names (case-insensitive) and invalid names', async () => {
    const cookie = await login(ctx.app, 'a4');
    const dup = await req(ctx.app, cookie).post('/api/characters', { name: 'alpha', startingWeapon: 'dagger' });
    expect(dup.json().error).toBe('name_taken');
    const bad = await req(ctx.app, cookie).post('/api/characters', { name: 'a b', startingWeapon: 'dagger' });
    expect(bad.json().error).toBe('invalid_name');
  });

  it('allows a new character after permanent death and never reactivates the dead one', async () => {
    const cookie = await login(ctx.app, 'a5');
    const first = (await req(ctx.app, cookie).post('/api/characters', { name: 'Fallen', startingWeapon: 'mace' })).json() as DashboardResponse;
    await ctx.handle.db.update(characters).set({ status: 'dead', diedAt: new Date(), hp: 0 }).where(eq(characters.id, first.character!.id));
    const d = (await req(ctx.app, cookie).get('/api/dashboard')).json() as DashboardResponse;
    expect(d.character).toBeNull();
    const next = await req(ctx.app, cookie).post('/api/characters', { name: 'Fallen', startingWeapon: 'rapier' });
    expect(next.statusCode).toBe(201);
    expect((next.json() as DashboardResponse).character!.id).not.toBe(first.character!.id);
    const [dead] = await ctx.handle.db.select().from(characters).where(eq(characters.id, first.character!.id));
    expect(dead!.status).toBe('dead');
  });
});

describe('idle training, level-ups and proficiency', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let api: ReturnType<typeof req>;
  beforeAll(async () => {
    ctx = await setup();
    const cookie = await login(ctx.app, 'trainer');
    api = req(ctx.app, cookie);
    await api.post('/api/characters', { name: 'Trainee', startingWeapon: 'oneHandedSword' });
  });
  afterAll(async () => { await ctx.app.close(); await ctx.handle.close(); });

  it('refuses to train an unslotted or unknown skill', async () => {
    expect((await api.post('/api/activity/start', { type: 'training', skillId: 'searching' })).statusCode).toBe(409);
    expect((await api.post('/api/activity/start', { type: 'training', skillId: 'rapier' })).statusCode).toBe(409);
  });

  it('progresses while the player is away and grows proficiency through use', async () => {
    const start = (await api.post('/api/activity/start', { type: 'training', skillId: 'oneHandedSword' })).json() as DashboardResponse;
    const attrsBefore = start.character!.attributes;
    ctx.clock.advance(60 * 3); // three hours away
    const d = (await api.get('/api/dashboard')).json() as DashboardResponse;
    const c = d.character!;
    expect(c.activity!.totals.bouts).toBe(180);
    expect(c.level).toBeGreaterThanOrEqual(3);
    expect(c.skills.find((s) => s.skillId === 'oneHandedSword')!.proficiency).toBeGreaterThan(20);
    // multiple levels → multiple pending choices; attributes untouched until chosen
    expect(c.pendingChoices.length).toBe(c.level - 1);
    expect(c.attributes).toEqual(attrsBefore);
  });

  it('does not regenerate growth options on refresh', async () => {
    const a = (await api.get('/api/dashboard')).json() as DashboardResponse;
    const b = (await api.get('/api/dashboard')).json() as DashboardResponse;
    expect(b.character!.pendingChoices).toEqual(a.character!.pendingChoices);
    for (const p of a.character!.pendingChoices) {
      expect(p.options).toHaveLength(3);
      expect(new Set(p.options.map((o) => o.value)).size).toBe(1);
    }
  });

  it('applies exactly one chosen package, oldest first, once', async () => {
    const d = (await api.get('/api/dashboard')).json() as DashboardResponse;
    const [first, second] = d.character!.pendingChoices;
    expect(second).toBeDefined();
    const outOfOrder = await api.post('/api/character/growth', { choiceId: second!.id, optionIndex: 0 });
    expect(outOfOrder.json().error).toBe('choice_order');
    const pkg = first!.options[1]!;
    const after = (await api.post('/api/character/growth', { choiceId: first!.id, optionIndex: 1 })).json() as DashboardResponse;
    for (const [k, v] of Object.entries(pkg.deltas)) {
      expect(after.character!.attributes[k as keyof typeof pkg.deltas]).toBe(d.character!.attributes[k as keyof typeof pkg.deltas] + (v ?? 0));
    }
    const again = await api.post('/api/character/growth', { choiceId: first!.id, optionIndex: 2 });
    expect(again.json().error).toBe('choice_resolved');
    const [row] = await ctx.handle.db.select().from(levelUpChoices).where(eq(levelUpChoices.id, first!.id));
    expect(row!.chosenIndex).toBe(1);
  });

  it('stops granting XP at the training cap', async () => {
    ctx.clock.advance(60 * 24 * 3);
    const c = ((await api.get('/api/dashboard')).json() as DashboardResponse).character!;
    expect(c.level).toBe(BALANCE.training.xpLevelCap);
    expect(c.activity!.xpCapped).toBe(true);
    expect(c.skills.find((s) => s.skillId === 'oneHandedSword')!.proficiency).toBeLessThanOrEqual(BALANCE.training.proficiencyCap);
  });

  it('another account cannot resolve this character’s choices', async () => {
    const d = (await api.get('/api/dashboard')).json() as DashboardResponse;
    const choice = d.character!.pendingChoices[0]!;
    const other = req(ctx.app, await login(ctx.app, 'intruder'));
    await other.post('/api/characters', { name: 'Intruder', startingWeapon: 'dagger' });
    const res = await other.post('/api/character/growth', { choiceId: choice.id, optionIndex: 0 });
    expect(res.statusCode).toBe(404);
  });

  it('stopping the activity ends progression', async () => {
    await api.post('/api/activity/stop');
    const before = ((await api.get('/api/dashboard')).json() as DashboardResponse).character!;
    ctx.clock.advance(600);
    const after = ((await api.get('/api/dashboard')).json() as DashboardResponse).character!;
    expect(after.activity).toBeNull();
    expect(after.skills).toEqual(before.skills);
  });
});

describe('settlement integrity', () => {
  it('concurrent settlements never double-apply rewards', async () => {
    const ctx = await setup();
    const api = req(ctx.app, await login(ctx.app, 'race'));
    await api.post('/api/characters', { name: 'Racer', startingWeapon: 'dagger' });
    await api.post('/api/activity/start', { type: 'training', skillId: 'dagger' });
    ctx.clock.advance(120);
    const me = (await api.get('/api/me')).json();
    // fire several settlements at once for the same instant
    await Promise.all(Array.from({ length: 5 }, () => settleAccount(ctx.handle.db, me.account.id, ctx.clock.now())));
    const c = ((await api.get('/api/dashboard')).json() as DashboardResponse).character!;
    expect(c.activity!.totals.bouts).toBe(120);
    const settledEvents = c.recentEvents.filter((e) => e.type === 'activity_settled');
    expect(settledEvents.reduce((s, e) => s + Number(e.payload.bouts), 0)).toBe(120);
    await ctx.app.close();
    await ctx.handle.close();
  });

  it('resumes offline progression after a server restart (on-disk database)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aincrad-'));
    const url = `pglite://${join(dir, 'db').replaceAll('\\', '/')}`;
    let handle: DbHandle | null = null;
    try {
      const first = await setup(url);
      const api = req(first.app, await login(first.app, 'restart'));
      await api.post('/api/characters', { name: 'Restarter', startingWeapon: 'spear' });
      await api.post('/api/activity/start', { type: 'training', skillId: 'spear' });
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
    } finally {
      await handle?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

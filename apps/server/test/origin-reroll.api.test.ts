import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { WEAPON_TYPES, type DashboardResponse, type OriginView, type WeaponType } from '@aincrad/shared';
import { BALANCE, ITEMS, STARTER_WEAPON, getSwordSkill } from '@aincrad/game-data';
import { originProfile, weaponImpactOf, weaponParry } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { characterOrigins, characters } from '../src/db/schema.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date('2026-12-01T00:00:00Z') });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function session(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  expect(res.statusCode).toBe(200);
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  return {
    cookie,
    get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
    post: (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }),
    origin: async () => {
      const r = await app.inject({ method: 'GET', url: '/api/characters/origin', headers: { cookie } });
      expect(r.statusCode).toBe(200);
      return r.json() as OriginView;
    },
  };
}

/** Reroll: the user decided on 2026-12-24 that a player may draw as often as they like (docs/CHARACTER_ORIGINS.md, 6). */
describe('drawing another profile', () => {
  it('works as often as asked, and the last one drawn is the character', async () => {
    const p = await session('reroll1');
    const seen = [await p.origin()];
    for (let i = 0; i < 12; i++) {
      const res = await p.post('/api/characters/origin');
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toMatch(/seed/i);
      const next = res.json() as OriginView;
      expect(await p.origin()).toEqual(next);
      seen.push(next);
    }
    expect(new Set(seen.map((o) => JSON.stringify(o.attributes))).size).toBe(seen.length);
    expect(new Set(seen.map((o) => o.draw)).size).toBe(seen.length);
    // Everyone's points are the same, however often one draws; abilities and dispositions are drawn together.
    expect(new Set(seen.map((o) => Object.values(o.attributes).reduce((a, b) => a + b, 0))).size).toBe(1);
    expect(new Set(seen.map((o) => o.features.join())).size).toBeGreaterThan(1);
    const last = seen.at(-1)!;
    const ch = ((await p.post('/api/characters', { name: 'Redrawn', startingWeapon: 'katana', origin: last.draw })).json() as DashboardResponse).character!;
    expect(ch.attributes).toEqual(last.attributes);
    expect(ch.features?.slice(0, 2)).toEqual(last.features);
  });

  it('takes nothing from the client, and draws for nobody else', async () => {
    const p = await session('reroll2'), other = await session('reroll3');
    const mine = await p.origin(), theirs = await other.origin();
    const res = await p.post('/api/characters/origin', { seed: 1, attributes: { strength: 40 }, account: 'reroll3' });
    expect(res.statusCode).toBe(200);
    const next = res.json() as OriginView;
    expect(next.attributes).not.toEqual(mine.attributes);
    expect(next.attributes).not.toEqual(originProfile(1).attributes);
    expect(await other.origin()).toEqual(theirs);
    expect((await app.inject({ method: 'POST', url: '/api/characters/origin', payload: {} })).statusCode).toBe(401);
  });

  it('never makes a character of a profile that is no longer pending', async () => {
    const p = await session('reroll4');
    const shown = await p.origin();
    const next = (await p.post('/api/characters/origin')).json() as OriginView; // another tab
    const stale = await p.post('/api/characters', { name: 'Surprise', startingWeapon: 'mace', origin: shown.draw });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toBe('origin_changed');
    expect(await p.origin()).toEqual(next);
    expect((await p.post('/api/characters', { name: 'Surprise', startingWeapon: 'mace', origin: 'not-a-draw' })).json().error).toBe('invalid_request');
    const made = await p.post('/api/characters', { name: 'Surprise', startingWeapon: 'mace', origin: next.draw });
    expect((made.json() as DashboardResponse).character!.attributes).toEqual(next.attributes);
  });

  it('is impossible beside a living character, and leaves nothing pending behind', async () => {
    const p = await session('reroll5');
    const made = ((await p.post('/api/characters', { name: 'Settled', startingWeapon: 'spear' })).json() as DashboardResponse).character!;
    const res = await p.post('/api/characters/origin');
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('living_character_exists');
    expect((await p.get('/api/characters/origin')).statusCode).toBe(409);
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, made.id));
    expect(row!.attributes).toEqual(made.attributes);
    expect(await handle.db.select().from(characterOrigins).where(eq(characterOrigins.accountId, row!.accountId))).toHaveLength(0);
  });

  // On the embedded database these run one after another; the check before a deployment runs them on a real PostgreSQL.
  it('at the same moment as creation gives the profile that was shown, or no character', async () => {
    for (let i = 0; i < 6; i++) {
      const p = await session(`rerollrace${i}`);
      const shown = await p.origin();
      const create = () => p.post('/api/characters', { name: `Racer${i}`, startingWeapon: 'dagger', origin: shown.draw });
      const draw = () => p.post('/api/characters/origin');
      const answers = await Promise.all(i % 2 ? [draw(), create(), draw()] : [create(), draw(), draw()]);
      expect(answers.every((a) => a.statusCode < 500)).toBe(true);
      const made = answers[i % 2]!;
      const dash = (await p.get('/api/dashboard')).json() as DashboardResponse;
      if (made.statusCode === 201) {
        expect(dash.character!.attributes).toEqual(shown.attributes);
        expect((await p.get('/api/characters/origin')).statusCode).toBe(409);
      } else {
        expect(made.json().error).toBe('origin_changed');
        expect(dash.character).toBeNull();
        expect((await p.origin()).draw).not.toBe(shown.draw);
      }
    }
  });

  it('may be pressed three times a second for a minute before it asks for patience', async () => {
    const p = await session('reroll6');
    const codes: number[] = [];
    for (let i = 0; i < 260; i++) codes.push((await p.post('/api/characters/origin')).statusCode);
    expect(codes.slice(0, 180).every((c) => c === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
});

it('describes the starting weapons as they are (ko.weaponBlurb)', async () => {
  const { recommendations } = await (await session('guide1')).origin();
  expect(Object.keys(recommendations[0]!.guide).sort()).toEqual(['features', 'statuses', 'traits']);
  const weapon = (w: WeaponType) => ITEMS[STARTER_WEAPON[w]]!.weapon!;
  const most = (f: (w: WeaponType) => number) => [...WEAPON_TYPES].sort((a, b) => f(b) - f(a))[0];
  expect(most((w) => -weapon(w).intervalMs)).toBe('dagger');
  expect(most((w) => -weapon(w).atk)).toBe('dagger');
  expect(most((w) => weapon(w).intervalMs)).toBe('battleAxe');
  expect(most((w) => weapon(w).atk)).toBe('battleAxe');
  expect(most(weaponImpactOf)).toBe('battleAxe');
  expect(most((w) => weaponParry({ weaponType: w }))).toBe('oneHandedSword');
  expect(most((w) => BALANCE.combat.reach[w])).toBe('spear');
  expect(most((w) => BALANCE.combat.occupancy.swing[w]!)).toBe('scythe');
  expect(Object.fromEntries(recommendations.map((r) => [r.weapon, getSwordSkill(r.early.skillId)!.effect.kind]))).toMatchObject({
    rapier: 'pierce', dagger: 'bleed', mace: 'armorBreak', spear: 'guardStance', greatsword: 'guardStance', scythe: 'bleed', curvedSword: 'evade', katana: 'opener',
  });
});

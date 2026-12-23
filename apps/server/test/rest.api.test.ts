import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { CampReportView, DashboardResponse, HuntingAreasResponse, HuntingPolicy } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, STARTER_KIT } from '@aincrad/game-data';
import { STARTING_POLICY, cellFragment, maxHpFor } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characterSkills, characters, inventoryItems } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { grantItem } from '../src/services/inventory.ts';
import { addObservations } from '../src/services/knowledge.ts';
import { makeState } from '../../../packages/game-engine/test/hunting-helpers.ts';

/** A48 on the server: what the player orders is what is stored and carried out, and what a camp uses leaves the pack. */
const config = loadConfig({
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const WEST = 'f1-west-field', BOUT = BALANCE.hunting.boutSeconds * 1000, R = BALANCE.hunting.rest;

let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

/** a hunter with a pinned build (attributes and traits): strong enough for the west field that a story of an hour is not cut short by a death */
async function hunter(name: string, opts: { hp?: number; stress?: number; items?: Record<string, number>; life?: Record<string, number> } = {}) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard?interest=stage')).json() as DashboardResponse;
  const { attributes } = makeState();
  const maxHp = maxHpFor(12, attributes);
  const [row] = await handle.db.update(characters).set({ level: 12, attributes, maxHp, hp: Math.round(maxHp * (opts.hp ?? 1)), rngSeed: 7 }).where(eq(characters.name, name)).returning();
  await handle.db.transaction(async (tx) => { for (const [id, n] of Object.entries(opts.items ?? {})) await grantItem(tx, row!.id, id, n); });
  let slot = 1;
  for (const [skillId, proficiency] of Object.entries(opts.life ?? {})) await handle.db.insert(characterSkills).values({ characterId: row!.id, skillId, proficiency, slot: ++slot });
  const hunt = async (policy: Partial<HuntingPolicy> = {}, seed = 4) => {
    const started = await post('/api/activity/start', { type: 'hunting', areaId: WEST, policy: { ...STARTING_POLICY, ...policy } });
    expect(started.statusCode).toBe(200);
    const [c] = await handle.db.select().from(characters).where(eq(characters.id, row!.id));
    // set after setting out: leaving the town settles what the town has healed
    await handle.db.update(characters).set({ hp: Math.round(maxHp * (opts.hp ?? 1)), familiarity: { ...c!.familiarity, psyche: { stress: opts.stress ?? 0 } } }).where(eq(characters.id, row!.id));
    await handle.db.update(activities).set({ rngState: seed }).where(eq(activities.characterId, row!.id));
  };
  const count = async (itemId: string) => (await handle.db.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, row!.id), eq(inventoryItems.itemId, itemId)))).reduce((n, i) => n + i.quantity, 0);
  return { id: row!.id, maxHp, get, post, dash, hunt, count };
}
const pass = (bouts: number) => { t += bouts * BOUT; };

describe('rests of a hunt (A48)', () => {
  it('gives a new character a rest line of its own, and no more than it always had to start with', async () => {
    const p = await hunter('rester1');
    expect((await p.dash()).character!.huntingPolicy).toMatchObject({ restAt: STARTING_POLICY.restAt, potionAt: 50 });
    expect(await p.count('healingPotion')).toBe(STARTER_KIT.potions);
    expect(await p.count('teleportCrystal')).toBe(0);
  });

  it('stores the rest line as given, still reads the three old rules, and refuses lines out of range', async () => {
    const p = await hunter('rester2');
    const start = (policy: object) => p.post('/api/activity/start', { type: 'hunting', areaId: WEST, policy });
    const { restAt: _, ...bare } = STARTING_POLICY;
    for (const bad of [{ ...bare, restAt: 95 }, { ...bare, restAt: -5 }, { ...bare, breakAt: 10 }, { ...bare, recoverIn: 'inn' }]) expect((await start(bad)).statusCode).toBe(400);
    expect((await start({ ...bare, restAt: 65, breakAt: null, recoverIn: 'town' })).statusCode).toBe(200);
    expect((await p.dash()).character!.activity!.policy).toMatchObject({ restAt: 65, breakAt: null, recoverIn: 'town' });
    expect((await p.dash()).character!.huntingPolicy).toMatchObject({ restAt: 65, breakAt: null, recoverIn: 'town' });
    // changed on the way, without stopping the hunt
    expect((await p.post('/api/hunting/policy', { policy: { ...bare, rest: 'full' } })).statusCode).toBe(200);
    expect((await p.dash()).character!.activity!.policy).toMatchObject({ rest: 'full' });
  });

  it('shows the hurt hunter settling in, then resting, then hunting again, and adds the time up', async () => {
    const p = await hunter('rester3', { hp: 0.5 });
    await p.hunt({ restAt: 80 }, 11);
    pass(1);
    const first = (await p.dash()).character!;
    expect(first.activity!.camp).toMatchObject({ reason: 'rest', settling: true, minutes: 0 });
    expect(first.activity!.stage!.bouts.at(-1)!.ev[0]).toMatchObject({ k: 'camp', why: 'rest', setup: R.setup });
    pass(R.setup);
    const second = (await p.dash()).character!;
    expect(second.activity!.camp).toMatchObject({ reason: 'rest', settling: false });
    expect(second.hp).toBeGreaterThan(first.hp);
    expect(second.activity!.stage!.bouts.at(-1)!.ev[0]).toMatchObject({ k: 'camp', why: 'rest' });
    expect(second.activity!.stage!.bouts.at(-1)!.ev[0]).not.toHaveProperty('setup');
    pass(12);
    const later = (await p.dash()).character!.activity!;
    expect(later.report!.camp!.rests).toBeGreaterThanOrEqual(1);
    const { hunting, settling, resting } = later.report!.camp!.minutes;
    expect(settling + resting).toBeGreaterThan(0);
    expect(hunting + settling + resting).toBeLessThanOrEqual(Math.ceil((3 + 12) * BOUT / 60_000) + 1);
  });

  it('cooks and fishes at a camp break: the pack pays, the catch stays, and the skill grows', async () => {
    const p = await hunter('camper1', { stress: 62, items: { boarMeat: 5 }, life: { cooking: 60, fishing: 60 } });
    await p.hunt({ breakAt: 60 }, 21);
    const meat = await p.count('boarMeat');
    pass(3);
    const camp = (await p.dash()).character!.activity!.camp!;
    expect(camp.reason).toBe('stress');
    // an hour later, in one go: the break is over and in the books
    pass(240);
    const d = (await p.dash()).character!;
    const report = d.activity!.report!.camp!;
    expect(report.breaks).toBeGreaterThanOrEqual(1);
    expect(report.cooked.map((x) => x.nameKo)).toContain('잔불 꼬치');
    expect(report.eaten.length).toBeGreaterThan(0);
    const [cooking] = await handle.db.select().from(characterSkills).where(and(eq(characterSkills.characterId, p.id), eq(characterSkills.skillId, 'cooking')));
    expect(cooking!.proficiency).toBeGreaterThan(60);
    // meat in the pack: what there was, and what the hunt brought in, less what went over the fire
    const dropped = d.activity!.report!.drops.find((x) => x.id === 'boarMeat')?.count ?? 0;
    const cooked = report.cooked.find((x) => x.nameKo === '잔불 꼬치')!.count;
    expect(await p.count('boarMeat')).toBeLessThan(meat + dropped);
    expect(await p.count('boarMeat')).toBeGreaterThanOrEqual(0);
    expect(cooked).toBeGreaterThanOrEqual(1);
    // the absence is summed up for the feed, by name
    const [event] = await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, p.id), eq(characterEvents.type, 'hunt_settled')));
    const told = (event!.payload as { camp: CampReportView }).camp;
    expect(told.minutes.resting).toBeGreaterThan(0);
    expect(told.cooked.map((x) => x.nameKo)).toContain('잔불 꼬치');
  });

  it('comes to the same whether the player watches or stays away', async () => {
    const run = async (name: string, steps: number[]) => {
      const p = await hunter(name, { hp: 0.6, stress: 55, items: { boarMeat: 6 }, life: { cooking: 40 } });
      await p.hunt({ restAt: 80 }, 77);
      for (const n of steps) { pass(n); await p.dash(); }
      const c = (await p.dash()).character!;
      return { hp: c.hp, xp: c.xp, level: c.level, col: c.col, stress: c.stress, camp: c.activity?.report?.camp, meat: await p.count('boarMeat'), skewers: await p.count('emberSkewer') };
    };
    expect(await run('watched1', [1, 2, 5, 12, 40, 60])).toEqual(await run('absent1', [120]));
  });

  it('says how safe a rest is on each ground, and of camp spots and water only what somebody has mapped', async () => {
    const p = await hunter('scoutless');
    const grounds = async () => Object.fromEntries(((await p.get('/api/hunting/areas')).json() as HuntingAreasResponse).areas.map((a) => [a.id, a.rest]));
    const before = await grounds();
    expect(before[WEST]).toEqual({ raids: 'rare', camp: false, water: false });
    expect(before['f1-horunka-forest']).toEqual({ raids: 'some', camp: false, water: false });
    expect(before['f1-labyrinth-outskirts']).toEqual({ raids: 'often', camp: false, water: false });
    const map = HUNTING_AREAS[WEST]!.map, at = (kind: string) => map.flatMap((row, y) => [...row].flatMap((c, x) => (c === kind ? [cellFragment(WEST, x, y)] : [])));
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    // seen once is not yet a spot to count on; surely mapped is
    await handle.db.transaction((tx) => addObservations(tx, row!.accountId, { [at('C')[0]!]: 1, [at('W')[0]!]: 40 }, 'test', new Date(t)));
    expect((await grounds())[WEST]).toEqual({ raids: 'rare', camp: false, water: true });
    await handle.db.transaction((tx) => addObservations(tx, row!.accountId, { [at('C')[0]!]: 40 }, 'test', new Date(t)));
    expect((await grounds())[WEST]).toEqual({ raids: 'rare', camp: true, water: true });
  });

  it('sends a strained hunter home only when told to go on without breaks', async () => {
    const limit = BALANCE.psyche.limit;
    const stays = await hunter('strain1', { stress: limit - 1 });
    await stays.hunt({}, 5);
    pass(1);
    expect((await stays.dash()).character!.activity).toMatchObject({ phase: 'hunting', camp: { reason: 'stress' } });
    const goes = await hunter('strain2', { stress: limit });
    await goes.hunt({ breakAt: null }, 5);
    pass(1);
    expect((await goes.dash()).character!.activity).toMatchObject({ phase: 'returning', camp: null });
  });
});

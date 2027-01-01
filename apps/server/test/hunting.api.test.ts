import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import type { DashboardResponse, HuntingAreaView, HuntingPolicy, KnowledgeResponse, ShopItemView, ShopResponse } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, MONSTERS, STARTER_WEAPON, getItem, getNpc } from '@aincrad/game-data';
const NPC_NAME = (id: string) => getNpc(id)!.nameKo;
import { createNpcCareer, Rng, maxHpFor, startingAttributes } from '@aincrad/game-engine';
import { area, makeState, singleClashSeed } from '../../../packages/game-engine/test/hunting-helpers.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { loadHuntState, settleOverdue } from '../src/services/activity.ts';
import { grantItem } from '../src/services/inventory.ts';
import { areaViews, estimateAreaRisk } from '../src/services/hunting.ts';
import { fieldKnowledge, knowledgeMap, mergeObservations } from '../src/services/knowledge.ts';
import { seedWorld } from '../src/db/seed.ts';
import { activities, characterEvents, characters, characterSkills, inventoryItems, npcCareers, worldFloors } from '../src/db/schema.ts';

const config = loadConfig({
  // This suite now creates some forty independent test accounts.
  AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

const SAFE: HuntingPolicy = { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced' };
const RECKLESS: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'aggressive' };

let t = new Date('2026-12-01T00:00:00Z').getTime();
const advance = (minutes: number) => { t += minutes * 60_000; };

let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string, weapon = 'oneHandedSword', origin?: number) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  const create = (n: string) => post('/api/characters', { name: n, startingWeapon: weapon });
  if (origin !== undefined) expect((await post('/api/dev/origin', { seed: origin })).statusCode).toBe(200);
  expect((await create(name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16))).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const areas = async () => ((await get('/api/hunting/areas')).json() as { areas: HuntingAreaView[] }).areas;
  return { get, post, create, dash, areas };
}

describe('starter kit, shop and equipment', () => {
  it('converts legacy HP proportionally once and leaves existing practice and XP intact', async () => {
    const p = await player('legacyhp');
    const ch = (await p.dash()).character!;
    const hp = ch.maxHp;
    await handle.db.update(characters).set({ level: 5, xp: 23, maxHp: hp + 100, hp: (hp + 100) / 2 }).where(eq(characters.id, ch.id));
    const migration = readFileSync(new URL('../drizzle/0007_endurance_hp.sql', import.meta.url), 'utf8');
    for (let n = 0; n < 2; n++) {
      await handle.db.execute(sql.raw(migration));
      const updated = (await p.dash()).character!;
      expect(updated).toMatchObject({ level: 5, xp: 23, maxHp: hp, hp: hp / 2, attributes: ch.attributes, practice: { ...ch.practice, budget: { used: 0, cap: 12 } } });
    }
  });

  it('new characters start with an equipped weapon, armor and potions', async () => {
    const p = await player('kit1');
    const d = await p.dash();
    const inv = d.character!.inventory;
    expect(inv.find((i) => i.equippedSlot === 'weapon')?.itemId).toBe('smallSword');
    expect(inv.find((i) => i.equippedSlot === 'armor')?.itemId).toBe('clothTunic');
    expect(inv.find((i) => i.itemId === 'healingPotion')?.quantity).toBe(3);
    expect(d.character!.huntingPolicy.disengageAt).toBeGreaterThan(0);
  });

  it('buys atomically and never lets Col go negative, even concurrently', async () => {
    const p = await player('shop1');
    const col0 = (await p.dash()).character!.col;
    // what supplies cost goes with how the town fares (A55)
    const price = ((await p.get('/api/shop')).json() as ShopResponse).items.find((i) => i.itemId === 'healingPotion')!.price;
    const ok = await p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 2 });
    expect(ok.statusCode).toBe(200);
    const d = ok.json() as DashboardResponse;
    expect(d.character!.col).toBe(col0 - 2 * price);
    expect(d.character!.inventory.find((i) => i.itemId === 'healingPotion')?.quantity).toBe(5);
    expect((await p.post('/api/shop/buy', { itemId: 'ironSword', quantity: 1 })).statusCode).toBe(409);
    expect((await p.post('/api/shop/buy', { itemId: 'boarMeat', quantity: 1 })).statusCode).toBe(404);
    // what is left pays for fewer than ten: 20 concurrent single-potion buys may succeed no more often than that
    const results = await Promise.all(Array.from({ length: 20 }, () => p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 1 })));
    const succeeded = results.filter((r) => r.statusCode === 200).length;
    const after = (await p.dash()).character!;
    expect(succeeded).toBe(Math.floor((col0 - 2 * price) / price));
    expect(after.col).toBe(col0 - (2 + succeeded) * price);
    expect(after.col).toBeGreaterThanOrEqual(0);
    expect(after.inventory.find((i) => i.itemId === 'healingPotion')?.quantity).toBe(5 + succeeded);
  });

  it('buys and sells once for one press, however often it is asked for', async () => {
    const p = await player('once');
    const pack = async () => { const c = (await p.dash()).character!, i = c.inventory.find((x) => x.itemId === 'healingPotion')!; return { col: c.col, id: i.id, n: i.quantity }; };
    const start = await pack(), buy = { itemId: 'healingPotion', quantity: 1, request: 'press-one' };
    // the answer to the first one was lost, and two impatient presses came after it
    for (const r of await Promise.all([1, 2, 3].map(() => p.post('/api/shop/buy', buy)))) expect(r.statusCode).toBe(200);
    const one = await pack();
    expect(one.n).toBe(start.n + 1);
    expect(one.col).toBeLessThan(start.col);
    expect((await p.post('/api/shop/buy', { ...buy, request: 'press-two' })).statusCode).toBe(200);
    expect(await pack()).toMatchObject({ n: one.n + 1, col: one.col - (start.col - one.col) });
    const sell = { inventoryId: one.id, quantity: 1, request: 'press-one' };
    for (let i = 0; i < 2; i++) expect((await p.post('/api/shop/sell', sell)).statusCode).toBe(200);
    expect((await pack()).n).toBe(one.n);
    // all that was left: the second time there is nothing to find any more, and it is still no failure
    const rest = { inventoryId: one.id, quantity: one.n, request: 'press-three' };
    for (let i = 0; i < 2; i++) expect((await p.post('/api/shop/sell', rest)).statusCode).toBe(200);
    expect((await p.dash()).character!.inventory.some((x) => x.itemId === 'healingPotion')).toBe(false);
  });

  it('equipping a new weapon type teaches its weapon skill', async () => {
    const p = await player('equip1');
    const d1 = (await (await p.post('/api/shop/buy', { itemId: 'thinRapier', quantity: 1 })).json()) as DashboardResponse;
    const rapier = d1.character!.inventory.find((i) => i.itemId === 'thinRapier')!;
    const d2 = (await p.post('/api/inventory/equip', { inventoryId: rapier.id })).json() as DashboardResponse;
    expect(d2.character!.inventory.find((i) => i.equippedSlot === 'weapon')?.itemId).toBe('thinRapier');
    expect(d2.character!.skills.some((s) => s.skillId === 'rapier')).toBe(true);
    // equipped items cannot be sold
    expect((await p.post('/api/shop/sell', { inventoryId: rapier.id, quantity: 1 })).statusCode).toBe(409);
  });

  it('the shop of a new floor sells its own line, worn from its level on (A42)', async () => {
    const p = await player('gear1');
    const { id } = (await p.dash()).character!;
    const shop = async () => ((await p.get('/api/shop')).json() as { items: ShopItemView[] }).items;
    const buy = (itemId: string) => p.post('/api/shop/buy', { itemId, quantity: 1 });
    await handle.db.update(characters).set({ col: 5000 }).where(eq(characters.id, id));
    // what a floor nobody has reached makes is neither sold nor named
    expect((await shop()).every((i) => (i.gear?.floor ?? 1) === 1)).toBe(true);
    expect((await buy('steelSword')).json().error).toBe('not_for_sale');
    const [f2] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 2));
    await handle.db.update(worldFloors).set({ state: 'open_unexplored' }).where(eq(worldFloors.floor, 2));
    try {
      expect((await p.post('/api/travel', { floor: 2 })).statusCode).toBe(200);
      const line = (await shop()).filter((i) => i.gear);
      expect(line.map((i) => i.gear!.floor)).toEqual(Array(11).fill(2));
      const inv = ((await buy('steelSword')).json() as DashboardResponse).character!.inventory;
      const steel = inv.find((i) => i.itemId === 'steelSword')!, held = inv.find((i) => i.equippedSlot === 'weapon')!;
      const equip = (inventoryId: string) => p.post('/api/inventory/equip', { inventoryId });
      const worn = async () => (await p.dash()).character!.inventory.find((i) => i.equippedSlot === 'weapon')?.itemId;
      await handle.db.update(characters).set({ level: steel.gear!.level - 1 }).where(eq(characters.id, id));
      expect((await equip(steel.id)).json().error).toBe('level_too_low');
      expect(await worn()).toBe(held.itemId);
      await handle.db.update(characters).set({ level: steel.gear!.level }).where(eq(characters.id, id));
      expect((await equip(steel.id)).statusCode).toBe(200);
      expect(await worn()).toBe('steelSword');
    } finally {
      await handle.db.update(worldFloors).set(f2!).where(eq(worldFloors.floor, 2));
    }
  });
});

// Keep timing and knowledge tests independent of rare triple ambushes.
/** Starting attributes are rolled at creation; pin them (and the growth seed) so a fixed hunt seed gives one outcome. */
async function fixCharacter(p: Awaited<ReturnType<typeof player>>, seed = FIXED_CHARACTER_SEED) {
  const id = (await p.dash()).character!.id;
  const attributes = startingAttributes('oneHandedSword', new Rng(seed));
  const maxHp = maxHpFor(1, attributes);
  await handle.db.update(characters).set({ attributes, hp: maxHp, maxHp, rngSeed: seed }).where(eq(characters.id, id));
}
const FIXED_CHARACTER_SEED = 11;

async function seedHunt(p: Awaited<ReturnType<typeof player>>, seed = 4242) {
  const id = (await p.dash()).character!.id;
  await handle.db.update(activities).set({ rngState: seed }).where(eq(activities.characterId, id));
}

describe('offline hunting', () => {
  it('commits a clash to the equipped weapon once across concurrent reads, and forbids field repairs', async () => {
    const p = await player('clash1');
    const ch = (await p.dash()).character!;
    const weapon = ch.inventory.find(i => i.equippedSlot === 'weapon')!;
    const armor = ch.inventory.find(i => i.equippedSlot === 'armor')!;
    expect(weapon.weapon?.durability).toBe(100);
    // A trained swordsman facing armed kobolds creates reciprocal impacts.
    // These are test-DB fixtures; production equipment and combat rules are untouched.
    const hero = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword' });
    // quartered in Tolbana, a short way from the labyrinth: the hunt starts at once instead of with a walk across the floor
    await handle.db.update(characters).set({ attributes: hero.attributes, hp: hero.hp, maxHp: hero.maxHp, rngSeed: 5, town: 'f1-tolbana' }).where(eq(characters.id, ch.id));
    await handle.db.update(inventoryItems).set({ itemId: 'ironSword' }).where(eq(inventoryItems.id, weapon.id));
    await handle.db.update(inventoryItems).set({ itemId: 'leatherCoat' }).where(eq(inventoryItems.id, armor.id));
    await handle.db.update(characterSkills).set({ proficiency: 90 })
      .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, 'oneHandedSword')));
    const start = await p.post('/api/activity/start', {
      type: 'hunting', areaId: 'f1-labyrinth-outskirts', acknowledgeRisk: true,
      policy: { ...RECKLESS, chain: ['slant'], defenseStyle: 'balanced' },
    });
    expect(start.statusCode).toBe(200);
    // The current persisted build, including innate traits, determines the combat sequence.
    // Find a real single-clash scenario without using durability as the selection criterion.
    const [current] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
    const [activity] = await handle.db.select().from(activities).where(eq(activities.characterId, ch.id));
    const loaded = await loadHuntState(handle.db, current!, activity!);
    expect(loaded).not.toBeNull();
    // R1.6b Phase D: a hunt started now runs on the shared combat foundations, and its saved state says so
    expect(activity!.state.combatRules).toBe('hunt-4');
    expect(loaded!.state.combatRules).toBe('hunt-4');
    const seed = singleClashSeed(loaded!.state, HUNTING_AREAS['f1-labyrinth-outskirts']!, activity!.params.policy!);
    await seedHunt(p, seed);
    t += 15000;
    const reads = await Promise.all([p.dash(), p.dash()]);
    for (const read of reads) {
      const c = read.character!;
      const contacts = c.activity!.stage!.bouts.flatMap(b => b.ev).filter(e => e.k === 'clash');
      expect(contacts).toHaveLength(1);
      expect(c.inventory.find(i => i.id === weapon.id)!.weapon?.durability).toBe(99);
    }
    const [persisted] = await handle.db.select().from(inventoryItems).where(eq(inventoryItems.id, weapon.id));
    expect(persisted!.durability).toBe(99);
    expect((await p.dash()).character!.inventory.find(i => i.id === weapon.id)!.weapon?.durability).toBe(99);
    expect((await p.post('/api/inventory/repair', { inventoryId: weapon.id })).json().error).toBe('not_in_town');
  });

  // ---- A58: weapons break
  /** a trained swordsman in Tolbana with a sword as worn as told, facing armed kobolds next door */
  async function swordsman(name: string, durability: number) {
    const p = await player(name), ch = (await p.dash()).character!;
    // far more HP than anybody has: these tests are about the weapon, and the kobolds must not end them first
    const hero = { ...makeState({ level: 12, prof: 90, armorDef: 4, weapon: 'ironSword' }), maxHp: 5000 };
    await handle.db.update(characters).set({ level: 12, attributes: hero.attributes, hp: hero.maxHp, maxHp: hero.maxHp, rngSeed: 5, town: 'f1-tolbana' }).where(eq(characters.id, ch.id));
    const weapon = ch.inventory.find((i) => i.equippedSlot === 'weapon')!;
    await handle.db.update(inventoryItems).set({ itemId: 'ironSword', durability }).where(eq(inventoryItems.id, weapon.id));
    await handle.db.update(characterSkills).set({ proficiency: 90 }).where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, 'oneHandedSword')));
    const hunt = (policy: Partial<HuntingPolicy>) => p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-labyrinth-outskirts', acknowledgeRisk: true,
      policy: { ...RECKLESS, chain: ['slant', 'basic'], defenseStyle: 'balanced', ...policy } });
    const feed = async (type: string) => (await handle.db.select().from(characterEvents).where(eq(characterEvents.characterId, ch.id))).filter((e) => e.type === type).map((e) => e.payload);
    /** on, a minute at a time and back at full HP, until something has happened */
    const until = async (done: () => Promise<boolean>) => {
      for (let i = 0; i < 240; i++) {
        t += 15_000 * 4;
        await handle.db.update(characters).set({ hp: hero.maxHp }).where(and(eq(characters.id, ch.id), eq(characters.status, 'alive')));
        await p.dash();
        if (await done()) return;
      }
      throw new Error('nothing happened');
    };
    return { p, id: ch.id, weapon, hunt, feed, until, me: async () => (await p.dash()).character! };
  }

  it('a weapon that breaks is gone for good, and the hunt goes on with one from the pack', async () => {
    const s = await swordsman('breaks1', 1);
    await handle.db.transaction((tx) => grantItem(tx, s.id, 'smallSword', 1));
    const spare = (await s.me()).inventory.find((i) => i.itemId === 'smallSword')!;
    expect((await s.hunt({ repairAt: 0 })).statusCode).toBe(200);
    await s.until(async () => (await s.feed('weapon_broke')).length > 0);
    expect((await s.feed('weapon_broke'))[0]).toMatchObject({ name: '아이언 소드', next: '스몰 소드' });
    const c = await s.me();
    expect(c.inventory.some((i) => i.id === s.weapon.id)).toBe(false);
    expect(c.inventory.find((i) => i.equippedSlot === 'weapon')?.id).toBe(spare.id);
    expect(c.activity?.type).toBe('hunting');
  });

  it('without another weapon the hunter flees to town with bare hands, and stays there', async () => {
    const s = await swordsman('breaks2', 1);
    expect((await s.hunt({ repairAt: 0 })).statusCode).toBe(200);
    await s.until(async () => (await s.feed('weapon_broke')).length > 0);
    let c = await s.me();
    expect(c.inventory.some((i) => i.weapon)).toBe(false);
    if (c.activity) expect(c.activity).toMatchObject({ phase: 'returning', weaponCall: 'unarmed' });
    await s.until(async () => !(await s.me()).activity);
    c = await s.me();
    expect((await s.feed('hunt_withdrawn'))[0]).toMatchObject({ reason: 'unarmed' });
    expect((await s.hunt({})).json().error).toBe('no_weapon');
  });

  it('nobody is stuck without a weapon: who cannot pay for one is given the simplest, once a day', async () => {
    const s = await swordsman('stuck', 30), ask = () => s.p.post('/api/inventory/basic-weapon', {});
    const poor = () => handle.db.update(characters).set({ col: BALANCE.weapon.lend.belowCol - 1 }).where(eq(characters.id, s.id));
    expect(BALANCE.weapon.lend.belowCol).toBe(getItem(STARTER_WEAPON.oneHandedSword)!.buy);
    await poor();
    expect((await ask()).json().error).toBe('weapon_not_needed');
    await handle.db.delete(inventoryItems).where(eq(inventoryItems.id, s.weapon.id));
    await handle.db.update(characters).set({ col: BALANCE.weapon.lend.belowCol }).where(eq(characters.id, s.id));
    expect((await ask()).json().error).toBe('weapon_not_needed');
    await poor();
    expect((await ask()).statusCode).toBe(200);
    const given = (await s.me()).inventory.find((i) => i.weapon)!;
    expect(given).toMatchObject({ itemId: 'smallSword', equippedSlot: 'weapon' });
    // selling it again and again is no way to earn
    await s.p.post('/api/inventory/unequip', { slot: 'weapon' });
    expect((await s.p.post('/api/shop/sell', { inventoryId: given.id, quantity: 1 })).statusCode).toBe(200);
    await poor();
    expect((await ask()).json().error).toBe('weapon_given_today');
    advance(24 * 60 + 1);
    expect((await ask()).statusCode).toBe(200);
  });

  it('goes home at the line, has the weapon repaired and hunts on; called back meanwhile, it stays', async () => {
    const s = await swordsman('repairs', 53);
    await handle.db.transaction((tx) => grantItem(tx, s.id, 'smallSword', 1, null, { durability: 7 }));
    expect((await s.hunt({ repairAt: 50 })).statusCode).toBe(200);
    await s.until(async () => (await s.me()).activity?.weaponCall === 'worn');
    expect((await s.me()).inventory.find((i) => i.id === s.weapon.id)!.weapon!.durability).toBeLessThanOrEqual(50);
    await s.until(async () => (await s.feed('weapon_repaired')).length > 0);
    const c = await s.me();
    expect(c.activity).toMatchObject({ type: 'hunting', weaponCall: null });
    expect(c.inventory.find((i) => i.itemId === 'smallSword')!.weapon!.durability).toBe(100);
    expect(c.inventory.find((i) => i.id === s.weapon.id)!.weapon!.durability).toBeGreaterThan(50);
    expect(await s.feed('hunt_withdrawn')).toHaveLength(0);
    // again, but now the player wants it back. Out on the ground first: worn on the doorstep, it would be repaired and gone again within the minute
    await s.until(async () => (await s.me()).activity?.phase === 'hunting');
    await handle.db.update(inventoryItems).set({ durability: 51 }).where(eq(inventoryItems.id, s.weapon.id));
    await s.until(async () => (await s.me()).activity?.weaponCall === 'worn');
    expect((await s.p.post('/api/activity/stop', {})).statusCode).toBe(200);
    await s.until(async () => !(await s.me()).activity);
    expect((await s.feed('hunt_withdrawn'))[0]).toMatchObject({ reason: 'player' });
    expect(await s.feed('weapon_repaired')).toHaveLength(1);
  });

  it('does not set out with a weapon at or under the line, nor with a used-up one from before', async () => {
    const s = await swordsman('wornOut', 20);
    expect((await s.hunt({})).json().error).toBe('weapon_worn');
    expect((await s.hunt({ repairAt: 19 })).statusCode).toBe(200);
    const o = await swordsman('usedUp', 0);
    expect((await o.hunt({ repairAt: 0 })).json().error).toBe('weapon_worn');
    expect((await o.p.post('/api/inventory/repair', { inventoryId: o.weapon.id })).statusCode).toBe(200);
    expect((await o.hunt({})).statusCode).toBe(200);
  });

  it('defers private hunts, sends committed deltas once, and never grants extra loot or mastery on replay', async () => {
    const p = await player('cursorCheck');
    // Replay assertions require a living hunter. Seed the starting stats as well as the encounter.
    const { attributes, hp, maxHp } = makeState({ attrs: { guarding: 16, evasion: 16 } });
    await handle.db.update(characters).set({ attributes, hp, maxHp }).where(eq(characters.name, 'cursorCheck'));
    const start = (await p.post('/api/activity/start', { type:'hunting', areaId:'f1-west-field', policy:RECKLESS })).json() as DashboardResponse;
    const id = start.character!.id;
    await seedHunt(p, 4242);
    t += 15_000;
    const [first, second] = await Promise.all([p.dash(),p.dash()]);
    const a = first.character!.activity!;
    expect(a.totals.bouts).toBe(1);
    expect(a.stage?.version).toBe(1);
    expect(a.stage!.bouts[0]!.encounterId).toContain(id);
    expect(second.character!.activity!.totals).toEqual(a.totals);
    const cursor = a.stage!.cursor!;
    const repeat = (await p.get('/api/dashboard?interest=stage&after='+cursor)).json() as DashboardResponse;
    expect(repeat.character!.activity!.stage!.bouts).toEqual([]);
    expect(repeat.character!.familiarity).toEqual(first.character!.familiarity);
    expect(repeat.character!.skills).toEqual(first.character!.skills);
    expect(repeat.character!.inventory).toEqual(first.character!.inventory);
    const summary = (await p.get('/api/dashboard?interest=summary')).json() as DashboardResponse;
    expect(summary.character!.activity!.stage).toBeNull();
    expect(summary.character!.activity!.report).toEqual(a.report);
    expect(JSON.stringify(summary)).not.toContain('rngState');
    expect((await p.dash()).character!.activity!.stage).toEqual(a.stage);
    advance(6);
    await settleOverdue(handle.db,new Date(t));
    const [row]=await handle.db.select().from(activities).where(eq(activities.characterId,id));
    expect(row!.checkpointAt.getTime()).toBe(cursor);
    expect(row!.state.trace).toBeUndefined();
  });

  it('commits offline death before a rejected change of activity', async () => {
    const p = await player('offlineFatal');
    // Pin the creation roll too, features included: now that a hunter recovers outside, a lucky build outlives this seed.
    const {attributes,hp,maxHp} = makeState();
    await handle.db.update(characters).set({attributes,hp,maxHp,rngSeed:11}).where(eq(characters.name,'offlineFatal'));
    const start = await p.post('/api/activity/start', {type:'hunting',areaId:'f1-labyrinth-outskirts',policy:RECKLESS,acknowledgeRisk:true});
    const id = start.json().character.id;
    await seedHunt(p,8);
    const departure=t;
    advance(480);
    expect((await p.post('/api/activity/start',{type:'training',skillId:'oneHandedSword'})).statusCode).toBeGreaterThanOrEqual(400);
    const [dead] = await handle.db.select().from(characters).where(eq(characters.id,id));
    expect(dead!.status).toBe('dead');
    expect(dead!.diedAt!.getTime()).toBeGreaterThan(departure);
    expect(dead!.diedAt!.getTime()).toBeLessThan(t);
    expect((await p.dash()).death?.characterId).toBe(id);
    advance(480);
    expect((await handle.db.select().from(characters).where(eq(characters.id,id)))[0]).toEqual(dead);
    expect(await handle.db.select().from(activities).where(eq(activities.characterId,id))).toHaveLength(0);
  });
  it('reveals only recorded facts, validates species and techniques, and saves a scouting exception', async () => {
    const p = await player('observer1', 'oneHandedSword', 3);
    // Pin the creation roll too. The same encounter seed with a random defence roll can kill the observer.
    const {attributes,hp,maxHp} = makeState();
    await handle.db.update(characters).set({attributes,hp,maxHp,rngSeed:11}).where(eq(characters.name,'observer1'));
    const policy = { ...SAFE, engage: 'scout' };
    const start = (value: object) => p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: value });
    const rule = { monsterId: 'frenzyBoar', mode: 'guard', swordSkillId: 'slant',
      timetable: { offsetMs: 250, chain: ['wait', 'slant', 'basic'] } };
    for (const monsterId of ['frenzyBoar', 'invented']) {
      expect((await start({ ...policy, monsterRules: [{ ...rule, monsterId }] })).json().error).toBe('monster_not_sighted');
    }
    expect((await start(policy)).statusCode).toBe(200);
    await seedHunt(p, 1);
    // Settle until the first sighting, before it can be verified (at most four bouts per minute).
    for (let i = 0; i < 5; i++) {
      advance(1);
      if ((await p.areas()).some((a) => a.knownMonsters.length)) break;
    }
    advance(3);
    const initial = await p.dash();
    const report = initial.character!.activity!.report!;
    expect(report.research.area.added + report.research.monster.added).toBe(report.newFragments);
    expect(report.research.area.observations).toBeGreaterThan(0);
    expect(report.research.monster.observations).toBeGreaterThan(0);
    expect(report.newFragments).toBeGreaterThan(0);
    expect(report.newFragments).toBe(initial.knowledge.fragments);
    const west = (await p.areas()).find((a) => a.id === 'f1-west-field')!;
    // two species live here: listed are the ones this hunter has met, and no other
    const [{ accountId }] = await handle.db.select().from(characters).where(eq(characters.name, 'observer1')) as [typeof characters.$inferSelect];
    const met = [...await knowledgeMap(handle.db, accountId, ['monster:'])].flatMap(([id]) => /^monster:(.+):sighted$/.exec(id)?.[1] ?? []);
    expect(met).toContain('frenzyBoar');
    expect(west.knownMonsters.map((m) => m.id).sort()).toEqual(met.sort());
    const facts = west.knownMonsters.flatMap((m) => m.facts);
    expect(facts.some((f) => f.category === 'interval')).toBe(true);
    expect(facts.every((f) => f.state !== 'unknown')).toBe(true);
    const update = (value: object) => p.post('/api/hunting/policy', { policy: { ...policy, monsterRules: [value] } });
    expect((await update({ ...rule, monsterId: 'forestWolf' })).json().error).toBe('monster_not_sighted');
    expect((await update({ ...rule, swordSkillId: 'unavailable' })).json().error).toBe('sword_skill_unavailable');
    expect((await update({ ...rule, timetable: { offsetMs: 0, chain: ['vertical'] } })).json().error).toBe('sword_skill_unavailable');
    expect((await update(rule)).statusCode).toBe(200);
    await seedHunt(p, 1);
    advance(1);
    const ch = (await p.dash()).character!;
    expect(ch.huntingPolicy.monsterRules).toEqual([rule]);
    expect(ch.activity!.policy?.monsterRules).toEqual([rule]);
    expect(ch.activity!.report!.newFragments).toBeGreaterThanOrEqual(report.newFragments);
    expect(report.upgradedFragments).toBeGreaterThan(0);
    expect(ch.activity!.report!.upgradedFragments).toBeGreaterThanOrEqual(report.upgradedFragments);
    expect(ch.activity!.report!.kills.length).toBeGreaterThan(0);
    const timetables = {
      1: { when: 'default', offsetMs: 0, chain: ['basic'] },
      3: { when: 'surrounded', offsetMs: 250, chain: ['wait', 'slant'], gapsMs: [750] },
    };
    const save = (plans: object) => p.post('/api/hunting/policy', { saveOnly: true, policy: {
      ...SAFE, monsterRules: [{ monsterId: rule.monsterId, timetables: plans }],
    } });
    expect((await save(timetables)).json().error).toBe('activity_busy');
    await p.post('/api/activity/stop');
    // A recall starts the return journey. Only a hunter back in town can use save-only.
    advance(5);
    expect((await p.dash()).character!.activity).toBeNull();
    expect((await save({ 2: { when: 'cue:acidSpit:prepare', chain: ['basic'], offsetMs: 0 } })).json().error).toBe('condition_unavailable');
    expect((await save({ 3: { when: 'off', chain: ['vertical'], offsetMs: 0 } })).json().error).toBe('sword_skill_unavailable');
    expect((await save(timetables)).statusCode).toBe(200);
    const saved = (await p.dash()).character!;
    expect(saved.huntingPolicy.monsterRules?.[0]?.timetables).toEqual(timetables);
    expect(saved.activity).toBeNull();
  });

  it('area list never leaks unobserved monster data', async () => {
    const p = await player('fog1');
    const res = await p.get('/api/hunting/areas');
    const body = res.body;
    for (const secret of ['frenzyBoar', 'ruinKobold', 'nepenthes', 'forestWolf', 'heavyCleave', '"hp"', '"atk"']) {
      expect(body).not.toContain(secret);
    }
    const areas = (res.json() as { areas: HuntingAreaView[] }).areas;
    expect(areas.every((a) => a.knownMonsters.length === 0 && !a.visited)).toBe(true);
    expect(areas.find((a) => a.id === 'f1-labyrinth-outskirts')?.risk).toBe('high');
  });

  it('requires acknowledging risk for dangerous areas and validates policies', async () => {
    const p = await player('risk1');
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-labyrinth-outskirts', policy: SAFE })).statusCode).toBe(409);
    expect((await p.post('/api/activity/start', {
      type: 'hunting', areaId: 'f1-west-field', policy: { ...SAFE, retreatAt: 60, disengageAt: 30 },
    })).statusCode).toBe(400);
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'nowhere', policy: SAFE })).statusCode).toBe(404);
  });

  it('stores Sword Skill usage, low-HP override and per-technique weights', async () => {
    const p = await player('skills1');
    const bad = (policy: object) => p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy });
    expect((await bad({ ...SAFE, swordSkills: 'always' })).statusCode).toBe(400);
    expect((await bad({ ...SAFE, lowHpSwordSkills: 'maybe' })).statusCode).toBe(400);
    expect((await bad({ ...SAFE, swordSkillWeights: { slant: 'lots' } })).statusCode).toBe(400);
    const policy = { ...SAFE, swordSkills: 'opportunistic', lowHpSwordSkills: 'none', swordSkillWeights: { slant: 'often' } };
    const d = (await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy })).json() as DashboardResponse;
    expect(d.character!.huntingPolicy).toMatchObject(policy);
    await p.post('/api/activity/stop');
  });

  it('changes the running hunt\'s doctrine from now on, after settling elapsed time', async () => {
    const p = await player('retune1');
    await fixCharacter(p);
    expect((await p.post('/api/hunting/policy', { policy: SAFE })).json().error).toBe('not_hunting');
    await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE });
    await seedHunt(p);
    advance(0.5);
    const next = { ...SAFE, defenseStyle: 'guard', engage: 'weakOnly', rest: 'mid', swordSkills: 'aggressive' };
    expect((await p.post('/api/hunting/policy', { policy: { ...next, retreatAt: 60, disengageAt: 30 } })).statusCode).toBe(400);
    const d = (await p.post('/api/hunting/policy', { policy: next })).json() as DashboardResponse;
    const a = d.character!.activity!;
    expect(a.totals.bouts).toBe(2); // the first 30 seconds were settled under the old policy
    expect(a.policy).toMatchObject(next);
    expect(d.character!.huntingPolicy).toMatchObject(next);
    expect(d.character!.recentEvents.some((e) => e.type === 'hunt_policy_changed')).toBe(true);
  });

  it('progresses while away, records knowledge, and stays in the field until recalled', async () => {
    const p = await player('hunt1');
    await fixCharacter(p);
    const start = await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE });
    expect(start.statusCode).toBe(200);
    expect((await p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 1 })).statusCode).toBe(409); // not in town
    // cannot teleport to another area or into training without walking back first
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-horunka-forest', policy: SAFE, acknowledgeRisk: true })).statusCode).toBe(409);
    await seedHunt(p);
    advance(1);
    const d = await p.dash();
    const a = d.character!.activity!;
    expect(a.type).toBe('hunting');
    expect(a.totals.bouts).toBe(4); // 15 s hunting bouts
    expect(a.report!.kills.reduce((s, k) => s + k.count, 0)).toBeGreaterThan(0);
    expect(a.report!.kills[0]!.nameKo).toBeTruthy();
    expect(a.report!.predictedEvades).toBeGreaterThanOrEqual(0);
    const { points, limits } = d.character!.practice;
    expect(points.reaction).toBeGreaterThan(0);
    expect(points.positioning).toBeUndefined();
    expect(limits.proficiency).toBe(1000);
    expect(a.report!.practice.find((v) => v.key === 'reaction')!.gain).toBe(points.reaction);
    expect((await p.dash()).character!.practice.points).toEqual(points);
    const f = d.character!.familiarity;
    expect(f.use.find((s) => s.id === 'oneHandedSword')!.seen).toBeGreaterThan(0);
    expect(f.face.find((s) => s.id === 'fangs')!.seen).toBeGreaterThan(0);
    expect(f.face.some((s) => s.id === 'axe')).toBe(false);
    expect((await p.dash()).character!.familiarity).toEqual(f);
    expect(d.character!.xp + d.character!.level).toBeGreaterThan(1);
    expect(d.knowledge.fragments).toBeGreaterThanOrEqual(2);
    const area = (await p.areas()).find((x) => x.id === 'f1-west-field')!;
    expect(area.visited).toBe(true);
    expect(area.knownMonsters.map((m) => m.id)).toContain('frenzyBoar');
    // battle playback: recent bouts with server-resolved names only
    const stage = a.stage!;
    expect(stage.boutMs).toBe(15_000);
    expect(stage.scene).toBe('meadow');
    expect(stage.bouts.length).toBeGreaterThan(0);
    const enc = stage.bouts.flatMap((b) => b.ev).find((e) => e.k === 'enc');
    const living = HUNTING_AREAS['f1-west-field']!.spawns.map((s) => MONSTERS[s.monsterId]!);
    if (enc && enc.k === 'enc') expect(living.map((m) => m.nameKo)).toContain(enc.name);
    for (const m of living) expect(JSON.stringify(stage)).not.toContain(m.id);
    // per-attack results: basic attacks first, every count consistent
    const atk = a.report!.attacks;
    expect(atk[0]!.id).toBeNull();
    expect(atk[0]!.nameKo).toBe('기본 공격');
    for (const x of atk) expect(x.landed).toBeLessThanOrEqual(x.uses);
    // affinity: only the attack types this character actually used appear in the encyclopedia, and an untried
    // type never does (the slot list says nothing about the monster)
    const kn = (await p.get('/api/knowledge')).json() as KnowledgeResponse;
    const boar = kn.monsters.find((m) => m.id === 'frenzyBoar')!;
    const aff = boar.slots.filter((x) => x.category === 'affinity');
    expect(aff.map((x) => x.key)).toContain('affinity-slash');
    expect(aff.some((x) => x.key === 'affinity-strike')).toBe(false);
    // "효과적 / 잘 안 들어감" is shown only for a known strong or weak affinity; boars take cuts normally, so never here
    expect(stage.bouts.flatMap((b) => b.ev).some((e) => e.k === 'hit' && e.aff !== undefined)).toBe(false);

    // Recall walks back (still simulated) rather than teleporting.
    const stop = (await p.post('/api/activity/stop')).json() as DashboardResponse;
    expect(stop.character!.activity?.phase).toBe('returning');
    await seedHunt(p, 2); // isolate a successful walk home from the ambush/death cases
    advance(10);
    const back = await p.dash();
    expect(back.character!.activity).toBeNull();
    expect(back.character!.hp).toBe(back.character!.maxHp);
    expect(back.character!.familiarity.face.find((s) => s.id === 'fangs')!.seen)
      .toBeGreaterThanOrEqual(f.face.find((s) => s.id === 'fangs')!.seen);
    expect(back.character!.recentEvents.some((e) => e.type === 'hunt_withdrawn')).toBe(true);
  });
});

describe('permanent death', () => {
  it('kills the character permanently, keeps account knowledge, and summarizes what was lost', async () => {
    const p = await player('doom1');
    // it lives a short way from the labyrinth; from the city it might fall on the road, before it ever saw the place
    await handle.db.update(characters).set({ town: 'f1-tolbana' }).where(eq(characters.name, 'doom1'));
    const start = await p.post('/api/activity/start', {
      type: 'hunting', areaId: 'f1-labyrinth-outskirts', policy: RECKLESS, acknowledgeRisk: true,
    });
    expect(start.statusCode).toBe(200);
    let d: DashboardResponse | null = null;
    for (let i = 0; i < 40; i++) {
      advance(60);
      d = await p.dash();
      if (!d.character) break;
      // Even reckless orders can end in a flight home (Phase 12); the player sends the character back out.
      if (!d.character.activity) {
        await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-labyrinth-outskirts', policy: RECKLESS, acknowledgeRisk: true });
      }
    }
    expect(d!.character).toBeNull();
    const death = d!.death!;
    expect(death).not.toBeNull();
    expect(death.cause.monsterName).toBeTruthy();
    expect(death.lost.items.length).toBeGreaterThan(0);
    expect(death.retained.fragments).toBeGreaterThan(0);
    expect(death.finalLog.length).toBeGreaterThan(0);

    const [dead] = await handle.db.select().from(characters).where(eq(characters.id, death.characterId));
    expect(dead!.status).toBe('dead');
    expect(dead!.hp).toBe(0);
    expect(await handle.db.select().from(inventoryItems).where(eq(inventoryItems.characterId, death.characterId))).toHaveLength(0);
    // the dead character can take no actions
    expect((await p.post('/api/activity/stop')).statusCode).toBe(404);

    // acknowledge → new character; knowledge carried over, inventory fresh
    expect((await p.post('/api/death/acknowledge')).statusCode).toBe(200);
    expect((await p.dash()).death).toBeNull();
    expect((await p.create('doom2')).statusCode).toBe(201);
    const fresh = await p.dash();
    expect(fresh.character!.level).toBe(1);
    const { use, face, pattern } = fresh.character!.familiarity;
    expect([...use, ...face, ...pattern].every((s) => s.seen === 0 && s.rating === 1)).toBe(true);
    expect(fresh.character!.skills.flatMap((s) => s.swordMastery).every((s) => s.uses === 0 && s.rating === 1)).toBe(true);
    expect(face.some((s) => s.id === 'axe')).toBe(false);
    expect(fresh.knowledge.fragments).toBe(death.retained.fragments);
    const known = (await p.areas()).find((a) => a.id === 'f1-labyrinth-outskirts')!;
    expect(known.visited).toBe(true);
    expect(known.knownMonsters.length).toBeGreaterThan(0);
  });
});

describe('party hunting (A30)', () => {
  it('hired NPCs and party members hunting the same area fight alongside, with hate, Switch and shared kills', async () => {
    // Pin innate features as well as attributes. They can alter the opening and hate transfer.
    const lead = await player('partyHunt1', 'oneHandedSword', 1);
    const mate = await player('partyHunt2', 'oneHandedSword', 2);
    const { attributes, hp, maxHp } = makeState();
    for (const name of ['partyHunt1','partyHunt2']) {
      await handle.db.update(characters).set({ attributes, hp, maxHp }).where(eq(characters.name, name));
    }
    expect((await lead.post('/api/party', { name: '사냥조', role: 'striker' })).statusCode).toBe(200);
    expect((await lead.post('/api/party/hire', { npcId: 'npc-tank-1' })).statusCode).toBe(200);
    const partyId = ((await lead.get('/api/party')).json() as { party: { id: string } }).party.id;
    expect((await mate.post(`/api/party/${partyId}/join`, { role: 'support' })).statusCode).toBe(200);
    // The mate hunts elsewhere: only the NPC joins the leader.
    await mate.post('/api/activity/start', { type: 'hunting', areaId: 'f1-horunka-forest', policy: { ...SAFE, engage: 'scout', scoutFocus: 'area' } });
    await mate.post('/api/activity/stop');
    advance(3); // finish the walk home before starting the leader's expedition
    await lead.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { ...SAFE, chain: ['slant', 'basic'] } });
    await seedHunt(lead);
    let a = (await lead.dash()).character!.activity!;
    expect(a.companions.map((c) => c.name)).toEqual(['바렌']);
    // Now the mate hunts the same area too.
    await mate.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE });
    await seedHunt(mate, 3);
    await seedHunt(lead);
    advance(1);
    a = (await lead.dash()).character!.activity!;
    expect(a.companions.map((c) => c.kind).sort()).toEqual(['npc', 'player']);
    const r = a.report!;
    expect(r.allyShare).toBeGreaterThan(0);
    expect(r.aimedAtMe).not.toBeNull();
    expect(r.switches).toBeGreaterThan(0);
    const ev = a.stage!.bouts.flatMap((b) => b.ev);
    expect(ev.some((e) => e.k === 'ally')).toBe(true);
    expect(ev.some((e) => e.k === 'hate')).toBe(true);
    expect(ev.some((e) => e.k === 'wind')).toBe(true);
    expect(a.stage!.bouts.some((b) => b.party?.length === 2)).toBe(true);
    const group = (await lead.get('/api/party')).json().party;
    const memberId = group.members.find((m: {isMe:boolean})=>m.isMe).id;
    const url = '/api/party/members/'+memberId+'/stage';
    const view = await mate.get(url);
    expect(view.statusCode).toBe(200);
    const shared = view.json() as import('@aincrad/shared').StageView;
    expect(shared.bouts.map(b=>b.encounterId)).toEqual(a.stage!.bouts.map(b=>b.encounterId));
    expect(shared.bouts.flatMap(b=>b.ev.map(e=>[e.k,e.t]))).toEqual(ev.map(e=>[e.k,e.t]));
    expect(view.body).not.toMatch(/rngState|pc:|frenzyBoar/);
    expect((await mate.get(url+'?after='+shared.cursor)).json().bouts).toEqual([]);
    const stranger = await player('partyObserver');
    expect((await stranger.get(url)).statusCode).toBe(404);
    expect((await lead.dash()).character!.activity!.totals).toEqual(a.totals);
    // Moves of sighted monsters (A29): only seen moves, precision by confidence.
    const field = (await lead.areas()).find((x) => x.id === 'f1-west-field')!;
    const boar = field.knownMonsters.find((m) => m.id === 'frenzyBoar')!;
    const basic = boar.moves.find((m) => m.key === 'basic')!;
    expect(basic.patternKo).toBe('찌르기');
    for (const m of field.knownMonsters.flatMap((x) => x.moves)) {
      if (m.state === 'observed') expect(m.windupMs).toBeNull();
    }
    // the charge cannot be broken; once tested enough the view says so, never "yes"
    expect(boar.moves.find((m) => m.nameKo === '돌진')?.breakable ?? null).not.toBe('yes');
    expect(boar.moves.length).toBe(1 + boar.abilities.length);
    await lead.post('/api/activity/stop');
    await mate.post('/api/activity/stop');
  });

  it('rejects a technique chain naming an unknown technique', async () => {
    const p = await player('chainBad1');
    const res = await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { ...SAFE, chain: ['slant', 'notASkill'] } });
    expect(res.statusCode).toBe(400);
  });
});

describe('stress persistence (Phase 12)', () => {
  it('stress eases with time in town, carries into the hunt, and is kept across settlements until the next rest', async () => {
    const p = await player('stressed1');
    await fixCharacter(p);
    const ch = (await p.dash()).character!;
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
    // Arrived in town an hour ago with 60 stress; a sturdy character so the hunt itself is not the subject.
    await handle.db.update(characters).set({
      level: 10, hp: 5000, maxHp: 5000, familiarity: { ...row!.familiarity, psyche: { stress: 60, safeSince: t - 60 * 60_000 } },
    }).where(eq(characters.id, ch.id));
    const rested = 60 - BALANCE.psyche.relief.townPerHour;
    const view = (await p.dash()).character!;
    expect(view.hp).toBe(view.maxHp); // full HP did not reset stress
    expect(view.stress).toBeCloseTo(rested, 1);

    // Leaving town applies the rest so far and stops the town clock.
    const started = await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE });
    expect(started.statusCode).toBe(200);
    const read = async () => (await handle.db.select().from(characters).where(eq(characters.id, ch.id)))[0]!;
    expect((await read()).familiarity.psyche).toEqual({ stress: rested });

    // Time in the field is settled, not rested: stress never falls as it would in town.
    advance(10);
    const hunting = await p.dash();
    expect(hunting.character!.status).toBe('alive');
    expect(hunting.character!.activity?.type).toBe('hunting');
    const inField = (await read()).familiarity.psyche!;
    expect(inField.safeSince).toBeUndefined();
    expect(inField.stress).toBeGreaterThanOrEqual(rested);
    expect(hunting.character!.activity?.report?.psyche?.stressGained).toBeGreaterThan(0);

    // Back in town, the rest clock starts at the arrival.
    await p.post('/api/activity/stop');
    advance(30);
    const home = await p.dash();
    expect(home.character!.activity).toBeNull();
    const arrived = (await read()).familiarity.psyche!;
    expect(arrived.safeSince).toBeTypeOf('number');
    expect(arrived.safeSince!).toBeLessThanOrEqual(t);
    expect(home.character!.stress!).toBeLessThan(arrived.stress);
  });
});

describe('hired companions under stress (Phase 13)', () => {
  it('a hired NPC past its stress limit asks to rest instead of going out, and the request is kept for the expedition', async () => {
    const p = await player('restReq1');
    await fixCharacter(p);
    // The subject is the companion, not the hunt: a character that cannot die during it.
    await handle.db.update(characters).set({ level: 10, hp: 5000, maxHp: 5000 }).where(eq(characters.name, 'restReq1'));
    expect((await p.post('/api/party', { name: '휴식요청', role: 'striker' })).statusCode).toBe(200);
    expect((await p.post('/api/party/hire', { npcId: 'npc-tank-1' })).statusCode).toBe(200);
    const [row] = await handle.db.select().from(npcCareers).where(eq(npcCareers.npcId, 'npc-tank-1'));
    const original = row!.career;
    const strained = { ...original, hunt: { ...original.hunt, familiarity: { ...original.hunt.familiarity, psyche: { stress: BALANCE.psyche.npcRestAbove + 20 } } } };
    await handle.db.update(npcCareers).set({ career: strained }).where(eq(npcCareers.npcId, 'npc-tank-1'));
    try {
      const started = await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE });
      expect(started.statusCode).toBe(200);
      const d = await p.dash();
      expect(d.character!.activity!.companions.map((c) => c.name)).not.toContain(NPC_NAME('npc-tank-1'));
      expect(d.character!.recentEvents.some((e) => e.type === 'npc_rest_requested')).toBe(true);
      const [act] = await handle.db.select().from(activities).where(eq(activities.characterId, d.character!.id));
      expect(act!.state.restingAllies).toEqual(['npc:npc-tank-1']);
      // It stays out for this expedition even once its own career has rested.
      await handle.db.update(npcCareers).set({ career: original }).where(eq(npcCareers.npcId, 'npc-tank-1'));
      await seedHunt(p);
      advance(2);
      const later = await p.dash();
      expect(later.character!.activity!.companions.map((c) => c.name)).not.toContain(NPC_NAME('npc-tank-1'));
    } finally {
      await handle.db.update(npcCareers).set({ career: original }).where(eq(npcCareers.npcId, 'npc-tank-1'));
      await p.post('/api/activity/stop');
    }
  });

  it('a hired NPC worn out on the hunt rests at camp with the player, and goes home, once, where there is to be no camp', async () => {
    const key = 'npc:npc-support-1', p = await player('restReq2');
    await fixCharacter(p);
    await handle.db.update(characters).set({ level: 10, hp: 5000, maxHp: 5000 }).where(eq(characters.name, 'restReq2'));
    expect((await p.post('/api/party', { name: '야영', role: 'striker' })).statusCode).toBe(200);
    expect((await p.post('/api/party/hire', { npcId: 'npc-support-1' })).statusCode).toBe(200);
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE })).statusCode).toBe(200);
    const id = (await p.dash()).character!.id;
    const read = async () => (await handle.db.select().from(activities).where(eq(activities.characterId, id)))[0]!;
    const asked = async () => (await p.dash()).character!.recentEvents.filter((e) => e.type === 'npc_rest_requested').length;
    const together = async () => (await p.dash()).character!.activity!.companions.map((c) => c.name).includes(NPC_NAME('npc-support-1'));
    const tire = async () => {
      const act = await read();
      await handle.db.update(activities).set({ rngState: 4242, state: { ...act.state, allyStress: { [key]: BALANCE.psyche.npcRestAbove + 5 } } }).where(eq(activities.characterId, id));
    };
    // the player's settings allow a break: the companion gets one, however far past its limit a fight has taken it
    await tire();
    for (let i = 0; i < 8; i++) { advance(0.25); expect(await together()).toBe(true); }
    expect((await read()).state.camp).toMatchObject({ reason: 'stress' });
    expect(await asked()).toBe(0);
    // and what it has got over is kept to the last digit between two settlements
    const { [key]: before } = (await read()).state.allyStress!;
    advance(0.25);
    await p.dash();
    expect(before! - (await read()).state.allyStress![key]!).toBeCloseTo(BALANCE.psyche.relief.hiddenRestBout * (1 + BALANCE.psyche.camp.watch), 6);

    // no breaks from here on: it leaves after the next round, is said to have left, and is not taken along again
    expect((await p.post('/api/hunting/policy', { policy: { ...SAFE, breakAt: null } })).statusCode).toBe(200);
    await tire();
    for (let i = 0; i < 4; i++) { advance(0.25); expect(await together()).toBe(false); }
    expect((await read()).state.restingAllies).toEqual([key]);
    expect(await asked()).toBe(1);
    await p.post('/api/activity/stop');
  });
});


describe('floor progression and existing saves', () => {
  it('enforces trail discovery on the map, hunt list and direct entry, and requires fruit intelligence', async () => {
    const p = await player('trailfinder');
    const id = (await p.dash()).character!.id;
    const owner = (await handle.db.select().from(characters).where(eq(characters.id, id)))[0]!.accountId;
    const reveal = (facts: Record<string, number>) => handle.db.transaction(tx => mergeObservations(tx, owner, facts, 'hunting', new Date(t)));
    const ids = async () => (await p.areas()).map(a => a.id);
    const start = (areaId: string, policy: HuntingPolicy = SAFE) => p.post('/api/activity/start', { type: 'hunting', areaId, policy, acknowledgeRisk: true });
    const target = 'f1-wind-grassland';
    expect(await ids()).not.toContain(target);
    expect((await start(target)).statusCode).toBe(404);
    expect((await start('f1-horunka-forest', { ...SAFE, fruitResponse: 'precise' })).statusCode).toBe(400);
    await reveal({ 'map:f1-west-field:0.0': 3, 'map:f1-west-field:1.0': 1, 'map:f1-west-field:2.0': 1 });
    expect(await ids()).not.toContain(target);
    await reveal({ 'map:f1-west-field:visited': 1, 'map:f1-horunka-forest:visited': 1 });
    expect(await ids()).toContain(target);
    expect(await ids()).not.toContain('f1-nepent-grove');
    const map = async () => ((await p.get('/api/knowledge')).json() as KnowledgeResponse).areas.map(a => a.id);
    expect(await map()).toContain(target);
    expect(await map()).not.toContain('f1-nepent-grove');
    await reveal({ 'map:f1-horunka-forest:0.0': 1, 'map:f1-horunka-forest:1.0': 1,
      'map:f1-horunka-forest:2.0': 1, 'map:f1-horunka-forest:3.0': 1,
      'monster:littleNepenthes:sighted': 1, 'monster:littleNepenthes:ability:fruit': 1 });
    const grove = (await p.areas()).find(a => a.id === 'f1-nepent-grove')!;
    expect(grove.fruitKnown).toBe(true);
    expect(grove.flowerKnown).toBeUndefined();
    expect((await start(grove.id, { ...SAFE, fruitResponse: 'precise' })).statusCode).toBe(200);
    expect((await p.dash()).character!.activity!.policy!.fruitResponse).toBe('precise');
  });
  it('reveals training hints only after the attack is verified', () => {
    const at = new Date(t);
    const fact = { confidence: 'observed' as const, observations: 1, changedAt: at, acquiredAt: at, source: 'hunting' };
    const view = (confidence: 'observed' | 'verified') => areaViews(new Map<string, import('../src/services/knowledge.ts').KnownFact>([
      ['monster:frenzyBoar:sighted', fact], ['monster:frenzyBoar:attack', { ...fact, confidence }],
    ]), 1, 1, null, new Set()).find(a => a.id === 'f1-west-field')!.knownMonsters[0]!;
    expect(view('verified').roleHint).toBeUndefined();
    const charge = (confidence: 'observed' | 'verified') => areaViews(new Map<string, import('../src/services/knowledge.ts').KnownFact>([
      ['monster:frenzyBoar:sighted', fact], ['monster:frenzyBoar:ability:charge', { ...fact, confidence }],
    ]), 1, 1, null, new Set()).find(a => a.id === 'f1-west-field')!.knownMonsters[0]!;
    expect(charge('observed').roleHint).toBeUndefined();
    expect(charge('verified').roleHint).toContain('돌진형');
    expect(view('observed').practiceHint).toBeUndefined();
    expect(view('verified').practiceHint).toContain('순발력');
    expect(view('verified')).not.toHaveProperty('stats');
  });

  it('estimates danger from sighted enemies only', () => {
    const field = { ...area('f1-west-field'), spawns: [
      { monsterId: 'frenzyBoar', weight: 1 }, { monsterId: 'ruinKoboldTrooper', weight: 1 },
    ] };
    const seen = new Set(['map:f1-west-field:visited', 'monster:frenzyBoar:sighted']);
    expect(estimateAreaRisk(field, seen, 3)).toBe('low');
    seen.add('monster:ruinKoboldTrooper:sighted');
    expect(estimateAreaRisk(field, seen, 3)).toBe('high');
  });

  it('rebases a previous over-cap save once while retaining its health fraction', async () => {
    const ch = (await (await player('oldceiling')).dash()).character!;
    await handle.db.update(characters).set({ level: 115, xp: 55, hp: 8000, maxHp: 16000 }).where(eq(characters.id, ch.id));
    const migration = readFileSync(new URL('../drizzle/0016_level_ceiling.sql', import.meta.url), 'utf8');
    const maxHp = maxHpFor(100, ch.attributes);
    for (let i = 0; i < 2; i++) {
      for (const stmt of migration.split('--> statement-breakpoint')) await handle.db.execute(sql.raw(stmt));
      const [row] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
      expect(row).toMatchObject({ level: 100, xp: 0, hp: Math.round(maxHp / 2), maxHp, attributes: ch.attributes });
    }
  });

  it('also caps stored NPCs and preserves the rest of their careers', async () => {
    const career = createNpcCareer(getNpc('npc-tank-1')!);
    Object.assign(career.hunt, { level: 105, hp: 4000, maxHp: 16000, xp: 16 });
    const npcId = 'migration-level-100';
    const maxHp = maxHpFor(100, career.hunt.attributes);
    const migration = readFileSync(new URL('../drizzle/0016_level_ceiling.sql', import.meta.url), 'utf8');
    await handle.db.transaction(async tx => {
      await tx.insert(npcCareers).values({ npcId, career, nextAt: new Date(t), updatedAt: new Date(t) });
      for (const stmt of migration.split('--> statement-breakpoint')) await tx.execute(sql.raw(stmt));
      const [row] = await tx.select().from(npcCareers).where(eq(npcCareers.npcId, npcId));
      expect(row!.career).toEqual({ ...career, hunt: { ...career.hunt, level: 100, hp: Math.round(maxHp / 4), maxHp, xp: 0 } });
      await tx.delete(npcCareers).where(eq(npcCareers.npcId, npcId));
    });
  });

  it('updates high-level HP proportionally once while keeping earned XP', async () => {
    const ch = (await (await player('advancedhp')).dash()).character!;
    await handle.db.update(characters).set({ level: 48, xp: 72, hp: ch.maxHp / 2 }).where(eq(characters.id, ch.id));
    const migration = readFileSync(new URL('../drizzle/0015_progression.sql', import.meta.url), 'utf8');
    const maxHp = maxHpFor(48, ch.attributes);
    for (let i = 0; i < 2; i++) {
      await handle.db.execute(sql.raw(migration));
      const [row] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
      expect(row).toMatchObject({ xp: 72, level: 48, maxHp, hp: Math.round(maxHp / 2) });
    }
  });

  it('shares verified field facts only after clearance, preserving ownership and personal visits', async () => {
    const first = (await (await player('guideauthor')).dash()).character!;
    const late = (await (await player('guidereader')).dash()).character!;
    await handle.db.transaction(async tx => {
      const owner = async (id: string) => (await tx.select().from(characters).where(eq(characters.id, id)))[0]!.accountId;
      const reader = await owner(late.id);
      const cell = 'map:f1-west-field:0.0';
      const visited = 'map:f1-west-field:visited';
      const sighted = 'monster:frenzyBoar:sighted';
      const at = new Date(t);
      await mergeObservations(tx, await owner(first.id), { [cell]: 6, [visited]: 1, [sighted]: 10 }, 'hunting', at);
      expect((await fieldKnowledge(tx, reader)).has(sighted)).toBe(false);
      await tx.update(worldFloors).set({ bossDefeatedAt: at, state: 'boss_defeated' }).where(eq(worldFloors.floor, 1));
      const guide = await fieldKnowledge(tx, reader);
      expect(guide.get(cell)?.confidence).toBe('verified');
      expect(guide.get(sighted)?.confidence).toBe('verified');
      expect(guide.has(visited)).toBe(false);
      expect((await knowledgeMap(tx, reader)).size).toBe(0);
      expect((await fieldKnowledge(tx, reader, ['map:f1-west-field:'])).has(sighted)).toBe(false);
      await tx.update(worldFloors).set({ bossDefeatedAt: null, state: 'frontier' }).where(eq(worldFloors.floor, 1));
    });
  });
});

it('gates upper hunts and the atlas on world openings, then checks exploration separately', async () => {
  const p = await player('uppertrails');
  const map = async () => ((await p.get('/api/knowledge')).json() as KnowledgeResponse).areas.map(a => a.id);
  const start = (areaId: string) => p.post('/api/activity/start', { type: 'hunting', areaId, policy: SAFE, acknowledgeRisk: true });
  const db = handle.db;
  const second = eq(worldFloors.floor, 2);
  expect(await map()).not.toContain('f2-savanna');
  expect((await start('f2-savanna')).statusCode).toBe(404);
  try {
    await db.update(worldFloors).set({ state: 'open_unexplored' }).where(second);
    // the atlas covers every open floor, the hunting grounds are those of the floor one stands on
    expect((await p.areas()).map(a => a.id)).not.toContain('f2-savanna');
    expect((await start('f2-savanna')).json().error).toBe('other_floor');
    expect((await p.post('/api/travel', { floor: 2 })).statusCode).toBe(200);
    // the two grounds one comes out to first
    expect((await p.areas()).map(a => a.id)).toEqual(['f2-savanna', 'f2-ledge-wood']);
    expect(await map()).toContain('f2-savanna');
    expect(await map()).not.toContain('f2-east-crags');
    expect((await start('f2-east-crags')).statusCode).toBe(404);
    expect((await start('f3-mist')).statusCode).toBe(404);
    expect((await start('f2-savanna')).statusCode).toBe(200);
  } finally {
    await db.update(worldFloors).set({ state: 'locked' }).where(second);
  }
});

describe('town workshop', () => {
  const path = '/api/character/life';
  const slot = '/api/character/skills/slot';
  const learn = (id: string) => ({ kind: 'learn', id });
  const work = (id: string, count = 1) => ({ kind: 'work', id, count });

  it('uses both a sword move and a recipe at 2/2, then keeps their unlocks across slot changes', async () => {
    const p = await player('twoslots');
    const change = (skillId: string, index: number | null) => p.post(slot, { skillId, slot: index });
    const drill = () => p.post('/api/activity/start', { type: 'training', skillId: 'oneHandedSword', swordSkillId: 'slant' });
    await p.post(path, learn('fishing'));
    expect((await change('fishing', 1)).statusCode).toBe(200);
    for (const id of ['slant', 'bank', 'intuition']) expect((await change(id, 1)).statusCode).toBe(404);
    expect((await change('searching', 1)).statusCode).toBe(409);
    expect((await drill()).statusCode).toBe(200);
    await p.post('/api/activity/stop');
    expect((await p.post(path, work('bank'))).statusCode).toBe(200);
    advance(5);
    const c = (await p.dash()).character!;
    expect(c.skillSlots).toBe(2);
    expect(c.skills.filter(s => s.slot !== null)).toHaveLength(2);
    expect(c.skills.find(s => s.skillId === 'fishing')?.proficiency).toBe(4);
    await change('oneHandedSword', null);
    expect((await drill()).statusCode).toBe(409);
    expect((await p.dash()).character!.skills.find(s => s.skillId === 'oneHandedSword')?.unlockedSwordSkills).toContain('slant');
    await change('oneHandedSword', 0);
    expect((await drill()).statusCode).toBe(200);
    await p.post('/api/activity/stop');
  });

  it('charges once, respects the shared slot and stops a partial offline job when unslotted', async () => {
    const p = await player('pond');
    const ch = (await p.dash()).character!;
    expect((await p.post(path, learn('fishing'))).statusCode).toBe(200);
    expect((await p.post(path, learn('fishing'))).statusCode).toBe(400);
    expect((await p.dash()).character!.col).toBe(ch.col - 30);
    expect((await p.post(path, work('bank'))).statusCode).toBe(409);
    expect((await p.post(slot, { skillId: 'fishing', slot: 0 })).statusCode).toBe(409);
    expect((await p.post(slot, { skillId: 'fishing', slot: 1 })).statusCode).toBe(200);
    expect((await p.post(path, work('moon'))).statusCode).toBe(400);
    expect((await p.post(path, work('bank', 25))).statusCode).toBe(400);
    expect((await p.post(path, work('bank', 3))).statusCode).toBe(200);
    advance(4);
    expect((await p.dash()).character!.activity?.totals.bouts).toBe(0);
    advance(7);
    const dashboards = await Promise.all([p.dash(), p.dash()]);
    for (const d of dashboards) expect(d.character!.inventory.find(i => i.itemId === 'riverTrout')?.quantity).toBe(2);
    expect((await p.post(slot, { skillId: 'fishing', slot: null })).statusCode).toBe(200);
    advance(120);
    const after = (await p.dash()).character!;
    expect(after.activity).toBeNull();
    expect(after.skills.find(s => s.skillId === 'fishing')).toMatchObject({ proficiency: 8, slot: null });
    expect(after.xp).toBe(ch.xp);
    expect(after.inventory.find(i => i.itemId === 'riverTrout')?.quantity).toBe(2);
  });

  it('locks life slots in the field and applies town recovery exactly once during fishing', async () => {
    const p = await player('angler');
    const ch = (await p.dash()).character!;
    await p.post(path, learn('fishing'));
    await p.post(slot, { skillId: 'fishing', slot: 1 });
    await handle.db.update(characters).set({ familiarity: { patterns: {}, weapons: {}, psyche: { stress: 80, safeSince: t } } }).where(eq(characters.id, ch.id));
    await p.post(path, work('bank', 4));
    advance(8);
    expect((await p.dash()).character!.stress).toBeCloseTo(74.8);
    advance(17);
    expect((await p.dash()).character!.stress).toBe(62);
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: SAFE, acknowledgeRisk: true })).statusCode).toBe(200);
    expect((await p.post(slot, { skillId: 'fishing', slot: null })).statusCode).toBe(409);
    expect((await p.post(path, work('bank'))).statusCode).toBe(409);
  });

  it('consumes real ingredients, settles the exact meal batch and never double counts town rest', async () => {
    const p = await player('supper');
    const ch = (await p.dash()).character!;
    expect((await p.post(path, learn('cooking'))).statusCode).toBe(409);
    await handle.db.insert(inventoryItems).values({ characterId: ch.id, itemId: 'boarMeat', stackable: true, quantity: 3 });
    await handle.db.update(characters).set({ familiarity: { patterns: {}, weapons: {}, psyche: { stress: 60, safeSince: t } } }).where(eq(characters.id, ch.id));
    expect((await p.post(path, learn('cooking'))).statusCode).toBe(200);
    await p.post(slot, { skillId: 'cooking', slot: 1 });
    expect((await p.post(path, work('emberSkewer', 3))).statusCode).toBe(409);
    expect((await p.post(path, work('emberSkewer', 2))).statusCode).toBe(200);
    advance(10);
    const after = (await p.dash()).character!;
    expect(after.activity).toBeNull();
    expect(after.inventory.some(i => i.itemId === 'boarMeat')).toBe(false);
    expect(after.inventory.find(i => i.itemId === 'emberSkewer')?.quantity).toBe(2);
    expect(after.stress).toBe(56);
    await p.post(slot, { skillId: 'cooking', slot: null });
    expect((await p.post(path, { kind: 'eat', id: 'emberSkewer' })).statusCode).toBe(200);
    advance(5);
    expect((await p.dash()).character!.stress).toBe(44);
    advance(180);
    expect((await p.post(path, { kind: 'eat', id: 'emberSkewer' })).statusCode).toBe(400);
    expect((await p.dash()).character!.inventory.find(i => i.itemId === 'emberSkewer')?.quantity).toBe(1);
  });

  it.each([
    ['tailoring', 'boarHide', 'trailVest', 'armor'],
    ['smithing', 'koboldScrap', 'ironSpear', 'weapon'],
  ] as const)('produces usable gear for %s', async (id, material, output, kind) => {
    const p = await player('maker' + id);
    const ch = (await p.dash()).character!;
    await handle.db.insert(inventoryItems).values({ characterId: ch.id, itemId: material, stackable: true, quantity: 4 });
    expect((await p.post(path, learn(id))).statusCode).toBe(200);
    await p.post(slot, { skillId: id, slot: 1 });
    expect((await p.post(path, work(output))).statusCode).toBe(200);
    advance(25);
    const finished = (await p.dash()).character!;
    const gear = finished.inventory.find(i => i.itemId === output)!;
    expect(gear.kind).toBe(kind);
    // made ahead of its level, it waits in the bag
    const level = gear.gear!.level;
    if (level > 1) {
      expect((await p.post('/api/inventory/equip', { inventoryId: gear.id })).json().error).toBe('level_too_low');
      await handle.db.update(characters).set({ level }).where(eq(characters.id, ch.id));
    }
    const result = await p.post('/api/inventory/equip', { inventoryId: gear.id });
    expect(result.statusCode).toBe(200);
    expect((await p.dash()).character!.inventory.find(i => i.id === gear.id)?.equippedSlot).toBe(kind);
    expect(finished.inventory.some(i => i.itemId === material)).toBe(false);
  });
});

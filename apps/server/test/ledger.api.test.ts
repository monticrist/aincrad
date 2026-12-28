import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { BALANCE, getEncounter } from '@aincrad/game-data';
import type { DashboardResponse, MarketResponse, ShopResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { activities, characters, colLedger, parties } from '../src/db/schema.ts';
import { launch } from '../src/services/battle.ts';
import { killCharacter } from '../src/services/death.ts';
import { grantItem } from '../src/services/inventory.ts';
import { COL_CAUSES } from '../src/services/ledger.ts';

const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const post = async (url: string, payload: unknown = {}) => {
    const r = await app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
    if (r.statusCode >= 400) throw new Error(`${url} ${r.statusCode} ${r.body}`);
    return r.json();
  };
  await post('/api/characters', { name, startingWeapon: 'oneHandedSword' });
  const get = async (url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json();
  const me = async () => ((await get('/api/dashboard')) as DashboardResponse).character!;
  const { id } = await me();
  const row = async () => (await handle.db.select().from(characters).where(eq(characters.id, id)))[0]!;
  const lines = async () => {
    const all = await handle.db.select().from(colLedger).where(eq(colLedger.characterId, id));
    return Object.fromEntries([...new Set(all.map((l) => l.cause))].map((cause) => [cause, all.filter((l) => l.cause === cause).reduce((s, l) => s + l.amount, 0)]));
  };
  /** the promise of the ledger: whatever happened, its lines add up to what the character has */
  const adds = async () => expect(Object.values(await lines()).reduce((a, b) => a + b, 0)).toBe((await row()).col);
  const give = (itemId: string, n: number) => handle.db.transaction((tx) => grantItem(tx, id, itemId, n));
  return { id, post, get, me, row, lines, adds, give };
}

describe('the ledger of Col', () => {
  it('adds up to the balance through buying, selling, learning, enhancing and hunting', async () => {
    const p = await player('Ledger');
    expect(await p.lines()).toEqual({ start: BALANCE.creation.startingCol });
    // what supplies cost goes with how the town fares (A55)
    const { price } = ((await p.get('/api/shop')) as ShopResponse).items.find((i) => i.itemId === 'healingPotion')!;
    await p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 2 });
    await p.give('koboldScrap', 60);
    const scrap = (await p.me()).inventory.find((i) => i.itemId === 'koboldScrap')!;
    await p.post('/api/shop/sell', { inventoryId: scrap.id, quantity: 20 });
    await p.post('/api/character/life', { kind: 'learn', id: 'smithing' });
    const sword = (await p.me()).inventory.find((i) => i.weapon)!;
    await p.post('/api/character/life', { kind: 'enhance', id: sword.id, by: 'town', extra: false, used: 0 });
    await p.adds();
    const before = await p.lines();
    expect(before).toMatchObject({ shop_buy: -2 * price, shop_sell: 20 * scrap.sell, learn: -80, enhance: -110 });
    // hunting is added up in one line a day, however often it is settled
    await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { potionAt: 60, disengageAt: 50, retreatAt: 35, crystalAt: null, swordSkills: 'balanced' } });
    for (let i = 0; i < 6; i++) { t += 10 * 60_000; await p.get('/api/dashboard'); }
    const [act] = await handle.db.select().from(activities).where(eq(activities.characterId, p.id));
    if (act) expect((await p.lines()).hunt ?? 0).toBe(act.totals.col);
    expect((await p.lines()).hunt).toBeGreaterThan(0);
    await p.adds();
    expect((await handle.db.select().from(colLedger).where(eq(colLedger.characterId, p.id))).filter((l) => l.cause === 'hunt')).toHaveLength(1);
  });

  it('a trade only moves Col: the fee alone is gone', async () => {
    const [a, b, c] = [await player('Seller'), await player('Bidder'), await player('Winner')];
    const potion = (await a.me()).inventory.find((i) => i.itemId === 'healingPotion')!;
    const { id } = ((await a.post('/api/market/auctions', { inventoryItemId: potion.id, quantity: 1, startPrice: 100, buyoutPrice: 300, hours: 1 })) as MarketResponse).myAuctions[0]!;
    await b.post(`/api/market/auctions/${id}/bid`, { amount: 100 });
    await b.adds();
    await c.post(`/api/market/auctions/${id}/buyout`);
    for (const p of [a, b, c]) await p.adds();
    expect(await a.lines()).toMatchObject({ trade: 300, fee: -300 * BALANCE.market.auctionFeeRate });
    expect((await b.lines()).trade).toBe(0);
    expect((await c.lines()).trade).toBe(-300);
  });

  it('hiring for a battle and dying are written down, and nothing is left of the dead', async () => {
    const p = await player('Fallen');
    await p.post('/api/party', { name: '장부', role: 'striker' });
    await p.post('/api/party/hire', { npcId: 'npc-tank-1' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.id));
    const { accountId } = await p.row();
    await handle.db.transaction((tx) => launch(tx, accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
    expect((await p.lines()).hire).toBeLessThan(0);
    await p.adds();
    const last = await p.row(), had = last.col;
    await handle.db.transaction((tx) => killCharacter(tx, last, 1, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 3 }, null, [], new Date(t)));
    expect((await p.lines()).death).toBe(-had);
    await p.adds();
  });

  it('knows every cause it is given, and nobody else changes what a character has', async () => {
    const known = new Set<string>(Object.values(COL_CAUSES).flat());
    const used = await handle.db.selectDistinct({ cause: colLedger.cause }).from(colLedger);
    for (const { cause } of used) expect(known.has(cause), cause).toBe(true);
    // each file that writes `col` must also write it down here: as many entries as changes, at least
    const dir = new URL('../src/services/', import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(new URL(file, dir), 'utf8');
      const writes = text.match(/col: (sql`\$\{characters\.col\}|ch\.col [+-]|BALANCE\.creation\.startingCol)/g)?.length ?? 0;
      expect(text.match(/recordCol\(tx/g)?.length ?? 0, file).toBeGreaterThanOrEqual(writes);
    }
  });

  it('begins with what everybody had', async () => {
    const p = await player('Before');
    await handle.db.delete(colLedger).where(eq(colLedger.characterId, p.id));
    const migration = readFileSync(new URL('../drizzle/0026_col_ledger.sql', import.meta.url), 'utf8');
    await handle.db.execute(sql.raw(migration.slice(migration.indexOf('INSERT INTO')).replace('WHERE', `WHERE "id" = '${p.id}' AND`)));
    expect(await p.lines()).toEqual({ opening: BALANCE.creation.startingCol });
    await p.adds();
  });
});

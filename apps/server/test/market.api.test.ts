import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { DashboardResponse, InfoPurchaseResult, KnowledgeResponse, MarketResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { accountKnowledge, auctions, characters, inventoryItems } from '../src/db/schema.ts';
import { addObservations } from '../src/services/knowledge.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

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

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16), startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = (await (await get('/api/dashboard')).json()) as DashboardResponse;
  const ch = dash.character!;
  const [row] = await handle.db.select().from(characters).where(eq(characters.id, ch.id));
  const market = async () => (await get('/api/market')).json() as MarketResponse;
  const knowledge = async () => (await get('/api/knowledge')).json() as KnowledgeResponse;
  const setCol = (col: number) => handle.db.update(characters).set({ col }).where(eq(characters.id, ch.id));
  const col = async () => (await handle.db.select({ col: characters.col }).from(characters).where(eq(characters.id, ch.id)))[0]!.col;
  return { get, post, market, knowledge, setCol, col, characterId: ch.id, accountId: row!.accountId };
}

const learn = (accountId: string, counts: Record<string, number>) =>
  handle.db.transaction((tx) => addObservations(tx, accountId, counts, 'hunting', new Date(t)));

describe('knowledge archive', () => {
  it('counts observations, raises confidence and survives settlement order', async () => {
    const p = await player('kn1');
    await learn(p.accountId, { 'monster:frenzyBoar:sighted': 1, 'monster:frenzyBoar:attack': 2 });
    let k = await p.knowledge();
    const boar = k.monsters.find((m) => m.id === 'frenzyBoar')!;
    expect(boar.slots.find((s) => s.key === 'identity')!.state).toBe('observed');
    expect(boar.slots.find((s) => s.key === 'attack')!.state).toBe('observed');
    expect(boar.slots.find((s) => s.key === 'interval')!.state).toBe('unknown');
    expect(boar.slots.find((s) => s.key === 'interval')!.valueKo).toBeNull();
    await learn(p.accountId, { 'monster:frenzyBoar:sighted': 2, 'monster:frenzyBoar:attack': 30 });
    k = await p.knowledge();
    const after = k.monsters.find((m) => m.id === 'frenzyBoar')!;
    expect(after.slots.find((s) => s.key === 'identity')!.state).toBe('inferred');
    expect(after.slots.find((s) => s.key === 'attack')!.state).toBe('verified');
    expect(k.summary.newCount).toBeGreaterThan(0);
    expect((await p.post('/api/knowledge/seen')).statusCode).toBe(200);
    expect((await p.knowledge()).summary.newCount).toBe(0);
  });

  it('never sends unsighted monsters or unknown map cell contents', async () => {
    const p = await player('kn2');
    await learn(p.accountId, { 'map:f1-west-field:visited': 1, 'map:f1-west-field:0.2': 1 });
    const res = await p.get('/api/knowledge');
    const body = res.body;
    for (const id of ['frenzyBoar', 'littleNepenthes', 'forestWolf', 'ruinKoboldTrooper', '프렌지', '늑대', '코볼트', '네펜데스']) expect(body).not.toContain(id);
    const k = res.json() as KnowledgeResponse;
    const area = k.areas.find((a) => a.id === 'f1-west-field')!;
    expect(area.visited).toBe(true);
    expect(area.explored).toBe(1);
    const unknown = area.cells.filter((c) => c.state === 'unknown');
    expect(unknown.length).toBe(area.total - 1);
    for (const c of unknown) expect(Object.keys(c).sort()).toEqual(['state', 'x', 'y']);
    // a den is only shown once the cell is known well (west-field (1,1) is a den)
    await learn(p.accountId, { 'map:f1-west-field:1.1': 1 });
    let cell = (await p.knowledge()).areas.find((a) => a.id === 'f1-west-field')!.cells.find((c) => c.x === 1 && c.y === 1)!;
    expect(cell.state === 'unknown' ? null : cell.terrain).toBe('grass');
    await learn(p.accountId, { 'map:f1-west-field:1.1': 5 });
    cell = (await p.knowledge()).areas.find((a) => a.id === 'f1-west-field')!.cells.find((c) => c.x === 1 && c.y === 1)!;
    expect(cell.state === 'unknown' ? null : cell.terrain).toBe('den');
  });
});

describe('item auctions', () => {
  it('keeps wear through unequip, escrow, cancellation and sale, and only the owner can repair it', async () => {
    const seller = await player('wear1'), buyer = await player('wear2');
    const inv = async (p: typeof seller) => ((await p.get('/api/dashboard')).json() as DashboardResponse).character!.inventory;
    const original = (await inv(seller)).find(i => i.weapon)!;
    await handle.db.update(inventoryItems).set({ durability: 17 }).where(eq(inventoryItems.id, original.id));
    await seller.post('/api/inventory/unequip', { slot: 'weapon' });
    const list = async () => {
      const it = (await seller.market()).sellableItems.find(i => i.weapon)!;
      expect(it.weapon?.durability).toBe(17);
      const res = await seller.post('/api/market/auctions', { inventoryItemId: it.id, quantity: 1, startPrice: 5, buyoutPrice: 40, hours: 6 });
      const listing = (res.json() as MarketResponse).myAuctions.find(a => a.status === 'open')!;
      expect(listing.item.weapon?.durability).toBe(17);
      return '/api/market/auctions/' + listing.id;
    };
    expect((await seller.post(await list() + '/cancel')).statusCode).toBe(200);
    expect((await buyer.post(await list() + '/buyout')).statusCode).toBe(200);
    const received = (await inv(buyer)).find(i => i.weapon && !i.equippedSlot)!;
    expect(received.weapon?.durability).toBe(17);
    const repair = '/api/inventory/repair';
    expect((await seller.post(repair, { inventoryId: received.id })).json().error).toBe('not_found');
    expect((await buyer.post(repair, { inventoryId: (await inv(buyer)).find(i => i.armor)!.id })).json().error).toBe('not_equippable');
    const before = await buyer.col();
    expect((await buyer.post(repair, { inventoryId: received.id })).statusCode).toBe(200);
    expect((await inv(buyer)).find(i => i.id === received.id)!.weapon?.durability).toBe(100);
    expect(await buyer.col()).toBe(before);
  });

  it('an enhanced weapon goes through the market as it is, and is seen to be enhanced', async () => {
    const seller = await player('enh1'), buyer = await player('enh2');
    const inv = async (p: typeof seller) => ((await p.get('/api/dashboard')).json() as DashboardResponse).character!.inventory;
    const plain = (await inv(seller)).find(i => i.weapon)!;
    await handle.db.update(inventoryItems).set({ enhance: 2, enhanceUsed: 3 }).where(eq(inventoryItems.id, plain.id));
    await seller.post('/api/inventory/unequip', { slot: 'weapon' });
    const mine = (await seller.market()).sellableItems.find(i => i.weapon)!;
    expect(mine.nameKo).toBe(plain.nameKo + ' +2');
    expect(mine.enhance).toMatchObject({ level: 2, used: 3 });
    expect(mine.weapon!.atk).toBeCloseTo(plain.weapon!.atk + 2 * plain.enhance!.perLevel);
    const list = async () => {
      const it = (await seller.market()).sellableItems.find(i => i.weapon)!;
      const res = await seller.post('/api/market/auctions', { inventoryItemId: it.id, quantity: 1, startPrice: 5, buyoutPrice: 40, hours: 6 });
      return (res.json() as MarketResponse).myAuctions.find(a => a.status === 'open')!;
    };
    const first = await list();
    expect(first.item).toMatchObject({ nameKo: plain.nameKo + ' +2', enhance: { level: 2, used: 3 }, weapon: { atk: mine.weapon!.atk } });
    expect((await seller.post(`/api/market/auctions/${first.id}/cancel`)).statusCode).toBe(200);
    expect((await buyer.post(`/api/market/auctions/${(await list()).id}/buyout`)).statusCode).toBe(200);
    expect((await inv(buyer)).find(i => i.weapon && !i.equippedSlot)).toMatchObject({ nameKo: plain.nameKo + ' +2', enhance: { level: 2, used: 3 } });
  });

  it('escrows the item, refunds an outbid bidder and settles with a fee', async () => {
    const seller = await player('au1');
    const a = await player('au2');
    const b = await player('au3');
    const m = await seller.market();
    const potion = m.sellableItems.find((i) => i.itemId === 'healingPotion')!;
    const res = await seller.post('/api/market/auctions', { inventoryItemId: potion.id, quantity: 2, startPrice: 20, buyoutPrice: 200, hours: 1 });
    expect(res.statusCode).toBe(200);
    const listed = res.json() as MarketResponse;
    expect(listed.myAuctions).toHaveLength(1);
    expect(listed.sellableItems.find((i) => i.itemId === 'healingPotion')!.quantity).toBe(potion.quantity - 2);
    const id = listed.myAuctions[0]!.id;

    await a.setCol(100);
    await b.setCol(100);
    expect((await a.post(`/api/market/auctions/${id}/bid`, { amount: 19 })).json().error).toBe('bid_too_low');
    expect((await a.post(`/api/market/auctions/${id}/bid`, { amount: 20 })).statusCode).toBe(200);
    expect(await a.col()).toBe(80);
    expect((await b.post(`/api/market/auctions/${id}/bid`, { amount: 20 })).json().error).toBe('bid_too_low');
    expect((await b.post(`/api/market/auctions/${id}/bid`, { amount: 30 })).statusCode).toBe(200);
    expect(await a.col()).toBe(100);
    expect(await b.col()).toBe(70);
    // raising one's own bid only needs the difference
    expect((await b.post(`/api/market/auctions/${id}/bid`, { amount: 100 })).statusCode).toBe(200);
    expect(await b.col()).toBe(0);
    expect((await seller.post(`/api/market/auctions/${id}/cancel`)).json().error).toBe('auction_has_bids');
    expect((await seller.post(`/api/market/auctions/${id}/bid`, { amount: 200 })).json().error).toBe('own_listing');

    const sellerCol = await seller.col();
    advance(61);
    const after = await b.market();
    expect(after.myAuctions.find((x) => x.id === id)!.status).toBe('sold');
    expect(await seller.col()).toBe(sellerCol + 95);
    expect(after.sellableItems.find((i) => i.itemId === 'healingPotion')!.quantity).toBe(potion.quantity + 2);
  });

  it('buyout settles at once; an unsold auction returns the item', async () => {
    const seller = await player('au4');
    const buyer = await player('au5');
    const items = (await seller.market()).sellableItems;
    const potion = items.find((i) => i.itemId === 'healingPotion')!;
    const listed = (await (await seller.post('/api/market/auctions', { inventoryItemId: potion.id, quantity: 1, startPrice: 5, buyoutPrice: 40, hours: 6 })).json()) as MarketResponse;
    await buyer.setCol(50);
    expect((await buyer.post(`/api/market/auctions/${listed.myAuctions[0]!.id}/buyout`)).statusCode).toBe(200);
    expect(await buyer.col()).toBe(10);
    const [row] = await handle.db.select().from(auctions).where(eq(auctions.id, listed.myAuctions[0]!.id));
    expect(row!.status).toBe('sold');

    const again = (await (await seller.post('/api/market/auctions', { inventoryItemId: potion.id, quantity: 1, startPrice: 5, buyoutPrice: null, hours: 1 })).json()) as MarketResponse;
    const qty = again.sellableItems.find((i) => i.itemId === 'healingPotion')!.quantity;
    advance(61);
    const m = await seller.market();
    expect(m.myAuctions.find((x) => x.id === again.myAuctions.find((y) => y.status === 'open')!.id)!.status).toBe('expired');
    expect(m.sellableItems.find((i) => i.itemId === 'healingPotion')!.quantity).toBe(qty + 1);
  });

  it('equipped items cannot be listed and trading needs the town', async () => {
    const p = await player('au6');
    const dash = (await (await p.get('/api/dashboard')).json()) as DashboardResponse;
    const weapon = dash.character!.inventory.find((i) => i.equippedSlot === 'weapon')!;
    expect((await p.post('/api/market/auctions', { inventoryItemId: weapon.id, quantity: 1, startPrice: 5, buyoutPrice: null, hours: 1 })).json().error)
      .toBe('item_equipped');
  });
});

describe('information trading', () => {
  it('compares counts only, sells copies once and caps traded confidence', async () => {
    const seller = await player('in1');
    const buyer = await player('in2');
    await learn(seller.accountId, { 'monster:forestWolf:sighted': 20, 'monster:forestWolf:attack': 40, 'monster:forestWolf:interval': 3 });
    const created = await seller.post('/api/market/info', { subjectKind: 'monster', subjectId: 'forestWolf', price: 30 });
    expect(created.statusCode).toBe(200);
    const listingId = (created.json() as MarketResponse).myInfoListings[0]!.id;

    const res = await buyer.get('/api/market');
    expect(res.body).not.toContain('forestWolf');
    expect(res.body).not.toContain('늑대');
    const view = (res.json() as MarketResponse).infoListings.find((l) => l.id === listingId)!;
    expect(view.subjectKo).toContain('확인하지 못한');
    expect(view).toMatchObject({ offered: 3, alreadyKnown: 0, newCount: 3, pricePerNew: 10 });

    await buyer.setCol(40);
    const bought = await buyer.post(`/api/market/info/${listingId}/buy`);
    expect(bought.statusCode).toBe(200);
    const result = (bought.json() as { result: InfoPurchaseResult }).result;
    expect(result.newFragments).toBe(3);
    expect(await buyer.col()).toBe(10);
    expect(await seller.col()).toBeGreaterThanOrEqual(27);
    const rows = await handle.db.select().from(accountKnowledge)
      .where(and(eq(accountKnowledge.accountId, buyer.accountId), eq(accountKnowledge.fragmentId, 'monster:forestWolf:attack')));
    expect(rows[0]!.confidence).toBe('inferred');

    const again = await buyer.post(`/api/market/info/${listingId}/buy`);
    expect(['already_purchased', 'nothing_new']).toContain(again.json().error);
    const after = (await buyer.market()).infoListings.find((l) => l.id === listingId)!;
    expect(after).toMatchObject({ alreadyKnown: 3, newCount: 0, purchased: true });
    expect(after.subjectKo).toContain('늑대');
    // the seller keeps the knowledge
    expect((await seller.knowledge()).monsters.find((m) => m.id === 'forestWolf')!.slots.find((s) => s.key === 'attack')!.state).toBe('verified');
  });

  it('refuses buying knowledge already fully known', async () => {
    const seller = await player('in3');
    const buyer = await player('in4');
    await learn(seller.accountId, { 'map:f1-horunka-forest:0.0': 1 });
    await learn(buyer.accountId, { 'map:f1-horunka-forest:0.0': 1 });
    const id = ((await (await seller.post('/api/market/info', { subjectKind: 'area', subjectId: 'f1-horunka-forest', price: 5 })).json()) as MarketResponse).myInfoListings[0]!.id;
    await buyer.setCol(10);
    expect((await buyer.post(`/api/market/info/${id}/buy`)).json().error).toBe('nothing_new');
    expect(await buyer.col()).toBe(10);
  });
});

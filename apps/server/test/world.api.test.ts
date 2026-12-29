import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { BALANCE, FLOORS, HUNTING_AREAS, incident, shopStock, townWeapons } from '@aincrad/game-data';
import { STARTING_POLICY, nextWorldState, supplyPrice, traderShelf, worldStepAt, worldStepStart, type WorldState } from '@aincrad/game-engine';
import { type DashboardResponse, type HuntingAreasResponse, type ShopResponse, type WorldNewsResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { activities, characterEvents, characters, colLedger, worldDeeds, worldSteps, worldThanks } from '../src/db/schema.ts';
import { keepWorld, settleOverdue, turnWorld } from '../src/services/activity.ts';
import { worldIn } from '../src/services/world.ts';

const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
const HOUR = 3_600_000, CITY = 'f1-town-of-beginnings', FIELD = 'f1-west-field';

/** A server of its own, at the very beginning of a step of the world. */
async function world(name: string, base = worldStepAt(Date.parse('2026-10-01T00:00:00Z'))) {
  let t = worldStepStart(base);
  const handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  const app: FastifyInstance = await buildApp({ db: handle.db, config, now: () => new Date(t) });
  const { db } = handle;
  /** how things stand in a step, decided beforehand */
  const decide = (step: number, part: Partial<WorldState>) => db.insert(worldSteps).values({ floor: 1, step, state: quiet(part) });
  async function player(who: string) {
    const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `${name} ${who}` } });
    const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
    const send = async (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
    const post = async (url: string, payload: unknown = {}) => {
      const r = await send(url, payload);
      if (r.statusCode >= 400) throw new Error(`${url} ${r.statusCode} ${r.body}`);
      return r.json();
    };
    await post('/api/characters', { name: who, startingWeapon: 'oneHandedSword' });
    const get = async <T,>(url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json() as T;
    const dash = () => get<DashboardResponse>('/api/dashboard');
    const { id } = (await dash()).character!;
    const set = (v: Partial<typeof characters.$inferInsert>) => db.update(characters).set(v).where(eq(characters.id, id));
    const row = async () => (await db.select().from(characters).where(eq(characters.id, id)))[0]!;
    const hunt = (areaId = FIELD) => post('/api/activity/start', { type: 'hunting', areaId, policy: STARTING_POLICY, acknowledgeRisk: true });
    const col = async (cause: string) => (await db.select().from(colLedger).where(and(eq(colLedger.characterId, id), eq(colLedger.cause, cause)))).reduce((n, l) => n + l.amount, 0);
    const events = async (type: string) => db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), eq(characterEvents.type, type)));
    return { id, post, send, get, dash, set, row, hunt, col, events };
  }
  return {
    app, db, base, decide, player, now: () => new Date(t), at: (step: number, hours = 0) => { t = worldStepStart(step) + hours * HOUR; }, later: (hours: number) => { t += hours * HOUR; },
    close: async () => { await app.close(); await handle.close(); },
  };
}
const quiet = (part: Partial<WorldState> = {}): WorldState => ({
  pressure: Object.fromEntries(Object.values(HUNTING_AREAS).filter((a) => a.floor === 1).map((a) => [a.id, 20])), going: [], after: [], recent: [], coming: [], trader: { town: null }, ...part,
});
const crowded = (value: number, area = FIELD) => ({ ...quiet().pressure, [area]: value });
const strong = { level: 12, hp: 1200, maxHp: 1200 };

describe('the world goes on by itself (A55)', () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { w = await world('Steps'); });
  afterAll(() => w.close());

  it('takes its steps by the clock, once each, whoever asks and however many', async () => {
    await Promise.all(Array.from({ length: 5 }, () => keepWorld(w.db, w.now())));
    expect((await w.db.select().from(worldSteps)).map((r) => [r.floor, r.step])).toEqual([[1, w.base]]);
    expect(await worldIn(w.db, 1, w.base)).toEqual(nextWorldState(1, w.base, null));
    w.at(w.base + 3, 1);
    await Promise.all([keepWorld(w.db, w.now()), turnWorld(w.db, w.now()), keepWorld(w.db, w.now())]);
    const rows = await w.db.select().from(worldSteps).orderBy(worldSteps.step);
    expect(rows.map((r) => r.step)).toEqual([0, 1, 2, 3].map((n) => w.base + n));
    // nobody was there: it went on as it does by itself
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.state).toEqual(nextWorldState(1, w.base + i, { state: rows[i - 1]!.state, kills: {}, hunters: 0 }));
    expect(await keepWorld(w.db, w.now())).toBeTypeOf('number');
    expect(await w.db.select().from(worldSteps)).toHaveLength(4);
  });

  it('does not work out a long silence step by step, and lets go of deeds nobody asks for any more', async () => {
    const { id } = await w.player('Longago');
    w.at(w.base + 500);
    await w.db.insert(worldDeeds).values([3, 498].map((n) => ({ characterId: id, step: w.base + n, areaId: 'f1-west-field', kills: 5, late: 0 })));
    await turnWorld(w.db, w.now());
    const steps = (await w.db.select().from(worldSteps).orderBy(worldSteps.step)).map((r) => r.step);
    expect(steps).toHaveLength(4 + BALANCE.world.catchUp);
    expect(steps.at(-1)).toBe(w.base + 500);
    expect((await w.db.select().from(worldDeeds)).map((d) => d.step)).toEqual([w.base + 498]);
  });
});

describe('a hunt in a world that goes on', () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { w = await world('Hunt'); });
  afterAll(() => w.close());

  it('comes to the same whether it is settled every hour or all at once, across the steps', async () => {
    // quiet, crowded and stirring in turn
    for (const [i, p] of [20, 85, 50, 85].entries()) await w.decide(w.base + i, { pressure: crowded(p) });
    w.at(w.base, 1);
    const often = await w.player('Often'), once = await w.player('Once');
    const same = await often.row();
    for (const p of [often, once]) {
      await p.set({ ...strong, attributes: same.attributes, familiarity: same.familiarity, rngSeed: same.rngSeed });
      await p.hunt();
      await w.db.update(activities).set({ rngState: 4711 }).where(eq(activities.characterId, p.id));
    }
    for (let h = 0; h < 18; h++) { w.later(1); await often.dash(); }
    await once.dash();
    const [a, b] = await Promise.all([often.row(), once.row()]);
    expect(a.col).toBe(b.col);
    expect([a.xp, a.level, a.hp]).toEqual([b.xp, b.level, b.hp]);
    expect(await often.col('bounty')).toBe(await once.col('bounty'));
    expect(await once.col('bounty')).toBeGreaterThan(0);
    // the world hears of a kill in the step it was made in, or late: what came in while it was already in the next one
    const deeds = (await w.db.select().from(worldDeeds)).filter((d) => d.characterId === often.id).sort((x, y) => x.step - y.step);
    expect(deeds.map((d) => d.step - w.base)).toEqual([0, 1, 2, 3]);
    // five hours of a whole step are heard of in time and the hour before it late; of the last step only one hour has passed
    for (const d of deeds.slice(0, 3)) expect(d.kills).toBeGreaterThan(d.late);
    expect(deeds[0]!.late).toBe(0);
    for (const d of deeds.slice(1)) expect(Math.min(d.kills, d.late)).toBeGreaterThan(0);
    const heard = (await w.db.select().from(worldDeeds)).filter((d) => d.characterId === once.id);
    expect(heard).toHaveLength(1);
    expect(heard[0]!.late).toBeGreaterThan(heard[0]!.kills);
    expect(heard[0]!.late + heard[0]!.kills).toBe(deeds.reduce((n, d) => n + d.kills + d.late, 0));
  }, 60_000);

  it('pays a bounty where it is crowded, and says so on the list of grounds', async () => {
    const step = w.base + 20;
    await w.decide(step, { pressure: crowded(85) });
    w.at(step);
    const p = await w.player('Bounty');
    const v = await w.player('Viewer');
    const areas = (await v.get<HuntingAreasResponse>('/api/hunting/areas')).areas;
    expect(areas.find((a) => a.id === FIELD)!.now).toMatchObject({ mood: 'swarm', bounty: BALANCE.world.ground.swarm.bounty * 100 });
    expect(areas.find((a) => a.id === 'f1-north-plain')!.now).toMatchObject({ mood: 'calm', bounty: 0 });
    await p.set(strong);
    await p.hunt();
    w.later(2);
    await p.dash();
    const hunt = await p.col('hunt');
    expect(hunt).toBeGreaterThan(50);
    expect(await p.col('bounty')).toBe(Math.floor(hunt * BALANCE.world.ground.swarm.bounty));
    expect((await p.dash()).character!.activity!.totals.col).toBe(hunt + await p.col('bounty'));
    expect((await v.get<HuntingAreasResponse>('/api/hunting/areas')).areas.find((a) => a.id === FIELD)!.now!.others).toBeGreaterThanOrEqual(1);
  }, 60_000);
});

describe('troubles everybody can lend a hand with', () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { w = await world('Trouble'); });
  afterAll(() => w.close());
  const going = (need: number, since: number, left = 1) => ({ pressure: crowded(80), going: [{ id: 'f1-boar-drive', since, left, need, hired: 0, done: 0 }] });

  it('counts what was done while nobody looked, tells of the end and gives thanks once, in the town', async () => {
    await w.decide(w.base, going(40, w.base));
    const p = await w.player('Helper'), idle = await w.player('Idle');
    await p.set(strong);
    const before = (await p.dash()).around!;
    expect(before.incidents).toHaveLength(1);
    expect(before.incidents[0]).toMatchObject({ nameKo: '내려오는 발굽', areaId: FIELD, townKo: '시작의 도시', need: 40, done: 0, mine: 0, others: 0 });
    await p.hunt();
    w.later(2);
    await p.dash();
    const during = (await idle.dash()).around!.incidents[0]!;
    expect(during.done).toBeGreaterThan(10);
    expect(during.others).toBe(1);
    expect(during.mine).toBe(0);
    // the step ends without anybody asking; the next request is somebody else's
    w.at(w.base + 1, 0.5);
    const after = (await idle.dash()).around!;
    expect(after.incidents.every((i) => !i.id.startsWith('f1-boar-drive'))).toBe(true);
    expect(after.news.map((n) => n.textKo)).toContain(incident('f1-boar-drive')!.won.textKo);
    expect((await worldIn(w.db, 1, w.base + 1))!.after[0]).toMatchObject({ id: 'f1-boar-drive', won: true });
    expect(await p.events('incident_won')).toHaveLength(1);
    expect(await idle.events('incident_won')).toHaveLength(0);

    const [thanks] = (await p.dash()).around!.thanks;
    expect(thanks).toMatchObject({ nameKo: '내려오는 발굽', townKo: '시작의 도시', ready: false });
    expect(thanks!.kills).toBeGreaterThanOrEqual(40);
    // still out there
    expect((await p.send('/api/world/thanks', { id: thanks!.id })).json().error).toBe('quest_away');
    await w.db.delete(activities).where(eq(activities.characterId, p.id));
    const col = (await p.row()).col, potions = (await p.dash()).character!.inventory.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0;
    const all = await Promise.all([1, 2, 3].map(() => p.send('/api/world/thanks', { id: thanks!.id })));
    expect(all.map((r) => r.statusCode).sort()).toEqual([200, 404, 404]);
    const paid = await p.col('bounty');
    expect((await p.row()).col).toBeGreaterThan(col);
    expect(paid).toBeGreaterThan(0);
    const now = await p.dash();
    expect(now.around!.thanks).toEqual([]);
    expect(now.character!.inventory.find((i) => i.itemId === 'healingPotion')!.quantity).toBe(potions + BALANCE.world.incident.thanks.potions);
    // nobody else gets it by its name
    expect((await idle.send('/api/world/thanks', { id: thanks!.id })).statusCode).toBe(404);
  }, 60_000);

  it('can end badly, and then the town feels it', async () => {
    const step = w.base + 40;
    await w.decide(step, going(9000, step));
    w.at(step);
    const p = await w.player('Alone');
    await p.set(strong);
    await p.hunt();
    w.at(step + 1);
    await p.dash();
    const state = (await worldIn(w.db, 1, step + 1))!;
    expect(state.after[0]).toMatchObject({ won: false, need: 9000 });
    expect(state.after[0]!.helped).toBeGreaterThan(0);
    expect(state.pressure[FIELD]).toBeGreaterThanOrEqual(BALANCE.world.incident.lost);
    expect(await p.events('incident_lost')).toHaveLength(1);
    expect((await w.db.select().from(worldThanks)).filter((x) => x.characterId === p.id)).toHaveLength(0);
    await w.db.delete(activities).where(eq(activities.characterId, p.id));
    const shop = await p.get<ShopResponse>('/api/shop');
    expect(shop.now).toMatchObject({ mood: 'dire', supplies: 15 });
  }, 60_000);

  it('is followed by the worker as it goes, unlike a hunt that concerns nobody else', async () => {
    const step = w.base + 80;
    await w.decide(step, going(9000, step, 2));
    w.at(step);
    const there = await w.player('There'), else_ = await w.player('Elsewhere');
    for (const p of [there, else_]) await p.set(strong);
    await there.hunt();
    await else_.hunt('f1-north-plain');
    w.later(1);
    await settleOverdue(w.db, w.now());
    const deeds = await w.db.select().from(worldDeeds).where(eq(worldDeeds.step, step));
    expect(deeds.map((d) => d.characterId)).toEqual([there.id]);
  }, 60_000);
});

describe('what one hears, and what one pays', () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { w = await world('News'); });
  afterAll(() => w.close());

  it('never tells a newcomer of a town or a ground it does not know', async () => {
    const p = await w.player('New');
    const { areas, towns } = await p.get<HuntingAreasResponse>('/api/hunting/areas');
    const hidden = [
      ...FLOORS[1]!.towns.filter((x) => !towns.some((y) => y.id === x.id)).flatMap((x) => [`"${x.id}"`, x.nameKo.replace(/ 마을$/, '')]),
      ...Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && !areas.some((b) => b.id === a.id)).flatMap((a) => [`"${a.id}"`, a.nameKo]),
    ].filter((word) => !areas.some((a) => a.nameKo.includes(word)));
    expect(hidden.length).toBeGreaterThan(20);
    let told = 0, troubles = 0;
    for (let i = 0; i < 50; i++) {
      w.at(w.base + i, 1);
      const around = (await p.dash()).around!, news = await p.get<WorldNewsResponse>('/api/world/news');
      const all = JSON.stringify([around, news]);
      for (const word of hidden) expect(all.includes(word), `${w.base + i}: ${word}`).toBe(false);
      told += around.news.length; troubles += around.incidents.length;
      expect(news.steps.length).toBeLessThanOrEqual(BALANCE.world.told);
    }
    // and yet there is something to hear, and something to lend a hand with
    expect(told).toBeGreaterThan(20);
    expect(troubles).toBeGreaterThan(15);
  }, 60_000);

  it('sells what the town, its smith and the trader have, at the price of the hour and never above the one agreed to', async () => {
    const step = w.base + 200;
    // the grounds round the gate town are full: hard times
    await w.decide(step, { pressure: Object.fromEntries(Object.keys(quiet().pressure).map((id) => [id, 90])) });
    await w.decide(step + 1, { trader: { town: 'f1-horunka' } });
    await w.decide(step + 2, { trader: { town: CITY } });
    w.at(step);
    const p = await w.player('Buyer');
    await p.set({ col: 5000 });
    const shop = await p.get<ShopResponse>('/api/shop');
    const potion = shop.items.find((i) => i.itemId === 'healingPotion')!;
    expect(potion).toMatchObject({ price: supplyPrice(potion.usual!, 'dire'), shelf: 'common' });
    expect(potion.price).toBeGreaterThan(potion.usual!);
    // weapons keep their price
    expect(shop.items.filter((i) => i.weapon).every((i) => i.usual === undefined)).toBe(true);
    expect(shop.items.map((i) => i.itemId)).toEqual(shopStock(1));
    expect((await p.send('/api/shop/buy', { itemId: 'healingPotion', quantity: 1, price: potion.usual })).json().error).toBe('price_changed');
    await p.post('/api/shop/buy', { itemId: 'healingPotion', quantity: 2, price: potion.price });
    expect((await p.row()).col).toBe(5000 - 2 * potion.price);

    // the smith of a town sells to whoever stands in it
    const own = townWeapons('f1-horunka')[0]!;
    expect((await p.send('/api/shop/buy', { itemId: own, quantity: 1 })).json().error).toBe('not_for_sale');
    w.at(step + 1);
    await p.set({ town: 'f1-horunka' });
    const there = await p.get<ShopResponse>('/api/shop');
    expect(there.items.filter((i) => i.shelf === 'town').map((i) => i.itemId)).toEqual(townWeapons('f1-horunka'));
    expect(there.items.filter((i) => i.shelf === 'road').map((i) => ({ itemId: i.itemId, price: i.price }))).toEqual(traderShelf(1, step + 1));
    await p.post('/api/shop/buy', { itemId: own, quantity: 1 });
    expect((await p.dash()).character!.inventory.some((i) => i.itemId === own)).toBe(true);
    // and the trader is gone again with the next step
    const road = there.items.find((i) => i.shelf === 'road')!;
    w.at(step + 2);
    expect((await p.send('/api/shop/buy', { itemId: road.itemId, quantity: 1 })).json().error).toBe('not_for_sale');
  }, 60_000);
});

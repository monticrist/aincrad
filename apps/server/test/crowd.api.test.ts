import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, count, eq, isNotNull, isNull, ne, or } from 'drizzle-orm';
import { BALANCE, NPC_ADVENTURERS } from '@aincrad/game-data';
import type { DashboardResponse } from '@aincrad/shared';
import { Rng } from '@aincrad/game-engine';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { auctions, battles, characterQuests, characters, infoListings, inventoryItems, parties, partyLetters, partyMembers, raids } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { grantItem } from '../src/services/inventory.ts';
import { addObservations } from '../src/services/knowledge.ts';
import { workerPass } from '../src/worker.ts';

/**
 * A crowd does everything at once. Two who reach for each other's things in the same moment must both get an answer, and
 * never "something went wrong". On PostgreSQL their requests really run side by side (TEST_DATABASE_URL, as in
 * .github/workflows/render.yml); the embedded database takes one after the other, so there this only shows that the crowd
 * finds its way.
 */
const SIDE_BY_SIDE = Boolean(process.env.TEST_DATABASE_URL);
const PLAYERS = SIDE_BY_SIDE ? 32 : 10, ROUNDS = SIDE_BY_SIDE ? 80 : 12;

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret', AUTH_RATE_MAX: '1000', RATE_MAX: '100000',
} as NodeJS.ProcessEnv);
const MIN = 60_000;
const B = BALANCE.raid.booking;
let t = Date.parse('2026-12-01T00:03:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
const rng = new Rng(20);

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

type Answer = { statusCode: number; body: string };
type Player = { i: number; lives: number; id: string; accountId: string; get: (url: string) => Promise<Answer>; post: (url: string, payload?: unknown) => Promise<Answer> };

async function newcomer(i: number): Promise<Player> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `crowd${i}` } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  return {
    i, lives: 0, id: '', accountId: '',
    get: (url) => app.inject({ method: 'GET', url, headers: { cookie } }),
    post: (url, payload = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }),
  };
}

/** A character of their own (the next one, after a death), grown enough for a raid and with something to trade. */
async function comeToLife(p: Player): Promise<Answer> {
  await p.post('/api/death/acknowledge');
  const name = `crowd${p.i}v${p.lives++}`;
  const born = await p.post('/api/characters', { name, startingWeapon: 'oneHandedSword' });
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  if (!ch) return born;
  Object.assign(p, { id: ch.id, accountId: ch.accountId });
  await handle.db.transaction(async (tx) => {
    await tx.update(characters).set({ level: 8, col: 20_000, hp: 900, maxHp: 900 }).where(eq(characters.id, ch.id));
    await tx.insert(characterQuests).values({ characterId: ch.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    await grantItem(tx, ch.id, 'healingPotion', 60);
    await grantItem(tx, ch.id, 'boarHide', 40);
    // not the same for everybody, so that there is something to tell one another
    await addObservations(tx, ch.accountId, Object.fromEntries(['frenzyBoar', 'direWolf', 'forestWolf'].filter((_, k) => k !== p.i % 3)
      .flatMap((m) => [[`monster:${m}:sighted`, 3], [`monster:${m}:attack`, 2 + p.i % 4]])), 'hunting', new Date(t));
  });
  return born;
}

/** What there is to join, to bid on and to buy at the beginning of a round. */
async function around() {
  const { db } = handle;
  const ids = (rows: { id: string }[]) => rows.map((x) => x.id);
  return {
    alive: new Set((await db.select({ id: characters.id }).from(characters).where(eq(characters.status, 'alive'))).map((x) => x.id)),
    parties: ids(await db.select({ id: parties.id }).from(parties).where(eq(parties.status, 'forming'))),
    raids: ids(await db.select({ id: raids.id }).from(raids).where(eq(raids.status, 'forming'))),
    auctions: await db.select().from(auctions).where(eq(auctions.status, 'open')),
    tales: ids(await db.select({ id: infoListings.id }).from(infoListings).where(eq(infoListings.status, 'open'))),
    bags: await db.select().from(inventoryItems).where(eq(inventoryItems.stackable, true)),
    members: await db.select({ id: partyMembers.id, who: partyMembers.characterId, leader: parties.leaderCharacterId }).from(partyMembers).innerJoin(parties, eq(parties.id, partyMembers.partyId)),
    letters: ids(await db.select({ id: partyLetters.id }).from(partyLetters)),
    names: (await db.select({ name: characters.name }).from(characters).where(eq(characters.status, 'alive'))).map((x) => x.name),
    fights: ids(await db.select({ id: battles.id }).from(battles).where(eq(battles.status, 'running'))),
  };
}
type World = Awaited<ReturnType<typeof around>>;

const companion = () => rng.pick(NPC_ADVENTURERS.filter((n) => n.floor === 1)).id;
/** One of the next two hours that can be booked: there is never enough room for everybody. */
const hour = () => new Date((Math.ceil((t + B.noticeMinutes * MIN) / (B.slotMinutes * MIN)) + rng.int(0, 1)) * B.slotMinutes * MIN).toISOString();
const reckless = { potionAt: 30, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const one = <T>(list: T[], act: (x: T) => Promise<Answer>) => (list.length ? act(rng.pick(list)) : null);

/** [how often, what]; null: there is nothing to do it with just now. */
const DEEDS: Record<string, [number, (p: Player, w: World) => Promise<Answer> | null]> = {
  foundParty: [4, (p) => p.post('/api/party', { name: `P${p.i}`, role: 'striker' })],
  joinParty: [9, (p, w) => one(w.parties, (id) => p.post(`/api/party/${id}/join`, { role: 'tank' }))],
  leaveParty: [2, (p) => p.post('/api/party/leave')],
  askParty: [5, (p, w) => one(w.parties, (id) => p.post(`/api/party/${id}/ask`, { role: 'support' }))],
  invite: [5, (p, w) => one(w.names, (name) => p.post('/api/party/invite', { name }))],
  answer: [9, (p, w) => one(w.letters, (id) => p.post(`/api/party/letters/${id}/answer`, { accept: rng.int(0, 3) > 0, role: 'tank' }))],
  notice: [3, (p) => p.post('/api/party/notice', { purpose: 'hunt', entry: rng.pick(['open', 'open', 'ask', 'closed']), areaId: null, minLevel: 1, roles: [] })],
  handLead: [3, (p, w) => one(w.members.filter((m) => m.leader === p.id && m.who && m.who !== p.id), (m) => p.post('/api/party/lead', { memberId: m.id }))],
  endParty: [1, (p) => p.post('/api/party/disband')],
  seekParty: [2, (p) => p.post('/api/party/seek', { seeking: { role: 'tank', purpose: 'hunt' } })],
  hire: [7, (p) => p.post('/api/party/hire', { npcId: companion() })],
  dismiss: [2, (p, w) => one(w.members.filter((m) => m.leader === p.id && m.who !== p.id), (m) => p.post(`/api/party/members/${m.id}/dismiss`))],
  command: [4, (p, w) => one(w.fights, (id) => p.post(`/api/battles/${id}/command`, { category: 'withdrawal', directiveId: rng.pick(['early', 'individual', 'together']) }))],
  watch: [4, (p, w) => one(w.fights, (id) => p.get(`/api/battles/${id}?since=0`))],
  role: [2, (p) => p.post('/api/party/role', { role: rng.pick(['tank', 'striker', 'support']) })],
  directive: [3, (p) => p.post('/api/party/directive', { category: 'timing', directiveId: rng.pick(['chain', 'sync', 'independent']) })],
  foundRaid: [4, (p) => p.post('/api/raid', { name: `R${p.i}` })],
  joinRaid: [6, (p, w) => one(w.raids, (id) => p.post(`/api/raid/${id}/join`))],
  leaveRaid: [2, (p) => p.post('/api/raid/leave')],
  book: [7, (p) => p.post('/api/raid/book', { startsAt: hour(), acknowledgeRisk: true })],
  unbook: [1, (p) => p.post('/api/raid/unbook')],
  lastAttack: [2, (p) => p.post('/api/raid/last-attack', { seek: rng.next() < 0.5 })],
  raidDirective: [2, (p) => p.post('/api/raid/directive', { category: 'withdrawal', directiveId: rng.pick(['early', 'individual', 'together']) })],
  auction: [6, (p, w) => one(w.bags.filter((b) => b.characterId === p.id && b.quantity > 1), (b) =>
    p.post('/api/market/auctions', { inventoryItemId: b.id, quantity: 1, startPrice: 10, buyoutPrice: rng.next() < 0.5 ? 60 : null, hours: 1 }))],
  bid: [8, (p, w) => one(w.auctions, (a) => p.post(`/api/market/auctions/${a.id}/bid`, { amount: (a.currentBid ?? 10) + 15 }))],
  buyout: [3, (p, w) => one(w.auctions, (a) => p.post(`/api/market/auctions/${a.id}/buyout`))],
  cancel: [2, (p, w) => one(w.auctions.filter((a) => a.sellerCharacterId === p.id), (a) => p.post(`/api/market/auctions/${a.id}/cancel`))],
  tell: [3, (p) => p.post('/api/market/info', { subjectKind: 'monster', subjectId: rng.pick(['frenzyBoar', 'direWolf', 'forestWolf']), price: 20 })],
  listen: [6, (p, w) => one(w.tales, (id) => p.post(`/api/market/info/${id}/buy`))],
  hunt: [6, (p) => p.post('/api/activity/start', { type: 'hunting', areaId: rng.pick(['f1-west-field', 'f1-labyrinth-outskirts']), policy: reckless, acknowledgeRisk: true })],
  home: [4, (p) => p.post('/api/activity/stop')],
  look: [10, (p) => p.get(rng.pick(['dashboard', 'party', 'raid', 'raid-path', 'market', 'climb', 'quests', 'knowledge', 'floors', 'hunting/areas', 'presets', 'shop']
    .map((page) => `/api/${page}`)))],
};
const LOTS = Object.entries(DEEDS).flatMap(([what, [often]]) => Array<string>(often).fill(what));

it('a crowd doing everything at once gets an answer every time', async () => {
  const players: Player[] = [];
  for (let i = 0; i < PLAYERS; i++) players.push(await newcomer(i));
  const wrong: string[] = [];
  const done: Record<string, number> = {};
  const note = (what: string, a: Answer | null) => {
    if (!a) return;
    if (a.statusCode >= 500) wrong.push(`${what}: ${a.statusCode} ${a.body.slice(0, 200)}`);
    if (a.statusCode < 300) done[what] = (done[what] ?? 0) + 1;
  };
  for (let round = 0; round < ROUNDS; round++) {
    const w = await around();
    await Promise.all([
      ...players.map(async (p) => {
        if (!w.alive.has(p.id)) return note('comeToLife', await comeToLife(p));
        const what = rng.pick(LOTS);
        note(what, await DEEDS[what]![1](p, w));
      }),
      // the worker does not wait for anybody either
      workerPass(handle.db, () => new Date(t), (step, err) => wrong.push(`worker, ${step}: ${String((err as Error).cause ?? err)}`)),
    ]);
    t += rng.int(2, 9) * MIN;
  }
  expect(wrong).toEqual([]);
  // the common ones came off, so there was something to get in the way of
  if (SIDE_BY_SIDE) expect(['joinParty', 'hire', 'joinRaid', 'book', 'bid', 'buyout', 'listen', 'hunt', 'dismiss', 'askParty', 'invite', 'answer', 'handLead'].filter((what) => !done[what]), JSON.stringify(done)).toEqual([]);

  // and nobody slipped in past a limit while somebody else was looking the other way
  const sizes = await handle.db.select({ n: count() }).from(partyMembers).groupBy(partyMembers.partyId);
  expect(Math.max(0, ...sizes.map((x) => x.n))).toBeLessThanOrEqual(BALANCE.capacity.partyMembers);
  const lanes = await handle.db.select({ n: count() }).from(parties).where(and(isNotNull(parties.raidId), ne(parties.status, 'disbanded'))).groupBy(parties.raidId);
  expect(Math.max(0, ...lanes.map((x) => x.n))).toBeLessThanOrEqual(BALANCE.capacity.raidParties);
  // a party goes on under somebody who is alive and in it, or it has ended (A57)
  const headless = await handle.db.select({ name: parties.name }).from(parties).innerJoin(characters, eq(characters.id, parties.leaderCharacterId))
    .leftJoin(partyMembers, and(eq(partyMembers.partyId, parties.id), eq(partyMembers.characterId, parties.leaderCharacterId)))
    .where(and(eq(parties.status, 'forming'), or(ne(characters.status, 'alive'), isNull(partyMembers.id))));
  expect(headless).toEqual([]);
  // whoever has found a party has no letter left to answer
  expect(await handle.db.select({ id: partyLetters.id }).from(partyLetters).innerJoin(partyMembers, eq(partyMembers.characterId, partyLetters.characterId))).toEqual([]);
}, 300_000);

// The embedded database has a single connection, so there everybody waits for everybody.
it.runIf(SIDE_BY_SIDE)('fourteen come back from a night of hunting at once, and nobody else has to wait for them', async () => {
  const back: Player[] = [];
  for (let i = 0; i < 14; i++) {
    const p = await newcomer(100 + i);
    await comeToLife(p);
    await handle.db.update(characters).set({ level: 20, hp: 1_000_000, maxHp: 1_000_000 }).where(eq(characters.id, p.id));
    expect((await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: reckless, acknowledgeRisk: true })).statusCode).toBe(200);
    back.push(p);
  }
  t += 16 * 60 * MIN;
  const began = performance.now();
  let slowest = 0, waiting = true;
  const others = (async () => {
    while (waiting) {
      const asked = performance.now();
      expect((await app.inject({ url: '/api/health' })).statusCode).toBe(200);
      slowest = Math.max(slowest, performance.now() - asked);
      await new Promise((next) => { setTimeout(next, 50); });
    }
  })();
  // a page that takes long gets loaded again
  const answers = await Promise.all(back.flatMap((p) => [p.get('/api/dashboard'), p.get('/api/dashboard'), p.get('/api/dashboard')]));
  waiting = false;
  const took = performance.now() - began;
  await others;
  expect(answers.map((a) => a.statusCode)).toEqual(answers.map(() => 200));
  const bouts = back.map((_, i) => (JSON.parse(answers[i * 3]!.body) as DashboardResponse).character?.activity?.totals.bouts ?? 0);
  expect(Math.max(...bouts)).toBeGreaterThan(1000);
  // with every connection in the hands of a night, the others would wait until the first of them is done
  expect(slowest, `the nights took ${Math.round(took)} ms`).toBeLessThan(took / 5);
}, 300_000);

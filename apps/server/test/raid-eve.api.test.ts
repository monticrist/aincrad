import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { BattleView, DashboardResponse, RaidEveView, RaidResponse } from '@aincrad/shared';
import { BALANCE, EVE_LINES, EVE_WORDS, eveLine } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battles, characterQuests, characters, inventoryItems, partyMembers, parties } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { keepAppointments } from '../src/services/raid.ts';

/** The night before a raid sets out (A71): when it begins, who can say what, and what becomes of it afterwards. */
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret', AUTH_RATE_MAX: '60' } as NodeJS.ProcessEnv);
const B = BALANCE.raid.booking, E = BALANCE.raid.eve, MIN = 60_000, HOUR = 60 * MIN;
let t = Date.parse('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

type Player = Awaited<ReturnType<typeof player>>;
async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const { id } = (await dash()).character!;
  await handle.db.update(characters).set({ level: 6 }).where(eq(characters.id, id));
  const raid = async () => ((await get('/api/raid')).json() as RaidResponse).raid;
  const eve = async () => (await raid())!.eve!;
  const say = async (line: string | null) => { const r = await post('/api/raid/words', { line }); return r.statusCode === 200 ? 'ok' : r.json().error as string; };
  return { id, name, get, post, dash, raid, eve, say };
}
async function party(name: string, join?: string) {
  const p = await player(name);
  await p.post('/api/party', { name: `${name}조`, role: 'striker' });
  if (join) expect((await p.post(`/api/raid/${join}/join`)).statusCode).toBe(200);
  else {
    await handle.db.insert(characterQuests).values({ characterId: p.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    expect((await p.post('/api/raid', { name: `${name}대` })).statusCode).toBe(200);
  }
  return p;
}
const bookFor = async (p: Player, at: number) => expect((await p.post('/api/raid/book', { startsAt: new Date(at).toISOString(), acknowledgeRisk: true })).statusCode).toBe(200);
const next = (after: number) => Math.ceil((t + after) / (B.slotMinutes * MIN)) * B.slotMinutes * MIN;
const ids = (e: RaidEveView) => e.lines.map((l) => l.id);
const mineOf = (e: RaidEveView) => e.fires.find((f) => f.isMine)!;

describe('the eve of a raid (A71)', () => {
  let lead: Player, second: Player, hour: number;

  it('begins some hours before the raid sets out, for whoever goes, and not without a booked hour', async () => {
    lead = await party('Eve1');
    second = await party('Eve2', (await lead.raid())!.id);
    expect((await lead.raid())!.eve).toBeNull();
    expect(await lead.say('back')).toBe('invalid_request');
    hour = next((E.hours + 6) * HOUR);
    await bookFor(lead, hour);
    expect((await lead.raid())!.eve).toBeNull();
    expect((await lead.dash()).departure).toEqual({ raidName: 'Eve1대', startsAt: new Date(hour).toISOString() });
    expect(await lead.say('back')).toBe('invalid_request');
    t = hour - E.hours * HOUR;
    for (const p of [lead, second]) expect(await p.eve()).toMatchObject({ mine: null, missing: [] });
    expect((await lead.dash()).departure!.quiet).toBe(true);
    const outsider = await player('EveOut');
    expect(await outsider.say('back')).toBe('not_in_raid');
    expect((await outsider.dash()).departure).toBeNull();
  });

  it('has a fire to each party, oneself first at one\'s own, and whoever was hired says a word of their own', async () => {
    const [own] = await handle.db.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, lead.id));
    await handle.db.insert(partyMembers).values({ partyId: own!.id, npcId: 'npc-tank-1', role: 'tank', joinedAt: new Date(0) });
    const eve = await lead.eve();
    expect(eve.fires.map((f) => [f.name, f.isMine, f.people.length])).toEqual([['Eve1조', true, 2], ['Eve2조', false, 1]]);
    expect(mineOf(eve).people).toEqual([{ nameKo: 'Eve1', isMe: true, saidKo: null }, { nameKo: '바렌', isMe: false, saidKo: EVE_WORDS['npc-tank-1'] }]);
    expect(mineOf(await second.eve()).name).toBe('Eve2조');
  });

  it('offers only what is true of whoever speaks, and nothing else is taken or told of', async () => {
    const always = EVE_LINES.filter((l) => !l.when).map((l) => l.id);
    expect(ids(await lead.eve())).toEqual(['together', 'first', ...always]);
    expect(ids(await second.eve())).toEqual(['first', ...always]);
    // the wire tells of nothing one has not met: neither what is said by others in another case, nor when
    const wire = JSON.stringify(await second.eve());
    for (const l of EVE_LINES.filter((x) => x.when && x.when !== 'first')) expect(wire).not.toContain(l.textKo);
    for (const line of ['fists', 'together', 'nothing-like-it']) expect(await second.say(line)).toBe('invalid_request');
    expect((await second.post('/api/raid/words', {})).statusCode).toBe(400);
    // a weapon worked on, and going for the last blow
    await handle.db.update(inventoryItems).set({ enhance: E.bladeFrom, enhanceUsed: E.bladeFrom }).where(and(eq(inventoryItems.characterId, second.id), eq(inventoryItems.equippedSlot, 'weapon')));
    expect((await second.post('/api/raid/last-attack', { seek: true })).statusCode).toBe(200);
    expect(ids(await second.eve())).toEqual(['last', 'first', 'weapon', ...always]);
    // no more than so many of one's own
    await handle.db.insert(characters).values({ ...(await handle.db.select().from(characters).where(eq(characters.id, second.id)))[0]!, id: crypto.randomUUID(), name: 'EveGone', status: 'dead', diedAt: new Date(t) });
    expect(ids(await second.eve())).toEqual(['last', 'before-us', 'first', ...always]);
  });

  it('is heard by everybody who goes, can be another line until they set out, and stops being asked for', async () => {
    expect(await second.say('back')).toBe('ok');
    expect((await second.eve()).mine).toBe('back');
    expect((await second.dash()).departure!.quiet).toBeUndefined();
    const heard = async () => (await lead.eve()).fires.find((f) => !f.isMine)!.people[0]!.saidKo;
    expect(await heard()).toBe(eveLine('back')!.textKo);
    expect(await second.say('afraid')).toBe('ok');
    expect(await heard()).toBe(eveLine('afraid')!.textKo);
    expect(await second.say(null)).toBe('ok');
    expect(await heard()).toBeNull();
    expect((await second.dash()).departure!.quiet).toBe(true);
    expect(await second.say('before-us')).toBe('ok');
    expect(await lead.say('together')).toBe('ok');
  });

  it('goes when it is no longer true, and is not carried along to another raid', async () => {
    const third = await party('Eve3', (await lead.raid())!.id);
    expect((await third.post('/api/raid/last-attack', { seek: true })).statusCode).toBe(200);
    expect(await third.say('last')).toBe('ok');
    expect((await third.post('/api/raid/last-attack', { seek: false })).statusCode).toBe(200);
    expect((await third.eve()).mine).toBeNull();
    expect(await third.say('sky')).toBe('ok');
    expect((await third.post('/api/raid/last-attack', { seek: false })).statusCode).toBe(200);
    expect((await third.eve()).mine).toBe('sky');
    const { id } = (await lead.raid())!;
    for (const [url, code] of [['/api/raid/leave', 200], [`/api/raid/${id}/join`, 200]] as const) expect((await third.post(url)).statusCode).toBe(code);
    expect((await third.eve()).mine).toBeNull();
    expect((await third.post('/api/raid/leave')).statusCode).toBe(200);
  });

  it('is kept with the battle: in its report, on the page of whoever died, and at the raid\'s next fire', async () => {
    // one of them will not outlive the first blow, the other can take all of them
    await handle.db.update(characters).set({ hp: 40, maxHp: 40, huntingPolicy: { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' } }).where(eq(characters.id, second.id));
    await handle.db.update(characters).set({ hp: 90_000, maxHp: 90_000, col: 50_000 }).where(eq(characters.id, lead.id));
    t = hour;
    await keepAppointments(handle.db, new Date(t));
    const { battleId } = await lead.dash();
    expect(battleId).toBeTruthy();
    expect((await lead.raid())!.eve).toBeNull();
    expect(await lead.say('back')).toBe('battle_running');
    // a line is left for one raid
    expect((await handle.db.select({ words: partyMembers.words }).from(partyMembers).innerJoin(parties, eq(parties.id, partyMembers.partyId))).every((m) => m.words === null)).toBe(true);
    t += 13 * MIN;
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');
    const said = Object.fromEntries(end.report!.units.map((u) => [u.nameKo, u.saidKo]));
    expect(said).toMatchObject({ Eve1: eveLine('together')!.textKo, Eve2: eveLine('before-us')!.textKo });
    expect(said['바렌']).toBeUndefined();
    const { death } = await second.dash();
    expect(death!.saidKo).toBe(eveLine('before-us')!.textKo);
    if (end.status === 'won') return;
    // those who are left book again: at that fire somebody is missing, and one of them knows the door
    await bookFor(lead, next(B.noticeMinutes * MIN));
    const eve = await lead.eve();
    expect(eve.missing).toEqual([{ name: 'Eve2', saidKo: eveLine('before-us')!.textKo }]);
    expect(eve.mine).toBeNull();
    expect(ids(eve).slice(0, 2)).toEqual(['together', 'door']);
    // whoever said nothing is remembered without words
    await handle.db.update(battles).set({ words: null }).where(eq(battles.id, battleId!));
    expect((await lead.eve()).missing).toEqual([{ name: 'Eve2', saidKo: null }]);
  });
});

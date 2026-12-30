import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import type { DashboardResponse, HuntingAreasResponse, PartyResponse, RaidPathResponse, RaidResponse } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { battles, characterEvents, characterQuests, characters, inventoryItems, raids, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { clearFloor } from '../src/services/battle.ts';
import { killCharacter } from '../src/services/death.ts';
import { keepAppointments } from '../src/services/raid.ts';
import { workerPass } from '../src/worker.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const B = BALANCE.raid.booking;
const MIN = 60_000;
let t = Date.parse('2026-12-01T00:03:00Z');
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
  const { id } = ((await get('/api/dashboard')).json() as DashboardResponse).character!;
  await handle.db.update(characters).set({ level: 6 }).where(eq(characters.id, id));
  const raid = async () => (await get('/api/raid')).json() as RaidResponse;
  const book = (startsAt: number | string) => post('/api/raid/book', { startsAt: new Date(startsAt).toISOString(), acknowledgeRisk: true });
  /** hands the weapon back, or takes it up again */
  const arm = (on: boolean) => handle.db.update(inventoryItems).set({ equippedSlot: on ? 'weapon' : null }).where(and(eq(inventoryItems.characterId, id), eq(inventoryItems.itemId, 'smallSword')));
  const told = async (type: string) => (await handle.db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), eq(characterEvents.type, type))).orderBy(asc(characterEvents.id))).map((e) => e.payload);
  return { get, post, id, name, raid, book, arm, told };
}
/** A leader of a party of one, with a raid of their own unless they join somebody else's. */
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
/** A hunt that is still going on at the notice and gets home alive, whatever it meets. */
async function hunt(p: Player) {
  await handle.db.update(characters).set({ hp: 5000, maxHp: 5000 }).where(eq(characters.id, p.id));
  const policy = { potionAt: 60, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
  return p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy, acknowledgeRisk: true });
}
const raidId = async (p: Player) => (await p.raid()).raid!.id;
const slot = (n: number) => Math.ceil((t + B.noticeMinutes * MIN) / (B.slotMinutes * MIN)) * B.slotMinutes * MIN + n * B.slotMinutes * MIN;

describe('the boss room is booked by the hour, one raid at a time (A41)', () => {
  it('a slot always outlasts the longest boss fight, so one raid is out before the next goes in', () => {
    const fight = (BALANCE.combat.calibration.pacing.maxTicks * BALANCE.combat.tickMs) / MIN;
    expect(B.graceMinutes + fight).toBeLessThan(B.slotMinutes);
    // and whoever is called back from a hunt is home in time, even with no nearer town known than the farthest
    const walk = Math.max(...Object.values(HUNTING_AREAS).flatMap((a) => a.roads.map((r) => r.bouts))) * BALANCE.hunting.boutSeconds / 60;
    expect(walk).toBeLessThan(B.noticeMinutes);
  });

  it('only the raid leader books, on the half hour, neither too soon nor too far ahead; everyone in the raid hears of it', async () => {
    const lead = await party('book1');
    const second = await party('book2', await raidId(lead));
    const other = await party('book3');
    const view = await lead.raid();
    expect(view.raid!.startsAt).toBeNull();
    expect(view.timetable).toMatchObject({ slotMinutes: B.slotMinutes, noticeMinutes: B.noticeMinutes, booked: [] });
    expect(Date.parse(view.timetable!.from)).toBe(slot(0));

    expect((await second.book(slot(0))).json().error).toBe('not_raid_leader');
    expect((await lead.post('/api/raid/book', { startsAt: new Date(slot(0)).toISOString() })).statusCode).toBe(400); // the risk was not accepted
    expect((await lead.book(slot(0) + MIN)).json().error).toBe('slot_invalid');
    expect((await lead.book(slot(-1))).json().error).toBe('slot_invalid');
    expect((await lead.book(slot(0) + (B.horizonDays + 1) * 24 * 60 * MIN)).json().error).toBe('slot_invalid');

    const booked = (await lead.book(slot(1))).json() as RaidResponse;
    expect(Date.parse(booked.raid!.startsAt!)).toBe(slot(1));
    for (const p of [lead, second]) expect(await p.told('raid_booked')).toEqual([{ raid: 'book1대', startsAt: new Date(slot(1)).toISOString() }]);
    // the hour is spoken for, and everyone can see by whom
    expect((await other.book(slot(1))).json().error).toBe('slot_taken');
    expect((await other.raid()).timetable!.booked).toEqual([expect.objectContaining({ raidName: 'book1대', leaderName: 'book1', parties: 2, fighting: false })]);
    expect((await other.raid()).openRaids.find((r) => r.name === 'book1대')!.startsAt).toBe(new Date(slot(1)).toISOString());
    // it can be moved, and then the old hour is free
    expect((await lead.book(slot(2))).statusCode).toBe(200);
    expect((await other.book(slot(1))).statusCode).toBe(200);
    // two leaders reaching for one hour at once: one of them gets it
    const both = await Promise.all([lead.book(slot(3)), other.book(slot(3))]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    // or given back
    for (const p of [lead, other]) expect((await p.post('/api/raid/unbook')).statusCode).toBe(200);
    expect((await lead.raid()).timetable!.booked).toEqual([]);
    expect(await second.told('raid_unbooked')).toHaveLength(1);
    for (const p of [lead, other]) await p.post('/api/raid/leave');
  });

  it('sets out by itself: hunters are called home, whoever is not ready stays behind, and the next raid waits its turn', async () => {
    const lead = await party('go1');
    const hunter = await party('go2', await raidId(lead)), unarmed = await party('go3', await raidId(lead));
    const next = await party('go4');
    const path = async (p: Player) => ((await p.get('/api/raid-path')).json() as RaidPathResponse).steps.find((s) => s.id === 'raid')!;
    expect((await path(lead)).done).toBe(false);
    const hour = slot(0);
    expect((await lead.book(hour)).statusCode).toBe(200);
    expect((await next.book(hour + B.slotMinutes * MIN)).statusCode).toBe(200);
    expect((await path(hunter)).done).toBe(true);
    expect(((await hunter.get('/api/dashboard')).json() as DashboardResponse).departure).toEqual({ raidName: 'go1대', startsAt: new Date(hour).toISOString(), quiet: true });

    t = hour - (B.noticeMinutes + 1) * MIN;
    expect((await hunt(hunter)).statusCode).toBe(200);
    // the notice: still out there, called home, and nobody else goes out any more
    t = hour - B.noticeMinutes * MIN;
    await keepAppointments(handle.db, new Date(t));
    expect(((await hunter.get('/api/dashboard')).json() as DashboardResponse).character!.activity!.phase).toBe('returning');
    expect(await hunter.told('hunt_recall')).toEqual([{ areaId: 'f1-west-field', reason: 'raid', town: 'f1-town-of-beginnings' }]);
    expect((await hunt(unarmed)).json().error).toBe('raid_departing');

    await unarmed.arm(false);
    // a raid just lost leaves its marks, but nobody sets out from town hurt
    await handle.db.update(characters).set({ hp: 1 }).where(eq(characters.id, lead.id));
    t = hour - 1000;
    expect(((await hunter.get('/api/dashboard')).json() as DashboardResponse).character!.activity).toBeNull(); // home by now
    expect((await lead.raid()).raid!).toMatchObject({ battleId: null, status: 'forming' });
    expect((await lead.raid()).raid!.parties.map((p) => p.notReadyKo).sort()).toEqual([null, null, '무기를 들지 않은 인원이 있음'].sort());
    t = hour;
    await keepAppointments(handle.db, new Date(t));
    const { raid } = await lead.raid();
    expect(raid).toMatchObject({ status: 'in_battle' });
    const [battle] = await handle.db.select().from(battles).where(eq(battles.id, raid!.battleId!));
    expect(battle!.startedAt.getTime()).toBe(hour);
    expect(battle!.init.combatants.filter((c) => c.kind === 'player').map((c) => c.nameKo).sort()).toEqual(['go1', 'go2']);
    expect(battle!.init.combatants.filter((c) => c.kind === 'player').every((c) => c.hp === c.maxHp)).toBe(true);
    // the raid went in from the last town before the labyrinth, and will come back to it; now they know where it lies
    const stands = async (p: Player) => ((await p.get('/api/dashboard')).json() as DashboardResponse).character!.town.id;
    const knows = async (p: Player) => ((await p.get('/api/hunting/areas')).json() as HuntingAreasResponse).towns.map((x) => x.id);
    expect(await Promise.all([lead, hunter, unarmed].map(stands))).toEqual(['f1-tolbana', 'f1-tolbana', 'f1-town-of-beginnings']);
    expect(await knows(hunter)).toContain('f1-tolbana');
    expect(await knows(unarmed)).toEqual(['f1-town-of-beginnings']);
    // the one left behind keeps their party and is told why
    expect(await unarmed.told('raid_left_behind')).toEqual([{ raid: 'go1대', why: '무기를 들지 않은 인원이 있음' }]);
    expect(((await unarmed.get('/api/party')).json() as PartyResponse).party!.raidId).toBeNull();
    expect((await next.raid()).timetable!.booked.map((b) => [b.raidName, b.fighting])).toEqual([['go1대', true], ['go4대', false]]);

    // the next hour: the first fight is over (settled on the way), the second raid goes in; never two at once
    t = hour + B.slotMinutes * MIN;
    await keepAppointments(handle.db, new Date(t));
    const running = await handle.db.select({ raidId: battles.raidId }).from(battles).where(eq(battles.status, 'running'));
    expect(running).toEqual([{ raidId: (await next.raid()).raid!.id }]);
    // a raid that lost has to book the room again
    const [first] = await handle.db.select().from(raids).where(eq(raids.name, 'go1대'));
    expect(first!.startsAt === null || first!.status === 'disbanded').toBe(true);
    t += B.slotMinutes * MIN;
    await next.raid();
  });

  it('a raid whose leader is not ready, or that the server could not send out in time, stays home and may book again', async () => {
    const lead = await party('late1');
    await lead.book(slot(0));
    await lead.arm(false);
    t = slot(0);
    expect((await lead.raid()).raid).toMatchObject({ startsAt: null, battleId: null, status: 'forming' });
    expect(await lead.told('raid_lapsed')).toEqual([{ raid: 'late1대', why: 'leader' }]);

    await lead.arm(true);
    expect((await lead.book(slot(0))).statusCode).toBe(200);
    t = slot(0) + (B.graceMinutes + 1) * MIN;
    expect((await lead.raid()).raid).toMatchObject({ startsAt: null, battleId: null });
    expect((await lead.told('raid_lapsed')).at(-1)).toEqual({ raid: 'late1대', why: 'late' });

    // the server slept through the notice but woke before the hour was lost: the walk home still counts from the notice
    const hour = slot(1);
    expect((await lead.book(hour)).statusCode).toBe(200);
    t = hour - (B.noticeMinutes + 1) * MIN;
    expect((await hunt(lead)).statusCode).toBe(200);
    t = hour + MIN;
    expect((await lead.raid()).raid!.battleId).not.toBeNull();
    t += B.slotMinutes * MIN;
    await lead.raid();
  });

  it('a server that slept through the call home wakes in time: whoever asks first, the hunt ended when the call came', async () => {
    for (const [name, asks] of [
      ['woke1', (p: Player) => p.get('/api/dashboard')], ['woke2', () => workerPass(handle.db, () => new Date(t), (step, err) => { throw new Error(step, { cause: err }); })],
    ] as [string, (p: Player) => Promise<unknown>][]) {
      const lead = await party(name);
      const hour = slot(1);
      expect((await lead.book(hour)).statusCode).toBe(200);
      t = hour - 45 * MIN;
      expect((await hunt(lead)).statusCode).toBe(200);
      t = hour - MIN; // nine minutes after the call, one before the hour
      await asks(lead);
      expect(await lead.told('hunt_recall')).toHaveLength(1);
      expect(((await lead.get('/api/dashboard')).json() as DashboardResponse).character!.activity, name).toBeNull();
      t = hour;
      expect((await lead.raid()).raid, name).toMatchObject({ status: 'in_battle' });
      t += B.slotMinutes * MIN;
      await lead.raid();
    }
  });

  it('a raid ends with its leader, and gives its hour back', async () => {
    const lead = await party('dead1');
    const second = await party('dead2', await raidId(lead));
    await lead.book(slot(0));
    await handle.db.transaction(async (tx) => {
      const [ch] = await tx.select().from(characters).where(eq(characters.id, lead.id));
      await killCharacter(tx, ch!, ch!.level, { kind: 'withdraw' } as never, 'f1-west-field', [], new Date(t));
    });
    expect(await second.raid()).toMatchObject({ raid: null, timetable: { booked: [] } });
    expect(await second.told('raid_lapsed')).toEqual([{ raid: 'dead1대', why: 'leaderDied' }]);
  });

  it('a boss that has fallen is never fought again: bookings are called off and nobody can form, join or book', async () => {
    const lead = await party('gone1'), late = await player('gone2');
    await late.post('/api/party', { name: '늦은', role: 'striker' });
    await lead.book(slot(3));
    const id = await raidId(lead);
    await handle.db.transaction((tx) => clearFloor(tx, 1, '00000000-0000-0000-0000-000000000000', [], new Date(t)));
    expect(await lead.told('raid_called_off')).toEqual([{ floor: 1 }]);
    const view = await lead.raid();
    expect(view).toMatchObject({ raid: null, openRaids: [], floorCleared: true, timetable: null });
    expect(((await lead.get('/api/dashboard')).json() as DashboardResponse).departure).toBeNull();
    expect(((await lead.get('/api/party')).json() as PartyResponse).party).not.toBeNull();
    expect((await lead.book(slot(3))).json().error).toBe('boss_defeated');
    expect((await lead.post('/api/raid', { name: '다시' })).json().error).toBe('boss_defeated');
    expect((await late.post(`/api/raid/${id}/join`)).json().error).toBe('boss_defeated');
    const before = await handle.db.$count(battles);
    t = slot(3);
    await keepAppointments(handle.db, new Date(t));
    expect(await handle.db.$count(battles)).toBe(before);
    expect((await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 2)))[0]!.state).toBe('open_unexplored');
  });
});

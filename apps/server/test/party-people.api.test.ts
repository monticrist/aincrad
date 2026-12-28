import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { BALANCE } from '@aincrad/game-data';
import type { DashboardResponse, PartyNotice, PartyResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characterEvents, characterQuests, characters, parties, partyLetters, partyMembers, raids } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { killCharacter } from '../src/services/death.ts';

/**
 * People finding each other and staying together (A57). What two do at once really runs at once on PostgreSQL
 * (TEST_DATABASE_URL); the embedded database takes one after the other, and the outcome has to be the same.
 */
const config = loadConfig({
  AUTH_RATE_MAX: '1000', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const HOUR = 3_600_000, P = BALANCE.party;
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const open: PartyNotice = { purpose: 'hunt', entry: 'open', areaId: null, minLevel: 1, roles: [] };
let calls = 0;
async function player(name: string, level = 5) {
  const from = `10.0.${Math.floor(calls / 200)}.${calls++ % 200}`;
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name }, remoteAddress: from });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie }, remoteAddress: from });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie }, remoteAddress: from });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  await handle.db.update(characters).set({ level, col: 5000 }).where(eq(characters.id, ch!.id));
  /** 'ok', or why not */
  const says = async (url: string, payload: unknown = {}) => { const r = await post(url, payload); return r.statusCode < 300 ? 'ok' : (r.json() as { error: string }).error; };
  const party = async (query = '') => (await get(`/api/party${query}`)).json() as PartyResponse;
  const news = async (type: string) => (await handle.db.select().from(characterEvents)
    .where(and(eq(characterEvents.characterId, ch!.id), eq(characterEvents.type, type))).orderBy(characterEvents.id)).map((e) => e.payload);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const found = async (title: string, notice: Partial<PartyNotice> = {}) => {
    expect(await says('/api/party', { name: title, role: 'striker' })).toBe('ok');
    if (Object.keys(notice).length) expect(await says('/api/party/notice', { ...open, ...notice })).toBe('ok');
    return (await party()).party!.id;
  };
  return { id: ch!.id, accountId: ch!.accountId, name, get, post, says, party, news, dash, found };
}
type Player = Awaited<ReturnType<typeof player>>;
const names = async (p: Player) => (await p.party()).party?.members.map((m) => m.name).sort() ?? null;
const die = async (p: Player) => {
  const [ch] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
  await handle.db.transaction((tx) => killCharacter(tx, ch!, ch!.level, { monsterId: 'frenzyBoar', abilityId: null, damage: 9, hpBefore: 5 } as never, 'f1-west-field', [], new Date(t)));
};

describe('a notice tells who is wanted', () => {
  it('is put up by the leader and read by everybody else, and decides who may simply walk in', async () => {
    const lead = await player('NtLead'), low = await player('NtLow', 2), high = await player('NtHigh', 9);
    const id = await lead.found('풍차조', { purpose: 'raid', minLevel: 6, roles: ['tank', 'tank', 'support'], areaId: 'f1-west-field' });
    const seen = (await low.party()).openParties.find((o) => o.id === id)!;
    expect(seen).toMatchObject({ purpose: 'raid', minLevel: 6, wanted: ['tank', 'support'], leaderName: 'NtLead', leaderLevel: 5, floor: 1, members: 1, companions: 0, roles: ['striker'], way: 'ask' });
    expect(seen.area!.nameKo).toContain('서쪽 평원');
    expect((await high.party()).openParties.find((o) => o.id === id)!.way).toBe('join');
    expect(await low.says(`/api/party/${id}/join`, { role: 'tank' })).toBe('party_level');
    expect(await high.says(`/api/party/${id}/join`, { role: 'tank' })).toBe('ok');
    expect(await high.says('/api/party/notice', open)).toBe('not_leader');
    // closed to strangers: neither listed nor to be walked into or asked
    expect(await lead.says('/api/party/notice', { ...open, entry: 'closed' })).toBe('ok');
    expect((await low.party()).openParties.some((o) => o.id === id)).toBe(false);
    expect(await low.says(`/api/party/${id}/join`, { role: 'tank' })).toBe('party_closed');
    expect(await low.says(`/api/party/${id}/ask`, { role: 'tank' })).toBe('party_closed');
  });

  it('never names a ground to who does not know it, nor lets a leader name one they do not know', async () => {
    const lead = await player('GrLead'), other = await player('GrOther');
    const id = await lead.found('습지조');
    expect(await lead.says('/api/party/notice', { ...open, areaId: 'f1-reed-marsh' })).toBe('area_unknown');
    expect(await lead.says('/api/party/notice', { ...open, areaId: 'f2-savanna' })).toBe('area_unknown');
    expect((await lead.party()).grounds.map((g) => g.id)).not.toContain('f1-reed-marsh');
    await app.inject({ method: 'POST', url: '/api/dev/knowledge', payload: { counts: { 'map:f1-reed-marsh:visited': 1 } }, headers: { cookie: (await session(lead.name)) } });
    expect(await lead.says('/api/party/notice', { ...open, areaId: 'f1-reed-marsh' })).toBe('ok');
    const { body } = await other.get('/api/party');
    expect((JSON.parse(body) as PartyResponse).openParties.find((o) => o.id === id)!.area).toEqual({ nameKo: null });
    expect(body).not.toMatch(/reed-marsh|갈대 습지/);
  });

  it('can be looked for on another floor, and only there', async () => {
    const lead = await player('FlLead'), other = await player('FlOther');
    const id = await lead.found('윗층조');
    await app.inject({ method: 'POST', url: '/api/dev/floor', payload: { frontier: 2 }, headers: { cookie: await session(lead.name) } });
    await handle.db.update(characters).set({ floor: 2 }).where(eq(characters.id, lead.id));
    const listed = async (query: string) => (await other.party(query)).openParties.some((o) => o.id === id);
    expect([await listed(''), await listed('?floor=1'), await listed('?floor=2'), await listed('?floor=0')]).toEqual([false, false, true, true]);
    expect((await other.party()).floors).toEqual([2, 1]);
    expect(await other.says(`/api/party/${id}/join`, { role: 'support' })).toBe('ok');
    await app.inject({ method: 'POST', url: '/api/dev/floor', payload: { frontier: 1 }, headers: { cookie: await session(lead.name) } });
  });
});

async function session(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name }, remoteAddress: '10.9.9.9' });
  return `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
}

describe('asking and inviting need the other side', () => {
  it('a question waits for the leader, and nobody else answers it', async () => {
    const lead = await player('AsLead'), mate = await player('AsMate'), asker = await player('AsAsker'), stranger = await player('AsStranger');
    const id = await lead.found('면접조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await lead.says('/api/party/notice', { ...open, entry: 'ask' });
    expect(await asker.says(`/api/party/${id}/join`, { role: 'support' })).toBe('party_asks');
    expect(await asker.says(`/api/party/${id}/ask`, { role: 'support' })).toBe('ok');
    expect(await asker.says(`/api/party/${id}/ask`, { role: 'support' })).toBe('already_asked');
    expect(await lead.news('party_asked')).toEqual([{ name: 'AsAsker', level: 5 }]);
    expect((await lead.dash()).partyLetters).toBe(1);
    expect((await mate.dash()).partyLetters).toBe(0);
    const [letter] = (await lead.party()).party!.letters;
    expect(letter).toMatchObject({ kind: 'ask', name: 'AsAsker', level: 5, role: 'support' });
    expect((await mate.party()).party!.letters).toEqual([]);
    expect((await asker.party()).letters).toMatchObject([{ id: letter!.id, kind: 'ask', party: { id } }]);
    expect((await asker.party()).openParties.find((o) => o.id === id)!.way).toBe('asked');
    const url = `/api/party/letters/${letter!.id}/answer`;
    expect(await mate.says(url, { accept: true })).toBe('not_found');
    expect(await stranger.says(url, { accept: true })).toBe('not_found');
    expect(await asker.says(url, { accept: true })).toBe('forbidden');
    expect(await lead.says(url, { accept: true })).toBe('ok');
    expect((await lead.party()).party!.members.find((m) => m.name === 'AsAsker')!.role).toBe('support');
    expect(await asker.news('party_accepted')).toEqual([{ party: '면접조' }]);
    expect(await mate.news('party_joined')).toEqual([{ name: 'AsAsker' }]);
    expect(await lead.says(url, { accept: true })).toBe('not_found');
  });

  it('an invitation waits for the one it was sent to; no one is put into a party', async () => {
    const lead = await player('InLead'), guest = await player('InGuest'), other = await player('InOther');
    const id = await lead.found('초대조', { entry: 'closed' });
    expect(await other.says('/api/party/invite', { name: 'InGuest' })).toBe('not_in_party');
    expect(await lead.says('/api/party/invite', { name: 'Nobody' })).toBe('player_unknown');
    expect(await lead.says('/api/party/invite', { name: 'InLead' })).toBe('invalid_request');
    expect(await lead.says('/api/party/invite', { name: 'inguest' })).toBe('ok');
    expect(await names(lead)).toEqual(['InLead']);
    expect((await guest.dash()).partyLetters).toBe(1);
    const [letter] = (await guest.party()).letters;
    const url = `/api/party/letters/${letter!.id}/answer`;
    expect(await lead.says(url, { accept: true })).toBe('forbidden');
    expect(await other.says(url, { accept: true })).toBe('not_found');
    expect(await guest.says(url, { accept: true, role: 'tank' })).toBe('ok');
    expect((await guest.party()).party!.id).toBe(id);
    expect((await guest.dash()).partyLetters).toBe(0);
    expect(await lead.says('/api/party/invite', { name: 'InGuest' })).toBe('already_in_party_other');
  });

  it('a no is told to the one who asked; taking a letter back is not', async () => {
    const lead = await player('NoLead'), a = await player('NoA'), b = await player('NoB');
    const id = await lead.found('거절조', { entry: 'ask' });
    await a.says(`/api/party/${id}/ask`, { role: 'tank' });
    await lead.says(`/api/party/letters/${(await a.party()).letters[0]!.id}/answer`, { accept: false });
    expect(await a.news('party_refused')).toHaveLength(1);
    expect((await a.party()).letters).toEqual([]);
    await b.says(`/api/party/${id}/ask`, { role: 'tank' });
    expect(await b.says(`/api/party/letters/${(await b.party()).letters[0]!.id}/answer`, { accept: false })).toBe('ok');
    expect(await b.news('party_refused')).toEqual([]);
    await lead.says('/api/party/invite', { name: 'NoB' });
    expect(await b.says(`/api/party/${id}/ask`, { role: 'tank' })).toBe('already_invited');
    await b.says(`/api/party/letters/${(await b.party()).letters[0]!.id}/answer`, { accept: false });
    expect(await lead.news('party_declined')).toHaveLength(1);
  });

  it('letters run out, in number and in time', async () => {
    const asker = await player('LimAsker'), leads: Player[] = [], ids: string[] = [];
    for (let i = 0; i <= P.asksPerCharacter; i++) {
      leads.push(await player(`LimLead${i}`));
      ids.push(await leads[i]!.found(`여럿${i}`));
    }
    for (const id of ids.slice(0, -1)) expect(await asker.says(`/api/party/${id}/ask`, { role: 'tank' })).toBe('ok');
    expect(await asker.says(`/api/party/${ids.at(-1)}/ask`, { role: 'tank' })).toBe('letter_limit');
    const [old] = (await asker.party()).letters;
    t += P.letterHours * HOUR + 1000;
    expect((await asker.party()).letters).toEqual([]);
    expect((await leads[0]!.dash()).partyLetters).toBe(0);
    const holder = leads.find((_, i) => ids[i] === old!.party.id)!;
    expect(await holder.says(`/api/party/letters/${old!.id}/answer`, { accept: true })).toBe('not_found');
    expect(await asker.says(`/api/party/${ids.at(-1)}/ask`, { role: 'tank' })).toBe('ok');
  });

  it('a full party of companions makes room for a person the leader says yes to, never by itself', async () => {
    const lead = await player('FuLead'), asker = await player('FuAsker');
    const id = await lead.found('만원조');
    for (const npcId of ['npc-tank-1', 'npc-tank-2', 'npc-striker-1', 'npc-striker-2', 'npc-support-1']) expect(await lead.says('/api/party/hire', { npcId })).toBe('ok');
    // the field captain stays, though it came last
    await handle.db.update(partyMembers).set({ fieldDuty: 'captain' }).where(and(eq(partyMembers.partyId, id), eq(partyMembers.npcId, 'npc-support-1')));
    expect(await asker.says(`/api/party/${id}/join`, { role: 'support' })).toBe('party_full');
    expect((await asker.party()).openParties.find((o) => o.id === id)).toMatchObject({ members: 6, companions: 5, way: 'ask' });
    expect(await asker.says(`/api/party/${id}/ask`, { role: 'support' })).toBe('ok');
    expect(await names(lead)).toHaveLength(6);
    expect(await lead.says(`/api/party/letters/${(await lead.party()).party!.letters[0]!.id}/answer`, { accept: true })).toBe('ok');
    expect(await names(lead)).toEqual(['FuAsker', 'FuLead', '도르카', '리안', '미오', '바렌']);
  });

  it('who wants to be found is seen by leaders of that floor, for as long as it stays true', async () => {
    const lead = await player('SkLead'), one = await player('SkOne'), two = await player('SkTwo');
    await lead.found('찾는조');
    expect(await one.says('/api/party/seek', { seeking: { role: 'support', purpose: 'story' } })).toBe('ok');
    expect((await lead.party()).seekers).toEqual([{ characterId: one.id, name: 'SkOne', level: 5, floor: 1, role: 'support', purpose: 'story', invited: false }]);
    // not for people without a party
    expect((await two.party()).seekers).toEqual([]);
    await lead.says('/api/party/invite', { name: 'SkOne' });
    expect((await lead.party()).seekers[0]!.invited).toBe(true);
    await one.found('내 파티');
    expect((await lead.party()).seekers).toEqual([]);
    expect(await one.says('/api/party/seek', { seeking: { role: 'support', purpose: 'story' } })).toBe('already_in_party');
    await two.says('/api/party/seek', { seeking: { role: 'tank', purpose: 'hunt' } });
    t += (P.seekingHours + 1) * HOUR;
    expect((await lead.party()).seekers).toEqual([]);
  });
});

describe('a party goes on', () => {
  it('under the player who has been in it longest when its leader leaves, with its companions', async () => {
    const lead = await player('GoLead'), first = await player('GoFirst'), second = await player('GoSecond');
    const id = await lead.found('이어조');
    await first.says(`/api/party/${id}/join`, { role: 'tank' });
    await lead.says('/api/party/hire', { npcId: 'npc-tank-1' });
    await second.says(`/api/party/${id}/join`, { role: 'support' });
    expect(await lead.says('/api/party/leave')).toBe('ok');
    const now = (await second.party()).party!;
    expect(now.id).toBe(id);
    expect(now.members.map((m) => [m.name, m.isLeader])).toEqual([['GoFirst', true], ['바렌', false], ['GoSecond', false]]);
    expect(await second.news('party_left')).toEqual([{ name: 'GoLead', how: 'left' }]);
    expect(await second.news('party_led')).toEqual([{ name: 'GoFirst', party: '이어조' }]);
    // it ends with its last player
    await first.says('/api/party/leave');
    await second.says('/api/party/leave');
    expect((await handle.db.select().from(parties).where(eq(parties.id, id)))[0]!.status).toBe('disbanded');
    expect(await handle.db.select().from(partyMembers).where(eq(partyMembers.partyId, id))).toEqual([]);
  });

  it('is ended for everybody by its leader alone, and those in it are told', async () => {
    const lead = await player('EnLead'), mate = await player('EnMate'), asker = await player('EnAsker');
    const id = await lead.found('끝조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await asker.says(`/api/party/${id}/ask`, { role: 'tank' });
    expect(await mate.says('/api/party/disband')).toBe('not_leader');
    expect(await lead.says('/api/party/disband')).toBe('ok');
    expect(await names(mate)).toBeNull();
    expect(await mate.news('party_ended')).toEqual([{ party: '끝조' }]);
    expect((await asker.party()).letters).toEqual([]);
    expect(await handle.db.select().from(partyLetters).where(eq(partyLetters.partyId, id))).toEqual([]);
  });

  it('gets its lead handed on, to a player in it, by who has it', async () => {
    const lead = await player('HaLead'), mate = await player('HaMate'), out = await player('HaOut');
    const id = await lead.found('넘김조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await lead.says('/api/party/hire', { npcId: 'npc-tank-1' });
    const who = async (name: string) => (await lead.party()).party!.members.find((m) => m.name === name)!.id;
    const outId = (await out.found('딴조'), (await out.party()).party!.members[0]!.id);
    expect(await lead.says('/api/party/lead', { memberId: await who('바렌') })).toBe('not_found');
    expect(await lead.says('/api/party/lead', { memberId: outId })).toBe('not_found');
    expect(await lead.says('/api/party/lead', { memberId: await who('HaLead') })).toBe('invalid_request');
    expect(await mate.says('/api/party/lead', { memberId: await who('HaMate') })).toBe('not_leader');
    expect(await lead.says('/api/party/lead', { memberId: await who('HaMate') })).toBe('ok');
    expect(await lead.says('/api/party/hire', { npcId: 'npc-tank-2' })).toBe('not_leader');
    expect(await mate.says('/api/party/hire', { npcId: 'npc-tank-2' })).toBe('ok');
  });

  it('does not wait for ever for a leader nobody sees any more', async () => {
    const lead = await player('AwLead'), mate = await player('AwMate');
    const id = await lead.found('기다림조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await Promise.all([lead.dash(), mate.dash()]);
    const mine = async () => (await mate.party()).party!;
    t += (P.leadLapsesHours - 1) * HOUR;
    await mate.dash();
    const memberId = (await mine()).members.find((m) => m.isMe)!.id;
    expect((await mine()).members.find((m) => m.isLeader)!.awayHours).toBe(P.leadLapsesHours - 1);
    expect((await mine()).canTakeLead).toBe(false);
    expect(await mate.says('/api/party/lead', { memberId })).toBe('not_leader');
    t += 2 * HOUR;
    await mate.dash();
    expect((await mine()).canTakeLead).toBe(true);
    expect(await mate.says('/api/party/lead', { memberId })).toBe('ok');
    // back again: a member like the others
    expect((await lead.dash()).character!.name).toBe('AwLead');
    expect((await lead.party()).party).toMatchObject({ isLeader: false, canTakeLead: false });
    expect((await mine()).members.find((m) => m.name === 'AwLead')!.awayHours).toBeNull();
  });

  it('loses its dead, and passes the lead on when it was theirs', async () => {
    const lead = await player('DeLead'), mate = await player('DeMate'), third = await player('DeThird');
    const id = await lead.found('남은조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await third.says(`/api/party/${id}/join`, { role: 'tank' });
    await die(lead);
    expect((await mate.party()).party).toMatchObject({ id, isLeader: true });
    expect(await third.news('party_left')).toEqual([{ name: 'DeLead', how: 'died' }]);
    await die(third);
    expect(await names(mate)).toEqual(['DeMate']);
    await die(mate);
    expect((await handle.db.select().from(parties).where(eq(parties.id, id)))[0]!.status).toBe('disbanded');
  });

  it('in a raid stays in it under its next leader; the raid leader\'s own party stays theirs', async () => {
    const lead = await player('RaLead', 8), second = await player('RaSecond', 8), mate = await player('RaMate', 8);
    await lead.found('본대');
    const id = await second.found('별동대');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await handle.db.insert(characterQuests).values({ characterId: lead.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    expect(await lead.says('/api/raid', { name: '1층' })).toBe('ok');
    const [raid] = await handle.db.select().from(raids).where(eq(raids.leaderCharacterId, lead.id));
    expect(await second.says(`/api/raid/${raid!.id}/join`)).toBe('ok');
    const to = (await second.party()).party!.members.find((m) => m.name === 'RaMate')!.id;
    expect(await second.says('/api/party/lead', { memberId: to })).toBe('ok');
    expect(await mate.says('/api/raid/leave')).toBe('ok');
    expect(await mate.says(`/api/raid/${raid!.id}/join`)).toBe('ok');
    await die(mate);
    expect((await second.party()).party).toMatchObject({ isLeader: true, raidId: raid!.id });
    const guest = await player('RaGuest', 8);
    await guest.says(`/api/party/${(await lead.party()).party!.id}/join`, { role: 'tank' });
    const heir = (await lead.party()).party!.members.find((m) => m.name === 'RaGuest')!.id;
    expect(await lead.says('/api/party/lead', { memberId: heir })).toBe('in_raid');
    expect(await lead.says('/api/party/disband')).toBe('in_raid');
    expect(await lead.says('/api/party/leave')).toBe('in_raid');
  });

  it('tells a member who was shown the door', async () => {
    const lead = await player('DiLead'), mate = await player('DiMate');
    const id = await lead.found('정리조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    const memberId = (await lead.party()).party!.members.find((m) => m.name === 'DiMate')!.id;
    expect(await mate.says(`/api/party/members/${memberId}/dismiss`)).toBe('not_leader');
    expect(await lead.says(`/api/party/members/${memberId}/dismiss`)).toBe('ok');
    expect(await mate.news('party_dismissed')).toEqual([{ party: '정리조' }]);
  });

  it('shows where its members are hunting', async () => {
    const lead = await player('WhLead'), mate = await player('WhMate');
    const id = await lead.found('어디조');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    expect(await mate.says('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true,
      policy: { potionAt: 50, disengageAt: 40, retreatAt: 30, crystalAt: null, swordSkills: 'balanced' } })).toBe('ok');
    const m = (await lead.party()).party!.members.find((x) => x.name === 'WhMate')!;
    expect(m.hunting).toEqual({ areaId: 'f1-west-field', nameKo: '시작의 도시 서쪽 평원' });
  });
});

describe('two at the same moment', () => {
  const both = (...asks: Promise<string>[]) => Promise.all(asks).then((x) => x.sort());

  it('for the last place: one gets it', async () => {
    const lead = await player('L1Lead'), a = await player('L1A'), b = await player('L1B');
    const id = await lead.found('막차');
    for (let i = 0; i < 4; i++) await (await player(`L1M${i}`)).says(`/api/party/${id}/join`, { role: 'tank' });
    expect(await both(a.says(`/api/party/${id}/join`, { role: 'tank' }), b.says(`/api/party/${id}/join`, { role: 'tank' }))).toEqual(['ok', 'party_full']);
    expect(await names(lead)).toHaveLength(6);
  });

  it('two leaders say yes to the same person: that one is in one party', async () => {
    const a = await player('L2A'), b = await player('L2B'), asker = await player('L2Asker');
    const ids = [await a.found('갑', { entry: 'ask' }), await b.found('을', { entry: 'ask' })];
    for (const id of ids) await asker.says(`/api/party/${id}/ask`, { role: 'tank' });
    const letters = (await asker.party()).letters;
    const yes = (p: Player, id: string) => p.says(`/api/party/letters/${letters.find((l) => l.party.id === id)!.id}/answer`, { accept: true });
    expect(await both(yes(a, ids[0]!), yes(b, ids[1]!))).toEqual(['not_found', 'ok']);
    expect(await handle.db.select().from(partyMembers).where(eq(partyMembers.characterId, asker.id))).toHaveLength(1);
    expect(await handle.db.select().from(partyLetters).where(eq(partyLetters.characterId, asker.id))).toEqual([]);
  });

  it('asked and invited crosswise: one letter, whoever was first', async () => {
    const lead = await player('L3Lead'), other = await player('L3Other');
    const id = await lead.found('엇갈림');
    const [first, last] = await both(other.says(`/api/party/${id}/ask`, { role: 'tank' }), lead.says('/api/party/invite', { name: 'L3Other' }));
    expect(last).toBe('ok');
    expect(['already_asked', 'already_invited']).toContain(first);
    expect(await handle.db.select().from(partyLetters).where(eq(partyLetters.partyId, id))).toHaveLength(1);
  });

  it('the leader leaves while the heir does: nobody is left behind without a leader', async () => {
    const lead = await player('L4Lead'), mate = await player('L4Mate'), third = await player('L4Third');
    const id = await lead.found('동시퇴장');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    await third.says(`/api/party/${id}/join`, { role: 'tank' });
    expect(await both(lead.says('/api/party/leave'), mate.says('/api/party/leave'))).toEqual(['ok', 'ok']);
    expect((await third.party()).party).toMatchObject({ id, isLeader: true });
  });

  it('the lead is handed to somebody who is leaving: it ends up with a player who is there', async () => {
    const lead = await player('L5Lead'), mate = await player('L5Mate');
    const id = await lead.found('넘기는 순간');
    await mate.says(`/api/party/${id}/join`, { role: 'tank' });
    const memberId = (await lead.party()).party!.members.find((m) => m.name === 'L5Mate')!.id;
    const [handed, left] = await Promise.all([lead.says('/api/party/lead', { memberId }), mate.says('/api/party/leave')]);
    expect(left).toBe('ok');
    expect(['ok', 'not_found']).toContain(handed);
    expect((await lead.party()).party).toMatchObject({ id, isLeader: true });
  });

  it('yes and take-back cross: either in the party or not, never half', async () => {
    const lead = await player('L6Lead'), asker = await player('L6Asker');
    const id = await lead.found('번복', { entry: 'ask' });
    await asker.says(`/api/party/${id}/ask`, { role: 'tank' });
    const url = `/api/party/letters/${(await asker.party()).letters[0]!.id}/answer`;
    const [yes] = await Promise.all([lead.says(url, { accept: true }), asker.says(url, { accept: false })]);
    expect(await names(asker)).toEqual(yes === 'ok' ? ['L6Asker', 'L6Lead'] : null);
    expect(await handle.db.select().from(partyLetters).where(eq(partyLetters.partyId, id))).toEqual([]);
  });
});

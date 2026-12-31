import { and, asc, count, desc, eq, gte, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { BALANCE, HUNTING_AREAS } from '@aincrad/game-data';
import {
  ko, type MyLetterView, type OpenPartyView, type PartyLetterView, type PartyNotice, type PartyPurpose, type RoleId, type SeekerView,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { characters, parties, partyLetters, partyMembers, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { getToKnow } from './companions.ts';
import { addEvent, audit } from './events.ts';
import { trailProgress, type Facts } from './knowledge.ts';
import { disband, inParty, passLead, playersOf, takeOut, tellParty } from './partyRoster.ts';
import { whereabouts } from './towns.ts';
import type { Barred } from './barred.ts';

/**
 * How people find each other and stay together (A57): a leader's notice, asking and inviting, handing the lead on, leaving.
 * Nobody gets into a party without its leader's word (an open door is that word, given beforehand) nor without their own.
 * Locks are taken as everywhere: characters by id, then the party, then its raid.
 */

const B = BALANCE.party, CAP = BALANCE.capacity.partyMembers;
const HOUR = 3_600_000;
type PartyRow = typeof parties.$inferSelect;

/** Letters older than this are as good as thrown away. */
const letterLimit = (now: Date) => new Date(now.getTime() - B.letterHours * HOUR);

async function lockForming(tx: Tx, partyId: string): Promise<PartyRow> {
  const [p] = await tx.select().from(parties).where(eq(parties.id, partyId)).for('no key update');
  if (!p || p.status === 'disbanded') throw new GameError('not_found');
  if (p.status !== 'forming') throw new GameError('battle_running');
  return p;
}

/** Both characters, locked in the order everybody takes them; null for one that is dead or gone. */
async function lockCharacters(tx: Tx, ids: string[]): Promise<Map<string, CharacterRow>> {
  const rows = await tx.select().from(characters).where(and(inArray(characters.id, ids), eq(characters.status, 'alive'))).orderBy(characters.id).for('no key update');
  return new Map(rows.map((r) => [r.id, r]));
}

async function callerId(tx: Tx, accountId: string) {
  const [me] = await tx.select({ id: characters.id }).from(characters).where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive')));
  if (!me) throw new GameError('no_character');
  return me.id;
}

async function partyIdOf(tx: Tx, characterId: string) {
  const [m] = await tx.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, characterId));
  if (!m) throw new GameError('not_in_party');
  return m.id;
}

/** The caller as the leader of a party that is not fighting, both locked. */
async function leading(tx: Tx, accountId: string) {
  const ch = await lockLivingCharacter(tx, accountId);
  const p = await lockForming(tx, await partyIdOf(tx, ch.id));
  if (p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
  return { ch, p };
}

/* ------------------------------------------------------------ the notice */

export async function postNotice(db: Db, accountId: string, notice: PartyNotice) {
  await db.transaction(async (tx) => {
    const { ch, p } = await leading(tx, accountId);
    if (notice.minLevel > BALANCE.xp.maxLevel) throw new GameError('invalid_request');
    // a ground nobody in the party knows the way to is not said to exist
    if (notice.areaId && (HUNTING_AREAS[notice.areaId]?.floor !== ch.floor || !(await whereabouts(tx, ch)).open(notice.areaId))) throw new GameError('area_unknown');
    const { roles, ...rest } = notice;
    await tx.update(parties).set({ ...rest, wanted: [...new Set(roles)] }).where(eq(parties.id, p.id));
  });
}

/* ------------------------------------------------------------ getting in */

/**
 * Gives a character a place in a party, both locked by the caller. People come before companions: when the party is full, the
 * companion hired last makes room, the field captain only if there is no other.
 */
async function seat(tx: Tx, p: PartyRow, ch: Pick<CharacterRow, 'id' | 'name'>, role: RoleId, now: Date) {
  if (await inParty(tx, ch.id)) throw new GameError('already_in_party');
  const rows = await tx.select().from(partyMembers).where(eq(partyMembers.partyId, p.id)).orderBy(desc(partyMembers.joinedAt), desc(partyMembers.id));
  if (rows.length >= CAP) {
    const companions = rows.filter((m) => m.npcId);
    const out = companions.find((m) => m.fieldDuty !== 'captain') ?? companions[0];
    if (!out || rows.length > CAP) throw new GameError('party_full');
    if (out.fieldDuty === 'captain') await tx.update(partyMembers).set({ fieldDuty: null }).where(eq(partyMembers.partyId, p.id));
    await tx.delete(partyMembers).where(eq(partyMembers.id, out.id));
  }
  await tx.insert(partyMembers).values({ partyId: p.id, characterId: ch.id, role });
  await tx.update(characters).set({ seeking: null }).where(eq(characters.id, ch.id));
  await tx.delete(partyLetters).where(eq(partyLetters.characterId, ch.id));
  await getToKnow(tx, p.id, now);
  await tellParty(tx, p.id, 'party_joined', { name: ch.name }, now, ch.id);
}

export async function joinParty(db: Db, accountId: string, partyId: string, role: RoleId, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const p = await lockForming(tx, partyId);
    if (await inParty(tx, ch.id)) throw new GameError('already_in_party');
    const [n] = await tx.select({ n: count() }).from(partyMembers).where(eq(partyMembers.partyId, p.id));
    if (n!.n >= CAP) throw new GameError('party_full');
    if (p.entry !== 'open') throw new GameError(p.entry === 'ask' ? 'party_asks' : 'party_closed');
    if (ch.level < p.minLevel) throw new GameError('party_level');
    await seat(tx, p, ch, role, now);
  });
}

/** Whether a letter may still go from or to this pair; clears what time has thrown away. */
async function noLetterYet(tx: Tx, partyId: string, characterId: string, now: Date) {
  await tx.delete(partyLetters).where(and(lt(partyLetters.createdAt, letterLimit(now)), or(eq(partyLetters.partyId, partyId), eq(partyLetters.characterId, characterId))));
  const [old] = await tx.select({ kind: partyLetters.kind }).from(partyLetters).where(and(eq(partyLetters.partyId, partyId), eq(partyLetters.characterId, characterId)));
  if (old) throw new GameError(old.kind === 'ask' ? 'already_asked' : 'already_invited');
}

const hasRoom = async (tx: Tx, partyId: string) => {
  const [n] = await tx.select({ n: count(), people: count(partyMembers.characterId) }).from(partyMembers).where(eq(partyMembers.partyId, partyId));
  return n!.n < CAP || (n!.n === CAP && n!.people < CAP);
};

export async function askToJoin(db: Db, accountId: string, partyId: string, role: RoleId, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const p = await lockForming(tx, partyId);
    if (await inParty(tx, ch.id)) throw new GameError('already_in_party');
    await noLetterYet(tx, p.id, ch.id, now);
    if (p.entry === 'closed') throw new GameError('party_closed');
    if (!(await hasRoom(tx, p.id))) throw new GameError('party_full');
    const [n] = await tx.select({ n: count() }).from(partyLetters).where(and(eq(partyLetters.characterId, ch.id), eq(partyLetters.kind, 'ask')));
    if (n!.n >= B.asksPerCharacter) throw new GameError('letter_limit');
    await tx.insert(partyLetters).values({ partyId: p.id, characterId: ch.id, kind: 'ask', role, createdAt: now });
    await addEvent(tx, p.leaderCharacterId, 'party_asked', { name: ch.name, level: ch.level }, now);
  });
}

export async function invitePlayer(db: Db, accountId: string, name: string, now: Date) {
  await db.transaction(async (tx) => {
    const me = await callerId(tx, accountId);
    const [who] = await tx.select({ id: characters.id }).from(characters).where(and(sql`lower(${characters.name}) = lower(${name})`, eq(characters.status, 'alive')));
    if (!who) throw new GameError('player_unknown');
    if (who.id === me) throw new GameError('invalid_request');
    // both, so that nobody finds a party of their own while the invitation is being written
    const them = await lockCharacters(tx, [me, who.id]), ch = them.get(me);
    if (!ch) throw new GameError('no_character');
    if (!them.has(who.id)) throw new GameError('player_unknown');
    const p = await lockForming(tx, await partyIdOf(tx, me));
    if (p.leaderCharacterId !== me) throw new GameError('not_leader');
    if (await inParty(tx, who.id)) throw new GameError('already_in_party_other');
    await noLetterYet(tx, p.id, who.id, now);
    if (!(await hasRoom(tx, p.id))) throw new GameError('party_full');
    const [n] = await tx.select({ n: count() }).from(partyLetters).where(and(eq(partyLetters.partyId, p.id), eq(partyLetters.kind, 'invite')));
    if (n!.n >= B.invitesPerParty) throw new GameError('letter_limit');
    await tx.insert(partyLetters).values({ partyId: p.id, characterId: who.id, kind: 'invite', createdAt: now });
    await addEvent(tx, who.id, 'party_invited', { name: ch.name, party: p.name }, now);
  });
}

/** Whose settled progress an answer needs before the roster changes: the party's, and the one the letter is about. */
export async function letterParties(db: Db, letterId: string): Promise<{ partyId: string; accountId: string } | null> {
  const [l] = await db.select({ partyId: partyLetters.partyId, accountId: characters.accountId }).from(partyLetters)
    .innerJoin(characters, eq(characters.id, partyLetters.characterId)).where(eq(partyLetters.id, letterId));
  return l ?? null;
}

/** An answer to a letter. The one who wrote it can only take it back; the other side says yes or no. */
export async function answerLetter(db: Db, accountId: string, letterId: string, answer: { accept: boolean; role?: RoleId }, now: Date) {
  await db.transaction(async (tx) => {
    const me = await callerId(tx, accountId);
    const [l0] = await tx.select().from(partyLetters).where(eq(partyLetters.id, letterId));
    if (!l0) throw new GameError('not_found');
    const them = await lockCharacters(tx, [me, l0.characterId]);
    const p = await lockForming(tx, l0.partyId);
    // answered, taken back or thrown away while we waited for the party
    const [l] = await tx.select().from(partyLetters).where(eq(partyLetters.id, letterId));
    const ch = l && them.get(l.characterId), leads = p.leaderCharacterId === me;
    if (!l || !ch || !them.has(me) || l.createdAt < letterLimit(now) || (!leads && l.characterId !== me)) throw new GameError('not_found');
    const asked = l.kind === 'ask', wrote = asked ? l.characterId === me : leads;
    if (!answer.accept) {
      await tx.delete(partyLetters).where(eq(partyLetters.id, l.id));
      if (!wrote) await addEvent(tx, asked ? ch.id : p.leaderCharacterId, asked ? 'party_refused' : 'party_declined', { name: ch.name, party: p.name }, now);
      return;
    }
    if (wrote) throw new GameError('forbidden');
    await seat(tx, p, ch, l.role ?? answer.role ?? 'striker', now);
    if (asked) await addEvent(tx, ch.id, 'party_accepted', { party: p.name }, now);
    await audit(tx, accountId, 'party.letter', { partyId: p.id, characterId: ch.id, kind: l.kind });
  });
}

/* ------------------------------------------------------------ going, and the lead */

/** The raid leader's party stays theirs as long as the raid is: it is their quest that opened it. */
export async function leadsRaid(tx: Db | Tx, p: PartyRow) {
  if (!p.raidId) return false;
  const [r] = await tx.select({ id: raids.id }).from(raids).where(and(eq(raids.id, p.raidId), eq(raids.leaderCharacterId, p.leaderCharacterId), ne(raids.status, 'disbanded')));
  return Boolean(r);
}

export async function leaveParty(db: Db, accountId: string, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const p = await lockForming(tx, await partyIdOf(tx, ch.id));
    // a party in a raid leaves the raid first (the raid screen), so a raid never loses its leader silently
    if (p.leaderCharacterId === ch.id && p.raidId) throw new GameError('in_raid');
    await takeOut(tx, p, [ch], 'left', now);
  });
}

/** The leader ends the party for everybody. */
export async function endParty(db: Db, accountId: string, now: Date) {
  await db.transaction(async (tx) => {
    const { ch, p } = await leading(tx, accountId);
    if (p.raidId) throw new GameError('in_raid');
    await tellParty(tx, p.id, 'party_ended', { party: p.name }, now, ch.id);
    await disband(tx, p.id);
    await audit(tx, accountId, 'party.disband', { partyId: p.id });
  });
}

export const leaderAway = (leader: Pick<CharacterRow, 'lastSeenAt'> | undefined, now: Date) => !leader || now.getTime() - leader.lastSeenAt.getTime() >= B.leadLapsesHours * HOUR;

/** The leader hands the lead to another player; or, when nobody has seen the leader for long, a member takes it. */
export async function handLead(db: Db, accountId: string, memberId: string, now: Date) {
  await db.transaction(async (tx) => {
    const me = await callerId(tx, accountId);
    const partyId = await partyIdOf(tx, me);
    const [m] = await tx.select({ id: partyMembers.characterId }).from(partyMembers).where(and(eq(partyMembers.id, memberId), eq(partyMembers.partyId, partyId)));
    if (!m?.id) throw new GameError('not_found');
    const them = await lockCharacters(tx, [me, m.id]);
    const p = await lockForming(tx, partyId);
    const players = await playersOf(tx, p.id), to = them.get(m.id);
    if (!to || !players.some((x) => x.id === to.id) || !players.some((x) => x.id === me)) throw new GameError('not_found');
    if (to.id === p.leaderCharacterId) throw new GameError('invalid_request');
    if (p.leaderCharacterId !== me) {
      const [leader] = await tx.select({ lastSeenAt: characters.lastSeenAt }).from(characters).where(and(eq(characters.id, p.leaderCharacterId), eq(characters.status, 'alive')));
      if (to.id !== me || !leaderAway(leader, now)) throw new GameError('not_leader');
    }
    if (await leadsRaid(tx, p)) throw new GameError('in_raid');
    await passLead(tx, p, to, now);
    await audit(tx, accountId, 'party.lead', { partyId: p.id, to: to.id });
  });
}

/* ------------------------------------------------------------ being about */

/** Written down every few minutes at most: whoever asks the server for their page is there. */
export async function wasSeen(db: Db, ch: Pick<CharacterRow, 'id' | 'lastSeenAt'>, now: Date) {
  if (now.getTime() - ch.lastSeenAt.getTime() < B.seenEveryMinutes * 60_000) return;
  await db.update(characters).set({ lastSeenAt: now }).where(and(eq(characters.id, ch.id), lt(characters.lastSeenAt, now)));
}

export async function seekParty(db: Db, accountId: string, seeking: { role: RoleId; purpose: PartyPurpose } | null) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (seeking && await inParty(tx, ch.id)) throw new GameError('already_in_party');
    await tx.update(characters).set({ seeking }).where(eq(characters.id, ch.id));
  });
}

/** Letters that wait for this character's answer: invitations, and what others ask of the party it leads. */
export async function waitingLetters(db: Db, characterId: string, now: Date): Promise<number> {
  const [n] = await db.select({ n: count() }).from(partyLetters).innerJoin(parties, eq(parties.id, partyLetters.partyId))
    .where(and(gte(partyLetters.createdAt, letterLimit(now)), ne(parties.status, 'disbanded'),
      or(and(eq(partyLetters.kind, 'invite'), eq(partyLetters.characterId, characterId)), and(eq(partyLetters.kind, 'ask'), eq(parties.leaderCharacterId, characterId)))));
  return n?.n ?? 0;
}

/* ------------------------------------------------------------ views */

const W = ko.party.people.why;
/** The name of a ground, for whoever knows the way to it. */
export const groundName = (areaId: string, facts: Facts, barred: Barred): string | null => {
  const area = HUNTING_AREAS[areaId];
  return area && trailProgress(area, facts, barred).open ? area.nameKo : null;
};
const areaView = (areaId: string | null, facts: Facts, barred: Barred) => (areaId ? { nameKo: groundName(areaId, facts, barred) } : null);

/** Parties that look for people on these floors, newest first. */
export async function openParties(db: Db, ch: CharacterRow, myPartyId: string | null, floors: number[], facts: Facts, barred: Barred, now: Date): Promise<OpenPartyView[]> {
  const rows = await db.select({ p: parties, leader: { name: characters.name, level: characters.level, floor: characters.floor } }).from(parties)
    .innerJoin(characters, eq(characters.id, parties.leaderCharacterId))
    .where(and(eq(parties.status, 'forming'), ne(parties.entry, 'closed'), eq(characters.status, 'alive'), inArray(characters.floor, floors),
      gte(characters.lastSeenAt, new Date(now.getTime() - B.leadLapsesHours * HOUR)), ...(myPartyId ? [ne(parties.id, myPartyId)] : [])))
    .orderBy(desc(parties.createdAt)).limit(30);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.p.id);
  const [ms, mine] = await Promise.all([
    db.select({ partyId: partyMembers.partyId, npcId: partyMembers.npcId, role: partyMembers.role }).from(partyMembers).where(inArray(partyMembers.partyId, ids)).orderBy(asc(partyMembers.joinedAt)),
    db.select({ partyId: partyLetters.partyId, kind: partyLetters.kind }).from(partyLetters)
      .where(and(eq(partyLetters.characterId, ch.id), gte(partyLetters.createdAt, letterLimit(now)))),
  ]);
  return rows.map(({ p, leader }) => {
    const inIt = ms.filter((m) => m.partyId === p.id), companions = inIt.filter((m) => m.npcId).length;
    const letter = mine.find((l) => l.partyId === p.id)?.kind;
    const full = inIt.length >= CAP;
    const why = full ? (companions && inIt.length === CAP ? W.companions : W.full) : ch.level < p.minLevel ? W.level(p.minLevel) : p.entry === 'ask' ? W.asks : null;
    const way = myPartyId || (full && !companions) || inIt.length > CAP ? null : letter ? (letter === 'ask' ? 'asked' as const : 'invited' as const) : why ? 'ask' as const : 'join' as const;
    return {
      id: p.id, name: p.name, leaderName: leader.name, leaderLevel: leader.level, floor: leader.floor, members: inIt.length, companions, roles: inIt.map((m) => m.role),
      maxMembers: CAP, purpose: p.purpose, entry: p.entry, minLevel: p.minLevel, wanted: p.wanted, area: areaView(p.areaId, facts, barred), way, whyKo: why,
    };
  });
}

export async function myLetters(db: Db, characterId: string, now: Date): Promise<MyLetterView[]> {
  const rows = await db.select({
    l: partyLetters, p: parties, leader: { name: characters.name, level: characters.level, floor: characters.floor },
    n: sql<number>`(select count(*)::int from party_members pm where pm.party_id = ${parties.id})`,
  }).from(partyLetters).innerJoin(parties, eq(parties.id, partyLetters.partyId)).innerJoin(characters, eq(characters.id, parties.leaderCharacterId))
    .where(and(eq(partyLetters.characterId, characterId), gte(partyLetters.createdAt, letterLimit(now)), ne(parties.status, 'disbanded'))).orderBy(desc(partyLetters.createdAt));
  return rows.map(({ l, p, leader, n }) => ({
    id: l.id, kind: l.kind, at: l.createdAt.toISOString(),
    party: { id: p.id, name: p.name, leaderName: leader.name, leaderLevel: leader.level, floor: leader.floor, members: n, maxMembers: CAP, purpose: p.purpose },
  }));
}

export async function partyLettersOf(db: Db, partyId: string, now: Date): Promise<PartyLetterView[]> {
  const rows = await db.select({ l: partyLetters, c: { name: characters.name, level: characters.level, floor: characters.floor } }).from(partyLetters)
    .innerJoin(characters, eq(characters.id, partyLetters.characterId))
    .where(and(eq(partyLetters.partyId, partyId), eq(characters.status, 'alive'), gte(partyLetters.createdAt, letterLimit(now)))).orderBy(partyLetters.createdAt);
  return rows.map(({ l, c }) => ({ id: l.id, kind: l.kind, ...c, role: l.role, at: l.createdAt.toISOString() }));
}

/** Those who want to be found, on these floors, seen lately and still without a party. */
export async function seekers(db: Db, partyId: string, floors: number[], now: Date): Promise<SeekerView[]> {
  const rows = await db.select({ c: characters, letter: partyLetters.id }).from(characters)
    .leftJoin(partyLetters, and(eq(partyLetters.characterId, characters.id), eq(partyLetters.partyId, partyId), gte(partyLetters.createdAt, letterLimit(now))))
    .where(and(eq(characters.status, 'alive'), sql`${characters.seeking} IS NOT NULL`, inArray(characters.floor, floors),
      gte(characters.lastSeenAt, new Date(now.getTime() - B.seekingHours * HOUR)),
      sql`NOT EXISTS (select 1 from party_members pm where pm.character_id = ${characters.id})`)).orderBy(desc(characters.lastSeenAt)).limit(20);
  return rows.map(({ c, letter }) => ({ characterId: c.id, name: c.name, level: c.level, floor: c.floor, role: c.seeking!.role, purpose: c.seeking!.purpose, invited: letter !== null }));
}



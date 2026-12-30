import { and, asc, eq, isNotNull, lte, ne, sql } from 'drizzle-orm';
import { BALANCE } from '@aincrad/game-data';
import type { RaidBookingView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characters, parties, partyMembers, raids } from '../db/schema.ts';
import { addEvent } from './events.ts';

/** Who is in a raid, when it sets out, and what happens when it ends: shared by the raid and climb pages, a battle's end and a death. */

/** Too few for a fight that is made for a full raid (A61). */
export const isThin = (people: number) => people < BALANCE.capacity.raidMembers * BALANCE.raid.thinBelow;

/** Puts one line in the feed of every player of the raid (or of one of its parties). */
export async function tellRaid(tx: Tx, raidId: string, type: string, payload: Record<string, unknown>, at: Date, partyId?: string) {
  const ms = await tx.select({ id: partyMembers.characterId }).from(partyMembers).innerJoin(parties, eq(parties.id, partyMembers.partyId))
    .where(and(eq(parties.raidId, raidId), isNotNull(partyMembers.characterId), ...(partyId ? [eq(parties.id, partyId)] : [])));
  for (const m of ms) await addEvent(tx, m.id!, type, payload, at);
}

/** The raid is over; its parties stay together. Whatever slot it had booked is free again. */
export async function dissolveRaid(tx: Tx, raidId: string) {
  await tx.update(raids).set({ status: 'disbanded' }).where(eq(raids.id, raidId));
  await tx.update(parties).set({ raidId: null }).where(eq(parties.raidId, raidId));
}

/** The raid this character will set out with, once its hour is booked. */
export async function departureOf(db: Db | Tx, characterId: string): Promise<{ raidId: string; name: string; startsAt: Date; words: string | null } | null> {
  const [r] = await db.select({ raidId: raids.id, name: raids.name, startsAt: raids.startsAt, words: partyMembers.words }).from(partyMembers)
    .innerJoin(parties, eq(parties.id, partyMembers.partyId)).innerJoin(raids, eq(raids.id, parties.raidId))
    .where(and(eq(partyMembers.characterId, characterId), eq(raids.status, 'forming'), isNotNull(raids.startsAt)));
  return r ? { ...r, startsAt: r.startsAt! } : null;
}

const NOTICE = BALANCE.raid.booking.noticeMinutes * 60_000;
/**
 * Hunters whose raid has called them home by now and who have not turned yet (all of them, or one account's), with the
 * hour of the call: the walk home counts from there, even if the server was asleep then.
 */
export async function calledHome(db: Db, now: Date, accountId?: string): Promise<{ accountId: string; at: Date }[]> {
  const rows = await db.select({ accountId: characters.accountId, startsAt: raids.startsAt }).from(characters)
    .innerJoin(activities, eq(activities.characterId, characters.id)).innerJoin(partyMembers, eq(partyMembers.characterId, characters.id))
    .innerJoin(parties, eq(parties.id, partyMembers.partyId)).innerJoin(raids, eq(raids.id, parties.raidId))
    .where(and(...(accountId ? [eq(characters.accountId, accountId)] : []), eq(characters.status, 'alive'), eq(activities.type, 'hunting'),
      sql`${activities.state}->>'phase' is distinct from 'returning'`, eq(raids.status, 'forming'), lte(raids.startsAt, new Date(now.getTime() + NOTICE))));
  return rows.map((r) => ({ accountId: r.accountId, at: new Date(r.startsAt!.getTime() - NOTICE) }));
}

export const partyCount = sql<number>`(select count(*)::int from parties p where p.raid_id = ${raids.id} and p.status <> 'disbanded')`;

/** Every slot of a boss that is spoken for, soonest first. */
export async function bookings(db: Db | Tx, encounterId: string): Promise<RaidBookingView[]> {
  const rows = await db.select({ id: raids.id, name: raids.name, leader: characters.name, startsAt: raids.startsAt, status: raids.status, parties: partyCount }).from(raids)
    .innerJoin(characters, eq(characters.id, raids.leaderCharacterId))
    .where(and(eq(raids.encounterId, encounterId), isNotNull(raids.startsAt), ne(raids.status, 'disbanded'))).orderBy(asc(raids.startsAt));
  return rows.map((x) => ({
    raidId: x.id, raidName: x.name, leaderName: x.leader, startsAt: x.startsAt!.toISOString(), parties: x.parties, maxParties: BALANCE.capacity.raidParties,
    fighting: x.status === 'in_battle',
  }));
}

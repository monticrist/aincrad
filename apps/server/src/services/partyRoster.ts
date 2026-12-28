import { and, asc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import type { Tx } from '../db/client.ts';
import { characters, parties, partyLetters, partyMembers } from '../db/schema.ts';
import { addEvent } from './events.ts';

/**
 * Who is in a party, and what becomes of it when somebody goes (A56): shared by the party page, a death and a battle's end.
 * A party belongs to the people in it, not to whoever founded it: it goes on under the one who has been in it longest, its
 * companions, its raid and its orders with it. It ends when no player is left, or when its leader ends it.
 */

type PartyRow = typeof parties.$inferSelect;

/** One line in the feed of every player in the party, but for one. */
export async function tellParty(tx: Tx, partyId: string, type: string, payload: Record<string, unknown>, at: Date, but?: string) {
  const ms = await tx.select({ id: partyMembers.characterId }).from(partyMembers).innerJoin(characters, eq(characters.id, partyMembers.characterId))
    .where(and(eq(partyMembers.partyId, partyId), eq(characters.status, 'alive'))).orderBy(partyMembers.characterId);
  for (const m of ms) if (m.id !== but) await addEvent(tx, m.id!, type, payload, at);
}

export async function disband(tx: Tx, partyId: string) {
  await tx.update(parties).set({ status: 'disbanded' }).where(eq(parties.id, partyId));
  await tx.delete(partyMembers).where(eq(partyMembers.partyId, partyId));
  await tx.delete(partyLetters).where(eq(partyLetters.partyId, partyId));
}

/**
 * Takes players out of a party whose row the caller holds, and tells the others. Whoever led it is followed by the player who
 * has been in it longest. Returns whether the party goes on.
 */
export async function takeOut(tx: Tx, p: Pick<PartyRow, 'id' | 'name' | 'leaderCharacterId'>, gone: readonly { id: string; name: string }[], how: 'left' | 'died' | 'dismissed', at: Date): Promise<boolean> {
  if (gone.length) await tx.delete(partyMembers).where(and(eq(partyMembers.partyId, p.id), inArray(partyMembers.characterId, gone.map((x) => x.id))));
  const left = await tx.select({ id: characters.id, name: characters.name }).from(partyMembers).innerJoin(characters, eq(characters.id, partyMembers.characterId))
    .where(and(eq(partyMembers.partyId, p.id), eq(characters.status, 'alive'))).orderBy(asc(partyMembers.joinedAt), asc(partyMembers.id));
  if (left.length === 0) {
    await disband(tx, p.id);
    return false;
  }
  for (const x of gone) await tellParty(tx, p.id, 'party_left', { name: x.name, how }, at);
  if (!left.some((x) => x.id === p.leaderCharacterId)) await passLead(tx, p, left[0]!, at);
  return true;
}

export async function passLead(tx: Tx, p: Pick<PartyRow, 'id' | 'name'>, to: { id: string; name: string }, at: Date) {
  await tx.update(parties).set({ leaderCharacterId: to.id }).where(eq(parties.id, p.id));
  await tellParty(tx, p.id, 'party_led', { name: to.name, party: p.name }, at);
}

/** A character died out hunting: its party goes on without it. A party in battle is put in order when the battle ends (battle.ts). */
export async function buryMember(tx: Tx, ch: { id: string; name: string }, at: Date) {
  await tx.delete(partyLetters).where(eq(partyLetters.characterId, ch.id));
  const [m] = await tx.select({ id: partyMembers.partyId }).from(partyMembers).innerJoin(parties, eq(parties.id, partyMembers.partyId))
    .where(and(eq(partyMembers.characterId, ch.id), eq(parties.status, 'forming')));
  if (!m) return;
  const [p] = await tx.select().from(parties).where(eq(parties.id, m.id)).for('no key update');
  if (p?.status === 'forming') await takeOut(tx, p, [ch], 'died', at);
}

/** The players of a party, the dead among them too. */
export const playersOf = (tx: Tx, partyId: string) => tx.select({ id: characters.id, name: characters.name, status: characters.status, accountId: characters.accountId })
  .from(partyMembers).innerJoin(characters, eq(characters.id, partyMembers.characterId))
  .where(and(eq(partyMembers.partyId, partyId), isNotNull(partyMembers.characterId)));

export const inParty = async (tx: Tx, characterId: string) => (await tx.select({ id: partyMembers.id }).from(partyMembers)
  .innerJoin(parties, eq(parties.id, partyMembers.partyId)).where(and(eq(partyMembers.characterId, characterId), ne(parties.status, 'disbanded')))).length > 0;

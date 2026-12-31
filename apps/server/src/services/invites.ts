import { randomInt } from 'node:crypto';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import type { InviteView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { accounts, characters } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { addEvent } from './events.ts';
import { invitePlayer } from './partyPeople.ts';

/**
 * A link to give to somebody one would like to have here (A81). Whoever comes by it and makes a first character is told who called,
 * whoever called hears that they came, and where the caller leads a party with room in it an invitation to it lies ready. Nothing
 * else is had by it: accounts are not worth making for its sake.
 */
/** no 0 and o, no 1, i and l: it may be read out to somebody */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', LENGTH = 8;
export const INVITE_CODE = /^[a-z0-9]{8}$/;
const drawCode = () => Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** One's own link, made when it is first looked at, and who has come by it. */
export async function inviteView(db: Db, accountId: string): Promise<InviteView> {
  const own = eq(accounts.id, accountId);
  let [mine] = await db.select({ code: accounts.inviteCode }).from(accounts).where(own);
  for (let tries = 0; !mine?.code && tries < 5; tries++) {
    // two windows at once: the first code stays; one that somebody has already is drawn anew
    await db.update(accounts).set({ inviteCode: drawCode() }).where(and(own, isNull(accounts.inviteCode))).catch(() => undefined);
    [mine] = await db.select({ code: accounts.inviteCode }).from(accounts).where(own);
  }
  if (!mine?.code) throw new GameError('not_found');
  const came = await db.select({ accountId: accounts.id, name: characters.name, status: characters.status, level: characters.level }).from(accounts)
    .innerJoin(characters, eq(characters.accountId, accounts.id)).where(eq(accounts.invitedBy, accountId)).orderBy(asc(accounts.createdAt), asc(characters.createdAt));
  // of each their last character
  const last = new Map(came.map((c) => [c.accountId, c]));
  return { code: mine.code, came: [...last.values()].map(({ name, level, status }) => ({ name, level, alive: status === 'alive' })) };
}

/** Whose link it is: the name of the character they play now. */
export async function inviter(db: Db, code: string): Promise<{ name: string } | null> {
  const [row] = await db.select({ name: characters.name }).from(accounts).innerJoin(characters, eq(characters.accountId, accounts.id))
    .where(and(eq(accounts.inviteCode, code), eq(characters.status, 'alive')));
  return row ?? null;
}

/** Somebody who has come by a link has made their first character. What does not fit any more is left be: they are here all the same. */
export async function cameByInvite(db: Db, accountId: string, characterId: string, code: string, now: Date) {
  const by = await db.transaction(async (tx) => {
    const [caller] = await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.inviteCode, code), ne(accounts.id, accountId)));
    const [me] = await tx.select({ invitedBy: accounts.invitedBy }).from(accounts).where(eq(accounts.id, accountId)).for('no key update');
    const mine = await tx.select({ id: characters.id, name: characters.name }).from(characters).where(eq(characters.accountId, accountId));
    if (!caller || !me || me.invitedBy || mine.length !== 1 || mine[0]!.id !== characterId) return null;
    await tx.update(accounts).set({ invitedBy: caller.id }).where(eq(accounts.id, accountId));
    const [them] = await tx.select({ id: characters.id, name: characters.name }).from(characters).where(and(eq(characters.accountId, caller.id), eq(characters.status, 'alive')));
    if (!them) return null;
    await addEvent(tx, them.id, 'invited_came', { name: mine[0]!.name }, now);
    await addEvent(tx, characterId, 'invited_by', { name: them.name }, now);
    return { accountId: caller.id, name: mine[0]!.name };
  });
  if (!by) return;
  try {
    await invitePlayer(db, by.accountId, by.name, now);
  } catch (err) {
    if (!(err instanceof GameError)) throw err; // no party, not its leader, no room: then there is none
  }
}

import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { ReportView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { accountDays, accounts, battleParticipants, characterEvents, characterQuests, characters, doorDays } from '../db/schema.ts';

/**
 * How many come, how far they get and where they stop (A81, docs/DEPLOYMENT.md "사람과 기록"). Of an account it is only written on
 * which days it was there and for how many minutes; at the door nobody is told apart. What a day has brought is kept here and
 * written once a minute, not with every question of every page.
 */
interface Pile { days: Map<string, { accountId: string; day: string; minutes: number }>; doors: Map<string, { day: string; door: Door; n: number }>; last: Map<string, number>; writtenAt: number }
export type Door = 'front' | 'invited';
const piles = new WeakMap<Db, Pile>();
const pileOf = (db: Db): Pile => {
  let p = piles.get(db);
  if (!p) piles.set(db, p = { days: new Map(), doors: new Map(), last: new Map(), writtenAt: 0 });
  return p;
};
const MINUTE = 60_000, DAY = 86_400_000;
/** The day as those who play count it: in Korea. */
export const dayOf = (at: Date) => new Date(at.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

/** Somebody has the game on the screen: a minute is counted once, however often the page asks in it. */
export function atTheScreen(db: Db, accountId: string, now: Date) {
  const p = pileOf(db), minute = Math.floor(now.getTime() / MINUTE), day = dayOf(now), key = `${accountId} ${day}`;
  if (p.last.get(accountId) === minute) return;
  p.last.set(accountId, minute);
  const d = p.days.get(key) ?? { accountId, day, minutes: 0 };
  d.minutes++;
  p.days.set(key, d);
}
/** Somebody who is not signed in opens the game. */
export function atTheDoor(db: Db, door: Door, now: Date) {
  const p = pileOf(db), day = dayOf(now), key = `${door} ${day}`, d = p.doors.get(key) ?? { day, door, n: 0 };
  d.n++;
  p.doors.set(key, d);
}

/** Writes down what has gathered. For the worker, and `all` when the server is about to end. */
export async function writeVisits(db: Db, now: Date, all = false): Promise<number> {
  const p = pileOf(db);
  if (!all && now.getTime() - p.writtenAt < MINUTE) return 0;
  p.writtenAt = now.getTime();
  const days = [...p.days.values()], doors = [...p.doors.values()];
  p.days.clear();
  p.doors.clear();
  // whoever was here a while ago is counted anew when they come back
  for (const [id, minute] of p.last) if (minute < Math.floor(now.getTime() / MINUTE) - 1) p.last.delete(id);
  // an account given up in the meantime has no days left to write
  const there = days.length ? new Set((await db.select({ id: accounts.id }).from(accounts).where(inArray(accounts.id, days.map((d) => d.accountId)))).map((a) => a.id)) : new Set<string>();
  const known = days.filter((d) => there.has(d.accountId));
  if (known.length) {
    await db.insert(accountDays).values(known).onConflictDoUpdate({ target: [accountDays.accountId, accountDays.day], set: { minutes: sql`${accountDays.minutes} + excluded.minutes` } });
  }
  if (doors.length) await db.insert(doorDays).values(doors).onConflictDoUpdate({ target: [doorDays.day, doorDays.door], set: { n: sql`${doorDays.n} + excluded.n` } });
  return known.length + doors.length;
}

/** The way of a player, as far as it can be read from what the game keeps anyway. */
const STEPS = ['account', 'character', 'hunt', 'level3', 'again', 'level5', 'story', 'level8', 'raid'] as const;
const DAYS = 14, GONE_AFTER = 3 * DAY;

/** For whoever runs the game. It names nobody. */
export async function report(db: Db, now: Date): Promise<ReportView> {
  await writeVisits(db, now, true);
  const E = characterEvents, since = dayOf(new Date(now.getTime() - (DAYS - 1) * DAY));
  const [all, chars, days, hunted, told, raided, doors] = await Promise.all([
    db.select({ id: accounts.id, at: accounts.createdAt, invited: accounts.invitedBy }).from(accounts),
    db.select({ accountId: characters.accountId, level: characters.level, seenAt: characters.lastSeenAt, at: characters.createdAt }).from(characters),
    db.select().from(accountDays),
    db.selectDistinct({ accountId: characters.accountId }).from(E).innerJoin(characters, eq(characters.id, E.characterId)).where(and(eq(E.type, 'activity_started'), sql`${E.payload} ->> 'activity' = 'hunting'`)),
    db.selectDistinct({ accountId: characters.accountId }).from(characterQuests).innerJoin(characters, eq(characters.id, characterQuests.characterId)).where(eq(characterQuests.status, 'done')),
    db.selectDistinct({ accountId: battleParticipants.accountId }).from(battleParticipants),
    db.select().from(doorDays).where(gte(doorDays.day, since)).orderBy(desc(doorDays.day)),
  ]);
  const set = (rows: { accountId: string }[]) => new Set(rows.map((r) => r.accountId)), H = set(hunted), T = set(told), R = set(raided);
  const people = all.map((a) => {
    const mine = chars.filter((c) => c.accountId === a.id), on = days.filter((d) => d.accountId === a.id), level = Math.max(0, ...mine.map((c) => c.level));
    const born = dayOf(a.at), seen = Math.max(a.at.getTime(), ...mine.map((c) => c.seenAt.getTime()));
    const got: Record<(typeof STEPS)[number], boolean> = {
      // what was hunted before the game kept this shows in the level
      account: true, character: mine.length > 0, hunt: H.has(a.id) || level > 1, level3: level >= 3, again: on.some((d) => d.day > born) || dayOf(new Date(seen)) > born,
      level5: level >= 5, story: T.has(a.id), level8: level >= 8, raid: R.has(a.id),
    };
    return { ...a, born, got, furthest: STEPS.findLastIndex((k) => got[k]), gone: now.getTime() - seen >= GONE_AFTER };
  });
  return {
    people: people.length,
    steps: STEPS.map((k, i) => ({ k, n: people.filter((p) => p.got[k]).length, stopped: people.filter((p) => p.gone && p.furthest === i).length })),
    days: Array.from({ length: DAYS }, (_, i) => {
      const day = dayOf(new Date(now.getTime() - i * DAY)), on = days.filter((d) => d.day === day), born = people.filter((p) => p.born === day);
      const at = (door: Door) => doors.find((d) => d.day === day && d.door === door)?.n ?? 0;
      return {
        day, door: at('front'), links: at('invited'), fresh: born.length, invited: born.filter((p) => p.invited).length, players: on.length,
        back: on.filter((d) => !born.some((p) => p.id === d.accountId)).length, minutes: on.reduce((n, d) => n + d.minutes, 0),
      };
    }),
  };
}

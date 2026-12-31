import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { BALANCE, getHuntingArea } from '@aincrad/game-data';
import { FATAL, getTown, type HuntResult } from '@aincrad/game-engine';
import { FIELD_VERSION, type AwayMark, type AwayView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { absences, characterDeaths, characterEvents, characters, type AbsenceSums, type HuntEnd } from '../db/schema.ts';
import { stageBout, findLivingCharacter, type CharacterRow } from './characters.ts';
import { fragmentSet } from './knowledge.ts';

/**
 * What happened while the player was away (A62). A hunt goes on without anybody looking, and what it comes to is added up here
 * as it is settled, whoever settles it: the player on coming back, a party member, the world. Kept with the sums is one bout as
 * it was fought, the one that came nearest to a death, so that coming back begins with it. It stays until it has been read, and
 * an absence nobody has read of yet goes on into the next one.
 */
const A = BALANCE.hunting.away, MINUTE = 60_000;
/** Nobody is looking: last seen is written down every few minutes, so within those one may still be there. */
const unseen = (ch: Pick<CharacterRow, 'lastSeenAt'>, now: Date) => now.getTime() - ch.lastSeenAt.getTime() >= A.unseenMinutes * MINUTE;

/** Adds a settled stretch of hunting to the absence it belongs to. The caller holds the lock on the character. */
export async function noteAbsence(tx: Tx, ch: CharacterRow, now: Date, hunt: {
  sums: AbsenceSums; areaId: string; from: number; boutMs: number; closest: HuntResult['closest']; end: HuntEnd | null; dead: boolean;
}) {
  // a death is kept even if somebody was looking on: the last page of that character shows it
  if (!unseen(ch, now) && !hunt.dead) return;
  const [was] = await tx.select({ sums: absences.sums, peril: absences.peril }).from(absences).where(eq(absences.characterId, ch.id));
  const { closest } = hunt, nearer = closest && closest.peril > (was?.peril ?? 0);
  const told = {
    sums: was ? Object.fromEntries(Object.entries(hunt.sums).map(([k, n]) => [k, n + (was.sums[k as keyof AbsenceSums] ?? 0)])) as unknown as AbsenceSums : hunt.sums,
    ending: hunt.end,
    ...(nearer && { peril: closest.peril, moment: { bout: closest.bout, at: hunt.from + closest.bout.i * hunt.boutMs, areaId: hunt.areaId, weapon: closest.weapon } }),
  };
  if (was) await tx.update(absences).set(told).where(eq(absences.characterId, ch.id));
  else await tx.insert(absences).values({ characterId: ch.id, fromAt: ch.lastSeenAt, ...told });
}

/** The player looks in again. An absence too short to tell of, or without a scratch, is forgotten; to be called before `wasSeen`. */
export async function cameBack(db: Db, ch: Pick<CharacterRow, 'id' | 'lastSeenAt'>, now: Date) {
  if (!unseen(ch, now)) return;
  const mine = eq(absences.characterId, ch.id);
  const brief = and(isNull(absences.backAt), gt(absences.fromAt, new Date(now.getTime() - A.afterMinutes * MINUTE)));
  await db.delete(absences).where(and(mine, or(brief, isNull(absences.moment))));
  await db.update(absences).set({ backAt: now }).where(mine);
}

/** It has been read, or the character has set out on something new. */
export const closeAbsence = (tx: Tx | Db, characterId: string) => tx.delete(absences).where(eq(absences.characterId, characterId));

export async function readAbsence(db: Db, accountId: string) {
  const ch = await findLivingCharacter(db, accountId);
  if (ch) await closeAbsence(db, ch.id);
}

/** Whether there is something to tell, which every look at the dashboard asks: the scene itself is asked for once. */
export async function awayMark(db: Db, characterId: string): Promise<AwayMark | null> {
  const [row] = await db.select({ from: absences.fromAt, until: absences.backAt }).from(absences)
    .where(and(eq(absences.characterId, characterId), isNotNull(absences.backAt), isNotNull(absences.moment)));
  return row ? { from: row.from.toISOString(), until: row.until!.toISOString() } : null;
}

/** Is it the fight the character died in? One it had not read of yet stays behind when it dies in a raid. */
export const lastFight = (row: { peril: number } | undefined) => !!row && row.peril >= FATAL;

const RAREST = ['felled', 'town', 'wound', 'place'] as const;
/** What else there is to tell of that time, from what was written down in it; each thing once. */
async function findsOf(db: Db, characterId: string, from: Date, until: Date): Promise<AwayView['finds']> {
  const E = characterEvents, rows = await db.select({ type: E.type, p: E.payload }).from(E)
    .where(and(eq(E.characterId, characterId), inArray(E.type, ['beast_met', 'town_found', 'sight_found']), gte(E.createdAt, from), lte(E.createdAt, until))).orderBy(desc(E.id));
  const all = rows.flatMap(({ type, p }): AwayView['finds'] => {
    if (type === 'beast_met') return p.won ? [{ k: p.felled ? 'felled' : 'wound', nameKo: String(p.nameKo) }] : [];
    const nameKo = type === 'town_found' ? getTown(String(p.town))?.nameKo : String(p.name);
    return nameKo ? [{ k: type === 'town_found' ? 'town' : 'place', nameKo }] : [];
  });
  return all.filter((f, i) => all.findIndex((x) => x.nameKo === f.nameKo) === i).sort((a, b) => RAREST.indexOf(a.k) - RAREST.indexOf(b.k));
}

/** The absence as the player reads it; after a death that has not been acknowledged yet, the last fight of that character. */
export async function awayView(db: Db, accountId: string): Promise<AwayView | null> {
  const living = await findLivingCharacter(db, accountId);
  const [dead] = living ? [] : await db.select({ id: characters.id, at: characterDeaths.diedAt, cause: characterDeaths.cause }).from(characterDeaths)
    .innerJoin(characters, eq(characters.id, characterDeaths.characterId))
    .where(and(eq(characterDeaths.accountId, accountId), isNull(characters.deathAcknowledgedAt))).orderBy(sql`${characterDeaths.diedAt} desc`).limit(1);
  const id = living?.id ?? dead?.id;
  if (!id) return null;
  const [row] = await db.select().from(absences).where(eq(absences.characterId, id));
  const until = dead?.at ?? row?.backAt, moment = row?.moment, area = getHuntingArea(moment?.areaId ?? '');
  if (!row || !until || !moment || !area || (dead && !lastFight(row))) return null;
  const { sums: { bouts, ...sums }, ending } = row, boutMs = BALANCE.hunting.boutSeconds * 1000;
  // what the character died of is named on the page of its death, so it is in its last fight too
  const known = new Set(await fragmentSet(db, accountId));
  if (dead?.cause.abilityId) known.add(`monster:${dead.cause.monsterId}:ability:${dead.cause.abilityId}`);
  return {
    from: row.fromAt.toISOString(), until: until.toISOString(), areaKo: area.nameKo,
    stage: {
      version: FIELD_VERSION, cursor: moment.at + boutMs, boutMs, scene: area.scene, weapon: moment.weapon,
      bouts: [stageBout({ ...moment.bout, at: moment.at }, known, id)],
    },
    sums: { ...sums, minutes: Math.round(bouts * BALANCE.hunting.boutSeconds / 60) },
    finds: await findsOf(db, id, row.fromAt, until),
    ending: ending && { at: new Date(ending.at).toISOString(), how: ending.how, townKo: getTown(ending.town)?.nameKo ?? '', reason: ending.reason },
  };
}

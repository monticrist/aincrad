import { and, asc, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { activeSkill, BALANCE, COMPANY_WORDS, EVE_LINES, EVE_WORDS, eveLine, getNpc, type EveLine, type EveTruth } from '@aincrad/game-data';
import type { RaidEveView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { battleParticipants, battles, characters, characterSkills, inventoryItems, parties, partyMembers, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter } from './characters.ts';
import { companiesOf, townsBeside, type Company } from './companies.ts';
import { answeredWords } from './evening.ts';
import { metTruth } from './meeting.ts';

/**
 * The night before a raid sets out (A71). Once its hour is near, everybody who goes sits by a fire, and each of the players may
 * leave a line. It is kept with the battle, so the report and, for whoever does not come back, the page of their death can say it
 * again. It changes nothing in the fight.
 */
const E = BALANCE.raid.eve;
type RaidRow = typeof raids.$inferSelect;
type Member = Pick<typeof partyMembers.$inferSelect, 'npcId' | 'words'>;

export const eveHasCome = (startsAt: Date | null, now: Date): boolean => startsAt !== null && startsAt.getTime() - now.getTime() <= E.hours * 3_600_000;

/** What a member of a party has said: a player the line they picked, whoever was hired their own; `answered`: what else they say to a leader who has heard them out (A73). */
export const saidBy = (m: Member, answered?: ReadonlyMap<string, string>): string | null =>
  (m.npcId ? answered?.get(m.npcId) ?? EVE_WORDS[m.npcId] : eveLine(m.words)?.textKo) ?? null;

/** What was said by the fire was said for one raid: a party that gathers for another begins without a word. */
export const forgetWords = (tx: Tx, partyId: string) => tx.update(partyMembers).set({ words: null }).where(eq(partyMembers.partyId, partyId));

interface Raid { row: RaidRow; partyIds: string[]; towns: Company[] }
interface Me { id: string; accountId: string; seeksLast: boolean }

/** What is true of somebody by the fire, read from what the server has kept of them. */
async function truthsOf(db: Db | Tx, me: Me, { row, partyIds, towns }: Raid): Promise<ReadonlySet<EveTruth>> {
  const [fought, dead, [weapon], [fists], beside, met] = await Promise.all([
    db.selectDistinct({ encounter: battles.encounterId }).from(battleParticipants).innerJoin(battles, eq(battles.id, battleParticipants.battleId))
      .where(and(eq(battleParticipants.characterId, me.id), isNotNull(battles.raidId))),
    db.select({ id: characters.id }).from(characters).where(and(eq(characters.accountId, me.accountId), eq(characters.status, 'dead'))).limit(1),
    db.select({ level: inventoryItems.enhance }).from(inventoryItems).where(and(eq(inventoryItems.characterId, me.id), eq(inventoryItems.equippedSlot, 'weapon'))),
    db.select().from(characterSkills).where(and(eq(characterSkills.characterId, me.id), eq(characterSkills.skillId, 'martialArts'))),
    townsBeside(db, [me.id]), metTruth(db, me.id, row.floor),
  ]);
  const is: Record<EveTruth, boolean> = {
    leads: row.leaderCharacterId === me.id, seeksLast: me.seeksLast, first: fought.length === 0, again: fought.some((f) => f.encounter === row.encounterId),
    mourns: dead.length > 0, full: partyIds.length + towns.length >= BALANCE.capacity.raidParties, town: towns.some((t) => beside.has(t.town)),
    blade: (weapon?.level ?? 0) >= E.bladeFrom, fists: Boolean(fists && activeSkill(fists)),
    metBack: met === 'metBack', metWrite: met === 'metWrite', metNames: met === 'metNames',
  };
  return new Set((Object.keys(is) as EveTruth[]).filter((k) => is[k]));
}
const offered = (truths: ReadonlySet<EveTruth>): EveLine[] =>
  [...EVE_LINES.filter((l) => l.when && truths.has(l.when)).slice(0, E.own), ...EVE_LINES.filter((l) => !l.when)];

/** The players who did not come back from the last time this raid went in, with what they had said before it. */
async function missingOf(db: Db | Tx, raidId: string): Promise<RaidEveView['missing']> {
  const [last] = await db.select({ id: battles.id, result: battles.result, words: battles.words }).from(battles)
    .where(and(eq(battles.raidId, raidId), ne(battles.status, 'running'))).orderBy(desc(battles.startedAt)).limit(1);
  const died = Object.entries(last?.result?.rewards ?? {}).filter(([, r]) => r.died).map(([id]) => id);
  if (!last || !died.length) return [];
  const rows = await db.select({ name: characters.name, unit: battleParticipants.unitId }).from(battleParticipants)
    .innerJoin(characters, eq(characters.id, battleParticipants.characterId))
    .where(and(eq(battleParticipants.battleId, last.id), inArray(battleParticipants.characterId, died))).orderBy(asc(characters.name));
  return rows.map((r) => ({ name: r.name, saidKo: last.words?.[r.unit] ?? null }));
}

/** The fires as the raid page shows them; null while the hour is still far off, or not booked. `order`: the parties as they line up. */
export async function eveView(
  db: Db, row: RaidRow, order: { id: string; name: string }[], towns: Pick<Awaited<ReturnType<typeof companiesOf>>, 'coming' | 'beside'>, me: { id: string; accountId: string; partyId: string }, now: Date,
): Promise<RaidEveView | null> {
  if (row.status !== 'forming' || !eveHasCome(row.startsAt, now)) return null;
  const partyIds = order.map((p) => p.id);
  const ms = await db.select({ party: partyMembers.partyId, character: partyMembers.characterId, npcId: partyMembers.npcId, words: partyMembers.words, seeks: partyMembers.seeksLast, name: characters.name, status: characters.status })
    .from(partyMembers).leftJoin(characters, eq(characters.id, partyMembers.characterId)).where(inArray(partyMembers.partyId, partyIds)).orderBy(asc(partyMembers.joinedAt));
  const mine = ms.find((m) => m.character === me.id), answered = await answeredWords(db, partyIds);
  const fires: RaidEveView['fires'] = order.map((p) => {
    // whoever looks on finds themselves first at their own fire
    const people = ms.filter((m) => m.party === p.id && m.status !== 'dead').sort((a, b) => Number(b.character === me.id) - Number(a.character === me.id))
      .map((m) => ({ nameKo: m.name ?? getNpc(m.npcId!)?.nameKo ?? m.npcId!, isMe: m.character === me.id, saidKo: saidBy(m, answered.get(p.id)) }));
    return { id: p.id, name: p.name, isMine: p.id === me.partyId, people };
  });
  for (const c of towns.coming) {
    const word = COMPANY_WORDS[towns.beside.get(c.town)!];
    fires.push({
      id: c.id, name: c.nameKo, isMine: false, company: true, people: c.people.map((n) => ({ nameKo: n.nameKo, isMe: false, saidKo: null })),
      ...(word && { word: { who: word.who, textKo: word.textKo } }),
    });
  }
  const truths = await truthsOf(db, { ...me, seeksLast: mine?.seeks ?? false }, { row, partyIds, towns: towns.coming });
  return { fires, lines: offered(truths).map(({ id, textKo }) => ({ id, textKo })), mine: mine?.words ?? null, missing: await missingOf(db, row.id) };
}

/** A player leaves a line by the fire, or takes it back (null). Until the raid sets out it can be another one. */
export async function sayWords(db: Db, accountId: string, line: string | null, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [m] = await tx.select({ raidId: parties.raidId, seeks: partyMembers.seeksLast }).from(partyMembers).innerJoin(parties, eq(parties.id, partyMembers.partyId))
      .where(eq(partyMembers.characterId, ch.id));
    if (!m?.raidId) throw new GameError('not_in_raid');
    const [row] = await tx.select().from(raids).where(eq(raids.id, m.raidId)).for('no key update');
    if (!row || row.status === 'disbanded') throw new GameError('not_in_raid');
    if (row.status !== 'forming') throw new GameError('battle_running');
    if (!eveHasCome(row.startsAt, now)) throw new GameError('invalid_request');
    if (line !== null) {
      const partyIds = (await tx.select({ id: parties.id }).from(parties).where(eq(parties.raidId, row.id))).map((p) => p.id);
      const { coming } = await companiesOf(tx, row, partyIds);
      if (!offered(await truthsOf(tx, { id: ch.id, accountId, seeksLast: m.seeks }, { row, partyIds, towns: coming })).some((l) => l.id === line)) throw new GameError('invalid_request');
    }
    await tx.update(partyMembers).set({ words: line }).where(eq(partyMembers.characterId, ch.id));
  });
}

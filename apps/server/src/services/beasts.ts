import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { BALANCE, FIELD_BEASTS, HUNTING_AREAS, beastWounds, getBeast, getMonster, type FieldBeastDef, type HuntingAreaDef } from '@aincrad/game-data';
import { beastGround, beastRound, beastStage, beastThanks, getTown, worldStepAt, worldStepStart, type HuntResult } from '@aincrad/game-engine';
import { ko, type BeastHunterView, type BeastView, type WorldNewsView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { fieldBeastHunters, fieldBeastMeetings, fieldBeasts, partyMembers } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { barredNow, type BeastRow } from './barred.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import { fieldKnowledge, learnTowns } from './knowledge.ts';
import { whereabouts, type Whereabouts } from './towns.ts';

/**
 * The great beasts of the field (A76, docs/WORLD.md §7). Everybody's meetings are written down one by one, and everything told of a
 * beast is read out of them: what it looks like now, who wounded it, who is still to be thanked. Nothing is ever written to
 * another character because of it, so two hunts settled at once never wait for each other's characters. Days after one has fallen
 * another of its kind is there (A82): nothing brings it, it follows from the hour the last one fell.
 */
const M = fieldBeastMeetings, H = fieldBeastHunters, T = ko.beast;
const hunterOf = (characterId: string, beast: string, round: number) => and(eq(H.characterId, characterId), eq(H.beast, beast), eq(H.round, round));

/** All of its kind that have been wounded so far, the first of them first. */
const rowsOf = (db: Db | Tx, beast: string): Promise<BeastRow[]> => db.select().from(fieldBeasts).where(eq(fieldBeasts.beast, beast)).orderBy(asc(fieldBeasts.round));
/** The one that is about in a step, or has fallen last. */
function oneIn(b: FieldBeastDef, rows: readonly BeastRow[], step: number): { round: number; since: number; row: BeastRow | undefined } {
  const at = beastRound(b, rows.flatMap((r) => (r.fallenAt ? [worldStepAt(r.fallenAt.getTime())] : [])), step);
  return { ...at, row: rows.find((r) => r.round === at.round) };
}
/** The wounds it was left in each step of the world, earliest first. */
const woundsByStep = (db: Db | Tx, beast: string, round: number) => db.select({ step: M.step, n: sql<number>`count(*)::int` }).from(M)
  .where(and(eq(M.beast, beast), eq(M.round, round), M.won)).groupBy(M.step).orderBy(asc(M.step));
type ByStep = Awaited<ReturnType<typeof woundsByStep>>;
const woundsBefore = (by: ByStep, step: number) => by.reduce((n, r) => n + (r.step < step ? r.n : 0), 0);
/**
 * What it is during a step: what the wounds up to its beginning have made of it. So it is the same for all who meet it in that
 * step, whoever's hunt is settled first; more wounds change it when the step is over. It falls at once.
 */
const stageIn = (b: FieldBeastDef, by: ByStep, step: number) => beastStage(b, Math.min(woundsBefore(by, step), beastWounds(b) - 1))!;

/* ------------------------------------------------------------ out on a hunt */

/** What a hunt on a ground has to do with a beast. */
export interface BeastOnGround {
  beast: FieldBeastDef;
  /** it is here, the character goes after it and has not met it in this step: the creature it is now, and which part of its life that is */
  meets: { monsterId: string; stage: number; round: number } | null;
  /** one of its kind fell here: what stands here now */
  stays: boolean;
}
export async function beastHere(tx: Db | Tx, ch: Pick<CharacterRow, 'id'>, areaId: string, at: Date): Promise<BeastOnGround | null> {
  const beast = FIELD_BEASTS.find((b) => b.grounds.includes(areaId));
  if (!beast) return null;
  const rows = await rowsOf(tx, beast.id), step = worldStepAt(at.getTime()), { round, row } = oneIn(beast, rows, step);
  const stays = rows.some((r) => r.areaId === areaId && r.fallenAt! <= at), alone = { beast, meets: null, stays };
  if ((row?.fallenAt && row.fallenAt <= at) || beastGround(beast, step) !== areaId) return alone;
  const [me] = await tx.select({ seeking: H.seeking }).from(H).where(hunterOf(ch.id, beast.id, round));
  if (!me?.seeking) return alone;
  const [[met], by] = await Promise.all([
    tx.select({ step: M.step }).from(M).where(and(eq(M.beast, beast.id), eq(M.characterId, ch.id), eq(M.step, step))),
    woundsByStep(tx, beast.id, round),
  ]);
  const { stage, index } = stageIn(beast, by, step);
  return { beast, meets: met ? null : { monsterId: stage.monsterId, stage: index, round }, stays };
}
/** The ground as a beast leaves it: in the shade of what stands there one calms down sooner. */
export const inItsShade = (area: HuntingAreaDef, here: BeastOnGround | null): HuntingAreaDef => (here?.stays && here.beast.stays.shade ? { ...area, shade: true } : area);

/** Notes the meetings of a settled hunt. `startOf`: when a bout of it began. Returns how many wounds were left. */
export async function noteMeetings(tx: Tx, ch: CharacterRow, here: BeastOnGround | null, met: HuntResult['met'], areaId: string, startOf: (bout: number) => Date): Promise<number> {
  let wounds = 0;
  for (const m of met ?? []) {
    if (here?.meets?.monsterId !== m.id) continue;
    const { beast, meets } = here, at = startOf(m.bout), step = worldStepAt(at.getTime());
    const [first] = await tx.insert(M).values({ beast: beast.id, characterId: ch.id, round: meets.round, step, stage: meets.stage, won: m.won, areaId, name: ch.name, at }).onConflictDoNothing().returning({ step: M.step });
    if (!first) continue;
    const felled = m.won && await wound(tx, beast, meets.round, areaId, at);
    if (m.won) wounds++;
    await addEvent(tx, ch.id, 'beast_met', { beast: beast.id, nameKo: getMonster(m.id)!.nameKo, areaId, won: m.won, ...(felled && { felled: true }) }, at);
  }
  return wounds;
}
/** One more wound. Whether it was the one that brought it down: the count is kept in one row, so that only one can be. */
async function wound(tx: Tx, b: FieldBeastDef, round: number, areaId: string, at: Date): Promise<boolean> {
  const [row] = await tx.insert(fieldBeasts).values({ beast: b.id, round, wounds: 1 })
    .onConflictDoUpdate({ target: [fieldBeasts.beast, fieldBeasts.round], set: { wounds: sql`${fieldBeasts.wounds} + 1` } }).returning();
  if (row!.fallenAt || row!.wounds < beastWounds(b)) return false;
  await tx.update(fieldBeasts).set({ fallenAt: at, areaId }).where(and(eq(fieldBeasts.beast, b.id), eq(fieldBeasts.round, round)));
  return true;
}

/** Where it stood in the way, whoever has the map finds the town behind it once it is gone, with or without a new cell of that map. */
export async function readBeyond(tx: Tx, ch: CharacterRow, here: BeastOnGround | null, area: HuntingAreaDef, at: Date) {
  if (!here?.stays || !here.beast.bars) return;
  const { changed } = await learnTowns(tx, ch.accountId, area, at);
  for (const id of changed) await addEvent(tx, ch.id, 'town_found', { town: id.split(':')[1], by: 'map', areaId: area.id }, at);
}

/** The grounds of a floor, or of all, where somebody goes after a beast in a step: what they come to is everybody's business. */
export async function soughtGrounds(db: Db | Tx, step: number, floor?: number): Promise<string[]> {
  const beasts = FIELD_BEASTS.filter((b) => floor === undefined || b.floor === floor);
  if (!beasts.length) return [];
  const ids = beasts.map((b) => b.id);
  const [sought, rows] = await Promise.all([
    db.selectDistinct({ beast: H.beast, round: H.round }).from(H).where(and(inArray(H.beast, ids), H.seeking)),
    db.select().from(fieldBeasts).where(inArray(fieldBeasts.beast, ids)).orderBy(asc(fieldBeasts.round)),
  ]);
  return beasts.filter((b) => {
    const { round, row } = oneIn(b, rows.filter((r) => r.beast === b.id), step);
    return !row?.fallenAt && sought.some((s) => s.beast === b.id && s.round === round);
  }).map((b) => beastGround(b, step));
}

/* ------------------------------------------------------------ what one hears of it */

type Reach = Pick<Whereabouts, 'knows' | 'open'> & { floor: number };
/** Word of it reaches whoever has got far enough, or has found the one ground it keeps to. */
const heardOf = (b: FieldBeastDef, level: number, at: Reach) => level >= b.level || (b.grounds.length === 1 && at.open(b.grounds[0]!));

/** The beast of the floor one is on, standing or fallen. `named`: with everybody who wounded it. */
export async function beastView(db: Db, ch: CharacterRow, at: Reach, now: Date, named = false): Promise<BeastView | null> {
  const b = FIELD_BEASTS.find((x) => x.floor === at.floor);
  if (!b || !heardOf(b, ch.level, at)) return null;
  const step = worldStepAt(now.getTime()), rows = await rowsOf(db, b.id), { round, row } = oneIn(b, rows, step);
  const [by, [me], mine, names, barred, known, together] = await Promise.all([
    woundsByStep(db, b.id, round), db.select().from(H).where(hunterOf(ch.id, b.id, round)),
    db.select({ step: M.step, won: M.won }).from(M).where(and(eq(M.beast, b.id), eq(M.round, round), eq(M.characterId, ch.id))),
    named ? hunters(db, b, rows, ch.id) : undefined, barredNow(db), fieldKnowledge(db, ch.accountId, b.stages.map((s) => `monster:${s.monsterId}:ability:`)), companyOf(db, ch.id),
  ]);
  const fallen = row?.fallenAt ?? null, { stage } = stageIn(b, by, step), areaId = fallen ? row!.areaId! : beastGround(b, step);
  const met = mine.find((m) => m.step === step);
  return {
    id: b.id, floor: b.floor, nameKo: b.nameKo, round, look: lookOf(stage.monsterId), leadKo: fallen ? b.again.waitKo : round > 1 ? b.again.leadKo : b.leadKo, textKo: fallen ? b.stays.textKo : stage.signKo,
    area: at.open(areaId) ? { id: areaId, nameKo: HUNTING_AREAS[areaId]!.nameKo, scene: HUNTING_AREAS[areaId]!.scene } : null, together, stays: fallen ? b.stays.kind : null,
    leavesAt: !fallen && b.grounds.length > 1 ? new Date(worldStepStart(step + 1)).toISOString() : null,
    wounds: Math.min(row?.wounds ?? 0, beastWounds(b)), stages: b.stages.map((s) => s.wounds), mine: mine.filter((m) => m.won).length,
    seeking: !fallen && !!me?.seeking, moves: fallen ? [] : getMonster(stage.monsterId)!.abilities.filter((a) => known.has(`monster:${stage.monsterId}:ability:${a.id}`)).map(({ nameKo, factKo }) => ({ nameKo, factKo })),
    met: met ? (met.won ? 'won' : 'lost') : null, againAt: new Date(worldStepStart(step + 1)).toISOString(), least: BALANCE.world.beast.least,
    barsKo: b.bars?.towns.some((t) => barred.has(t) && !at.knows(t)) ? b.bars.wordKo : null, fallenAt: fallen?.toISOString() ?? null,
    ...(names && { names: names(round), ...(round > 1 && { before: rows.filter((r) => r.round < round).map((r) => ({ round: r.round, fallenAt: r.fallenAt!.toISOString(), names: names(r.round) })).reverse() }) }),
  };
}
/** How many are in the character's party, itself included. */
async function companyOf(db: Db, characterId: string): Promise<number> {
  const mine = db.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, characterId));
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(partyMembers).where(inArray(partyMembers.partyId, mine));
  return Math.max(1, n);
}
const lookOf = (monsterId: string) => { const m = getMonster(monsterId)!; return m.art ?? m.sprite; };

/** Everybody who wounded one of its kind, by the time of their first wound: nobody is ranked. Whose was the last is said once it has fallen. */
async function hunters(db: Db, b: FieldBeastDef, all: readonly BeastRow[], me: string): Promise<(round: number) => BeastHunterView[]> {
  const won = await db.select({ who: M.characterId, name: M.name, at: M.at, round: M.round }).from(M).where(and(eq(M.beast, b.id), M.won)).orderBy(asc(M.at), asc(M.characterId));
  return (round) => {
    const rows = won.filter((r) => r.round === round), fell = all.find((r) => r.round === round)?.fallenAt, last = fell && rows.findLast((r) => r.at <= fell)?.who;
    return rows.filter((r, i) => rows.findIndex((x) => x.who === r.who) === i).map((r) => ({ name: r.name, ...(r.who === me && { mine: true as const }), ...(r.who === last && { last: true as const }) }));
  };
}

/** What was told of it in some steps: where it was seen, what had become of it, that it fell, and that another has come. */
export async function beastNews(db: Db, ch: CharacterRow, at: Reach, steps: readonly number[]): Promise<Map<number, WorldNewsView[]>> {
  const b = FIELD_BEASTS.find((x) => x.floor === at.floor), out = new Map<number, WorldNewsView[]>();
  if (!b || !heardOf(b, ch.level, at)) return out;
  const rows = await rowsOf(db, b.id), byRound = new Map<number, ByStep>();
  for (const step of steps) {
    const { round, since, row } = oneIn(b, rows, step), fell = row?.fallenAt ? worldStepAt(row.fallenAt.getTime()) : Infinity;
    const by = byRound.get(round) ?? await woundsByStep(db, b.id, round);
    byRound.set(round, by);
    const news: WorldNewsView[] = [];
    if (step === fell) news.push({ kind: 'beast', tone: 'good', textKo: (round > 1 && b.again.fallKo) || b.stages.at(-1)!.overKo });
    if (step === since) news.push({ kind: 'beast', tone: 'plain', textKo: b.again.comesKo });
    if (step <= fell) {
      const now = stageIn(b, by, step).index, was = stageIn(b, by, step - 1).index;
      if (now > was) news.push({ kind: 'beast', tone: 'plain', textKo: b.stages[now - 1]!.overKo });
      const ground = beastGround(b, step);
      if (step < fell && b.grounds.length > 1 && at.open(ground)) news.push({ kind: 'beast', tone: 'plain', textKo: T.seen(b.nameKo, HUNTING_AREAS[ground]!.nameKo), where: true });
    }
    if (news.length) out.set(step, news);
  }
  return out;
}

/** Going after it, or leaving it be. */
export async function seekBeast(db: Db, accountId: string, id: string, seeking: boolean, now: Date) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId), b = getBeast(id), at = b && b.floor === ch.floor ? await whereabouts(tx, ch) : null;
    if (!b || !at || !heardOf(b, ch.level, { ...at, floor: ch.floor })) throw new GameError('not_found');
    const { round, row } = oneIn(b, await rowsOf(tx, b.id), worldStepAt(now.getTime()));
    if (row?.fallenAt && row.fallenAt <= now) throw new GameError('beast_fallen');
    await tx.insert(H).values({ characterId: ch.id, beast: b.id, round, seeking }).onConflictDoUpdate({ target: [H.characterId, H.beast, H.round], set: { seeking } });
  });
}

/* ------------------------------------------------------------ after it has fallen */

/** The wounds a character left each of a kind, the first of them first. */
async function woundsByRound(db: Db | Tx, characterId: string): Promise<{ beast: FieldBeastDef; round: number; wounds: number; fallen: boolean }[]> {
  const rows = await db.select({ beast: M.beast, round: M.round, n: sql<number>`count(*)::int`, fallenAt: fieldBeasts.fallenAt }).from(M)
    .leftJoin(fieldBeasts, and(eq(fieldBeasts.beast, M.beast), eq(fieldBeasts.round, M.round)))
    .where(and(eq(M.characterId, characterId), M.won)).groupBy(M.beast, M.round, fieldBeasts.fallenAt).orderBy(asc(M.round));
  return FIELD_BEASTS.flatMap((beast) => rows.filter((r) => r.beast === beast.id).map((r) => ({ beast, round: r.round, wounds: r.n, fallen: !!r.fallenAt })));
}
/** The wounds a character left the beasts, by kind; `fallen`: at least one of those it wounded. */
export async function woundsOf(db: Db | Tx, characterId: string): Promise<{ beast: FieldBeastDef; wounds: number; fallen: boolean }[]> {
  const rows = await woundsByRound(db, characterId);
  return FIELD_BEASTS.flatMap((beast) => {
    const own = rows.filter((r) => r.beast === beast);
    return own.length ? [{ beast, wounds: own.reduce((n, r) => n + r.wounds, 0), fallen: own.some((r) => r.fallen) }] : [];
  });
}

/** The thanks still waiting for a character's part in those that have fallen: of a kind the earliest, the next once that has been taken. */
export async function thanksDue(db: Db | Tx, characterId: string) {
  const due = await db.select({ beast: H.beast, round: H.round }).from(H).innerJoin(fieldBeasts, and(eq(fieldBeasts.beast, H.beast), eq(fieldBeasts.round, H.round)))
    .where(and(eq(H.characterId, characterId), isNull(H.thankedAt), isNotNull(fieldBeasts.fallenAt)));
  if (!due.length) return [];
  const all = (await woundsByRound(db, characterId)).filter((w) => w.fallen && due.some((d) => d.beast === w.beast.id && d.round === w.round));
  return all.filter((w) => all.find((x) => x.beast === w.beast) === w).map((w) => ({ ...w, pay: beastThanks(w.beast, w.wounds) }));
}
export const thankedFor = (tx: Tx, characterId: string, beast: string, round: number, now: Date) => tx.update(H).set({ thankedAt: now }).where(hunterOf(characterId, beast, round));
export const gratefulTown = (b: FieldBeastDef) => getTown(b.town)!;

/* ------------------------------------------------------------ QA */

/**
 * Development only: wounds a beast has been left in the steps before this one, one a step and all by the same character; or none at
 * all. `round`: those of its kind before it have come and fallen, each by one wound of that character.
 */
export async function devBeast(db: Db, ch: CharacterRow, id: string, wounds: number, now: Date, round = 1) {
  const b = getBeast(id)!, all = beastWounds(b), step = worldStepAt(now.getTime()), inStep = (s: number) => new Date(worldStepStart(s) + 3_600_000);
  await db.transaction(async (tx) => {
    await tx.delete(M).where(and(eq(M.beast, id), eq(M.characterId, ch.id), lt(M.step, step + 1)));
    await tx.delete(fieldBeasts).where(eq(fieldBeasts.beast, id));
    const meet = (r: number, s: number, stage: number) => tx.insert(M).values({ beast: id, characterId: ch.id, round: r, step: s, stage, won: true, areaId: beastGround(b, s), name: ch.name, at: inStep(s) });
    for (let r = 1; r < round; r++) {
      const fell = step - wounds - 1 - (round - r) * BALANCE.world.beast.rest[b.floor - 1]!;
      await tx.insert(fieldBeasts).values({ beast: id, round: r, wounds: all, fallenAt: inStep(fell), areaId: beastGround(b, fell) });
      await meet(r, fell, b.stages.length - 1);
    }
    for (let i = wounds; i > 0; i--) await meet(round, step - i, beastStage(b, Math.min(wounds - i, all - 1))!.index);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(M).where(and(eq(M.beast, id), eq(M.round, round), M.won));
    const down = n >= all;
    await tx.insert(fieldBeasts).values({ beast: id, round, wounds: n, fallenAt: down ? inStep(step - 1) : null, areaId: down ? beastGround(b, step - 1) : null });
    if (wounds) await tx.insert(H).values({ characterId: ch.id, beast: id, round, seeking: true }).onConflictDoUpdate({ target: [H.characterId, H.beast, H.round], set: { seeking: true, thankedAt: null } });
  });
}

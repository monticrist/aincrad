import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { BALANCE, FIELD_BEASTS, HUNTING_AREAS, beastWounds, getBeast, getMonster, type FieldBeastDef, type HuntingAreaDef } from '@aincrad/game-data';
import { beastGround, beastStage, beastThanks, getTown, worldStepAt, worldStepStart, type HuntResult } from '@aincrad/game-engine';
import { ko, type BeastView, type WorldNewsView } from '@aincrad/shared';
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
 * another character because of it, so two hunts settled at once never wait for each other's characters.
 */
const M = fieldBeastMeetings, H = fieldBeastHunters, T = ko.beast;
const hunterOf = (characterId: string, beast: string) => and(eq(H.characterId, characterId), eq(H.beast, beast));

const rowOf = async (db: Db | Tx, beast: string): Promise<BeastRow | undefined> => (await db.select().from(fieldBeasts).where(eq(fieldBeasts.beast, beast)))[0];
/** The wounds it was left in each step of the world, earliest first. */
const woundsByStep = (db: Db | Tx, beast: string) => db.select({ step: M.step, n: sql<number>`count(*)::int` }).from(M)
  .where(and(eq(M.beast, beast), M.won)).groupBy(M.step).orderBy(asc(M.step));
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
  meets: { monsterId: string; stage: number } | null;
  /** it fell here: what stands here now */
  stays: boolean;
}
export async function beastHere(tx: Db | Tx, ch: Pick<CharacterRow, 'id'>, areaId: string, at: Date): Promise<BeastOnGround | null> {
  const beast = FIELD_BEASTS.find((b) => b.grounds.includes(areaId));
  if (!beast) return null;
  const row = await rowOf(tx, beast.id), step = worldStepAt(at.getTime());
  if (row?.fallenAt && row.fallenAt <= at) return { beast, meets: null, stays: row.areaId === areaId };
  if (beastGround(beast, step) !== areaId) return { beast, meets: null, stays: false };
  const [me] = await tx.select({ seeking: H.seeking }).from(H).where(hunterOf(ch.id, beast.id));
  if (!me?.seeking) return { beast, meets: null, stays: false };
  const [[met], by] = await Promise.all([
    tx.select({ step: M.step }).from(M).where(and(eq(M.beast, beast.id), eq(M.characterId, ch.id), eq(M.step, step))),
    woundsByStep(tx, beast.id),
  ]);
  const { stage, index } = stageIn(beast, by, step);
  return { beast, meets: met ? null : { monsterId: stage.monsterId, stage: index }, stays: false };
}
/** The ground as a beast leaves it: in the shade of what stands there one calms down sooner. */
export const inItsShade = (area: HuntingAreaDef, here: BeastOnGround | null): HuntingAreaDef => (here?.stays && here.beast.stays.shade ? { ...area, shade: true } : area);

/** Notes the meetings of a settled hunt. `startOf`: when a bout of it began. Returns how many wounds were left. */
export async function noteMeetings(tx: Tx, ch: CharacterRow, here: BeastOnGround | null, met: HuntResult['met'], areaId: string, startOf: (bout: number) => Date): Promise<number> {
  let wounds = 0;
  for (const m of met ?? []) {
    if (here?.meets?.monsterId !== m.id) continue;
    const { beast, meets } = here, at = startOf(m.bout), step = worldStepAt(at.getTime());
    const [first] = await tx.insert(M).values({ beast: beast.id, characterId: ch.id, step, stage: meets.stage, won: m.won, areaId, name: ch.name, at }).onConflictDoNothing().returning({ step: M.step });
    if (!first) continue;
    const felled = m.won && await wound(tx, beast, areaId, at);
    if (m.won) wounds++;
    await addEvent(tx, ch.id, 'beast_met', { beast: beast.id, nameKo: getMonster(m.id)!.nameKo, areaId, won: m.won, ...(felled && { felled: true }) }, at);
  }
  return wounds;
}
/** One more wound. Whether it was the one that brought it down: the count is kept in one row, so that only one can be. */
async function wound(tx: Tx, b: FieldBeastDef, areaId: string, at: Date): Promise<boolean> {
  const [row] = await tx.insert(fieldBeasts).values({ beast: b.id, wounds: 1 })
    .onConflictDoUpdate({ target: fieldBeasts.beast, set: { wounds: sql`${fieldBeasts.wounds} + 1` } }).returning();
  if (row!.fallenAt || row!.wounds < beastWounds(b)) return false;
  await tx.update(fieldBeasts).set({ fallenAt: at, areaId }).where(eq(fieldBeasts.beast, b.id));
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
  const [sought, fallen] = await Promise.all([
    db.selectDistinct({ beast: H.beast }).from(H).where(and(inArray(H.beast, ids), H.seeking)),
    db.select({ beast: fieldBeasts.beast }).from(fieldBeasts).where(isNotNull(fieldBeasts.fallenAt)),
  ]);
  return beasts.filter((b) => sought.some((s) => s.beast === b.id) && !fallen.some((f) => f.beast === b.id)).map((b) => beastGround(b, step));
}

/* ------------------------------------------------------------ what one hears of it */

type Reach = Pick<Whereabouts, 'knows' | 'open'> & { floor: number };
/** Word of it reaches whoever has got far enough, or has found the one ground it keeps to. */
const heardOf = (b: FieldBeastDef, level: number, at: Reach) => level >= b.level || (b.grounds.length === 1 && at.open(b.grounds[0]!));

/** The beast of the floor one is on, standing or fallen. `named`: with everybody who wounded it. */
export async function beastView(db: Db, ch: CharacterRow, at: Reach, now: Date, named = false): Promise<BeastView | null> {
  const b = FIELD_BEASTS.find((x) => x.floor === at.floor);
  if (!b || !heardOf(b, ch.level, at)) return null;
  const step = worldStepAt(now.getTime());
  const [row, by, [me], mine, names, barred, known, together] = await Promise.all([
    rowOf(db, b.id), woundsByStep(db, b.id), db.select().from(H).where(hunterOf(ch.id, b.id)),
    db.select({ step: M.step, won: M.won }).from(M).where(and(eq(M.beast, b.id), eq(M.characterId, ch.id))),
    named ? hunters(db, b, ch.id) : undefined, barredNow(db), fieldKnowledge(db, ch.accountId, b.stages.map((s) => `monster:${s.monsterId}:ability:`)), companyOf(db, ch.id),
  ]);
  const fallen = row?.fallenAt ?? null, { stage } = stageIn(b, by, step), areaId = fallen ? row!.areaId! : beastGround(b, step);
  const met = mine.find((m) => m.step === step);
  return {
    id: b.id, floor: b.floor, nameKo: b.nameKo, look: lookOf(stage.monsterId), leadKo: b.leadKo, textKo: fallen ? b.stays.textKo : stage.signKo,
    area: at.open(areaId) ? { id: areaId, nameKo: HUNTING_AREAS[areaId]!.nameKo, scene: HUNTING_AREAS[areaId]!.scene } : null, together, stays: fallen ? b.stays.kind : null,
    leavesAt: !fallen && b.grounds.length > 1 ? new Date(worldStepStart(step + 1)).toISOString() : null,
    wounds: Math.min(row?.wounds ?? 0, beastWounds(b)), stages: b.stages.map((s) => s.wounds), mine: mine.filter((m) => m.won).length,
    seeking: !fallen && !!me?.seeking, moves: fallen ? [] : getMonster(stage.monsterId)!.abilities.filter((a) => known.has(`monster:${stage.monsterId}:ability:${a.id}`)).map(({ nameKo, factKo }) => ({ nameKo, factKo })),
    met: met ? (met.won ? 'won' : 'lost') : null, againAt: new Date(worldStepStart(step + 1)).toISOString(), least: BALANCE.world.beast.least,
    barsKo: b.bars?.towns.some((t) => barred.has(t) && !at.knows(t)) ? b.bars.wordKo : null, fallenAt: fallen?.toISOString() ?? null, ...(names && { names }),
  };
}
/** How many are in the character's party, itself included. */
async function companyOf(db: Db, characterId: string): Promise<number> {
  const mine = db.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, characterId));
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(partyMembers).where(inArray(partyMembers.partyId, mine));
  return Math.max(1, n);
}
const lookOf = (monsterId: string) => { const m = getMonster(monsterId)!; return m.art ?? m.sprite; };

/** Everybody who wounded it, by the time of their first wound: nobody is ranked. Whose was the last is said once it has fallen. */
async function hunters(db: Db, b: FieldBeastDef, me: string): Promise<NonNullable<BeastView['names']>> {
  const [rows, row] = await Promise.all([
    db.select({ who: M.characterId, name: M.name, at: M.at }).from(M).where(and(eq(M.beast, b.id), M.won)).orderBy(asc(M.at), asc(M.characterId)), rowOf(db, b.id),
  ]);
  const last = row?.fallenAt && rows.findLast((r) => r.at <= row.fallenAt!)?.who;
  return rows.filter((r, i) => rows.findIndex((x) => x.who === r.who) === i).map((r) => ({ name: r.name, ...(r.who === me && { mine: true as const }), ...(r.who === last && { last: true as const }) }));
}

/** What was told of it in some steps: where it was seen, what had become of it, that it fell. */
export async function beastNews(db: Db, ch: CharacterRow, at: Reach, steps: readonly number[]): Promise<Map<number, WorldNewsView[]>> {
  const b = FIELD_BEASTS.find((x) => x.floor === at.floor), out = new Map<number, WorldNewsView[]>();
  if (!b || !heardOf(b, ch.level, at)) return out;
  const [row, by] = await Promise.all([rowOf(db, b.id), woundsByStep(db, b.id)]);
  const fell = row?.fallenAt ? worldStepAt(row.fallenAt.getTime()) : Infinity;
  for (const step of steps) {
    const news: WorldNewsView[] = [];
    if (step === fell) news.push({ kind: 'beast', tone: 'good', textKo: b.stages.at(-1)!.overKo });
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
    const row = await rowOf(tx, b.id);
    if (row?.fallenAt && row.fallenAt <= now) throw new GameError('beast_fallen');
    await tx.insert(H).values({ characterId: ch.id, beast: b.id, seeking }).onConflictDoUpdate({ target: [H.characterId, H.beast], set: { seeking } });
  });
}

/* ------------------------------------------------------------ after it has fallen */

/** The wounds a character left the beasts, by beast. */
export async function woundsOf(db: Db | Tx, characterId: string): Promise<{ beast: FieldBeastDef; wounds: number; fallen: boolean }[]> {
  const rows = await db.select({ beast: M.beast, n: sql<number>`count(*)::int`, fallenAt: fieldBeasts.fallenAt }).from(M).leftJoin(fieldBeasts, eq(fieldBeasts.beast, M.beast))
    .where(and(eq(M.characterId, characterId), M.won)).groupBy(M.beast, fieldBeasts.fallenAt);
  return FIELD_BEASTS.flatMap((beast) => rows.filter((r) => r.beast === beast.id).map((r) => ({ beast, wounds: r.n, fallen: !!r.fallenAt })));
}

/** The thanks still waiting for a character's part in those that have fallen. */
export async function thanksDue(db: Db | Tx, characterId: string) {
  const due = await db.select({ beast: H.beast }).from(H).innerJoin(fieldBeasts, eq(fieldBeasts.beast, H.beast))
    .where(and(eq(H.characterId, characterId), isNull(H.thankedAt), isNotNull(fieldBeasts.fallenAt)));
  if (!due.length) return [];
  return (await woundsOf(db, characterId)).filter((w) => w.fallen && due.some((d) => d.beast === w.beast.id)).map((w) => ({ ...w, pay: beastThanks(w.beast, w.wounds) }));
}
export const thankedFor = (tx: Tx, characterId: string, beast: string, now: Date) => tx.update(H).set({ thankedAt: now }).where(hunterOf(characterId, beast));
export const gratefulTown = (b: FieldBeastDef) => getTown(b.town)!;

/* ------------------------------------------------------------ QA */

/** Development only: wounds a beast has been left in the steps before this one, one a step and all by the same character; or none at all. */
export async function devBeast(db: Db, ch: CharacterRow, id: string, wounds: number, now: Date) {
  const b = getBeast(id)!, step = worldStepAt(now.getTime());
  await db.transaction(async (tx) => {
    await tx.delete(M).where(and(eq(M.beast, id), eq(M.characterId, ch.id), lt(M.step, step + 1)));
    await tx.insert(fieldBeasts).values({ beast: id }).onConflictDoNothing();
    for (let i = wounds; i > 0; i--) {
      const at = new Date(worldStepStart(step - i) + 3_600_000);
      await tx.insert(M).values({ beast: id, characterId: ch.id, step: step - i, stage: beastStage(b, Math.min(wounds - i, beastWounds(b) - 1))!.index, won: true, areaId: beastGround(b, step - i), name: ch.name, at });
    }
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(M).where(and(eq(M.beast, id), M.won));
    const down = n >= beastWounds(b);
    await tx.update(fieldBeasts).set({ wounds: n, fallenAt: down ? new Date(worldStepStart(step - 1) + 3_600_000) : null, areaId: down ? beastGround(b, step - 1) : null }).where(eq(fieldBeasts.beast, id));
    if (wounds) await tx.insert(H).values({ characterId: ch.id, beast: id, seeking: true }).onConflictDoUpdate({ target: [H.characterId, H.beast], set: { seeking: true, thankedAt: null } });
  });
}

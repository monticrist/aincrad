import { and, asc, eq, inArray, like, ne, or } from 'drizzle-orm';
import { HUNTING_AREAS, getNpc, type HuntingAreaDef } from '@aincrad/game-data';
import {
  gateTown, getTown, mended, nearestTown, surer, townKnown, townRoutes, townsAround, turnTo, type Confidence, type NpcCareer, type WorkStanding,
} from '@aincrad/game-engine';
import type { TownDistance, TownPlaceView } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { accountKnowledge, characters, partyMembers, type ActivityState } from '../db/schema.ts';
import type { CharacterRow } from './characters.ts';
import { estimateAreaRisk } from './hunting.ts';
import { fieldKnowledge, trailProgress, type Facts, type KnownFact } from './knowledge.ts';
import { readNpcCareers } from './npcCareer.ts';
import { membershipOf } from './party.ts';
import { barredNow, showsBarred, type Barred } from './barred.ts';
import { worksNow } from './standing.ts';

type MemberRow = typeof partyMembers.$inferSelect;

/* ------------------------------------------------------- where one stands */

/** The town a character stands in, or set out from: the last one it reached on this floor, else the floor's gate town. */
export function townOf(ch: Pick<CharacterRow, 'floor' | 'town'>) {
  const town = ch.town ? getTown(ch.town) : undefined;
  return town?.floor === ch.floor ? town : getTown(gateTown(ch.floor))!;
}

/** What one can reach from a town, going by what is known: the towns, the grounds, and the walks between them (A44), over roads as they are (A85). */
export function reachFrom(floor: number, here: string, known: Facts, barred: Barred, works: readonly WorkStanding[] = []) {
  const knows = (town: string) => townKnown(town, (f) => known.has(f));
  const open = (areaId: string) => trailProgress(HUNTING_AREAS[areaId]!, known, barred).open;
  return { here, knows, open, routes: townRoutes(floor, here, knows, open, (a) => mended(a, works)) };
}

/** The towns one can turn to from where the character is on a ground or its roads, nearest first. */
export function retreats(area: HuntingAreaDef, st: Pick<ActivityState, 'walk' | 'towns' | 'returnLeft'>, attributes: CharacterRow['attributes']): TownDistance[] {
  const known = new Set([gateTown(area.floor), ...(st.towns ?? [])]);
  return townsAround(area, st.walk).filter(({ town }) => known.has(town) || town === st.walk?.from?.town).map(({ town }) => ({
    id: town, nameKo: getTown(town)!.nameKo,
    bouts: st.walk?.to === town ? st.returnLeft ?? 1 : turnTo(area, town, { walk: st.walk, attributes }).returnLeft,
  }));
}

/** Where a recall leads: the town that was named, or the nearest one that is known. Null: no such town from here. */
export function recallTo(area: HuntingAreaDef, st: Pick<ActivityState, 'walk' | 'towns' | 'returnLeft'>, attributes: CharacterRow['attributes'], named?: string): string | null {
  if (named) return retreats(area, st, attributes).find((t) => t.id === named)?.id ?? null;
  const known = new Set(st.towns ?? []);
  return nearestTown(area, (town) => known.has(town) || town === gateTown(area.floor), st.walk).town;
}

/* ------------------------------------------- what the party knows together */

export interface Told { confidence: Confidence; observations: number; by: string }

/** Everyone else in the character's party. */
export async function matesOf(db: Db | Tx, characterId: string) {
  const m = await membershipOf(db, characterId);
  if (!m) return null;
  const rows = await db.select().from(partyMembers).where(eq(partyMembers.partyId, m.party.id)).orderBy(asc(partyMembers.joinedAt));
  return { ...m, rows, careers: rows.some((r) => r.npcId) ? await readNpcCareers(db) : new Map<string, NpcCareer>() };
}

/**
 * What the others in a party know under these prefixes (A44). One of them knowing is enough for all of them to act on it,
 * whether or not that one is out hunting: they told the others before setting out. Of several, the surest counts. Nobody's word
 * leads past what bars the way (A76).
 */
export async function partyWord(db: Db | Tx, selfId: string, rows: MemberRow[], careers: Map<string, NpcCareer>, prefixes: string[]): Promise<Map<string, Told>> {
  const out = new Map<string, Told>(), barred = await barredNow(db);
  const tell = (id: string, t: Told) => {
    if (showsBarred(id, barred)) return;
    const cur = out.get(id)?.confidence;
    if (!cur || surer(cur, t.confidence) !== cur) out.set(id, t);
  };
  const others = rows.flatMap((r) => (r.characterId && r.characterId !== selfId ? [r.characterId] : []));
  if (others.length) {
    const facts = await db.select({
      id: accountKnowledge.fragmentId, confidence: accountKnowledge.confidence, observations: accountKnowledge.observations, by: characters.name,
    }).from(characters).innerJoin(accountKnowledge, eq(accountKnowledge.accountId, characters.accountId))
      .where(and(inArray(characters.id, others), ne(characters.status, 'dead'), or(...prefixes.map((p) => like(accountKnowledge.fragmentId, `${p}%`)))))
      .orderBy(asc(characters.name));
    for (const { id, ...t } of facts) tell(id, t);
  }
  for (const r of rows) {
    const career = careers.get(r.npcId ?? '');
    if (!career || career.activity === 'dead') continue;
    for (const [id, confidence] of Object.entries(career.hunt.knowledge ?? {})) {
      if (prefixes.some((p) => id.startsWith(p))) tell(id, { confidence, observations: career.hunt.knowledgeCounts?.[id] ?? 1, by: getNpc(r.npcId!)!.nameKo });
    }
  }
  return out;
}

/** Facts to act on: what the account knows (and what is common knowledge), with the party's word where it is surer. */
export async function sharedFacts(db: Db | Tx, ch: Pick<CharacterRow, 'id' | 'accountId'>, prefixes: string[]) {
  const [own, party, barred] = await Promise.all([fieldKnowledge(db, ch.accountId, prefixes), matesOf(db, ch.id), barredNow(db)]);
  const word = party ? await partyWord(db, ch.id, party.rows, party.careers, prefixes) : new Map<string, Told>();
  const facts = new Map<string, KnownFact>(own);
  /** who told it, for what the character has not seen for itself */
  const told = new Map<string, string>();
  for (const [id, t] of word) {
    const mine = own.get(id);
    if (!mine) told.set(id, t.by);
    if (surer(mine?.confidence, t.confidence) === mine?.confidence) continue;
    // hearsay is never "newly found": that is for what one sees for oneself
    facts.set(id, { observations: t.observations, confidence: t.confidence, changedAt: new Date(0), acquiredAt: new Date(0), source: 'party' });
  }
  return { facts, told, barred };
}

/** Where the character stands and what lies within its reach, its companions' word included. `then`: the works that stood at an earlier hour. */
export async function whereabouts(db: Db | Tx, ch: CharacterRow, then?: readonly WorkStanding[]) {
  const here = townOf(ch);
  const [{ facts, told, barred }, works] = await Promise.all([sharedFacts(db, ch, [`map:f${ch.floor}-`, `town:f${ch.floor}-`, 'monster:']), then ?? worksNow(db, ch.floor)]);
  return { ...reachFrom(ch.floor, here.id, facts, barred, works), facts, told, barred, works };
}
export type Whereabouts = Awaited<ReturnType<typeof whereabouts>>;

/** The known towns of the floor, the one the character stands in first, then by the walk to them. */
export function townViews(w: Whereabouts, level: number): TownPlaceView[] {
  const known = new Set(w.facts.keys());
  const view = (id: string, bouts: number, via: string | null): TownPlaceView => {
    const town = getTown(id)!;
    const by = w.told.get(`town:${id}:place`);
    return {
      id, nameKo: town.nameKo, noteKo: town.noteKo, safeZone: town.safeZone, here: id === w.here, bouts,
      via: via === null ? null : { nameKo: w.open(via) ? HUNTING_AREAS[via]!.nameKo : null, risk: estimateAreaRisk(HUNTING_AREAS[via]!, known, level) },
      ...(by && id !== w.here && { toldBy: by }),
    };
  };
  return [view(w.here, 0, null), ...[...w.routes.values()].sort((a, b) => a.bouts - b.bouts).map((r) => view(r.town, r.bouts, r.via))];
}

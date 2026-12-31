import { eq } from 'drizzle-orm';
import { NPC_ADVENTURERS, getHuntingArea, getNpc } from '@aincrad/game-data';
import {
  adventurer, attackIntervalMs, followsLeader, getTown, guessedLevel, hasSettled, metFragment, npcFee, npcLeadership, npcShare, townKnown, type NpcCareer,
} from '@aincrad/game-engine';
import type { KnownNpcView, NpcHireView, NpcPlan } from '@aincrad/shared';
import type { Tx } from '../db/client.ts';
import { characters, partyMembers } from '../db/schema.ts';
import { taleOf, talesIn } from './evening.ts';
import { addObservations, trailProgress, type Facts } from './knowledge.ts';
import type { Barred } from './barred.ts';

/** Companions as a player meets them (A53): who they are, what can be told of them, and what they ask. */

type MemberRow = typeof partyMembers.$inferSelect;
const DAY = 24 * 60;

/** What a companion asks now; one already hired goes along for what was agreed on. */
export function askingFee(npcId: string, career?: NpcCareer): number {
  const n = getNpc(npcId);
  if (!n) return 0;
  const build = adventurer(n, career);
  return npcFee(build.level, build.proficiency, build.features);
}
export const agreedFee = (m: Pick<MemberRow, 'npcId' | 'fee'>, careers: Map<string, NpcCareer>) =>
  (m.npcId ? m.fee ?? askingFee(m.npcId, careers.get(m.npcId)) : 0);

/** Everybody in the party gets to know the companions in it, and remembers them afterwards. */
export async function getToKnow(tx: Tx, partyId: string, at: Date) {
  const rows = await tx.select({ npcId: partyMembers.npcId, accountId: characters.accountId }).from(partyMembers)
    .leftJoin(characters, eq(characters.id, partyMembers.characterId)).where(eq(partyMembers.partyId, partyId));
  const met = Object.fromEntries(rows.flatMap((r) => (r.npcId ? [[metFragment(r.npcId), 1]] : [])));
  for (const accountId of rows.flatMap((r) => r.accountId ?? []).sort()) await addObservations(tx, accountId, met, 'party', at);
}

/** Where one hunts is told by its name only to who knows the way there. */
const knownGround = (areaId: string | null | undefined, facts: Facts, barred: Barred) => {
  const area = areaId ? getHuntingArea(areaId) : undefined;
  return area && trailProgress(area, facts, barred).open ? area.nameKo : null;
};

/** The companions a character can come across: those of the towns it knows, on this floor and below. */
export function companionViews(
  who: { floor: number; level: number }, facts: Facts, barred: Barred, careers: Map<string, NpcCareer>, occupied: ReadonlySet<string>, hired: ReadonlyMap<string, { plan?: NpcPlan; fee: number }>,
  /** what they have told the account itself (A73), not what others in its party have heard */
  heard: ReturnType<typeof talesIn>,
): NpcHireView[] {
  return NPC_ADVENTURERS.flatMap((n): NpcHireView[] => {
    const mine = hired.get(n.id), career = careers.get(n.id);
    if (!mine && (n.floor > who.floor || !townKnown(n.home, (f) => facts.has(f)))) return [];
    const known = Boolean(mine) || facts.has(metFragment(n.id)), dead = career?.activity === 'dead';
    // the death of somebody one never met is not news
    if (dead && !known) return [];
    const build = adventurer(n, career);
    const base = {
      id: n.id, role: build.role, nameKo: n.nameKo, floor: n.floor, home: { id: n.home, nameKo: getTown(n.home)!.nameKo }, way: n.way, noteKo: n.noteKo,
      weapon: n.weapon, equipment: build.equipment, strengths: n.focus.filter((k) => k !== 'positioning').slice(0, 2),
      fee: mine?.fee ?? npcFee(build.level, build.proficiency, build.features), share: npcShare(n), hired: Boolean(mine), unwilling: !mine && !followsLeader(build.level, who.level),
    };
    if (!known) {
      const guess = guessedLevel(n, build.level);
      return [{ ...base, known: false, levelFrom: guess.from, levelTo: guess.to }];
    }
    const view: KnownNpcView = {
      ...base, known: true, level: build.level, hp: build.hp, leadership: npcLeadership(n, career), ownPlan: build.plan, plan: mine?.plan ?? build.plan,
      features: build.features, acquiredFeatures: career?.hunt.familiarity.featureHistory?.acquired ?? [],
      career: {
        activity: career?.activity ?? 'town', areaNameKo: knownGround(career?.areaId, facts, barred), paused: occupied.has(n.id),
        days: Math.floor((career?.steps ?? 0) / DAY), kills: career?.kills ?? 0, scares: career?.scares ?? 0, settled: hasSettled(n, build.level),
      },
      attributes: build.attributes, proficiency: build.proficiency, supplies: n.supplies, intervalMs: attackIntervalMs(build.weapon, build.attributes),
      tale: taleOf(n.id, heard, dead),
      skills: build.skills.map(({ id, nameKo, startupMs, postMotionDelayMs }) => ({ id, nameKo, startupMs, postMotionDelayMs })),
    };
    return [view];
  });
}

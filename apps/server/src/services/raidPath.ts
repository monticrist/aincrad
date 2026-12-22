import { and, count, eq } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS, HUNTING_AREAS, QUESTS } from '@aincrad/game-data';
import { ko, type RaidPathResponse, type RaidPathStepId, type RaidPathStepView } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { characterQuests, inventoryItems, levelUpChoices, partyMembers } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter } from './characters.ts';
import { knowledgeMap, mappedCells, openFieldFloor } from './knowledge.ts';
import { membershipOf } from './party.ts';
import { floorCleared, questView } from './quests.ts';

const P = ko.raidPath;

/**
 * How hunting, exploration and growth lead to this floor's boss raid (GAME_DESIGN §3.1). Read-only. It reports the
 * account's own knowledge as plain counts and never says how much there is to know about the boss.
 */
export async function raidPathResponse(db: Db, accountId: string): Promise<RaidPathResponse> {
  const ch = await findLivingCharacter(db, accountId);
  if (!ch) throw new GameError('no_character');
  const cleared = await floorCleared(db, ch.floor);
  const openFloor = await openFieldFloor(db);
  const enc = ENCOUNTERS.find((e) => e.boss && e.floor === ch.floor);
  if (cleared || !enc) return { floor: ch.floor, openFloor, cleared, next: null, steps: [] };

  const area = Object.values(HUNTING_AREAS).find((a) => a.floor === ch.floor && a.bossTraces);
  const boss = enc.enemies[0]!.monsterId;
  const def = QUESTS.find((q) => q.floor === ch.floor && q.unlocksBossRaid);
  const [facts, [pending], [potions], m, [questRow]] = await Promise.all([
    knowledgeMap(db, accountId, [`monster:${boss}:ability:`, ...(area ? [`map:${area.id}:`] : [])]),
    db.select({ n: count() }).from(levelUpChoices).where(and(eq(levelUpChoices.characterId, ch.id), eq(levelUpChoices.status, 'pending'))),
    db.select({ n: inventoryItems.quantity }).from(inventoryItems).where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.itemId, 'healingPotion'))),
    membershipOf(db, ch.id),
    db.select().from(characterQuests).where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, def?.id ?? ''))),
  ]);
  const quest = def ? await questView(db, ch, def, questRow) : null;
  const members = m ? (await db.select({ n: count() }).from(partyMembers).where(eq(partyMembers.partyId, m.party.id)))[0]!.n : 0;

  const cells = area ? mappedCells(area.id, new Set(facts.keys())) : 0;
  const mark = area?.bossTraces!.find((b) => cells < b.cells)?.cells;
  const moves = [...facts.keys()].filter((id) => id.startsWith('monster:')).length;
  const choices = Number(pending?.n ?? 0), have = potions?.n ?? 0, need = BALANCE.raid.pathPotions;
  const step = quest?.steps.find((s) => s.state === 'current');
  const ready = step?.requirement?.met || step?.branches?.some((b) => b.requirement.met);

  const done: Record<RaidPathStepId, boolean> = {
    hunt: ch.level >= enc.level, explore: mark === undefined, growth: choices === 0 && have >= need,
    quest: !quest || quest.status === 'done', party: members > 1, raid: Boolean(m?.party.raidId),
  };
  // What is in the way of forming the raid comes first, then what makes it safer.
  const next: RaidPathStepId | null = choices > 0 ? 'growth'
    : !done.quest ? (quest!.status === 'available' || ready ? 'quest' : step?.requirement ? 'hunt' : 'explore')
      : (['hunt', 'explore', 'growth', 'party', 'raid'] as const).find((id) => !done[id]) ?? null;
  const view = (id: RaidPathStepId, required: boolean, factKo: string): RaidPathStepView => ({ id, required, done: done[id], factKo });
  return {
    floor: ch.floor, openFloor, cleared, next,
    steps: [
      view('hunt', false, P.fact.hunt(ch.level, enc.level)),
      ...(area ? [view('explore', false, P.fact.explore(area.nameKo, cells, mark ?? null, moves))] : []),
      view('growth', false, P.fact.growth(choices, have, need)),
      ...(quest ? [view('quest', true, P.fact.quest(quest.nameKo, ko.quest.status[quest.status], step?.nameKo ?? null))] : []),
      view('party', true, P.fact.party(Number(members), BALANCE.capacity.partyMembers)),
      view('raid', true, done.raid ? P.fact.raidJoined : P.fact.raidNone),
    ],
  };
}

import { and, count, eq } from 'drizzle-orm';
import { BALANCE, ENCOUNTERS, HUNTING_AREAS, QUESTS, armorTier, gearLevel, getItem, shopWeapon } from '@aincrad/game-data';
import { ko, type RaidPathResponse, type RaidPathStepId, type RaidPathStepView, type WeaponType } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { characterQuests, inventoryItems, levelUpChoices, partyMembers, raids } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { findLivingCharacter } from './characters.ts';
import { knowledgeMap, mappedCells, openFieldFloor } from './knowledge.ts';
import { townsBeside } from './companies.ts';
import { membershipOf } from './party.ts';
import { floorCleared, mainQuestView } from './quests.ts';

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
  const [facts, [pending], bag, m, [questRow]] = await Promise.all([
    knowledgeMap(db, accountId, [`monster:${boss}:ability:`, ...(area ? [`map:${area.id}:`] : [])]),
    db.select({ n: count() }).from(levelUpChoices).where(and(eq(levelUpChoices.characterId, ch.id), eq(levelUpChoices.status, 'pending'))),
    db.select().from(inventoryItems).where(eq(inventoryItems.characterId, ch.id)),
    membershipOf(db, ch.id),
    db.select().from(characterQuests).where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.questId, def?.id ?? ''))),
  ]);
  const quest = def ? await mainQuestView(db, ch, def, questRow) : null;
  const [raid] = m?.party.raidId ? await db.select({ startsAt: raids.startsAt }).from(raids).where(eq(raids.id, m.party.raidId)) : [];
  const members = m ? (await db.select({ n: count() }).from(partyMembers).where(eq(partyMembers.partyId, m.party.id)))[0]!.n : 0;

  const cells = area ? mappedCells(area.id, new Set(facts.keys())) : 0;
  const mark = area?.bossTraces!.find((b) => cells < b.cells)?.cells;
  const moves = [...facts.keys()].filter((id) => id.startsWith('monster:')).length;
  const choices = Number(pending?.n ?? 0), have = bag.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0, need = BALANCE.raid.pathPotions;
  // the floor's own shop is the measure of what one needs here (A42)
  const worn = (slot: 'weapon' | 'armor') => getItem(bag.find((i) => i.equippedSlot === slot)?.itemId ?? '');
  const weapon = worn('weapon')?.weapon, atk = weapon?.atk ?? 0, guard = worn('armor')?.armor?.def ?? 0;
  const shop = shopWeapon(weapon?.type ?? (ch.startingWeapon as WeaponType), ch.floor)!, price = BALANCE.gear.price[ch.floor]!;
  const lacks = [
    ...(atk < shop.weapon!.atk ? [{ level: shop.gear!.level, col: price.weapon }] : []),
    ...(guard < armorTier(ch.floor) ? [{ level: gearLevel('armor', ch.floor), col: price.armor }] : []),
  ];
  const step = quest?.steps.find((s) => s.state === 'current');
  const ready = step?.requirement?.met || step?.branches?.some((b) => b.requirement?.met);

  const done: Record<RaidPathStepId, boolean> = {
    hunt: ch.level >= enc.level, gear: lacks.length === 0, explore: mark === undefined, growth: choices === 0 && have >= need,
    quest: !quest || quest.status === 'done', party: members > 1, raid: Boolean(raid?.startsAt),
  };
  // Growth that only has to be picked and gear that only has to be bought come first, then what is in the way of forming
  // the raid, then what makes it safer. Gear one cannot pay for yet is a reason to go hunting.
  const inReach = lacks.some((x) => ch.level >= x.level && ch.col >= x.col);
  const left = (['hunt', 'explore', 'growth', 'gear', 'party', 'raid'] as const).find((id) => !done[id]) ?? null;
  const next: RaidPathStepId | null = choices > 0 ? 'growth'
    : inReach ? 'gear'
      : !done.quest ? (quest!.status === 'available' || ready ? 'quest' : step?.requirement ? 'hunt' : 'explore')
        : left === 'gear' ? 'hunt' : left;
  const view = (id: RaidPathStepId, required: boolean, factKo: string): RaidPathStepView => ({ id, required, done: done[id], factKo });
  return {
    floor: ch.floor, openFloor, cleared, next,
    steps: [
      view('hunt', false, P.fact.hunt(ch.level, enc.level)),
      view('gear', false, P.fact.gear(atk, shop.weapon!.atk, guard, armorTier(ch.floor), inReach || !lacks.length ? 0 : Math.max(0, Math.min(...lacks.map((x) => x.col)) - ch.col))),
      ...(area ? [view('explore', false, P.fact.explore(area.nameKo, cells, mark ?? null, moves))] : []),
      view('growth', false, P.fact.growth(choices, have, need)),
      ...(quest ? [{ ...view('quest', true, P.fact.quest(quest.nameKo, ko.quest.status[quest.status], step?.nameKo ?? null)), ...(step?.scene && { scene: step.scene }) }] : []),
      view('party', true, P.fact.party(Number(members), BALANCE.capacity.partyMembers, (await townsBeside(db, [ch.id])).size)),
      view('raid', true, raid?.startsAt ? P.fact.raidBooked : raid ? P.fact.raidJoined : P.fact.raidNone),
    ],
  };
}

import { randomInt } from 'node:crypto';
import { and, eq, getTableColumns, inArray, isNull, lte, sql } from 'drizzle-orm';
import {
  activeSkill, ABILITY_SHAPES, attackNameKo, BALANCE, BOSS_PATTERNS, DIRECTIVE_CATEGORIES, DIRECTIVES, SWORD_SKILLS, type EncounterDef, getDirective, getEncounter, getHuntingArea, getItem, getMonster, getNpc, phaseNameKo,
  weaponSkillFor, type DirectiveCategory,
  getWay,
} from '@aincrad/game-data';
import {
  combatBonuses, bodyRadius, BOSS_RULES_VERSION, CALIBRATION_RULES_VERSION, COMBAT_RULES_VERSION, FLOW_RULES_VERSION, GUARD_RULES_VERSION, IMPACT_RULES_VERSION, OCCUPANCY_RULES_VERSION, WITHDRAW_RULES_VERSION, Rng, analyzeCombat, battlePractice, applyFloorXp, killXpMultiplier, fieldXpScale, maxHpFor, monsterCombatant, normalizePolicy, npcCombatant, playerCombatant,
  raidContributions, swordSkillEffect, battleTechniques, unlockedSwordSkills, type CombatEvent, type Confidence, type CombatInit, type CombatState, type CombatantInit, type Command,
  type DirectiveCommand, type Frame, type OrderCommand, OPERATION_RULES_VERSION, isOrder, gateTown, townFragment, townsAround,
  currentStress, grownBy, learningBy, raidFee,
} from '@aincrad/game-engine';
import {
  OPERATION_ZONES, WAVE_ZONES, checkOrder, ko, type BattleEventView, type BattleFrame, type BattleUnitReport, type BattleView, type LiveOrder, type OperationPlan,
  type RoleId,
} from '@aincrad/shared';
import { operationView } from './operationView.ts';
import type { Db, Tx } from '../db/client.ts';
import { readNpcCareers } from './npcCareer.ts';
import { activities, battleParticipants, battles, characterSkills, characters, inventoryItems, parties, partyMembers, floorClears, raids, worldFloors, type BattleResult } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { eachInTurn } from '../turns.ts';
import { addEvent, audit } from './events.ts';
import { createPendingChoices, findLivingCharacter, lockLivingCharacter, momentName, wayMoments } from './characters.ts';
import type { Company } from './companies.ts';
import { killCharacter } from './death.ts';
import { recordCol } from './ledger.ts';
import { consumeStack, grantItem, itemName, settleWeapons, spareWeapons, weaponOf } from './inventory.ts';
import { engrave } from './climb.ts';
import { floorCleared } from './quests.ts';
import { saidBy } from './eve.ts';
import { dissolveRaid, isThin, tellRaid } from './raidRoster.ts';
import { addObservations, fieldKnowledge, mergeObservations, seenEnemyHp } from './knowledge.ts';
import { commanderKnowledge, directiveUnlocked, directiveViews, membershipOf } from './party.ts';
import { agreedFee } from './companions.ts';
import { worksNow } from './standing.ts';
import { playersOf, takeOut } from './partyRoster.ts';
import { EncounterCache } from './encounterCache.ts';
import { keepReplay, keptReplay } from './replays.ts';
import { settleAccount } from './activity.ts';

type BattleRow = typeof battles.$inferSelect;
type PartyRow = typeof parties.$inferSelect;
const C = BALANCE.combat;
const R = BALANCE.raid;
const B = ko.battle;

/* ------------------------------------------------------------ start */

/**
 * A32: a party's ordinary fights are its hunting — the same field simulation as hunting alone — so no separate skirmish
 * starts here any more. Floor bosses are fought as raids (raid.ts → launch).
 */
export async function startBattle(_db: Db, _accountId: string, encounterId: string, _now: Date): Promise<string> {
  const enc = getEncounter(encounterId);
  if (!enc) throw new GameError('not_found');
  if (enc.boss) throw new GameError('raid_required');
  throw new GameError('hunt_together');
}

/** Settles members' running activities first (outside the battle transaction). */
export async function settleMembers(db: Db, partyIds: string[], now: Date) {
  if (partyIds.length === 0) return;
  const ids = (await db.select({ characterId: partyMembers.characterId }).from(partyMembers).where(inArray(partyMembers.partyId, partyIds)))
    .map((r) => r.characterId).filter((x): x is string => Boolean(x));
  if (ids.length === 0) return;
  const accounts = await db.select({ accountId: characters.accountId }).from(characters).where(inArray(characters.id, ids));
  for (const a of accounts) await settleAccount(db, a.accountId, now);
}

const RANK: Record<Confidence, number> = { observed: 1, inferred: 2, verified: 3 };
/** What the commanders know together: a raid shares its intelligence at the strategy meeting (C03). */
export async function sharedKnowledge(db: Db | Tx, accountIds: string[], enc: EncounterDef) {
  const out: Record<string, Confidence> = {};
  for (const acc of [...new Set(accountIds)]) {
    for (const [id, c] of Object.entries(await commanderKnowledge(db, acc, enc))) if (!out[id] || RANK[c] > RANK[out[id]!]) out[id] = c;
  }
  return out;
}

/** Builds the combat init for one or more parties (locked, in order) and records the battle. */
export async function launch(tx: Tx, accountId: string, ps: PartyRow[], enc: EncounterDef, raidId: string | null, now: Date, opts: { operation?: OperationPlan; companies?: Company[] } = {}) {
  const companies = opts.companies ?? [], size = ps.length + companies.length;
  const ms = await tx.select().from(partyMembers).where(inArray(partyMembers.partyId, ps.map((p) => p.id))).orderBy(partyMembers.joinedAt);
  // capacity (A34): a party persisted under the old limit keeps its members, but a raid takes parties of at most 6
  if (raidId) {
    const CAP = BALANCE.capacity;
    if (ps.some((p) => ms.filter((x) => x.partyId === p.id).length > CAP.partyMembers)) throw new GameError('party_over_capacity');
    if (size > CAP.raidParties || ms.length + companies.reduce((n, c) => n + c.people.length, 0) > CAP.raidMembers) throw new GameError('raid_over_capacity');
  }
  const ids = ms.map((x) => x.characterId).filter((x): x is string => Boolean(x)).sort();
  // lock every player member in id order
  const chars = ids.length ? await tx.select().from(characters).where(inArray(characters.id, ids)).orderBy(characters.id).for('no key update') : [];
  const acts = ids.length ? await tx.select().from(activities).where(inArray(activities.characterId, ids)) : [];
  for (const c of chars) {
    if (c.status !== 'alive' || acts.some((a) => a.characterId === c.id && a.type === 'hunting') || c.hp < c.maxHp * C.minHpToStart) {
      throw new GameError('party_not_ready');
    }
  }
  // training stops: a character fights in one place at a time, and that place is the boss's floor, wherever they had been
  if (ids.length) {
    await tx.delete(activities).where(inArray(activities.characterId, ids));
    // a raid gathers in the last town before the boss's door and comes back to it, so everyone in it knows that town now (A44)
    const area = raidId ? getHuntingArea(enc.areaId) : undefined;
    const base = area && townsAround(area)[0]!.town;
    await tx.update(characters).set({ floor: enc.floor, ...(base && { town: base }) }).where(inArray(characters.id, ids));
    if (base && base !== gateTown(enc.floor)) for (const c of chars) await mergeObservations(tx, c.accountId, { [townFragment(base)]: 1 }, 'exploration', now);
  }
  // each party leader pays their own NPC fees
  let feeTotal = 0;
  const careers=await readNpcCareers(tx), works = await worksNow(tx, enc.floor);
  for (const p of ps) {
    const fee = raidFee(ms.filter((x) => x.partyId === p.id).reduce((s, x) => s + agreedFee(x, careers), 0), works);
    if (fee === 0) continue;
    const paid = await tx.update(characters).set({ col: sql`${characters.col} - ${fee}` })
      .where(and(eq(characters.id, p.leaderCharacterId), sql`${characters.col} >= ${fee}`)).returning({ id: characters.id });
    if (paid.length === 0) throw new GameError('insufficient_col');
    await recordCol(tx, p.leaderCharacterId, 'hire', -fee, now, enc.floor);
    feeTotal += fee;
  }

  // R1.6 (combat-1.0): a boss with authored attack patterns fights under the boss combat rules
  const bossMon = enc.enemies.map((e) => getMonster(e.monsterId)!).find((m) => m.boss);
  const patterns = bossMon ? BOSS_PATTERNS[bossMon.id] : undefined;
  const bossRules = Boolean(C.boss.enabled && patterns?.length);
  // R1.6b: every new spatial battle (field, party, raid) runs the shared combat flow with physical occupancy
  // (combat-1.2), impact/poise separate from damage (combat-1.3), cooperative defensive clashes (combat-1.4) and a way around bodies when
  // withdrawing (combat-1.5); members carry their attributes
  const flowRules = C.flow.enabled;
  // a floor boss raid runs the paced combat-1.9 fight: raid health, guard waves, Switch moments, morale
  const paced = Boolean(flowRules && bossRules && raidId && opts.operation && C.calibration.enabled);
  const combatants: CombatantInit[] = [];
  const participants: { characterId: string; accountId: string; unitId: string }[] = [];
  /** where the members of one party after another stand as they come in */
  const placesOf = (pi: number) => {
    let slot = 0;
    const lane = size === 1 ? 6 : 2 + (pi * 16) / size;
    // up to four parties keep their lanes; a larger raid forms up in two columns of four parties, each party a 2 × 3
    // block, so 8 × 6 members start apart (A34)
    const wide = size > 4;
    return () => wide
      ? { x: 2 + Math.floor(pi / 4) * 4 + (slot % 2) * 1.3, y: 1.5 + (pi % 4) * 4.6 + Math.floor(slot++ / 2) * 1.3 }
      : { x: 3 + (slot % 2) * 1.5 + (pi % 2), y: Math.min(C.field.h - 1, lane + slot++ * (size === 1 ? 1.6 : 0.9)) };
  };
  for (const [pi, p] of ps.entries()) {
    const allyPos = placesOf(pi);
    for (const mem of ms.filter((x) => x.partyId === p.id)) {
      const unitId = `a${combatants.length + 1}`;
      if (mem.npcId) {
        const npc = getNpc(mem.npcId)!;
        const career=careers.get(npc.id);
        if(career?.activity==='dead')throw new GameError('party_not_ready');
        combatants.push(npcCombatant(npc, unitId, p.id, allyPos(), mem.npcPlan, career, { snapshot: bossRules || flowRules }));
        continue;
      }
      const c = chars.find((x) => x.id === mem.characterId)!;
      const inv = await tx.select().from(inventoryItems).where(eq(inventoryItems.characterId, c.id));
      const weaponRow = inv.find((i) => i.equippedSlot === 'weapon');
      const weapon = weaponRow && weaponOf(weaponRow);
      if (!weaponRow || !weapon) throw new GameError('no_weapon');
      const armor = inv.find((i) => i.equippedSlot === 'armor');
      const [skill] = await tx.select().from(characterSkills)
        .where(and(eq(characterSkills.characterId, c.id), eq(characterSkills.skillId, weaponSkillFor(weapon.type))));
      const unlocked = skill && activeSkill(skill) ? unlockedSwordSkills(skill.skillId, skill.proficiency) : [];
      const policy = normalizePolicy(c.huntingPolicy ?? { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'opportunistic' });
      const technique = battleTechniques(policy, unlocked);
      const skillRows = await tx.select().from(characterSkills).where(eq(characterSkills.characterId, c.id));
      const fists = skillRows.find((x) => x.skillId === 'martialArts' && activeSkill(x));
      const spares = policy.spareWeapons === false ? [] : spareWeapons(inv, c.level, (id) => {
        const row = skillRows.find((x) => x.skillId === id && activeSkill(x));
        return row ? { id: row.skillId, proficiency: row.proficiency, recent: row.recentUse } : null;
      }).slice(0, BALANCE.weapon.sparesInBattle).map((w) => {
        const own = battleTechniques(policy, w.skill ? unlockedSwordSkills(w.skill.id, w.skill.proficiency) : []);
        return {
          weapon: w.stats, weaponId: w.id, weaponDurability: w.durability, proficiency: w.skill?.proficiency ?? 0,
          swordSkills: own.skills.map((x) => ({ ...x, ...swordSkillEffect(c.familiarity, x) })), ...(own.plan ? { plan: own.plan } : {}),
        };
      });
      combatants.push(playerCombatant({
        id: unitId, nameKo: c.name, role: mem.role, partyId: p.id, accountId: c.accountId, characterId: c.id, level: c.level, hp: c.hp, maxHp: c.maxHp,
        regeneration: c.familiarity.regeneration,
        proficiency: skill && activeSkill(skill) ? skill.proficiency : 0, attributes: c.attributes, stress: currentStress(c.familiarity.psyche, now.getTime()), weapon, weaponId: weaponRow.id, spares, weaponDurability: Math.max(1, weaponRow.durability), armorDef: armor ? getItem(armor.itemId)?.armor?.def ?? 0 : 0,
        swordSkills: technique.skills.map((s) => ({ ...s, ...swordSkillEffect(c.familiarity, s) })), ...(technique.plan ? { plan: technique.plan } : {}),
        ...(mem.seeksLast && enc.boss ? { seeksLast: true } : {}),
        ...(c.ways.length ? { ways: c.ways.map((w) => w.id) } : {}),
        ...(fists ? { martial: fists.proficiency } : {}),
        potions: inv.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0, retreatAt: Math.max(0.1, policy.retreatAt / 100),
        ...(policy.crystalAt !== null && getHuntingArea(enc.areaId)?.crystalAllowed && {
          crystal: { at: policy.crystalAt / 100, count: inv.find(i => i.itemId === 'teleportCrystal')?.quantity ?? 0 },
        }),
      }, allyPos(), { snapshot: bossRules || flowRules, techniqueEffects: true }));
      participants.push({ characterId: c.id, accountId: c.accountId, unitId });
    }
  }
  // the people of the towns (A64) fight as hired companions do, behind the parties of the players and by the raid leader's orders
  for (const [ci, c] of companies.entries()) {
    const allyPos = placesOf(ps.length + ci);
    for (const n of c.people) combatants.push(npcCombatant(n, `a${combatants.length + 1}`, c.id, allyPos(), null, careers.get(n.id), { snapshot: bossRules || flowRules }));
  }
  // a floor boss is as strong as a full raid makes it, however few come (A64)
  const hpScale = C.monsterHpScale * (1 + R.bossHpPerExtraParty * ((paced ? BALANCE.capacity.raidParties : size) - 1));
  let n = 0;
  for (const e of enc.enemies) {
    const mon = getMonster(e.monsterId)!;
    for (let i = 0; i < e.count; i++) {
      n++;
      // boss room: the boss holds the centre, its guards stand in a line in front of it
      const pos = mon.boss ? { x: 34, y: C.field.h / 2 }
        : enc.boss ? { x: 29, y: 3 + ((n - 2) * 7) % (C.field.h - 4) }
          : { x: 30 + (n % 2) * 2.5, y: 2 + ((n * 2.6) % (C.field.h - 3)) };
      combatants.push(monsterCombatant(mon, `e${n}`, pos, ABILITY_SHAPES, mon.boss ? { hpScale, ...(bossRules ? { patterns } : {}), raidPacing: paced } : { defenseFloor: enc.floor }));
    }
  }
  const summonIds = new Set(enc.enemies.flatMap((e) => [e.monsterId, ...(getMonster(e.monsterId)!.phases ?? []).flatMap((ph) => (ph.summon ? [ph.summon.monsterId] : []))]));
  const summons = Object.fromEntries([...summonIds].map((id) => [id, monsterCombatant(getMonster(id)!, 'tmpl', { x: 0, y: 0 }, ABILITY_SHAPES, { defenseFloor: enc.floor })]));
  const leaders = await tx.select({ accountId: characters.accountId }).from(characters).where(inArray(characters.id, ps.map((p) => p.leaderCharacterId)));
  // Raid Operation (combat-0.9): the plan, the room's tactical markers and the boss/add split are frozen into the battle
  const zones = OPERATION_ZONES[enc.id] ? [...OPERATION_ZONES[enc.id]!, ...(paced ? WAVE_ZONES[enc.id] ?? [] : [])] : undefined;
  const operation = opts.operation && zones ? {
    plan: structuredClone(opts.operation), zones: zones.map((z) => ({ ...z })),
    enemyClass: Object.fromEntries([...summonIds].map((id) => [id, getMonster(id)!.boss ? 'boss' as const : 'add' as const])),
  } : undefined;
  const rulesVersion = paced ? CALIBRATION_RULES_VERSION : flowRules ? (C.guardClash.enabled ? WITHDRAW_RULES_VERSION : C.impact.enabled ? IMPACT_RULES_VERSION : C.occupancy.enabled ? OCCUPANCY_RULES_VERSION : FLOW_RULES_VERSION) : bossRules ? BOSS_RULES_VERSION : operation ? OPERATION_RULES_VERSION : COMBAT_RULES_VERSION;
  const opponents = [...summonIds].map(id => getMonster(id)!);
  const bonuses = Object.fromEntries(participants.map(p => {
    const c = chars.find(ch => ch.id === p.characterId)!;
    return [p.unitId, combatBonuses(c.familiarity, c.attributes.anticipation, opponents)];
  }));
  const init: CombatInit = {
    ...(enc.boss && enc.floor===1 ? {floorOneRevision:2 as const} : {}),
    crystalRevision: 2 as const,
    bonuses,
    growthVersion: 2, floor: enc.floor, rulesVersion, seed: randomInt(1, 2 ** 31 - 1), field: { ...C.field }, maxTicks: paced ? C.calibration.pacing.maxTicks : enc.boss ? R.bossMaxTicks : C.maxTicks, combatants,
    tactics: Object.fromEntries([...ps, ...companies.map((c) => ({ id: c.id, tactics: ps[0]!.tactics }))].map((p) => [p.id, { ...p.tactics }])), knowledge: await sharedKnowledge(tx, leaders.map((l) => l.accountId), enc), summons,
    ...(operation ? { operation } : {}),
    ...(paced ? { partyLeaders: Object.fromEntries([...ps.flatMap((p) => {
      const lead = participants.find((x) => x.characterId === p.leaderCharacterId);
      return lead ? [[p.id, lead.unitId]] : [];
    }), ...companies.map((c) => [c.id, combatants.find((u) => u.partyId === c.id)!.id])]) } : {}),
    ...(companies.length ? { companies: Object.fromEntries(companies.map((c) => [c.id, c.nameKo])) } : {}),
  };
  // what was said on the eve goes in with whoever said it (A71); the next raid has an eve of its own
  const words = Object.fromEntries(participants.flatMap((x) => { const said = saidBy(ms.find((m) => m.characterId === x.characterId)!); return said ? [[x.unitId, said]] : []; }));
  if (raidId) await tx.update(partyMembers).set({ words: null }).where(inArray(partyMembers.partyId, ps.map((p) => p.id)));
  const [b] = await tx.insert(battles).values({
    partyId: ps[0]!.id, raidId, encounterId: enc.id, rulesVersion, init, commands: [], startedAt: now, ...(Object.keys(words).length && { words }),
  }).returning();
  if (participants.length) await tx.insert(battleParticipants).values(participants.map((x) => ({ ...x, battleId: b!.id })));
  await tx.update(parties).set({ status: 'in_battle' }).where(inArray(parties.id, ps.map((p) => p.id)));
  for (const x of participants) await addEvent(tx, x.characterId, 'battle_start', { battleId: b!.id, encounterId: enc.id }, now);
  await audit(tx, accountId, 'battle.start', { battleId: b!.id, encounterId: enc.id, fee: feeTotal, raidId });
  return b!.id;
}

/* ------------------------------------------------------------ live state */

const { init: _, ...changing } = getTableColumns(battles);
/**
 * What stays as it was from the moment a battle begins: what it was set out with (some seventy kilobytes for a full
 * raid), who fights in it, and who leads its parties, in the order they stand in the raid, and the raid.
 */
interface SetOut {
  init: CombatInit;
  fighters: (typeof battleParticipants.$inferSelect)[];
  leaders: { id: string; name: string; accountId: string }[];
  raid: { name: string; accountId: string } | null;
}
type Battle = BattleRow & SetOut;
/** Read once and kept, not with every question of everybody who watches. Whoever gets it from here only reads it. */
const setOut = new Map<string, SetOut & { version: string }>();
const SET_OUT_KEPT = 16;

async function readSetOut(db: Db | Tx, battleId: string, raidId: string | null): Promise<SetOut | undefined> {
  const [whole] = await db.select({ init: battles.init }).from(battles).where(eq(battles.id, battleId));
  if (!whole) return undefined;
  const { init } = whole, partyIds = Object.keys(init.tactics);
  const fighters = await db.select().from(battleParticipants).where(eq(battleParticipants.battleId, battleId));
  const leaders = partyIds.length
    ? await db.select({ id: parties.id, name: parties.name, accountId: characters.accountId }).from(parties)
      .innerJoin(characters, eq(characters.id, parties.leaderCharacterId)).where(inArray(parties.id, partyIds))
    : [];
  // the people of a town are led by nobody with an account
  leaders.push(...Object.entries(init.companies ?? {}).map(([id, name]) => ({ id, name, accountId: '' })));
  // the database keeps the keys of an object in an order of its own: they stand as their fighters do
  const line = init.combatants.map((c) => c.partyId);
  leaders.sort((x, y) => line.indexOf(x.id) - line.indexOf(y.id));
  const [raid] = raidId ? await db.select({ name: raids.name, accountId: characters.accountId }).from(raids)
    .innerJoin(characters, eq(characters.id, raids.leaderCharacterId)).where(eq(raids.id, raidId)) : [];
  return { init, fighters, leaders, raid: raid ?? null };
}

/** One battle, to read or (`lock`) to write to. */
async function readBattle(db: Db | Tx, battleId: string, lock = false): Promise<Battle | undefined> {
  // where the line lies and who wrote it last: the same as before means that nothing in it has changed since
  const query = db.select({ ...changing, version: sql<string>`concat(${battles}.xmin, ${battles}.ctid)` }).from(battles).where(eq(battles.id, battleId));
  const [row] = await (lock ? query.for('no key update') : query);
  if (!row) return undefined;
  const { version, ...b } = row;
  let kept = setOut.get(battleId);
  if (kept?.version !== version) {
    const read = await readSetOut(db, battleId, b.raidId);
    if (!read) return undefined;
    kept = { ...read, version };
  }
  // the one asked for last is the last to go
  setOut.delete(battleId);
  setOut.set(battleId, kept);
  for (const id of setOut.keys()) if (setOut.size > SET_OUT_KEPT) setOut.delete(id);
  return { ...b, init: kept.init, fighters: kept.fighters, leaders: kept.leaders, raid: kept.raid };
}

export const currentTick = (b: Pick<BattleRow, 'startedAt' | 'init'>, now: Date) =>
  Math.max(0, Math.min(b.init.maxTicks, Math.floor((now.getTime() - b.startedAt.getTime()) / C.tickMs)));

const encounters = new EncounterCache();
function simulate(b: BattleRow, untilTick: number) {
  return encounters.read(b.id, b.init, b.commands, untilTick);
}
/** Outside a transaction, before a `simulate`: a long replay is caught up without holding up other requests. */
const catchUp = (b: BattleRow, untilTick: number) => encounters.catchUp(b.id, b.init, b.commands, untilTick);
const recall = (db: Db, b: BattleRow) => encounters.catchUp(b.id, b.init, b.commands, b.init.maxTicks, () => keptReplay(db, b.id));

/** What has just been fought out is written down while it is at hand, so that looking back at it costs no work (worker). */
export async function keepReplays(db: Db) {
  await encounters.writeDown(async (id, replay) => {
    const [b] = await db.select({ status: battles.status }).from(battles).where(eq(battles.id, id));
    // the end is known a moment before it is settled: until then an order may still be on its way
    if (b?.status === 'running') return false;
    if (b) await keepReplay(db, id, replay);
    return true;
  });
}
async function catchUpRunning(db: Db, battleId: string, now: Date) {
  const b = await readBattle(db, battleId);
  if (b?.status === 'running') await catchUp(b, currentTick(b, now));
}

/**
 * Applies a finished battle's results exactly once (row lock + status check). One that is still going on comes back as it
 * was read, just before by the caller (`read`) or here.
 */
async function settleBattle(db: Db, battleId: string, now: Date, read?: Battle): Promise<Battle | undefined> {
  const running = read ?? await readBattle(db, battleId);
  if (running?.status !== 'running') return undefined;
  await catchUp(running, currentTick(running, now));
  if (!simulate(running, currentTick(running, now)).state.outcome) return running;
  const enc = getEncounter(running.encounterId)!;
  await db.transaction(async (tx) => {
    // a boss may fall here: its floor is locked before anyone in the raid, as everywhere (requireStandingBoss)
    if (enc.boss) await tx.select({ floor: worldFloors.floor }).from(worldFloors).where(eq(worldFloors.floor, enc.floor)).for('no key update');
    const b = await readBattle(tx, battleId, true);
    if (!b || b.status !== 'running') return;
    const r = simulate(b, currentTick(b, now));
    if (!r.state.outcome) return;
    await applyResult(tx, b, r.state, r.events, new Date(b.startedAt.getTime() + r.state.tick * C.tickMs));
  });
  return undefined;
}

/** Settles whatever is still being fought against one boss; true if somebody is in its room even now. */
export async function bossRoomTaken(db: Db, encounterId: string, now: Date): Promise<boolean> {
  const here = and(eq(battles.encounterId, encounterId), eq(battles.status, 'running'));
  for (const { id } of await db.select({ id: battles.id }).from(battles).where(here)) await settleBattle(db, id, now);
  return (await db.select({ id: battles.id }).from(battles).where(here).limit(1)).length > 0;
}

/** how many of the blows before the end a death is told with */
const LAST_BLOWS = 5;

async function applyResult(tx: Tx, b: BattleRow, s: CombatState, events: CombatEvent[], at: Date) {
  const enc = getEncounter(b.encounterId)!;
  const parts = await tx.select().from(battleParticipants).where(eq(battleParticipants.battleId, b.id));
  const rng = new Rng((b.init.seed ^ 0x5bd1e995) >>> 0);
  const killed = s.units.filter((u) => u.side === 'enemy' && u.state === 'down');
  const players = s.units.filter((u) => u.kind === 'player');
  const survivors = players.filter((u) => u.state !== 'down');
  const defeated = killed.map(u => getMonster(u.monsterId!)!);
  const boss = enc.boss ? s.units.find((u) => u.monsterId === enc.enemies[0]!.monsterId) : undefined;
  const finisher = boss && s.outcome === 'won' ? s.units.find((u) => u.id === boss.lastHitBy && u.side === 'ally') : undefined;
  const raidResult: BattleResult['raid'] = boss && b.raidId ? {
    people: b.init.combatants.filter((c) => c.side === 'ally').length,
    bossHpLeft: boss.state === 'down' ? 0 : boss.hp / boss.maxHp,
    lastAttack: finisher ? { unitId: finisher.id, nameKo: finisher.nameKo, kind: finisher.kind as 'player' | 'npc', characterId: finisher.characterId } : null,
    contributions: raidContributions(s),
  } : undefined;
  const thin = Boolean(raidResult) && s.outcome !== 'won' && isThin(raidResult!.people!);
  // a boss falls once: this raid breaks through the floor, and its Last Attack is the only one there will ever be
  const breaksThrough = Boolean(raidResult) && s.outcome === 'won' && !(await floorCleared(tx, enc.floor));
  let colEach = 0;
  const items = new Map<string, Record<string, number>>();
  for (const k of killed) {
    const mon = getMonster(k.monsterId!)!;
    colEach += Math.round(rng.int(mon.col[0], mon.col[1]) * C.lootScale);
    for (const d of mon.drops) {
      const dropRoll = survivors.length ? rng.next() : 1;
      if (d.flowerOnly || dropRoll >= d.chance * C.lootScale) continue;
      const who = survivors[rng.int(0, survivors.length - 1)]!.characterId!;
      const bag = items.get(who) ?? {};
      bag[d.itemId] = (bag[d.itemId] ?? 0) + 1;
      items.set(who, bag);
    }
  }
  // Knowledge for every participating account: what was seen survives even a death.
  const observations: Record<string, number> = { ...s.observations };
  for (const e of s.units.filter((u) => u.side === 'enemy')) {
    observations[`monster:${e.monsterId}:sighted`] = (observations[`monster:${e.monsterId}:sighted`] ?? 0) + 1;
    observations[`monster:${e.monsterId}:habitat:${enc.areaId}`] = (observations[`monster:${e.monsterId}:habitat:${enc.areaId}`] ?? 0) + 1;
  }
  for (const acc of [...new Set(parts.map((p) => p.accountId))]) await addObservations(tx, acc, observations, 'battle', at);

  const rewards: BattleResult['rewards'] = {};
  const ids = parts.map((p) => p.characterId).sort();
  const chars = ids.length ? await tx.select().from(characters).where(inArray(characters.id, ids)).orderBy(characters.id).for('no key update') : [];
  for (const c of chars) {
    const part = parts.find((p) => p.characterId === c.id)!;
    const u = s.units.find((x) => x.id === part.unitId)!;
    if (c.status !== 'alive') continue;
    const used = u.stats.potionsUsed + u.stats.suppliesUsed;
    const [potionRow] = await tx.select().from(inventoryItems).where(and(eq(inventoryItems.characterId, c.id), eq(inventoryItems.itemId, 'healingPotion')));
    await consumeStack(tx, c.id, 'healingPotion', Math.min(used, potionRow?.quantity ?? 0));
    if (u.stats.crystalsUsed) await consumeStack(tx, c.id, 'teleportCrystal', u.stats.crystalsUsed);
    if (u.state === 'down') {
      const lethal = events.find((e): e is Extract<CombatEvent, { k: 'down' }> => e.k === 'down' && e.u === u.id);
      const deathAt = lethal ? new Date(b.startedAt.getTime() + lethal.t * C.tickMs) : at;
      // who struck it down, not who struck last: a wide blow a moment later also reaches whoever is already lying there
      const slayer = lethal?.by ?? u.lastHitBy, killer = s.units.find((x) => x.id === slayer);
      rewards[c.id] = { xp: 0, col: 0, items: {}, died: true, hpEnd: 0, potionsUsed: used };
      const blows = events.filter((e): e is Extract<CombatEvent, { k: 'hit' }> => e.k === 'hit' && e.target === u.id && !!lethal && e.t <= lethal.t);
      const last = blows.findLast((e) => e.u === slayer);
      const told = last ? blows.slice(0, blows.lastIndexOf(last) + 1) : blows;
      const hpBefore = Math.round(u.hpAtFall ?? 0);
      await killCharacter(tx, c, c.level, {
        monsterId: killer?.monsterId ?? 'unknown', abilityId: last?.ability ?? null, damage: Math.max(hpBefore, Math.round(last?.dmg ?? 0)), hpBefore,
      }, enc.areaId, [
        // whoever dies in it never gets to the report
        ...(thin ? [ko.battle.causeNumbers(raidResult!.people!, BALANCE.capacity.raidMembers)] : []),
        ...told.slice(-LAST_BLOWS).map((e) => {
          const by = s.units.find((x) => x.id === e.u), what = attackNameKo(by?.monsterId ?? '', e.ability);
          return `${by?.nameKo ?? ''}${what ? `의 ${what}` : ''}에 ${e.dmg} 피해`;
        }),
        `${enc.nameKo} 토벌 중 쓰러짐`,
      ], deathAt);
      await tx.delete(partyMembers).where(eq(partyMembers.characterId, c.id));
      continue;
    }
    const entered = b.init.combatants.find(x => x.id === u.id);
    const gone = u.brokenWeapons ?? [], inHand = u.weaponId && u.weaponDurability != null ? { id: u.weaponId, durability: u.weaponDurability } : null;
    if (gone.length || (inHand && inHand.durability !== entered?.weaponDurability)) {
      const names = (await tx.select().from(inventoryItems).where(eq(inventoryItems.characterId, c.id)));
      const itemOf = (id?: string) => names.find((x) => x.id === id)?.itemId;
      await settleWeapons(tx, c.id, gone, inHand);
      for (const [i, id] of gone.entries()) {
        const itemId = itemOf(id), drawn = itemOf(gone[i + 1] ?? inHand?.id);
        if (itemId) await addEvent(tx, c.id, 'weapon_broke', { name: itemName(itemId), next: drawn ? itemName(drawn) : null, encounterId: enc.id }, at);
      }
    }
    const xpTotal = defeated.reduce((sum, mon) =>
      sum + mon.xp * killXpMultiplier(enc.floor, c.level, mon.level), 0);
    const offeredXp = Math.round(Math.round(xpTotal * C.xpScale) * fieldXpScale(enc.floor, c.level));
    const xp = applyFloorXp(enc.floor, c.level, c.xp, offeredXp);
    const earnedXp = xp.credited;
    const weaponType = entered?.weaponType;
    const [equipped] = weaponType ? await tx.select().from(characterSkills)
      .where(and(eq(characterSkills.characterId, c.id), eq(characterSkills.skillId, weaponSkillFor(weaponType)))) : [];
    const { attributes: practised, familiarity, skill } = battlePractice(s, events, u.id, enc.floor, c.attributes, c.familiarity,
      equipped && activeSkill(equipped) ? { id: equipped.skillId, proficiency: equipped.proficiency, recent: equipped.recentUse } : undefined, b.init.growthVersion, weaponType);
    if (skill && equipped && skill.proficiency > equipped.proficiency) {
      await tx.update(characterSkills).set({ proficiency: skill.proficiency, recentUse: skill.recent })
        .where(and(eq(characterSkills.characterId, c.id), eq(characterSkills.skillId, skill.id)));
      for (const technique of unlockedSwordSkills(skill.id, skill.proficiency)) {
        if (technique.unlockAt > equipped.proficiency) await addEvent(tx, c.id, 'sword_skill_unlocked', {
          skillId: skill.id, swordSkillId: technique.id, atProficiency: technique.unlockAt,
        }, at);
      }
    }
    const attributes = grownBy(practised, xp.levelsGained, learningBy(c.ways));
    const col = colEach + (s.outcome === 'won' ? enc.bonusCol : 0);
    const maxHp = maxHpFor(xp.level, attributes);
    // An older running battle can still contain the pre-migration health pool.
    const hpEnd = Math.min(maxHp, Math.max(1, Math.round(u.hp * c.maxHp / u.maxHp)));
    await tx.update(characters).set({
      level: xp.level, xp: xp.xp, maxHp, hp: hpEnd, attributes, familiarity, col: sql`${characters.col} + ${col}`,
      version: c.version + 1,
    }).where(eq(characters.id, c.id));
    await recordCol(tx, c.id, 'raid', col, at, enc.floor);
    const bag = items.get(c.id) ?? {};
    // the Last Attack bonus: one per floor, to the player who landed it. A companion who lands it keeps it.
    if (breaksThrough && enc.lastAttackItem && raidResult?.lastAttack?.characterId === c.id) bag[enc.lastAttackItem] = 1;
    for (const [itemId, q] of Object.entries(bag)) await grantItem(tx, c.id, itemId, q);
    for (const lv of xp.levelsGained) await addEvent(tx, c.id, 'level_up', { level: lv }, at);
    await createPendingChoices(tx, c, xp.levelsGained, at);
    rewards[c.id] = { xp: earnedXp, col, items: bag, died: false, hpEnd, potionsUsed: used };
    await addEvent(tx, c.id, 'battle_end', { battleId: b.id, outcome: s.outcome, xp: earnedXp, col }, at);
  }
  const result: BattleResult = { outcome: s.outcome!, endTick: s.tick, causes: [...(thin ? ['numbers'] : []), ...analyzeCombat(b.init, s)], rewards, ...(raidResult ? { raid: raidResult } : {}) };
  await tx.update(battles).set({ status: s.outcome!, endedAt: at, result }).where(eq(battles.id, b.id));
  // every party goes back to forming (or ends if nobody of it is left); a raid ends after a victory or its leader's
  // death, and otherwise has to book the boss room again
  const partyIds = Object.keys(b.init.tactics);
  const ps = partyIds.length ? await tx.select().from(parties).where(inArray(parties.id, partyIds)).orderBy(parties.id).for('no key update') : [];
  let raidOver = s.outcome === 'won';
  const [raid] = b.raidId ? await tx.select().from(raids).where(eq(raids.id, b.raidId)).for('no key update') : [];
  if (raid && rewards[raid.leaderCharacterId]?.died) raidOver = true;
  for (const p of ps) {
    if (p.status !== 'in_battle') continue;
    // the fallen are no longer in it; whoever has been in it longest leads those who are left (A57)
    const fallen = (await playersOf(tx, p.id)).filter((x) => x.status === 'dead');
    if (await takeOut(tx, p, fallen, 'died', at)) await tx.update(parties).set({ status: 'forming', tactics: s.tactics[p.id] ?? p.tactics, ...(raid && raidOver ? { raidId: null } : {}) }).where(eq(parties.id, p.id));
  }
  if (raid) {
    if (raidOver) await dissolveRaid(tx, raid.id);
    else await tx.update(raids).set({ status: 'forming', startsAt: null }).where(eq(raids.id, raid.id));
  }
  if (breaksThrough && await clearFloor(tx, enc.floor, b.id, parts.map((x) => x.characterId), at)) {
    await engrave(tx, enc.floor, b, raidResult!.lastAttack, at);
  }
}

/**
 * The first victory over a floor boss opens the next floor, exactly once: the conditional update is the lock. Nobody
 * fights this boss again: the raids still gathering for it are called off, whatever hour they had booked.
 */
export async function clearFloor(tx: Tx, floor: number, battleId: string, characterIds: string[], at: Date) {
  const cleared = await tx.update(worldFloors).set({ state: 'boss_defeated', bossDefeatedAt: at })
    .where(and(eq(worldFloors.floor, floor), isNull(worldFloors.bossDefeatedAt))).returning({ floor: worldFloors.floor });
  if (cleared.length === 0) return false;
  await tx.update(worldFloors).set({ state: 'open_unexplored', openedAt: at }).where(and(eq(worldFloors.floor, floor + 1), eq(worldFloors.state, 'locked')));
  for (const id of characterIds) await addEvent(tx, id, 'floor_cleared', { floor, battleId }, at);
  await callOffRaids(tx, floor, at);
  await audit(tx, null, 'floor.cleared', { floor, battleId });
  return true;
}

/** Raids still gathering for a boss that has just fallen: the parties stay together, there is nothing left to fight. */
async function callOffRaids(tx: Tx, floor: number, at: Date) {
  const off = await tx.select({ id: raids.id }).from(raids).where(and(eq(raids.floor, floor), eq(raids.status, 'forming')));
  for (const r of off) {
    await tellRaid(tx, r.id, 'raid_called_off', { floor }, at);
    await dissolveRaid(tx, r.id);
  }
}

/** Settles battles that have run their course (worker + lazy reads). */
export async function settleDueBattles(db: Db, now: Date) {
  const running = await db.select({ id: battles.id }).from(battles)
    .where(and(eq(battles.status, 'running'), lte(battles.startedAt, new Date(now.getTime() - 5_000)))).limit(50);
  await eachInTurn(running, ({ id }) => settleBattle(db, id, now));
  return running.length;
}

export async function settleBattlesOf(db: Db, accountId: string, now: Date) {
  const rows = await db.select({ id: battles.id }).from(battleParticipants).innerJoin(battles, eq(battles.id, battleParticipants.battleId))
    .where(and(eq(battleParticipants.accountId, accountId), eq(battles.status, 'running')));
  for (const { id } of rows) await settleBattle(db, id, now);
}

/* ------------------------------------------------------------ commands */

/** Who may command what in this battle: the raid leader owns raid categories, each party leader the rest of theirs. */
const commandRights = (b: Battle, accountId: string) => ({
  ledParty: b.leaders.find((l) => l.accountId === accountId)?.id ?? null, raidLeader: b.raid?.accountId === accountId,
});

const isRaidCategory = (c: string) => (R.raidCategories as readonly string[]).includes(c);

export async function issueCommand(db: Db, accountId: string, battleId: string, category: DirectiveCategory, directiveId: string, now: Date) {
  await catchUpRunning(db, battleId, now);
  await db.transaction(async (tx) => {
    const b = await readBattle(tx, battleId, true);
    if (!b) throw new GameError('not_found');
    if (b.status !== 'running') throw new GameError('battle_over');
    const rights = commandRights(b, accountId);
    let scope: DirectiveCommand['scope'];
    if (b.raidId && isRaidCategory(category)) {
      if (!rights.raidLeader) throw new GameError('not_raid_leader');
      scope = { kind: 'raid' };
    } else {
      if (!rights.ledParty) throw new GameError('not_leader');
      scope = { kind: 'party', partyId: rights.ledParty };
    }
    const def = getDirective(category, directiveId);
    if (!def) throw new GameError('invalid_request');
    const enc = getEncounter(b.encounterId)!;
    if (!directiveUnlocked(def, enc, b.init.knowledge)) throw new GameError('directive_locked');
    const tick = currentTick(b, now);
    // a fight that already ended (but is not yet settled) takes no more orders
    if (simulate(b, tick).state.outcome) throw new GameError('battle_over');
    const cmd: Command = {
      atTick: tick + 1, seq: b.commands.length + 1, issuerAccountId: accountId, scope, category, directiveId,
    };
    await tx.update(battles).set({ commands: [...b.commands, cmd] }).where(eq(battles.id, b.id));
    await audit(tx, accountId, 'battle.command', { battleId: b.id, category, directiveId, atTick: cmd.atTick });
  });
}

/**
 * A live positioning/mission order (combat-0.9 raids). The raid commander may order any party, a party leader only
 * their own. The order joins the battle's command log (so a replay from snapshot + seed + accepted commands is exact)
 * and reaches the party after a relay delay; it never moves anyone itself — the engine walks them there.
 */
export async function issueOrder(db: Db, accountId: string, battleId: string, partyId: string, order: LiveOrder, requestId: string, now: Date) {
  await catchUpRunning(db, battleId, now);
  return db.transaction(async (tx) => {
    const b = await readBattle(tx, battleId, true);
    if (!b) throw new GameError('not_found');
    const rights = commandRights(b, accountId);
    // only people who command something in this battle learn anything about it here
    if (!rights.ledParty && !rights.raidLeader) throw new GameError('not_leader');
    if (!b.init.operation) throw new GameError('no_operation');
    if (b.status !== 'running') throw new GameError('battle_over');
    const partyIds = Object.keys(b.init.tactics);
    if (!partyIds.includes(partyId)) throw new GameError('order_invalid');
    const issuerRole = rights.raidLeader ? 'raid' as const : 'party' as const;
    if (!rights.raidLeader && rights.ledParty !== partyId) throw new GameError('not_raid_leader');
    // a retried request is accepted once
    const dup = b.commands.find((c): c is OrderCommand => isOrder(c) && c.requestId === requestId && c.issuerAccountId === accountId);
    if (dup) return { seq: dup.seq, atTick: dup.atTick, duplicate: true };
    if (checkOrder(order, partyId, { partyIds, field: b.init.field, zones: b.init.operation.zones }).length) throw new GameError('order_invalid');
    const tick = currentTick(b, now);
    const s = simulate(b, tick).state;
    if (s.outcome) throw new GameError('battle_over');
    if (!s.units.some((u) => u.side === 'ally' && u.partyId === partyId && u.state === 'active')) throw new GameError('party_unavailable');
    if (order.kind === 'reinforce' && order.reinforce) {
      // two parties must not chase each other: the other party's current or still-pending order says where it is headed
      const later = b.commands.filter((c): c is OrderCommand => isOrder(c) && c.partyId === order.reinforce && c.atTick > tick).at(-1);
      const other = s.op?.parties[order.reinforce];
      const cur = later ? later.order : s.op?.missions.find((m) => m.id === other?.active)?.step;
      if (cur?.kind === 'reinforce' && cur.reinforce === partyId) throw new GameError('order_conflict');
    }
    const cmd: OrderCommand = {
      kind: 'order', atTick: tick + R.operation.orderTicks[issuerRole], seq: b.commands.length + 1, issuerAccountId: accountId, issuerRole,
      partyId, order, requestId,
    };
    await tx.update(battles).set({ commands: [...b.commands, cmd] }).where(eq(battles.id, b.id));
    await audit(tx, accountId, 'battle.order', { battleId: b.id, partyId, kind: order.kind, atTick: cmd.atTick });
    return { seq: cmd.seq, atTick: cmd.atTick, duplicate: false };
  });
}

/* ------------------------------------------------------------ observable view */

const DIRECTIVE_NAME = (category: string, id: string) => DIRECTIVES.find((d) => d.category === category && d.id === id)?.nameKo ?? id;
const SKILL_NAME = (id: string) => SWORD_SKILLS.find((s) => s.id === id)?.nameKo ?? id;

export async function battleView(db: Db, accountId: string, battleId: string, since: number, now: Date): Promise<BattleView> {
  const asked = await readBattle(db, battleId);
  if (!asked) throw new GameError('not_found');
  let b = asked;
  const mine = b.fighters.find((f) => f.accountId === accountId);
  const rights = commandRights(b, accountId);
  const partyIds = Object.keys(b.init.tactics);
  const myUnitParty = mine ? b.init.combatants.find((c) => c.id === mine.unitId)?.partyId ?? null : null;
  // party members who are not fighting (e.g. the leader of an NPC-only party never is) may watch too
  const [member] = partyIds.length && !myUnitParty && !rights.ledParty ? await db.select({ partyId: partyMembers.partyId }).from(partyMembers).innerJoin(characters, eq(characters.id, partyMembers.characterId))
    .where(and(inArray(partyMembers.partyId, partyIds), eq(characters.accountId, accountId))).limit(1) : [];
  // whoever was not there may look back at the fight that opened a floor, and at no other (A65): that boss is never fought again
  const onlooker = !mine && !rights.ledParty && !rights.raidLeader && !member;
  if (onlooker && !(await db.select({ floor: floorClears.floor }).from(floorClears).where(eq(floorClears.battleId, battleId))).length) throw new GameError('not_found');
  const viewerParty = onlooker ? '' : myUnitParty ?? rights.ledParty ?? member?.partyId ?? partyIds[0]!;
  if (b.status === 'running') b = await settleBattle(db, b.id, now, b) ?? (await readBattle(db, battleId))!;
  const enc = getEncounter(b.encounterId)!;
  const tick = b.status === 'running' ? currentTick(b, now) : b.result!.endTick;
  if (b.status !== 'running') await recall(db, b);
  const r = simulate(b, b.status === 'running' ? tick : b.init.maxTicks);
  const s = r.state;
  // in most seconds nothing happens that this viewer might have known before
  const news = r.events.some((e) => (e.k === 'telegraph' || e.k === 'phase') && e.t >= since && e.t <= s.tick);
  const known = news || onlooker ? await fieldKnowledge(db, accountId, enc.enemies.map((e) => `monster:${e.monsterId}:`)) : new Map<string, never>();
  // what else stood in that room still lives elsewhere: somebody who only looks on has its names from their own record
  const strange = (monsterId: string | null | undefined, fact: string) => onlooker && !getMonster(monsterId ?? '')?.boss && !known.has(`monster:${monsterId}:${fact}`);
  // presentation identity only: what anyone in the room can see (weapon carried, creature appearance, boss size)
  const units = s.units.map((u) => {
    const mon = u.monsterId ? getMonster(u.monsterId) : undefined;
    return {
      id: u.id, side: u.side, kind: u.kind, role: u.role as RoleId | null, nameKo: u.side === 'enemy' && strange(u.monsterId, 'sighted') ? ko.party.unknownEnemy : u.nameKo, partyId: u.partyId,
      maxHp: u.side === 'ally' ? u.maxHp : null, isMe: Boolean(mine && mine.unitId === u.id),
      ...(u.side === 'ally' ? { weapon: u.weaponType ?? null, body: bodyRadius(u) } : { sprite: mon?.art ?? mon?.sprite ?? null, boss: Boolean(mon?.boss), body: bodyRadius(u) }),
    };
  });
  const enemyIds = new Set(s.units.filter((u) => u.side === 'enemy').map((u) => u.id));
  const maxHp = new Map(s.units.map((u) => [u.id, u.maxHp]));
  const frames: BattleFrame[] = r.frames.filter((f) => f.t >= since && f.t <= s.tick).map((f: Frame) => ({
    t: f.t,
    u: f.u.map(([id, x, y, hp, ph, fa]) => [id, x, y, enemyIds.has(id) ? seenEnemyHp(hp / (maxHp.get(id) ?? 1)) : hp, ph, fa]),
  }));
  const abilityName = (unitId: string, abilityId: string) => {
    const u = s.units.find((x) => x.id === unitId);
    if (u?.side === 'enemy' && strange(u.monsterId, `ability:${abilityId}`)) return ko.party.unknownAbility;
    return u?.abilities.find((a) => a.id === abilityId)?.nameKo ?? u?.patterns?.find((p) => p.id === abilityId)?.nameKo
      ?? (u?.bossBasic?.id === abilityId ? u.bossBasic.nameKo : undefined) ?? ko.party.unknownAbility;
  };
  const discovered = (unitId: string, abilityId: string) => {
    if (onlooker) return false;
    const u = s.units.find((x) => x.id === unitId);
    const f = known.get(`monster:${u?.monsterId}:ability:${abilityId}`);
    return !f || f.acquiredAt >= b.startedAt;
  };
  // a phase change is seen by everyone present the moment it happens
  const phaseOf = (unitId: string, phaseId: string) => {
    const mon = getMonster(s.units.find((x) => x.id === unitId)?.monsterId ?? '');
    const f = known.get(`monster:${mon?.id}:phase:${phaseId}`);
    return { nameKo: phaseNameKo(mon, phaseId), discovery: !onlooker && (!f || f.acquiredAt >= b.startedAt) };
  };
  const events: BattleEventView[] = [];
  for (let seq = 0; seq < r.events.length; seq++) {
    const e = r.events[seq]!;
    if (e.t < since || e.t > s.tick) continue;
    const visible = viewEvent(e, enemyIds, abilityName, discovered, phaseOf);
    visible.seq = seq;
    if ((e.k === 'hit' || e.k === 'prep') && e.skill && !enemyIds.has(e.u)) visible.skillId = e.skill;
    events.push(visible);
  }
  const pending = s.pending.filter((p) => p.party === viewerParty).map((p) => ({ category: p.category, directive: p.directive, applyAt: p.applyAt }));
  const isLeader = Boolean(rights.ledParty || rights.raidLeader);
  const lockReasons = Object.fromEntries(DIRECTIVE_CATEGORIES.map((c) => [c,
    b.status !== 'running' ? B.overReadOnly
      : b.raidId && isRaidCategory(c) ? (rights.raidLeader ? null : ko.raid.raidLeaderOnly)
        : rights.ledParty === viewerParty ? null : b.raidId ? ko.party.leaderOnly : B.watchOnly,
  ]).filter(([, v]) => v !== null));
  return {
    version: 1, id: b.id, encounterNameKo: enc.nameKo, areaNameKo: getHuntingArea(enc.areaId)?.nameKo ?? '', status: b.status,
    startedAt: b.startedAt.toISOString(), serverTime: now.toISOString(), tickMs: C.tickMs, maxTicks: b.init.maxTicks, currentTick: s.tick,
    ...(onlooker && { onlooker: true as const }), field: b.init.field, scene: getHuntingArea(enc.areaId)?.scene ?? 'ruins', units, frames, events, isLeader, partyId: viewerParty || null, lockReasons,
    raid: b.raidId ? {
      nameKo: b.raid?.name ?? '', isRaidLeader: rights.raidLeader,
      parties: b.leaders.map((l) => ({ id: l.id, name: l.name, isMine: l.id === viewerParty })),
    } : null,
    directives: viewerParty ? directiveViews(s.tactics[viewerParty] ?? b.init.tactics[viewerParty]!, enc, b.init.knowledge, pending) : [],
    operation: b.init.operation && s.op && !onlooker ? operationView(b.init, s, b.commands, {
      viewerParty, raidLeader: rights.raidLeader, ledParty: rights.ledParty, over: b.status !== 'running', leaders: b.leaders,
    }) : null,
    report: b.status === 'running' ? null : report(b, s, mine?.characterId ?? null),
  };
}

export function viewEvent(
  e: CombatEvent, enemyIds: Set<string>, abilityName: (u: string, a: string) => string, discovered: (u: string, a: string) => boolean,
  phaseOf: (u: string, p: string) => { nameKo: string; discovery: boolean },
): BattleEventView {
  switch (e.k) {
    case 'prep':
      // an enemy's basic wind-up is visible, its exact timing is not
      return { t: e.t, k: e.k, u: e.u, target: e.target ?? undefined, act: e.act, ...(e.skill ? { nameKo: SKILL_NAME(e.skill) } : {}), ...(enemyIds.has(e.u) ? {} : { until: e.until }), ...(e.held ? { held: true } : {}) };
    case 'recover':
      return enemyIds.has(e.u) ? { t: e.t, k: e.k, u: e.u } : { t: e.t, k: e.k, u: e.u, until: e.until };
    // combat-1.8 Sword Skill preparation: armed and held, committed (with its execution end, as a prep's), given up
    case 'arm':
      return { t: e.t, k: e.k, u: e.u, target: e.target, nameKo: SKILL_NAME(e.skill) };
    case 'commit':
      return { t: e.t, k: e.k, u: e.u, target: e.target, nameKo: SKILL_NAME(e.skill), ...(enemyIds.has(e.u) ? {} : { until: e.until }) };
    case 'release':
      return { t: e.t, k: e.k, u: e.u, nameKo: SKILL_NAME(e.skill), reason: e.why };
    case 'telegraph':
      return { t: e.t, k: e.k, u: e.u, nameKo: abilityName(e.u, e.ability), area: e.area, until: e.until, discovery: discovered(e.u, e.ability), ...(e.traj ? { traj: e.traj } : {}) };
    case 'hit':
      return {
        t: e.t, k: e.k, u: e.u, target: e.target, dmg: e.dmg, res: e.res, ...(e.skill ? { nameKo: SKILL_NAME(e.skill) + (e.dot ? ' · 출혈' : '') } : {}), ...(e.ability ? { nameKo: abilityName(e.u, e.ability) } : {}),
        ...(e.at !== undefined ? { at: e.at } : {}), ...(e.order !== undefined ? { order: e.order } : {}), ...(e.vuln ? { vuln: true } : {}), ...(e.way ? { way: e.way } : {}),
      };
    case 'clash':
      // combat-1.7: a defender's own clash result and the moment of contact; ratio and timing error stay server-side
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res, at: e.at };
    case 'sweepStop':
      return { t: e.t, k: e.k, u: e.u, at: e.at, p: e.p };
    case 'sweepEnd':
      return { t: e.t, k: e.k, u: e.u };
    case 'vulnerable':
      // the boss is seen thrown off balance (or recovering its stance at once); how long it lasts is not shown
      return { t: e.t, k: e.k, u: e.u, res: e.res, participants: e.openers };
    case 'steady':
      return { t: e.t, k: e.k, u: e.u };
    case 'attention':
      return { t: e.t, k: e.k, u: e.u, target: e.target };
    case 'avoid':
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res };
    case 'switch':
      return { t: e.t, k: e.k, u: e.u, partner: e.partner, target: e.target, dmg: e.dmg };
    case 'heal':
      return { t: e.t, k: e.k, u: e.u, target: e.target, amount: e.amount, overMs: e.overMs };
    case 'potion':
      return { t: e.t, k: e.k, u: e.u, amount: e.amount, overMs: e.overMs };
    case 'stagger':
      // combat-1.0 bosses: a brief flinch or the major stagger after a counter (both plainly visible)
      return { t: e.t, k: e.k, u: e.u, ...(e.kind ? { res: e.kind } : {}) };
    case 'parryCall':
      return { t: e.t, k: e.k, u: e.u, target: e.target };
    case 'parry':
      // the outcome of an ally's own parry; contribution numbers stay server-side
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res };
    case 'guardCall':
      return { t: e.t, k: e.k, u: e.u, target: e.target };
    case 'guardJoin':
      // combat-1.4: each member's own result in a defensive clash; contribution numbers stay server-side
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res };
    case 'guardClash':
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res, amount: e.mitigated, participants: e.participants };
    case 'parryResolve':
      return { t: e.t, k: e.k, u: e.u, nameKo: abilityName(e.u, e.ability), res: e.res, amount: e.mitigated };
    case 'counterWindow':
      // the boss is seen reeling; how long the opening lasts is not shown
      return { t: e.t, k: e.k, u: e.u };
    case 'counter':
      return { t: e.t, k: e.k, u: e.u, target: e.target, res: e.res };
    case 'leap':
      return { t: e.t, k: e.k, u: e.u, ...(e.impact ? { impact:e.impact } : {}) };
    case 'cut':
      return { t: e.t, k: e.k, u: e.u, nameKo: enemyIds.has(e.u) ? abilityName(e.u, e.skill) : SKILL_NAME(e.skill) };
    case 'tactic':
      return { t: e.t, k: e.k, category: e.category, directiveKo: DIRECTIVE_NAME(e.category, e.directive), applyAt: e.applyAt };
    case 'tacticApplied':
      return { t: e.t, k: e.k, category: e.category, directiveKo: DIRECTIVE_NAME(e.category, e.directive) };
    case 'end':
      return { t: e.t, k: e.k, outcome: e.outcome };
    // combat-1.9: a throw (a flight, not a push) carries its ground track and time in the air for the stage
    case 'knock':
      return e.air ? { t: e.t, k: e.k, u: e.u, target: e.by, bound: { x: e.x!, y: e.y!, tx: e.tx!, ty: e.ty!, ms: e.air, ...(e.wall ? { wall: true } : {}) } }
        : { t: e.t, k: e.k, u: e.u };
    case 'shockwave':
    case 'trample':
      return { t: e.t, k: e.k, u: e.u, target: e.target, dmg: e.dmg };
    case 'fall':
      return { t: e.t, k: e.k, u: e.u, target: e.by, dmg: e.dmg };
    case 'brace':
      return { t: e.t, k: e.k, u: e.u, target: e.prey };
    case 'crystal':
      return { t: e.t, k: e.k, u: e.u, until: e.until, res: e.reason };
    case 'down':
      return { t: e.t, k: e.k, u: e.u, by: e.by, ...(e.skill ? { skillId: e.skill, nameKo: SKILL_NAME(e.skill) } : {}) };
    case 'broke':
      return { t: e.t, k: e.k, u: e.u, res: e.spare ? 'spare' : 'bare' };
    case 'teleport':
    case 'withdraw':
    case 'withdrawn':
    case 'fallback':
    case 'taunt':
    case 'dodgeStart':
      return { t: e.t, k: e.k, u: e.u };
    case 'summon':
      return { t: e.t, k: e.k, u: e.u, target: e.unit };
    case 'nerve':
      return { t: e.t, k: e.k, u: e.u, res: e.res, target: e.cause };
    case 'bound':
      return { t: e.t, k: e.k, u: e.u, bound: { x: e.x, y: e.y, tx: e.tx, ty: e.ty, ms: e.ms, ...(e.crash ? { crash: e.crash } : {}), ...(e.radius ? { radius:e.radius } : {}) }, ...(e.held ? { target: e.held } : {}) };
    case 'desert':
      return { t: e.t, k: e.k, u: e.u };
    case 'relief':
      return { t: e.t, k: e.k, party: e.party, res: e.res, ...(e.by ? { byParty: e.by } : {}) };
    case 'rout':
      return { t: e.t, k: e.k, party: e.party };
    case 'phase': {
      const ph = phaseOf(e.u, e.phase);
      return { t: e.t, k: e.k, u: e.u, nameKo: ph.nameKo, discovery: ph.discovery };
    }
    case 'mission':
      return { t: e.t, k: e.k, party: e.party, mission: e.mission, missionKind: e.kind, missionState: e.state, ...(e.reason ? { reason: e.reason } : {}) };
    case 'order':
      return { t: e.t, k: e.k, party: e.party, mission: e.mission, missionKind: e.kind };
  }
}

function report(b: BattleRow, s: CombatState, myCharacterId: string | null): BattleView['report'] {
  const allies = s.units.filter((u) => u.side === 'ally');
  const totalTaken = allies.reduce((n, u) => n + u.stats.dmgTaken, 0) || 1;
  const totalDealt = allies.reduce((n, u) => n + u.stats.dmgDealt, 0) || 1;
  const R = B.roleNotes;
  const raidPart = b.result?.raid;
  const units: BattleUnitReport[] = allies.map((u) => {
    const notes: string[] = [];
    if (u.role === 'tank') {
      const pct = Math.round((u.stats.dmgTaken / totalTaken) * 100);
      notes.push(pct >= 40 ? R.tankHeld(pct) : R.tankWeak);
    }
    if (u.role === 'striker') {
      notes.push(R.strikerDmg(Math.round((u.stats.dmgDealt / totalDealt) * 100)));
      if (u.stats.counterHitsTaken > 0) notes.push(R.strikerCounter(u.stats.counterHitsTaken));
    }
    if ((u.stats.skillsCut ?? 0) > 0) notes.push(R.skillsCut(u.stats.skillsCut!));
    if (u.role === 'support') notes.push(R.supportHealed(u.stats.healed));
    if (u.stats.dodges > 0) notes.push(R.dodges(u.stats.dodges));
    if (u.stats.switches > 0) notes.push(R.switches(u.stats.switches));
    if (u.stats.ways) notes.push(...wayMoments(u.stats.ways).map((w) => R.way(momentName(w.id), w.n, w.dmg, w.id === 'stand')));
    return {
      id: u.id, nameKo: u.nameKo, role: u.role as RoleId | null, kind: u.kind as 'player' | 'npc', state: u.state,
      dmgDealt: u.stats.dmgDealt, dmgTaken: u.stats.dmgTaken, healed: u.stats.healed, kills: u.stats.kills, skillsUsed: u.stats.skillsUsed,
      switches: u.stats.switches, dodges: u.stats.dodges, hitByTelegraph: u.stats.hitByTelegraph, counterHitsTaken: u.stats.counterHitsTaken,
      guarded: u.stats.guarded, potionsUsed: u.stats.potionsUsed + u.stats.suppliesUsed, skillsCut: u.stats.skillsCut ?? 0, notesKo: notes,
      ...([BOSS_RULES_VERSION, FLOW_RULES_VERSION, OCCUPANCY_RULES_VERSION, IMPACT_RULES_VERSION, GUARD_RULES_VERSION, WITHDRAW_RULES_VERSION, CALIBRATION_RULES_VERSION].includes(b.init.rulesVersion) ? { bossCombat: {
        parryAttempts: u.stats.parryAttempts ?? 0, parrySuccesses: u.stats.parrySuccesses ?? 0, impactMitigated: u.stats.impactMitigated ?? 0,
        counterWindowsOpened: u.stats.counterWindows ?? 0, counterAttempts: u.stats.counterAttempts ?? 0, staggerCounters: u.stats.staggerCounters ?? 0,
        staggerAssists: u.stats.staggerAssists ?? 0, evadeDecisions: u.stats.evadeDecisions ?? 0,
      } } : {}),
      ...(b.words?.[u.id] && { saidKo: b.words[u.id] }),
      ...(raidPart?.contributions[u.id] ? { contribution: Math.round(raidPart.contributions[u.id]!.score * 10) / 10 } : {}),
    };
  });
  const rw = myCharacterId ? b.result?.rewards[myCharacterId] : undefined;
  return {
    outcome: b.status,
    causes: b.result?.causes ?? [],
    ...(raidPart?.people && { headcount: { people: raidPart.people, full: BALANCE.capacity.raidMembers } }),
    units,
    ...(raidPart ? { lastAttack: raidPart.lastAttack ? { nameKo: raidPart.lastAttack.nameKo, kind: raidPart.lastAttack.kind, mine: raidPart.lastAttack.characterId === myCharacterId } : null } : {}),
    mine: rw ? {
      xp: rw.xp, col: rw.col, died: rw.died,
      items: Object.entries(rw.items).map(([id, q]) => ({ nameKo: getItem(id)?.nameKo ?? id, quantity: q })),
    } : null,
  };
}

/** Dev only: moves a running battle's clock forward. */
export async function devAdvanceBattle(db: Db, accountId: string, battleId: string, seconds: number) {
  const b = await readBattle(db, battleId);
  if (!b || b.status !== 'running') throw new GameError('battle_over');
  const rights = commandRights(b, accountId);
  if (!rights.ledParty && !rights.raidLeader) throw new GameError('not_leader');
  await db.update(battles).set({ startedAt: new Date(b.startedAt.getTime() - seconds * 1000) }).where(eq(battles.id, b.id));
}

export type { CombatEvent };

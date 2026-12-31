import { settleWorkshop } from './workshop.ts';
import { recordCol } from './ledger.ts';
import { handsOf } from '@aincrad/game-engine';
import { activeSkill, canUseChild, LIFE, type LifeId } from '@aincrad/game-data';
import { randomInt } from 'node:crypto';
import { and, asc, eq, inArray, lte, or, sql } from 'drizzle-orm';
import { BALANCE, FIELD_BEASTS, TRAINING_LOCATION_ID, getHuntingArea, getItem, getMonster, getNpc, getSkill, weaponSkillFor, type HuntingAreaDef } from '@aincrad/game-data';
import {
  addAttackStats, boutsToGround, characterFeatures, enterTown, getTown, leaveTown, setOut, setOutFor, townKnown, turnTo, maxHpFor, mended, mergePartyPsycheReport, mergePsycheReport, npcAlly, npcShare, playerAlly, huntInTurns, goesFurther, riskWith, simulateTraining, unlockedSwordSkills, validatePolicy, type HuntAlly,
  type CampReport, type HuntParty, type HuntSkill, type HuntState,
  huntRules, repairLine, moveConditions, fieldSuggestion, CAMP_FOOD, mergeCampReport, bountyOn, groundMood, groundNow, groundWith, worldStepAt, worldStepStart,
  addWays, learningBy, townFragment,
} from '@aincrad/game-engine';
import { ATTRIBUTE_KEYS, CHAIN_BASIC, CHAIN_WAIT, speciesTables, type HuntingPolicy, type StartActivityRequest, type WeaponType } from '@aincrad/shared';
import { timelineOf } from './timeline.ts';
import type { Db, Tx } from '../db/client.ts';
import { readActivity, writeHunt, type ActivityRow } from '../db/kept.ts';
import { activities, characterEvents, characterQuests, characterSkills, characters, type ActivityState, gardenPlots } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { eachInTurn, inTurns, Turnstile } from '../turns.ts';
import { campReportView, createPendingChoices, findLivingCharacter, lockLivingCharacter, type CharacterRow } from './characters.ts';
import { killCharacter } from './death.ts';
import { addEvent, retellEvent } from './events.ts';
import { consumeStack, grantItem, inventoryOf, itemName, repairAll, settleWeapons, spareWeapons, weaponOf } from './inventory.ts';
import { addObservations, learnBossTraces, type KnownFact, fieldKnowledge, requireFloor } from './knowledge.ts';
import { runningBattleOf } from './party.ts';
import { calledHome, departureOf } from './raidRoster.ts';
import { floorCleared } from './quests.ts';
import { beforeRock, followHunt, quarryIn, sparedIn, storiesOf, strikeRock } from './questLog.ts';
import { chestsAhead, takeChests } from './chests.ts';
import { noteSights, sightsAhead } from './sights.ts';
import { errandsOf, followErrands, hearErrands } from './errands.ts';
import { estimateAreaRisk, needsWord } from './hunting.ts';
import { addDeeds, takeSteps, troubledGrounds, worldIn } from './world.ts';
import { closeAbsence, noteAbsence } from './absence.ts';
import { beastHere, inItsShade, noteMeetings, readBeyond } from './beasts.ts';
import { barredNow } from './barred.ts';
import { worksNow } from './standing.ts';
import { matesOf, partyWord, recallTo, sharedFacts, whereabouts } from './towns.ts';

const BOUT_MS = BALANCE.activity.boutSeconds * 1000;
/** Hunting runs at an idle-game tempo; training keeps the 60 s bout. */
export const HUNT_BOUT_MS = BALANCE.hunting.boutSeconds * 1000;
const boutMsFor = (type: string) => (type === 'hunting' ? HUNT_BOUT_MS : BOUT_MS);

export interface SettleResult {
  bouts: number;
  levelsGained: number[];
  stopped?: string;
  /** Nothing was done: there is more due than may be worked out without waiting in line for it. */
  long?: true;
}

const NONE: SettleResult = { bouts: 0, levelsGained: [] };

/**
 * Advances a character's activity from its checkpoint to `now` inside the caller's transaction.
 * The caller must hold the character row lock, which serializes concurrent settlements;
 * checkpoint and rewards are written in the same transaction, so a pass can never be applied twice.
 */
export async function settleLocked(tx: Tx, ch: CharacterRow, now: Date, watching = true, atOnce = true): Promise<SettleResult> {
  if (ch.status !== 'alive') return NONE;
  const act = await readActivity(tx, ch.id);
  if (!act) return NONE;
  if (act.type === 'training' && act.params.work) return settleWorkshop(tx, ch, act, now);
  if (act.type === 'training' && act.params.strike) return settleRock(tx, ch, act, now);
  const elapsed = now.getTime() - act.checkpointAt.getTime();
  const bouts = Math.min(Math.floor(elapsed / boutMsFor(act.type)), BALANCE.activity.maxBoutsPerPass);
  if (bouts <= 0) return NONE;
  if (act.type !== 'hunting') return settleTraining(tx, ch, act, bouts, now);
  if (!atOnce && bouts > BALANCE.activity.longPassBouts) return { ...NONE, long: true };
  // The world takes its steps at hours of its own (A55): what is hunted before one and after it is worked out apart.
  const done: SettleResult = { bouts: 0, levelsGained: [] }, told: Told = {};
  for (let who = ch, hunt = act; ;) {
    const r = await settleHunting(tx, who, hunt, Math.min(bouts - done.bouts, boutsBeforeStep(hunt.checkpointAt)), watching, now, told);
    done.bouts += r.bouts;
    done.levelsGained.push(...r.levelsGained);
    if (r.stopped || !r.bouts || done.bouts >= bouts) return { ...done, ...(r.stopped && { stopped: r.stopped }) };
    [who] = (await tx.select().from(characters).where(eq(characters.id, ch.id))) as [CharacterRow];
    hunt = (await readActivity(tx, ch.id))!;
  }
}
/** The bouts that begin before the world takes its next step. */
const boutsBeforeStep = (from: Date) => Math.max(1, Math.ceil((worldStepStart(worldStepAt(from.getTime()) + 1) - from.getTime()) / HUNT_BOUT_MS));

/** Blows at a rock (A69): counted one by one, so that it comes to the same however often it is looked at. */
async function settleRock(tx: Tx, ch: CharacterRow, act: ActivityRow, now: Date): Promise<SettleResult> {
  const strike = act.params.strike!, due = Math.floor((now.getTime() - act.checkpointAt.getTime()) / strike.everyMs);
  if (due < 1) return NONE;
  const { struck, over } = await strikeRock(tx, ch, strike, due, act.checkpointAt), owner = eq(activities.characterId, ch.id);
  // it is a town's own ground: whoever stands there is well again
  await tx.update(characters).set({ hp: ch.maxHp }).where(eq(characters.id, ch.id));
  if (over) await tx.delete(activities).where(owner);
  else await tx.update(activities).set({ checkpointAt: new Date(act.checkpointAt.getTime() + struck * strike.everyMs), totals: { ...act.totals, bouts: act.totals.bouts + struck } }).where(owner);
  return { bouts: struck, levelsGained: [], ...(over && { stopped: 'completed' }) };
}

async function settleTraining(tx: Tx, ch: CharacterRow, act: ActivityRow, bouts: number, now: Date): Promise<SettleResult> {
  const skillId = act.params.skillId ?? '';
  const [skill] = await tx.select().from(characterSkills)
    .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skillId))).limit(1);
  if (!skill || !activeSkill(skill)) {
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'skill_unavailable' }, now);
    return { ...NONE, stopped: 'skill_unavailable' };
  }

  const r = simulateTraining(
    {
      level: ch.level, xp: ch.xp, attributes: ch.attributes, familiarity: ch.familiarity, learning: learningBy(ch.ways),
      opponentWeapon: act.params.opponentWeapon,
      swordSkillId: act.params.swordSkillId,
      skill: { id: skill.skillId, proficiency: skill.proficiency, recent: skill.recentUse },
    },
    bouts, act.rngState,
  );
  const settledTo = new Date(act.checkpointAt.getTime() + bouts * BOUT_MS);
  const maxHp = maxHpFor(r.level, r.attributes);

  // Safe zone: HP is restored to full.
  await tx.update(characters).set({ level: r.level, xp: r.xp, maxHp, hp: maxHp, attributes: r.attributes, familiarity: r.familiarity, version: ch.version + 1 })
    .where(eq(characters.id, ch.id));
  await tx.update(characterSkills).set({ proficiency: r.proficiency, recentUse: r.recent })
    .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skill.skillId)));
  await tx.update(activities).set({
    checkpointAt: settledTo,
    rngState: r.rngState,
    totals: {
      xp: act.totals.xp + r.xpGained,
      proficiency: act.totals.proficiency + r.proficiencyGained,
      bouts: act.totals.bouts + bouts,
    },
  }).where(eq(activities.characterId, ch.id));

  await createPendingChoices(tx, ch, r.levelsGained, settledTo);
  await addEvent(tx, ch.id, 'activity_settled', {
    activity: act.type, bouts, xp: r.xpGained, proficiency: Math.round(r.proficiencyGained * 10) / 10, skillId: skill.skillId,
    swordSkillId: act.params.swordSkillId,
  }, settledTo);
  for (const lv of r.levelsGained) await addEvent(tx, ch.id, 'level_up', { level: lv }, settledTo);
  for (const u of r.unlocks) await addEvent(tx, ch.id, 'sword_skill_unlocked', { ...u }, settledTo);
  return { bouts, levelsGained: r.levelsGained };
}

/** What a hunt in this area can make use of: its map, who lives there, and the towns of the floor. */
const factsFor = (area: HuntingAreaDef, quarry: readonly string[] = []) =>
  [`map:${area.id}:`, `sight:${area.id}:`, `town:f${area.floor}-`, ...[...area.spawns.map((sp) => sp.monsterId), ...quarry].map((id) => `monster:${id}:`)];

/** Builds the engine's hunting state from persisted rows. */
export async function loadHuntState(
  tx: Tx | Db, ch: CharacterRow, act: ActivityRow | null, withKnowledge = true,
  /** what the character's stories have it go after there, and leave alone */ { quarry = [], spare = [] }: { quarry?: string[]; spare?: string[] } = {}, chests: HuntState['chests'] = undefined,
): Promise<{ weaponId: string | null; state: HuntState; skillRows: Map<string, HuntSkill> } | null> {
  const [inv, skills] = await Promise.all([
    inventoryOf(tx, ch.id),
    tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id)),
  ]);
  const weaponRow = inv.find((i) => i.equippedSlot === 'weapon');
  const weapon = weaponRow && weaponOf(weaponRow);
  // Its last weapon may have broken on this very hunt (A58): it is on its way home with bare hands.
  if (!weapon && act?.type !== 'hunting') return null;
  const armorRow = inv.find((i) => i.equippedSlot === 'armor');
  const slotted = (id: string): HuntSkill | null => {
    const s = skills.find((x) => x.skillId === id && activeSkill(x));
    return s ? { id: s.skillId, proficiency: s.proficiency, recent: s.recentUse } : null;
  };
  const martialArts = slotted('martialArts');
  const st: ActivityState = act?.state ?? {};
  // Only what this account knows about the area it is hunting in reaches the simulation.
  const areaId = act?.params.areaId;
  const area = areaId ? getHuntingArea(areaId) : undefined;
  const known = area && withKnowledge ? await fieldKnowledge(tx, ch.accountId, factsFor(area, quarry)) : new Map();
  const state: HuntState = {
    features: characterFeatures(ch.rngSeed,ch.familiarity.featureHistory),
    formation: st.formation,
    knowledgeCounts: Object.fromEntries([...known].map(([id, k]) => [id, k.observations])),
    knowledge: Object.fromEntries([...known].map(([id, k]) => [id, k.confidence])),
    ...(area && await floorCleared(tx, area.floor) ? { xpMult: BALANCE.frontier.clearedFloorXpMult } : {}),
    level: ch.level, xp: ch.xp, hp: ch.hp, maxHp: ch.maxHp, attributes: ch.attributes,
    familiarity: ch.familiarity,
    ...(ch.ways.length && { ways: ch.ways.map((w) => w.id), learning: learningBy(ch.ways) }),
    ...(weaponRow && weapon ? { weapon, weaponDurability: weaponRow.durability, carried: { id: weaponRow.id, itemId: weaponRow.itemId } }
      : { bare: true, weapon: { type: 'oneHandedSword' as const, ...handsOf(martialArts?.proficiency) } }),
    spares: spareWeapons(inv, ch.level, slotted),
    armorDef: armorRow ? getItem(armorRow.itemId)?.armor?.def ?? 0 : 0,
    life: Object.fromEntries(LIFE.flatMap(s => {
      const row = slotted(s.id);
      return row ? [[s.id, row.proficiency]] : [];
    })),
    weaponSkill: weapon ? slotted(weaponSkillFor(weapon.type)) : null, searching: slotted('searching'), hiding: slotted('hiding'),
    ...(martialArts && { martialArts }),
    potions: inv.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0,
    crystals: inv.find((i) => i.itemId === 'teleportCrystal')?.quantity ?? 0,
    ...(st.combatRules ? { combatRules: st.combatRules } : {}),
    allyRecovery: st.allyRecovery, phase: st.phase ?? 'hunting', returnLeft: st.returnLeft ?? 0, hotMs: st.hotMs ?? 0, hotRate: st.hotRate ?? 0,
    ...(st.walk && { walk: st.walk }),
    ...(quarry.length > 0 && { quarry }),
    ...(spare.length > 0 && { spare }),
    ...(chests?.length && { chests }),
    // What a camp break can cook and eat (A48): the inventory is the hunt's larder, so what is sold is gone from it.
    pantry: Object.fromEntries(inv.filter((i) => CAMP_FOOD.has(i.itemId)).map((i) => [i.itemId, i.quantity])),
    ...(st.camp && { camp: st.camp }),
  };
  const skillRows = new Map<string, HuntSkill>();
  for (const s of [state.weaponSkill, state.searching, state.hiding, state.martialArts]) if (s) skillRows.set(s.id, s);
  return { weaponId: weaponRow?.id ?? null, state, skillRows };
}

const addCounts = (a: Record<string, number> = {}, b: Record<string, number>) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return out;
};

/**
 * Who hunts alongside (A30): hired NPCs in the character's party, and party members whose characters are alive and
 * hunting the same area. Another player's character joins as a stand-in built from its own stats and doctrine; its
 * real HP and fate are settled only in that player's own simulation. On the road everyone walks their own way: other
 * players are at one's side only while both are on the ground (A44).
 */
async function huntPartyFor(
  tx: Tx, ch: CharacterRow, mates: Awaited<ReturnType<typeof matesOf>>, areaId: string, onGround: boolean, carried: Record<string, number> = {},
  carry: { stress?: Record<string, number>; resting?: readonly string[]; tooStressed?: string[]; /** they hunt for a share of the Col (A84) */ shares?: boolean } = {},
): Promise<HuntParty | undefined> {
  if (!mates) return undefined;
  const { rows, careers, ...m } = mates;
  const allies: HuntAlly[] = [];
  const captain = getNpc(rows.find(r => r.fieldDuty === 'captain')?.npcId ?? '');
  for (const row of rows) {
    if (row.characterId === ch.id) continue;
    if (row.npcId) {
      const npc = getNpc(row.npcId);
      const career=careers.get(row.npcId);
      if (!npc || career?.activity==='dead' || carry.resting?.includes(`npc:${npc.id}`)) continue;
      const ally = { ...npcAlly(npc, row.npcPlan, career), ...(carry.shares && { share: npcShare(npc) }) };
      // Stress built up on this expedition carries over. Out there the hunt itself decides who can go on (`partWays`); an NPC
      // already past its limit when the party sets out asks to rest instead.
      if (ally.mind && carry.stress?.[ally.key] !== undefined) ally.mind = { ...ally.mind, stress: carry.stress[ally.key]! };
      if (carry.tooStressed && (ally.mind?.stress ?? 0) > BALANCE.psyche.npcRestAbove) { carry.tooStressed.push(ally.key); continue; }
      allies.push(ally);
      continue;
    }
    if (!onGround) continue;
    const [other] = await tx.select().from(characters).where(eq(characters.id, row.characterId!));
    const act = await readActivity(tx, row.characterId!);
    if (!other || other.status !== 'alive' || act?.type !== 'hunting' || act.params.areaId !== areaId || !act.params.policy) continue;
    if ((act.state.phase ?? 'hunting') !== 'hunting') continue;
    const loaded = await loadHuntState(tx, other, act, false);
    const order = captain && row.fieldDuty === 'accepted' && fieldSuggestion(captain, row.role, careers.get(captain.id));
    if (loaded) allies.push(playerAlly(`pc:${other.id}`, other.name, row.role, loaded.state,
      order ? { ...act.params.policy, position: order.position, switch: 'mutual' } : act.params.policy));
  }
  for (const a of allies) if (carried[a.key] !== undefined) a.hp = carried[a.key];
  const field = allies.slice(0, BALANCE.capacity.legacyPartyMembers - 1);
  const command = captain && m.member.fieldDuty === 'accepted' && field.some(a => a.key === 'npc:' + captain.id)
    ? fieldSuggestion(captain, m.member.role, careers.get(captain.id)) : undefined;
  return field.length ? { ...(command && { command }), leader: m.party.leaderCharacterId === ch.id, role: m.member.role, allies: field } : undefined;
}

/** What the feed says of a hunt settled in one go: one line, however many steps of the world it went through. */
interface Told { id?: number; sum?: { areaId: string; bouts: number; kills: number; chiefs?: number; xp: number; col: number; drops: Record<string, number>; potionsUsed: number; newFragments: number; upgradedFragments: number; minHp: number; predictedEvades: number }; camp?: CampReport }
async function tellHunt(tx: Tx, characterId: string, told: Told, now: NonNullable<Told['sum']>, camp: CampReport, at: Date) {
  const was = told.sum;
  told.camp = mergeCampReport(told.camp, camp);
  told.sum = !was ? now : {
    ...now, bouts: was.bouts + now.bouts, kills: was.kills + now.kills, chiefs: (was.chiefs ?? 0) + (now.chiefs ?? 0), xp: was.xp + now.xp, col: was.col + now.col, drops: addCounts(was.drops, now.drops),
    potionsUsed: was.potionsUsed + now.potionsUsed, newFragments: was.newFragments + now.newFragments, upgradedFragments: was.upgradedFragments + now.upgradedFragments,
    minHp: Math.min(was.minHp, now.minHp), predictedEvades: was.predictedEvades + now.predictedEvades,
  };
  // Live progress is shown by the battle playback; the feed only summarizes catch-up after time away.
  if (told.sum.bouts < BALANCE.hunting.feedSummaryBouts) return;
  const payload = { ...told.sum, ...(told.camp.rests + told.camp.breaks + told.camp.rested > 0 && { camp: campReportView(told.camp) }) };
  if (told.id === undefined) told.id = await addEvent(tx, characterId, 'hunt_settled', payload, at);
  else await retellEvent(tx, told.id, payload, at);
}

/** On the ground itself nobody finds the road past a great beast that bars it, however well it is mapped; who knew it keeps it (A76). */
async function withoutBarredRoads(tx: Tx, ch: CharacterRow, area: HuntingAreaDef): Promise<HuntingAreaDef> {
  if (!area.roads.some((r) => FIELD_BEASTS.some((b) => b.bars?.towns.includes(r.town)))) return area;
  const barred = await barredNow(tx), own = barred.size ? await fieldKnowledge(tx, ch.accountId, [`town:f${area.floor}-`]) : new Map<string, unknown>();
  return { ...area, roads: area.roads.filter((r) => !barred.has(r.town) || own.has(townFragment(r.town))) };
}

/** `bouts` all begin within one step of the world. */
async function settleHunting(tx: Tx, ch: CharacterRow, act: ActivityRow, bouts: number, watching: boolean, now: Date, told: Told): Promise<SettleResult> {
  const ground = getHuntingArea(act.params.areaId ?? '');
  const policy = act.params.policy;
  // a great beast that is on this ground in this step, if the character goes after it (A76)
  const beast = ground ? await beastHere(tx, ch, ground.id, act.checkpointAt) : null, meets = beast?.meets ? [beast.meets.monsterId] : [];
  const step = worldStepAt(act.checkpointAt.getTime()), world = ground ? await worldIn(tx, ground.floor, step) : null, works = world?.works ?? [];
  const area = ground && await withoutBarredRoads(tx, ch, groundWith(inItsShade(ground, beast), works));
  const stories = await storiesOf(tx, ch.id), errands = await errandsOf(tx, ch.id), quarry = [...quarryIn(stories, act.params.areaId ?? ''), ...meets];
  const loaded = await loadHuntState(tx, ch, act, true, { quarry, spare: [...sparedIn(stories, act.params.areaId ?? '').keys()] }, await chestsAhead(tx, ch.id, act.params.areaId ?? ''));
  if (!area || !policy || !loaded) {
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'activity_unavailable' }, act.checkpointAt);
    return { ...NONE, stopped: 'activity_unavailable' };
  }
  const mates = await matesOf(tx, ch.id);
  const party = await huntPartyFor(tx, ch, mates, area.id, loaded.state.phase === 'hunting', act.state.allyHp, { stress: act.state.allyStress, resting: act.state.restingAllies, shares: act.state.shares !== undefined });
  if (party) loaded.state.party = party;
  loaded.state.sights = sightsAhead(area.id, loaded.state.knowledge ?? {});
  if (mates) loaded.state.told = Object.fromEntries([...await partyWord(tx, ch.id, mates.rows, mates.careers, factsFor(area, quarry))].map(([id, t]) => [id, t.confidence]));
  const mood = world ? groundMood(world, area.id) : 'calm';
  const r = await inTurns(huntInTurns(loaded.state, groundNow(area, mood), policy, bouts, act.rngState,
    { traceBouts: watching ? BALANCE.hunting.traceBouts : 0, tailOnly: true, deeds: stories.length + errands.length > 0, closest: true }));
  // A field bout is atomic in world time. Record lethal contact within it, capped at
  // the checkpoint for long chains whose local combat clock exceeds the field interval.
  const endMs = r.deathMs === undefined ? HUNT_BOUT_MS : Math.min(HUNT_BOUT_MS, r.deathMs);
  const settledTo = new Date(act.checkpointAt.getTime() + (r.boutsUsed - 1) * HUNT_BOUT_MS + endMs);
  const base = act.checkpointAt.getTime();
  await readBeyond(tx, ch, beast, ground!, settledTo);
  const wounds = await noteMeetings(tx, ch, beast, r.met, area.id, (bout) => new Date(base + bout * HUNT_BOUT_MS));
  const chests = await takeChests(tx, ch, r.chests ?? [], loaded.state.bare ? ch.startingWeapon as WeaponType : loaded.state.weapon.type, settledTo);
  const bounty = bountyOn(r.col, mood, act.state.bountyRest);
  // the hired companions keep their share of every kill (A84): whole Col, and what is left over waits for the next pass
  const owed = (act.state.sharesRest ?? 0) + (r.shares ?? 0), shares = Math.floor(owed / 100);
  const col = r.col + bounty.col + chests.col - shares;
  const trace = !watching ? undefined : [...(act.state.trace ?? []), ...r.trace.map((b) => ({ ...b, at: base + b.i * HUNT_BOUT_MS }))]
    .slice(-BALANCE.hunting.traceBouts);

  // The inventory row is authoritative across sessions, including unwatched settlements.
  const inHand = r.state.carried && { id: r.state.carried.id, durability: r.state.weaponDurability! };
  if (r.broken.length || (inHand && inHand.durability !== loaded.state.weaponDurability)) {
    await settleWeapons(tx, ch.id, r.broken.map((b) => b.weapon.id), inHand ?? null);
  }
  for (const b of r.broken) await addEvent(tx, ch.id, 'weapon_broke', { name: itemName(b.weapon.itemId), next: b.next && itemName(b.next.itemId), areaId: area.id }, settledTo);
  const { [r.state.weaponSkill?.id ?? '']: _, ...laidAside } = r.state.laidAside ?? {};
  for (const sk of [r.state.weaponSkill, ...Object.values(laidAside), r.state.searching, r.state.hiding, r.state.martialArts]) {
    if (!sk) continue;
    await tx.update(characterSkills).set({ proficiency: sk.proficiency, recentUse: sk.recent })
      .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, sk.id)));
  }
  // Inventory: consumed supplies, drops
  await consumeStack(tx, ch.id, 'healingPotion', r.potionsUsed);
  await consumeStack(tx, ch.id, 'teleportCrystal', r.crystalsUsed);
  for (const [itemId, n] of Object.entries(r.drops)) await grantItem(tx, ch.id, itemId, n);
  // Food used at camp may have come in with this very pass, so it is taken out after the drops (A48).
  for (const [itemId, n] of Object.entries(r.camp.used)) await consumeStack(tx, ch.id, itemId, n);
  for (const [skillId, proficiency] of Object.entries(r.state.life ?? {})) {
    if (proficiency === loaded.state.life?.[skillId as LifeId]) continue;
    await tx.update(characterSkills).set({ proficiency }).where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, skillId)));
  }
  // Knowledge is account-level: recorded even if this pass ends in death.
  const prev = act.state;
  const research = prev.research ?? {
    area: { observations: 0, added: 0, upgraded: 0 }, monster: { observations: 0, added: 0, upgraded: 0 },
  };
  let newFragments = 0, upgraded = 0;
  for (const category of ['area', 'monster'] as const) {
    const facts = Object.entries(r.observations).filter(([id]) => id.startsWith('monster:') === (category === 'monster'));
    const result = await addObservations(tx, ch.accountId, Object.fromEntries(facts), 'hunting', settledTo);
    newFragments += result.added;
    upgraded += result.upgraded;
    const bucket = research[category];
    bucket.observations += facts.reduce((sum, [, count]) => sum + count, 0);
    bucket.added += result.added;
    bucket.upgraded += result.upgraded;
  }
  // Surveying the approach to the boss room tells something about the boss itself (A37).
  const traces = await learnBossTraces(tx, ch.accountId, area, settledTo);
  newFragments += traces.added;
  upgraded += traces.upgraded;
  research.monster.added += traces.added;
  research.monster.upgraded += traces.upgraded;
  const heard = (f: string) => r.state.knowledge?.[f] ?? r.state.told?.[f];
  const practice = { ...prev.practice };
  for (const k of ATTRIBUTE_KEYS) {
    const gain = (r.state.familiarity.practice?.[k] ?? 0) - (ch.familiarity.practice?.[k] ?? 0);
    if (gain > 0) practice[k] = (practice[k] ?? 0) + gain;
  }
  const report: ActivityState = {
    practice, research,
    psyche: mergePsycheReport(prev.psyche, r.psyche),
    partyPsyche: mergePartyPsycheReport(prev.partyPsyche, r.partyPsyche),
    campReport: mergeCampReport(prev.campReport, r.camp),
    allyStress: { ...prev.allyStress, ...r.allyStress },
    restingAllies: r.left.length ? [...prev.restingAllies ?? [], ...r.left] : prev.restingAllies,
    kills: addCounts(prev.kills, r.kills),
    ...((prev.chiefs || r.chiefs) && { chiefs: addCounts(prev.chiefs, r.chiefs ?? {}) }),
    ...((prev.chests || chests.opened.length > 0) && { chests: [...prev.chests ?? [], ...chests.opened] }),
    ...((prev.sights || r.sights) && { sights: [...prev.sights ?? [], ...r.sights ?? []] }),
    ...((prev.ways || r.ways) && { ways: addWays(prev.ways, r.ways) }),
    drops: addCounts(prev.drops, r.drops),
    potionsUsed: (prev.potionsUsed ?? 0) + r.potionsUsed,
    damageTaken: (prev.damageTaken ?? 0) + r.damageTaken,
    bounty: (prev.bounty ?? 0) + bounty.col,
    bountyRest: bounty.rest,
    ...(prev.shares !== undefined && { shares: prev.shares + shares, sharesRest: owed % 100 }),
    allyRecovery: r.state.allyRecovery,
    allyDamageTaken: (prev.allyDamageTaken ?? 0) + r.allyDamageTaken,
    regeneration: (prev.regeneration ?? 0) + r.regeneration,
    allyRegeneration: (prev.allyRegeneration ?? 0) + r.allyRegeneration,
    predictedEvades: (prev.predictedEvades ?? 0) + r.predictedEvades,
    newFragments: (prev.newFragments ?? 0) + newFragments,
    upgradedFragments: (prev.upgradedFragments ?? 0) + upgraded,
    attackStats: addAttackStats(prev.attackStats, r.attackStats),
    breaks: (prev.breaks ?? 0) + r.breaks,
    readMisses: (prev.readMisses ?? 0) + r.readMisses,
    switches: (prev.switches ?? 0) + r.switches,
    linkedHits: (prev.linkedHits ?? 0) + r.linkedHits,
    windowHits: (prev.windowHits ?? 0) + r.windowHits,
    timetableAttempts: (prev.timetableAttempts ?? 0) + (r.timetableAttempts ?? 0),
    tableUses: addCounts(prev.tableUses, r.tableUses ?? {}),
    tableReads: addCounts(prev.tableReads, r.tableReads ?? {}),
    timetableLate: (prev.timetableLate ?? 0) + (r.timetableLate ?? 0),
    packs: (prev.packs ?? 0) + r.packs,
    largestPack: Math.max(prev.largestPack ?? 0, r.largestPack),
    aids: (prev.aids ?? 0) + r.aids,
    allyDmg: (prev.allyDmg ?? 0) + r.allyDmg,
    aimed: [(prev.aimed?.[0] ?? 0) + r.aimed[0], (prev.aimed?.[1] ?? 0) + r.aimed[1]],
    allyHp: r.allyHp,
    companions: (party?.allies ?? []).filter((a) => !r.left.includes(a.key)).map((a) => ({
      key: a.key, name: a.nameKo, role: a.role, kind: a.kind, hp: r.allyHp[a.key] ?? a.maxHp, maxHp: a.maxHp, timeline: timelineOf(a),
    })),
    minHpFraction: Math.min(prev.minHpFraction ?? 1, r.minHpFraction),
    stopReason: r.stopReason ?? prev.stopReason ?? null,
    towns: area.roads.map((road) => road.town).filter((id) => townKnown(id, heard)),
    risk: act.params.travelTo ? prev.risk : riskWith(estimateAreaRisk(area, { has: (f) => heard(f) !== undefined }, r.state.level), policy, 1 + (party?.allies.length ?? 0)),
  };
  await noteSights(tx, ch, r.sights ?? [], { has: (f) => heard(f) !== undefined }, settledTo);
  for (const town of r.townsFound) await addEvent(tx, ch.id, 'town_found', { town: town.id, by: town.by, areaId: area.id, ...(town.turned && { turned: true }) }, settledTo);
  // A hired NPC worn out on a hunt without camp breaks has gone home; it is not taken out again on this expedition.
  for (const a of party?.allies.filter((ally) => r.left.includes(ally.key)) ?? []) {
    await addEvent(tx, ch.id, 'npc_rest_requested', { name: a.nameKo, stress: Math.round(r.allyStress[a.key]!) }, settledTo);
  }
  const killsN = Object.values(r.kills).reduce((s, v) => s + v, 0), chiefs = Object.values(r.chiefs ?? {}).reduce((s, v) => s + v, 0);
  await addDeeds(tx, ch.id, area.id, killsN, step, worldStepAt(now.getTime()));
  await tellHunt(tx, ch.id, told, {
    areaId: area.id, bouts: r.boutsUsed, kills: killsN, chiefs, xp: r.xpGained, col, drops: r.drops,
    potionsUsed: r.potionsUsed, newFragments, upgradedFragments: upgraded, minHp: Math.round(r.minHpFraction * 100), predictedEvades: r.predictedEvades,
  }, r.camp, settledTo);
  for (const lv of r.levelsGained) await addEvent(tx, ch.id, 'level_up', { level: lv }, settledTo);
  for (const u of r.unlocks) await addEvent(tx, ch.id, 'sword_skill_unlocked', { ...u }, settledTo);
  await createPendingChoices(tx, ch, r.levelsGained, settledTo);

  const backInTown = r.outcome === 'withdrawn' || r.outcome === 'escaped';
  const reached = backInTown ? getTown(r.arrivedAt!)! : null;
  // Home for a repair only (A58): the weapon is seen to, and the hunt goes on where it was.
  const goesOn = r.outcome === 'withdrawn' && report.stopReason === 'worn' && !act.params.travelTo && inHand ? inHand : null;
  await noteAbsence(tx, ch, now, {
    sums: { bouts: r.boutsUsed, kills: killsN, chiefs, chests: chests.opened.length, sights: r.sights?.length ?? 0, wounds, xp: r.xpGained, col, shares, levels: r.levelsGained.length, learned: newFragments, potions: r.potionsUsed },
    areaId: area.id, from: base, boutMs: HUNT_BOUT_MS, closest: r.closest, dead: r.outcome === 'dead',
    end: reached && !goesOn ? { at: settledTo.getTime(), how: backInTown && r.outcome === 'escaped' ? 'escaped' : 'withdrawn', town: reached.id, reason: act.params.travelTo ? 'trip' : report.stopReason ?? null } : null,
  });

  if (r.outcome === 'dead') {
    const final = { hp: 0, xp: r.state.xp, col: ch.col + col, maxHp: r.state.maxHp, attributes: r.state.attributes, familiarity: r.state.familiarity };
    await tx.update(characters).set(final)
      .where(eq(characters.id, ch.id));
    await recordCol(tx, ch.id, 'hunt', r.col, settledTo, area.floor);
    await recordCol(tx, ch.id, 'bounty', bounty.col, settledTo, area.floor);
    await recordCol(tx, ch.id, 'chest', chests.col, settledTo, area.floor);
    await recordCol(tx, ch.id, 'share', -shares, settledTo, area.floor);
    await killCharacter(tx, { ...ch, ...final }, r.state.level, r.deathCause!, area.id, r.log, settledTo);
    return { bouts: r.boutsUsed, levelsGained: r.levelsGained, stopped: 'death' };
  }

  // A night at the inn restores HP in any town. Stress only eases with time spent where the crime-prevention code holds.
  // (never above the maximum: what was stored may come from a time when the same level had more HP)
  const hp = backInTown ? r.state.maxHp : Math.min(r.state.hp, r.state.maxHp);
  const familiarity = reached?.safeZone && !goesOn && r.state.familiarity.psyche
    ? { ...r.state.familiarity, psyche: enterTown(r.state.familiarity.psyche, settledTo.getTime()) }
    : r.state.familiarity;
  const [after] = await tx.update(characters).set({
    level: r.state.level, xp: r.state.xp, hp, maxHp: r.state.maxHp, col: ch.col + col,
    version: ch.version + 1,
    attributes: r.state.attributes, familiarity, ...(reached && { town: reached.id }),
  }).where(eq(characters.id, ch.id)).returning();
  await recordCol(tx, ch.id, 'hunt', r.col, settledTo, area.floor);
  await recordCol(tx, ch.id, 'bounty', bounty.col, settledTo, area.floor);
  await recordCol(tx, ch.id, 'chest', chests.col, settledTo, area.floor);
  await recordCol(tx, ch.id, 'share', -shares, settledTo, area.floor);

  const totals = {
    xp: act.totals.xp + r.xpGained,
    proficiency: act.totals.proficiency,
    bouts: act.totals.bouts + r.boutsUsed,
    col: (act.totals.col ?? 0) + col,
  };
  if (goesOn) await repairAll(tx, ch.id);
  if (goesOn) await addEvent(tx, ch.id, 'weapon_repaired', { name: itemName(r.state.carried!.itemId), town: reached!.id, areaId: area.id, from: goesOn.durability }, settledTo);
  if (reached && !goesOn) {
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, r.outcome === 'escaped' ? 'hunt_escaped' : 'hunt_withdrawn', {
      areaId: area.id, town: reached.id, ...(act.params.travelTo && { travelTo: act.params.travelTo }),
      startedAt: act.startedAt.getTime(), reason: report.stopReason, totals, report, finalLog: r.log.slice(-12),
    }, settledTo);
  }
  const hunt = { areaId: area.id, deeds: r.deeds ?? [], from: base, boutMs: HUNT_BOUT_MS, until: settledTo.getTime(), scouting: policy.engage === 'scout' };
  await followHunt(tx, after!, stories, hunt, reached?.id ?? null);
  await followErrands(tx, after!, errands, hunt);
  if (reached) await hearErrands(tx, after!, reached.id, settledTo);
  if (goesOn) {
    const at = await whereabouts(tx, after!, works), far = boutsToGround(area, at.here, at.routes);
    const { allyHp: _hp, allyRecovery: _supplies, ...told } = report;
    await writeHunt(tx, ch.id, {
      checkpointAt: settledTo, rngState: r.rngState, totals,
      state: {
        ...told, stopReason: null, ...huntRules(), formation: r.state.formation, trace,
        companions: report.companions?.map((c) => ({ ...c, hp: c.maxHp })),
        ...(far > 0 ? { phase: 'approach' as const, walk: setOut(at.here, far) } : { phase: 'hunting' as const }),
      },
    });
    return { bouts: r.boutsUsed, levelsGained: r.levelsGained };
  }
  if (reached) return { bouts: r.boutsUsed, levelsGained: r.levelsGained, stopped: r.outcome };
  await writeHunt(tx, ch.id, {
    checkpointAt: settledTo, rngState: r.rngState, totals,
    state: { ...report, ...(act.state.combatRules ? { combatRules: act.state.combatRules } : {}), formation: r.state.formation, phase: r.state.phase, returnLeft: r.state.returnLeft,
      ...(r.state.walk && { walk: r.state.walk }), ...(r.state.camp && { camp: r.state.camp }), hotMs: r.state.hotMs, hotRate: r.state.hotRate, trace },
  });
  return { bouts: r.boutsUsed, levelsGained: r.levelsGained };
}

/** Settles the account's living character up to `now` and returns the bouts it took. */
export async function settleAccount(db: Db, accountId: string, now: Date, watching = false): Promise<number> {
  await keepWorld(db, now);
  return settleUpTo(db, accountId, now, watching);
}

async function settleUpTo(db: Db, accountId: string, now: Date, watching = false): Promise<number> {
  // A raid calls its hunters home at its own hour (A41), whoever asks first and however long the server slept.
  const [call] = await calledHome(db, now, accountId);
  if (!call) return catchUp(db, accountId, now, watching);
  const before = await catchUp(db, accountId, call.at, watching);
  await stopActivity(db, accountId, call.at, 'raid');
  return before + await catchUp(db, accountId, now, watching);
}

/** Long absences being worked out by this process, by account, and the line for them. */
const underWay = new Map<string, Promise<unknown>>();
const line = new Turnstile(BALANCE.activity.longPassesAtOnce);

/**
 * Loops while more than one pass is due. A night's hunting takes seconds, on a small server half a minute, and holds a
 * connection to the database for as long. Were a dozen players to come back at once, nobody else would get one, not even
 * the host's health check: so the long ones wait in line, and so does whoever asks for the same account again.
 */
async function catchUp(db: Db, accountId: string, now: Date, watching: boolean): Promise<number> {
  let bouts = 0;
  const pass = async (atOnce: boolean) => {
    const r = await db.transaction(async (tx) => {
      const [ch] = await tx.select().from(characters)
        .where(and(eq(characters.accountId, accountId), eq(characters.status, 'alive'))).limit(1).for('no key update');
      return ch ? settleLocked(tx, ch, now, watching, atOnce) : NONE;
    });
    bouts += r.bouts;
    return r;
  };
  const more = (r: SettleResult) => r.bouts >= BALANCE.activity.maxBoutsPerPass && !r.stopped;
  for (;;) {
    await underWay.get(accountId);
    const r = await pass(false);
    if (r.long && !underWay.has(accountId)) {
      const work = line.run(async () => { while (more(await pass(true))); });
      underWay.set(accountId, work.catch(() => undefined));
      try {
        await work;
      } finally {
        underWay.delete(accountId);
      }
      return bouts;
    }
    if (!r.long && !more(r)) return bouts;
  }
}

const turning = new WeakMap<Db, { step: number; done: Promise<number> }>();
/**
 * Lets the world take the steps that are due (A55), one after the other, and returns how many. Who is out where there is
 * trouble is settled up to the end of a step before it is closed: what they did counts, whether or not anybody was looking and
 * however long the server slept. Everyone who settles anything waits here, so that no hunt goes through a step unwritten.
 */
export function keepWorld(db: Db, now: Date, look = false): Promise<number> {
  const step = worldStepAt(now.getTime()), on = turning.get(db);
  if (on && on.step >= step && !look) return on.done;
  const done = (on?.done ?? Promise.resolve(0)).catch(() => 0).then(() => takeSteps(db, now, async (areas, end) => {
    const out = await db.select({ accountId: characters.accountId }).from(activities).innerJoin(characters, eq(characters.id, activities.characterId))
      .where(and(huntingOn(areas), eq(characters.status, 'alive')));
    // one hunt that cannot be worked out must not hold up the world for everybody
    await eachInTurn(out, ({ accountId }) => settleUpTo(db, accountId, end).catch((err) => console.error('a hunt could not be settled for the world', err)));
  }));
  const mine = { step, done };
  turning.set(db, mine);
  done.catch(() => { if (turning.get(db) === mine) turning.delete(db); });
  return done;
}
/** For the worker: also finds a floor that was opened since the last step. */
export const turnWorld = (db: Db, now: Date) => keepWorld(db, now, true);

const huntingOn = (areas: readonly string[]) => and(eq(activities.type, 'hunting'), inArray(sql`${activities.params} ->> 'areaId'`, [...areas]));

/** Background worker pass: settles activities whose checkpoint is old enough. Restart-safe (state lives in DB). */
export async function settleOverdue(db: Db, now: Date, limit = 200): Promise<number> {
  const threshold = new Date(now.getTime() - BALANCE.activity.workerMinSeconds * 1000);
  // Evict abandoned replay tails without simulating a disconnected private hunter.
  await db.transaction((tx) => tx.execute(sql`update activities set state = state - 'trace'
    where character_id in (select character_id from activities
      where checkpoint_at <= ${threshold} and state ? 'trace' limit ${limit})
      and checkpoint_at <= ${threshold} and state ? 'trace'`));
  const troubled = await troubledGrounds(db, now);
  const due = await db.select({ accountId: characters.accountId }).from(activities).innerJoin(characters, eq(characters.id, activities.characterId))
    .where(and(lte(activities.checkpointAt, threshold), or(
      // Private work has no external effect until its owner returns. Keeping long jobs
      // out of this queue prevents an unfinished batch starving due combat settlements.
      and(eq(activities.type, 'training'), sql`not (${activities.params} ?| array['work', 'strike'])`),
      // Everybody watches how a trouble goes (A55).
      ...(troubled.length ? [huntingOn(troubled)] : []),
      // Defer private expeditions. Party and open auction state is externally visible.
      sql`exists (select 1 from party_members pm where pm.character_id = ${activities.characterId})`,
      sql`exists (select 1 from auctions a where (a.seller_character_id = ${activities.characterId} or a.bidder_character_id = ${activities.characterId}) and a.status = 'open')`,
    ))).orderBy(asc(activities.checkpointAt)).limit(limit);
  let settled = 0;
  const until = performance.now() + BALANCE.activity.workerStretchSeconds * 1000;
  await eachInTurn(due, async ({ accountId }) => {
    if (performance.now() < until && await settleAccount(db, accountId, now) > 0) settled++;
  });
  return settled;
}

async function replaceActivity(tx: Tx, ch: CharacterRow, now: Date) {
  const [existing] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
  // A hunting character is in the field: they must walk back (recall) before doing anything else.
  if (existing?.type === 'hunting') throw new GameError('activity_busy');
  if (existing) {
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'replaced', totals: existing.totals }, now);
  }
}

/**
 * Orders about a species need somebody who has met it: the character, or anyone in its party. Orders already kept stay
 * good when that companion leaves; they were checked when they were given, and do nothing until the species is known again.
 */
function checkHuntChoices(policy: HuntingPolicy, skill: HuntSkill | null, known: Map<string, KnownFact>, kept: HuntingPolicy | null) {
  const unlocked = new Set(skill ? unlockedSwordSkills(skill.id, skill.proficiency).map((s) => s.id) : []);
  if (policy.fruitResponse && policy.fruitResponse !== 'normal' && policy.fruitResponse !== kept?.fruitResponse && !known.has('monster:littleNepenthes:ability:fruit')) {
    throw new GameError('invalid_policy');
  }
  const cues = (rule: Parameters<typeof speciesTables>[0]) => Object.values(speciesTables(rule)).map(p => p?.when).filter(k => k?.startsWith('cue:'));
  for (const rule of policy.monsterRules ?? []) {
    const before = kept?.monsterRules?.find((r) => r.monsterId === rule.monsterId);
    // Unknown and invented IDs get the same response. Rules persist between hunting areas.
    if (!before && !known.has(`monster:${rule.monsterId}:sighted`)) throw new GameError('monster_not_sighted');
    const checked = new Set(before && cues(before));
    const conditions = cues(rule).filter((k) => !checked.has(k));
    if (conditions.length) {
      const mon = getMonster(rule.monsterId);
      const allowed = mon && moveConditions(mon, key => known.get(key)?.confidence);
      if (!allowed || conditions.some(key => !allowed.some(c => c.key === key))) throw new GameError('condition_unavailable');
    }
    if (rule.swordSkillId && !unlocked.has(rule.swordSkillId)) throw new GameError('sword_skill_unavailable');
    if (Object.values(speciesTables(rule)).some(plan => plan?.chain.some(id => id !== CHAIN_BASIC && id !== CHAIN_WAIT && !unlocked.has(id)))) {
      throw new GameError('sword_skill_unavailable');
    }
  }
  if (policy.swordSkillId && !unlocked.has(policy.swordSkillId)) throw new GameError('sword_skill_unavailable');
}

export async function startActivity(db: Db, accountId: string, req: StartActivityRequest, now: Date) {
  return db.transaction(async (tx) => {
    let ch = await lockLivingCharacter(tx, accountId);
    if (await runningBattleOf(tx, ch.id)) throw new GameError('in_battle');
    const settled = await settleLocked(tx, ch, now);
    if (settled.stopped === 'death') return;
    [ch] = (await tx.select().from(characters).where(eq(characters.id, ch.id))) as [CharacterRow];

    if (req.type === 'training') {
      const def = getSkill(req.skillId);
      if (!def || def.kind !== 'weapon') throw new GameError('skill_not_slotted');
      const [skill] = await tx.select().from(characterSkills)
        .where(and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, req.skillId))).limit(1);
      if (!skill || !activeSkill(skill)) throw new GameError('skill_not_slotted');
      if (req.swordSkillId && !canUseChild(skill, req.swordSkillId)) {
        throw new GameError('sword_skill_unavailable');
      }
      // Mutually exclusive: starting replaces whatever was running (already settled above).
      await replaceActivity(tx, ch, now);
      await closeAbsence(tx, ch.id);
      await tx.insert(activities).values({
        characterId: ch.id, type: 'training',
        params: { skillId: req.skillId, swordSkillId: req.swordSkillId, opponentWeapon: req.opponentWeapon, locationId: TRAINING_LOCATION_ID },
        startedAt: now, checkpointAt: now, rngState: randomInt(0, 2 ** 31 - 1), totals: { xp: 0, proficiency: 0, bouts: 0 },
      });
      await addEvent(tx, ch.id, 'activity_started', { activity: 'training', skillId: req.skillId, swordSkillId: req.swordSkillId, locationId: TRAINING_LOCATION_ID }, now);
      return;
    }

    if (req.type === 'strike') {
      const [active] = await tx.select({ params: activities.params }).from(activities).where(eq(activities.characterId, ch.id));
      if (active?.params.strike?.quest === req.questId) throw new GameError('activity_busy');
      const strike = await beforeRock(tx, ch, req.questId);
      await replaceActivity(tx, ch, now);
      await closeAbsence(tx, ch.id);
      await tx.insert(activities).values({
        characterId: ch.id, type: 'training', params: { locationId: 'rock', strike }, startedAt: now, checkpointAt: now, rngState: 1, totals: { xp: 0, proficiency: 0, bouts: 0 },
      });
      await addEvent(tx, ch.id, 'activity_started', { activity: 'strike', questId: req.questId }, now);
      return;
    }

    // A hunt goes to a ground; a walk to another town crosses one. Either way one leaves town for the field.
    const at = await whereabouts(tx, ch);
    const route = req.type === 'travel' ? at.routes.get(req.town) : undefined;
    if (req.type === 'travel' && !route) throw new GameError('town_unknown');
    const plain = getHuntingArea(req.type === 'travel' ? route!.via : req.areaId), area = plain && mended(plain, at.works);
    if (!area) throw new GameError('area_unknown');
    if (req.type === 'hunting') {
      await requireFloor(tx, ch, area.floor, 'area_unknown');
      if (!at.open(area.id)) throw new GameError('area_unknown');
    }
    if (validatePolicy(req.policy)) throw new GameError('invalid_policy');
    // too late to go out: the raid would only call this hunt back (raid.ts keepAppointments)
    const raid = await departureOf(tx, ch.id);
    if (raid && raid.startsAt.getTime() - now.getTime() <= BALANCE.raid.booking.noticeMinutes * 60_000) throw new GameError('raid_departing');
    // Leaving town: the rest taken there is applied before the expedition starts.
    if (ch.familiarity.psyche?.safeSince !== undefined) {
      const familiarity = { ...ch.familiarity, psyche: leaveTown(ch.familiarity.psyche, now.getTime()) };
      await tx.update(characters).set({ familiarity }).where(eq(characters.id, ch.id));
      ch = { ...ch, familiarity };
    }
    const loaded = await loadHuntState(tx, ch, null);
    if (!loaded) throw new GameError('no_weapon');
    // It would turn round after the first fight, or lose the weapon in it (A58). Repairs are free in every town.
    if (loaded.state.weaponDurability! <= repairLine(req.policy)) throw new GameError('weapon_worn');
    checkHuntChoices(req.policy, loaded.state.weaponSkill, at.facts, ch.huntingPolicy);
    // a walk to another town is only a walk; whoever goes out to hunt may go out to look for trouble (A63)
    const known = estimateAreaRisk(area, at.facts, ch.level), mates = await matesOf(tx, ch.id);
    const risk = route ? known : riskWith(known, req.policy, mates?.rows.length ?? 1);
    if (needsWord(risk) && !req.acknowledgeRisk) throw new GameError('risk_not_acknowledged');
    await replaceActivity(tx, ch, now);
    // what became of the last hunt has had its time once the next one begins (A62)
    await closeAbsence(tx, ch.id);
    // Near grounds are reached at once; a far one is walked to, and the hunt begins there by itself (A44).
    const far = route ? 0 : boutsToGround(area, at.here, at.routes);
    const road: ActivityState = route ? { phase: 'returning', returnLeft: route.bouts, walk: setOutFor(area, at.here, route.town, route.bouts) }
      : far > 0 ? { phase: 'approach', walk: setOut(at.here, far) } : { phase: 'hunting' };
    const tooStressed: string[] = [];
    const departure = await huntPartyFor(tx, ch, mates, area.id, road.phase === 'hunting', {}, { tooStressed });
    for (const key of tooStressed) {
      await addEvent(tx, ch.id, 'npc_rest_requested', { name: getNpc(key.replace(/^npc:/, ''))?.nameKo ?? key, atDeparture: true }, now);
    }
    const companions = (departure?.allies ?? []).map((a) => ({
      key: a.key, name: a.nameKo, role: a.role, kind: a.kind, hp: a.hp ?? a.maxHp, maxHp: a.maxHp, timeline: timelineOf(a),
    }));
    // whoever goes out by itself has walked past the one at the gate, and whoever had parted there for now is out again (A61)
    await tx.update(characters).set({ huntingPolicy: req.policy, ...(ch.opening && ch.opening !== 'together' && { opening: null }) }).where(eq(characters.id, ch.id));
    await tx.insert(activities).values({
      characterId: ch.id, type: 'hunting', params: { areaId: area.id, locationId: area.id, policy: req.policy, ...(route && { travelTo: route.town }) },
      startedAt: now, checkpointAt: now, rngState: randomInt(0, 2 ** 31 - 1),
      totals: { xp: 0, proficiency: 0, bouts: 0, col: 0 }, state: { ...road, risk, towns: area.roads.map((r) => r.town).filter(at.knows), ...huntRules(), companions,
        // whoever stood at the gate with a new character came along for nothing (A61); everybody else keeps a share (A84)
        ...(ch.opening !== 'together' && { shares: 0 }), ...(tooStressed.length && { restingAllies: tooStressed }) },
    });
    await addEvent(tx, ch.id, 'activity_started', route ? { activity: 'travel', town: route.town, areaId: area.id, risk }
      : { activity: 'hunting', areaId: area.id, policy: req.policy, risk, ...(far > 0 && { walk: far }) }, now);
  });
}

/**
 * Stopping training ends immediately. Stopping a hunt does not teleport the character: it switches to the
 * "returning" phase and the walk back is still simulated (ambushes possible) until the character reaches town. It goes to
 * the nearest town that is known, or to the one the player names, which can be changed on the way (A44).
 */
export async function stopActivity(db: Db, accountId: string, now: Date, reason: 'player' | 'raid' = 'player', town?: string) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const settled = await settleLocked(tx, ch, now);
    if (settled.stopped === 'death') return;
    const [existing] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (!existing) return;
    if (existing.type === 'hunting') {
      const { state } = existing, plain = getHuntingArea(existing.params.areaId ?? ''), area = plain && mended(plain, await worksNow(tx, plain.floor));
      const trip = state.walk?.trip;
      // already on the way home: without another town named there is nothing to change
      if (!area) return;
      if (state.phase === 'returning' && !trip && !town) {
        // On its way to have the weapon repaired (A58): called back, it stays in town.
        if (state.stopReason === 'worn') await tx.update(activities).set({ state: { ...state, stopReason: reason } }).where(eq(activities.characterId, ch.id));
        return;
      }
      const goal = recallTo(area, state, ch.attributes, town);
      if (!goal) throw new GameError('town_unknown');
      const mark = { ...(town && { named: true as const }), ...(trip && { trip }) };
      const turned = state.walk?.to === goal ? { walk: { ...state.walk, ...mark } } : turnTo(area, goal, { walk: state.walk, attributes: ch.attributes }, mark);
      await tx.update(activities).set({ state: { ...state, ...turned, stopReason: state.stopReason === 'worn' ? reason : state.stopReason ?? reason } }).where(eq(activities.characterId, ch.id));
      if (state.walk?.to !== goal) await addEvent(tx, ch.id, 'hunt_recall', { areaId: area.id, reason, town: goal }, now);
      return;
    }
    await tx.delete(activities).where(eq(activities.characterId, ch.id));
    await addEvent(tx, ch.id, 'activity_stopped', { reason: 'player', totals: existing.totals }, now);
  });
}

/** A choice that leads back to a town turns the hunt that is under way (A61); whoever is in a town already has nothing to turn. */
export async function headHome(db: Db, accountId: string, town: string, now: Date) {
  const ch = await findLivingCharacter(db, accountId);
  const [act] = ch ? await db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, ch.id)) : [];
  if (act?.type === 'hunting') await stopActivity(db, accountId, now, 'player', town);
}

/**
 * Change the doctrine of the hunt in progress. Elapsed time is settled under the old policy first, so the change
 * only affects what happens from `now` on.
 */
export async function updateHuntPolicy(db: Db, accountId: string, policy: HuntingPolicy, now: Date, saveOnly = false, acknowledgeRisk = false) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const settled = await settleLocked(tx, ch, now);
    if (settled.stopped === 'death') return;
    const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (saveOnly && act?.type === 'hunting') throw new GameError('activity_busy');
    if (!saveOnly && act?.type !== 'hunting') throw new GameError('not_hunting');
    if (validatePolicy(policy)) throw new GameError('invalid_policy');
    if (policy.swordSkillId || policy.monsterRules?.length) {
      const loaded = await loadHuntState(tx, ch, saveOnly ? null : act!);
      checkHuntChoices(policy, loaded?.state.weaponSkill ?? null, (await sharedFacts(tx, ch, ['monster:'])).facts, ch.huntingPolicy);
    }
    if (saveOnly || !act) {
      await tx.update(characters).set({ huntingPolicy: policy }).where(eq(characters.id, ch.id));
      return;
    }
    // a walk to another town stays a walk; a hunt made more dangerous than it was is asked about like one that begins (A63)
    const area = act.params.travelTo ? undefined : getHuntingArea(act.params.areaId!), mates = await matesOf(tx, ch.id);
    const known = area && estimateAreaRisk(area, (await sharedFacts(tx, ch, ['monster:'])).facts, ch.level), hunters = mates?.rows.length ?? 1;
    if (known && !acknowledgeRisk && act.params.policy && goesFurther(known, act.params.policy, policy, hunters)) throw new GameError('risk_not_acknowledged');
    await tx.update(activities).set({
      params: { ...act.params, policy }, ...(known && act.state && { state: { ...act.state, risk: riskWith(known, policy, hunters) } }),
    }).where(eq(activities.characterId, ch.id));
    await tx.update(characters).set({ huntingPolicy: policy }).where(eq(characters.id, ch.id));
    await addEvent(tx, ch.id, 'hunt_policy_changed', { areaId: act.params.areaId }, now);
  });
}

/** Development only: pretend `minutes` have passed for the current activity. */
/**
 * QA only: shift the current activity into the past. `rngState` pins the activity's random state so a test fixture
 * replays exactly under the normal rules; it is refused once any bout has been settled (no mid-activity reseeding).
 */
export async function devAdvance(db: Db, accountId: string, minutes: number, rngState?: number, away = false) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [act] = await tx.select().from(activities).where(eq(activities.characterId, ch.id)).limit(1);
    if (!act) throw new GameError('not_found');
    if (rngState !== undefined && (act.totals?.bouts ?? 0) > 0) throw new GameError('invalid_request');
    const shift = minutes * 60_000;
    await tx.update(activities).set({
      startedAt: new Date(act.startedAt.getTime() - shift),
      checkpointAt: new Date(act.checkpointAt.getTime() - shift),
      ...(rngState !== undefined && { rngState }),
    }).where(eq(activities.characterId, ch.id));
    // nobody was looking for as long, where that is what is to be tried out (A62)
    if (away) await tx.update(characters).set({ lastSeenAt: new Date(ch.lastSeenAt.getTime() - shift) }).where(eq(characters.id, ch.id));
    // the clocks of its stories run with the hunt's, and the news so far is as much older
    const back = sql.raw(`interval '${shift} milliseconds'`);
    await tx.update(gardenPlots).set({ sownAt: sql`${gardenPlots.sownAt} - ${back}`, readyAt: sql`${gardenPlots.readyAt} - ${back}` }).where(eq(gardenPlots.characterId, ch.id));
    await tx.update(characterEvents).set({ createdAt: sql`${characterEvents.createdAt} - ${back}` }).where(eq(characterEvents.characterId, ch.id));
    await tx.update(characterQuests).set({ startedAt: sql`${characterQuests.startedAt} - ${back}`, stepAt: sql`${characterQuests.stepAt} - ${back}` })
      .where(and(eq(characterQuests.characterId, ch.id), eq(characterQuests.status, 'active')));
  });
}

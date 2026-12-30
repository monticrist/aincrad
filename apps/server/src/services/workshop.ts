import { randomInt } from 'node:crypto';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { activeSkill, canUseChild, affordable, BALANCE, CAKE_TOWN, enhanceable, enhanceGrowth, enhancePlan, enhanceResult, getItem, lifeGrowth, lifeSkill, luckHelps, MEALS, RECIPES, type Recipe } from '@aincrad/game-data';
import { currentStress, enterTown } from '@aincrad/game-engine';
import type { LifeAction } from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, characters, characterSkills, inventoryItems, partyMembers } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter, type CharacterRow } from './characters.ts';
import { harvest, sow } from './garden.ts';
import { recordCol } from './ledger.ts';
import { addEvent, audit } from './events.ts';
import { consumeStack, grantItem, inventoryOf, itemName } from './inventory.ts';
import { runningBattleOf } from './party.ts';
import { townOf } from './towns.ts';

async function capacity(tx: Tx, id: string, r: Recipe) {
  if (!Object.keys(r.inputs).length) return 24;
  const inv = await inventoryOf(tx, id);
  return affordable(r.inputs, key => inv.find(row => row.itemId === key)?.quantity ?? 0);
}

async function relieve(tx: Tx, ch: CharacterRow, at: Date, amount: number) {
  const before = currentStress(ch.familiarity.psyche, at.getTime());
  if (before <= 0) return 0;
  const stress = Math.max(0, before - amount);
  const psyche = townOf(ch).safeZone ? enterTown({ ...ch.familiarity.psyche, stress }, at.getTime()) : { stress };
  await tx.update(characters).set({ familiarity: { ...ch.familiarity, psyche } }).where(eq(characters.id, ch.id));
  return before - stress;
}

/**
 * One try at a better edge (A51). The order names how many tries had been spent when it was given: sent twice, or after
 * the weapon was worked on elsewhere, it does nothing. Weapon, Col, material and what the smith learns change together.
 */
async function enhance(tx: Tx, accountId: string, ch: CharacterRow, action: Extract<LifeAction, { kind: 'enhance' }>, now: Date) {
  const [row] = await tx.select().from(inventoryItems).where(and(eq(inventoryItems.id, action.id), eq(inventoryItems.characterId, ch.id)));
  if (!row) throw new GameError('not_found');
  const weapon = enhanceable(getItem(row.itemId), row.enhance, row.enhanceUsed);
  if (!weapon) throw new GameError('not_equippable');
  if (row.enhanceUsed !== action.used) throw new GameError('enhance_stale');
  const own = action.by === 'self';
  const smithing = and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, 'smithing'));
  const [skill] = own ? await tx.select().from(characterSkills).where(smithing) : [];
  if (own && (!skill || !activeSkill(skill))) throw new GameError('skill_not_slotted');
  const plain = enhancePlan(weapon, skill?.proficiency ?? null, action.extra), lucky = ch.luck > 0 && !!plain && luckHelps(plain);
  const plan = lucky ? enhancePlan(weapon, skill?.proficiency ?? null, action.extra, true) : plain;
  if (!plan) throw new GameError(own ? 'enhance_spent' : 'enhance_beyond_town');
  if (skill && skill.proficiency < plan.need) throw new GameError('smithing_low');
  const paid = await tx.update(characters).set({ col: sql`${characters.col} - ${plan.col}`, luck: lucky ? ch.luck - 1 : ch.luck, version: ch.version + 1 })
    .where(and(eq(characters.id, ch.id), sql`${characters.col} >= ${plan.col}`)).returning({ col: characters.col });
  if (!paid.length) throw new GameError('insufficient_col');
  await recordCol(tx, ch.id, 'enhance', -plan.col, now, weapon.floor);
  for (const [id, n] of Object.entries(plan.inputs)) await consumeStack(tx, ch.id, id, n);
  const { level, ok } = enhanceResult(row.enhance, plan, randomInt(1_000_000) / 1_000_000);
  await tx.update(inventoryItems).set({ enhance: level, enhanceUsed: row.enhanceUsed + 1 }).where(eq(inventoryItems.id, row.id));
  const proficiency = skill ? enhanceGrowth(skill.proficiency, plan) : 0;
  if (skill) await tx.update(characterSkills).set({ proficiency }).where(smithing);
  await addEvent(tx, ch.id, 'weapon_enhanced', { itemId: row.itemId, name: itemName(row.itemId), ok, from: row.enhance, level, cost: plan.col,
    gain: skill ? proficiency - skill.proficiency : 0 }, now);
  await audit(tx, accountId, 'life.enhance', { characterId: ch.id, itemId: row.itemId, by: action.by, extra: action.extra, ok, from: row.enhance, level, chance: plan.chance, cost: plan.col });
}

/**
 * A cake that brings luck (A70), in the one town that bakes it: for whoever orders it and for the players of its party who are in town
 * too. What luck one still has is not added to. Nobody waits for anybody: a mate somebody else is busy with gets no piece.
 */
async function cake(tx: Tx, ch: CharacterRow, now: Date) {
  const { col, tries } = BALANCE.enhance.cake;
  if (townOf(ch).id !== CAKE_TOWN || ch.luck > 0) throw new GameError('invalid_request');
  const paid = await tx.update(characters).set({ col: sql`${characters.col} - ${col}`, luck: tries, version: ch.version + 1 })
    .where(and(eq(characters.id, ch.id), sql`${characters.col} >= ${col}`)).returning({ id: characters.id });
  if (!paid.length) throw new GameError('insufficient_col');
  await recordCol(tx, ch.id, 'cake', -col, now, 2);
  const own = tx.select({ id: partyMembers.partyId }).from(partyMembers).where(eq(partyMembers.characterId, ch.id));
  const mates = await tx.select().from(characters).where(and(ne(characters.id, ch.id), eq(characters.status, 'alive'), eq(characters.luck, 0),
    inArray(characters.id, tx.select({ id: sql<string>`${partyMembers.characterId}` }).from(partyMembers).where(inArray(partyMembers.partyId, own))),
    sql`not exists (select 1 from ${activities} where ${activities.characterId} = ${characters.id} and ${activities.type} = 'hunting')`,
  )).for('update', { skipLocked: true });
  const there = mates.filter((m) => townOf(m).id === CAKE_TOWN);
  for (const m of there) {
    await tx.update(characters).set({ luck: tries }).where(eq(characters.id, m.id));
    await addEvent(tx, m.id, 'cake_shared', { by: ch.name, tries }, now);
  }
  await addEvent(tx, ch.id, 'cake_eaten', { cost: col, tries, shared: there.map((m) => m.name) }, now);
}

/** Caller first settles elapsed work. Learn without auto-equipping or evicting an existing skill. */
export async function workshop(db: Db, accountId: string, action: LifeAction, now: Date) {
  return db.transaction(async tx => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (await runningBattleOf(tx, ch.id)) throw new GameError('in_battle');
    const [active] = await tx.select().from(activities).where(eq(activities.characterId, ch.id));
    if (active?.type === 'hunting') throw new GameError('not_in_town');
    if (action.kind === 'eat') {
      const meal = MEALS.find(m => m.id === action.id);
      if (!meal) throw new GameError('invalid_request');
      const relief = await relieve(tx, ch, now, meal.relief);
      if (!relief) throw new GameError('invalid_request');
      await consumeStack(tx, ch.id, meal.id, 1);
      await addEvent(tx, ch.id, 'life_meal', { name: meal.name, relief }, now);
      return;
    }
    if (action.kind === 'cake') return cake(tx, ch, now);
    // a blow at the anvil takes no hours: it can be had between whatever else is done in town
    if (action.kind === 'enhance') return enhance(tx, accountId, ch, action, now);
    // nor does the garden: it grows by itself, and is seen to in passing
    if (action.kind === 'sow') return sow(tx, ch, action, now);
    if (action.kind === 'harvest') return harvest(tx, ch, now);
    if (active) throw new GameError('activity_busy');
    const skills = await tx.select().from(characterSkills).where(eq(characterSkills.characterId, ch.id));
    if (action.kind === 'learn') {
      const def = lifeSkill(action.id);
      if (!def || skills.some(s => s.skillId === def.id)) throw new GameError('invalid_request');
      if (ch.col < def.cost) throw new GameError('insufficient_col');
      if (def.proof) await consumeStack(tx, ch.id, def.proof, def.count);
      await tx.update(characters).set({ col: ch.col - def.cost }).where(eq(characters.id, ch.id));
      await recordCol(tx, ch.id, 'learn', -def.cost, now);
      await tx.insert(characterSkills).values({ characterId: ch.id, skillId: def.id, slot: null });
      await addEvent(tx, ch.id, 'life_learned', { skillId: def.id, cost: def.cost }, now);
      return;
    }
    const r = RECIPES.find(row => row.id === action.id);
    if (!r || r.grow) throw new GameError('invalid_request');
    const skill = skills.find(s => s.skillId === r.skill);
    if (!skill || !activeSkill(skill)) throw new GameError('skill_not_slotted');
    if (!canUseChild(skill, r.id)) throw new GameError('invalid_request');
    if (await capacity(tx, ch.id, r) < action.count) throw new GameError('insufficient_items');
    await tx.insert(activities).values({
      characterId: ch.id, type: 'training', startedAt: now, checkpointAt: now, rngState: 1,
      params: { locationId: 'workshop', skillId: r.skill, work: { recipe: r.id, count: action.count } },
      totals: { xp: 0, proficiency: 0, bouts: 0 },
    });
    await addEvent(tx, ch.id, 'life_started', { name: r.name, count: action.count }, now);
  });
}

/** Called under the same character lock as hunting. Only full units cost materials. */
export async function settleWorkshop(tx: Tx, ch: CharacterRow, a: typeof activities.$inferSelect, now: Date) {
  const job = a.params.work!;
  const r = RECIPES.find(row => row.id === job.recipe && row.skill === a.params.skillId);
  const owner = eq(activities.characterId, ch.id);
  const stop = async (reason: string) => {
    await tx.delete(activities).where(owner);
    await addEvent(tx, ch.id, 'life_stopped', { reason }, now);
    return { bouts: 0, levelsGained: [], stopped: reason };
  };
  if (!r) return stop('skill_unavailable');
  const unitMs = r.minutes * 60_000;
  const due = Math.floor((now.getTime() - a.checkpointAt.getTime()) / unitMs);
  if (due < 1) return { bouts: 0, levelsGained: [] };
  const match = and(eq(characterSkills.characterId, ch.id), eq(characterSkills.skillId, r.skill));
  const [skill] = await tx.select().from(characterSkills).where(match);
  if (!skill || !canUseChild(skill, r.id)) return stop('skill_unavailable');
  const available = await capacity(tx, ch.id, r);
  const n = Math.min(due, job.count - a.totals.bouts, available);
  if (n <= 0) return stop('insufficient_items');
  const at = new Date(a.checkpointAt.getTime() + n * unitMs);
  for (const [key, cost] of Object.entries(r.inputs)) await consumeStack(tx, ch.id, key, cost * n);
  await grantItem(tx, ch.id, r.output, n * r.quantity);
  if (r.relief) await relieve(tx, ch, at, n * r.relief);
  const proficiency = lifeGrowth(skill.proficiency, r, n);
  await tx.update(characterSkills).set({ proficiency }).where(match);
  const totals = { ...a.totals, bouts: a.totals.bouts + n, proficiency: a.totals.proficiency + proficiency - skill.proficiency };
  const finished = totals.bouts >= job.count;
  const short = !finished && available === n;
  if (finished || short) await tx.delete(activities).where(owner);
  else await tx.update(activities).set({ totals, checkpointAt: at }).where(owner);
  await addEvent(tx, ch.id, 'life_output', { name: itemName(r.output), quantity: n * r.quantity,
    gain: proficiency - skill.proficiency, finished, short }, at);
  return { bouts: n, levelsGained: [], stopped: finished ? 'completed' : short ? 'insufficient_items' : undefined };
}

import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  BALANCE, DEFAULT_DIRECTIVES, HUNTING_AREAS, DIRECTIVE_CATEGORIES, DIRECTIVES, ENCOUNTERS, getDirective, getEncounter, getHuntingArea,
  getMonster, getNpc, stylesFor, type DirectiveCategory, type DirectiveDef, type EncounterDef,
} from '@aincrad/game-data';
import { STARTING_POLICY, adventurer, atLeast, followsLeader, npcAlly, playerAlly, townKnown, type Confidence, type Tactics } from '@aincrad/game-engine';
import { CHAIN_BASIC, CHAIN_WAIT, type MemberTimelineView, type NpcPlan } from '@aincrad/shared';
import { loadHuntState, settleLocked } from './activity.ts';
import { DIRECT_ORDER_MIN, NPC_COMMAND_MIN, type FieldCommandRequest } from '@aincrad/shared';
import { fieldSuggestion, npcLeadership, npcShare, raidFee } from '@aincrad/game-engine';
import { timelineOf } from './timeline.ts';
import { hiredNpcIds, lockNpcCareer, readNpcCareer, readNpcCareers } from './npcCareer.ts';
import {
  ko, type DirectiveCategoryView, type EncounterView, type PartyEntry, type PartyMemberView, type PartyPurpose, type PartyResponse, type PartyView, type RoleId,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { activities, battleParticipants, battles, characters, inventoryItems, parties, partyLetters, partyMembers } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { heardFrom } from './evening.ts';
import { addEvent, audit } from './events.ts';
import { findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { knowledgeMap, openFieldFloor, type Facts } from './knowledge.ts';
import { agreedFee, askingFee, companionViews, getToKnow } from './companions.ts';
import { worksNow } from './standing.ts';
import { groundName, leaderAway, leadsRaid, myLetters, openParties, partyLettersOf, seekers } from './partyPeople.ts';
import { takeOut } from './partyRoster.ts';
import { sharedFacts, whereabouts } from './towns.ts';
import type { Barred } from './barred.ts';

const HUNTING_GROUNDS = Object.values(HUNTING_AREAS);
type PartyRow = typeof parties.$inferSelect;
const isRaidCategory = (c: string) => (BALANCE.raid.raidCategories as readonly string[]).includes(c);
type MemberRow = typeof partyMembers.$inferSelect;
const P = ko.party;

export async function membershipOf(db: Db | Tx, characterId: string): Promise<{ party: PartyRow; member: MemberRow } | null> {
  const rows = await db.select({ party: parties, member: partyMembers }).from(partyMembers)
    .innerJoin(parties, eq(parties.id, partyMembers.partyId))
    .where(and(eq(partyMembers.characterId, characterId), ne(parties.status, 'disbanded')));
  return rows[0] ?? null;
}

/** A character taking part in a running battle cannot start other activities. */
export async function runningBattleOf(db: Db | Tx, characterId: string): Promise<string | null> {
  const rows = await db.select({ id: battles.id }).from(battleParticipants)
    .innerJoin(battles, eq(battles.id, battleParticipants.battleId))
    .where(and(eq(battleParticipants.characterId, characterId), eq(battles.status, 'running'))).limit(1);
  return rows[0]?.id ?? null;
}

async function lockParty(tx: Tx, partyId: string) {
  const [p] = await tx.select().from(parties).where(eq(parties.id, partyId)).for('no key update');
  if (!p || p.status === 'disbanded') throw new GameError('not_found');
  return p;
}

async function members(db: Db | Tx, partyId: string) {
  return db.select().from(partyMembers).where(eq(partyMembers.partyId, partyId)).orderBy(partyMembers.joinedAt);
}

export async function createParty(db: Db, accountId: string, name: string, role: RoleId, notice: { purpose?: PartyPurpose; entry?: PartyEntry } = {}) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    if (await membershipOf(tx, ch.id)) throw new GameError('already_in_party');
    const [p] = await tx.insert(parties).values({ leaderCharacterId: ch.id, name, tactics: { ...DEFAULT_DIRECTIVES }, ...notice }).returning();
    await tx.insert(partyMembers).values({ partyId: p!.id, characterId: ch.id, role });
    await tx.update(characters).set({ seeking: null }).where(eq(characters.id, ch.id));
    await tx.delete(partyLetters).where(eq(partyLetters.characterId, ch.id));
    await audit(tx, accountId, 'party.create', { partyId: p!.id });
  });
}

async function leaderParty(tx: Tx, accountId: string) {
  const ch = await lockLivingCharacter(tx, accountId);
  const m = await membershipOf(tx, ch.id);
  if (!m) throw new GameError('not_in_party');
  const p = await lockParty(tx, m.party.id);
  if (p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
  return { ch, p };
}

export async function hireNpc(db: Db, accountId: string, npcId: string, now: Date) {
  return db.transaction(async (tx) => {
    const { p, ch } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    const npc = getNpc(npcId);
    if (!npc || npc.floor > ch.floor) throw new GameError('not_found');
    // nobody hires who they have not met: one meets a companion in the town it lives in
    const { facts } = await sharedFacts(tx, ch, ['town:']);
    if (!townKnown(npc.home, (f) => facts.has(f))) throw new GameError('not_found');
    const career=(await lockNpcCareer(tx,npc,now)).career;
    if(career.activity==='dead')throw new GameError('not_found');
    const build = adventurer(npc, career);
    if (!followsLeader(build.level, ch.level)) throw new GameError('companion_unwilling');
    const ms = await members(tx, p.id);
    if (ms.some((m) => m.npcId === npcId)) throw new GameError('invalid_request');
    if (ms.length >= BALANCE.capacity.partyMembers) throw new GameError('party_full');
    await tx.insert(partyMembers).values({ partyId: p.id, npcId, role: build.role, fee: askingFee(npcId, career) });
    await getToKnow(tx, p.id, now);
  });
}

export async function setNpcPlan(db: Db, accountId: string, npcId: string, plan: NpcPlan) {
  return db.transaction(async (tx) => {
    const { p, ch } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    const npc = getNpc(npcId);
    const member = (await members(tx, p.id)).find((m) => m.npcId === npcId);
    if (!npc || !member) throw new GameError('not_found');
    const career=await readNpcCareer(tx,npcId);
    const allowed = new Set([CHAIN_BASIC, CHAIN_WAIT, ...adventurer(npc,career).skills.map((s) => s.id)]);
    if (!plan.steps.every((id) => allowed.has(id))) throw new GameError('sword_skill_unavailable');
    if (plan.style && !stylesFor(npc.weapon).some((s) => s.id === plan.style)) throw new GameError('invalid_request');
    const own = adventurer(npc, career).plan;
    if (plan.steps.every(id => id === CHAIN_WAIT)) throw new GameError('invalid_request');
    if ((ch.familiarity.abilityPractice?.leadership?.value ?? 0) < DIRECT_ORDER_MIN &&
      own.steps.some(id => id !== CHAIN_BASIC) && !own.steps.some(id => id !== CHAIN_BASIC && plan.steps.includes(id))) {
      throw new GameError('leadership_required');
    }
    await tx.update(partyMembers).set({ npcPlan: plan }).where(eq(partyMembers.id, member.id));
  });
}

/** Field command never transfers ownership, raid authority or another player's consent. */
export async function changeFieldCommand(db: Db, accountId: string, req: FieldCommandRequest, now: Date) {
  await db.transaction(async tx => {
    const ch = await lockLivingCharacter(tx, accountId);
    if ((await settleLocked(tx, ch, now)).stopped === 'death') return;
    const membership = await membershipOf(tx, ch.id);
    if (!membership) throw new GameError('not_in_party');
    const p = await lockParty(tx, membership.party.id);
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (req.action !== 'reply' && p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
    const rows = await members(tx, p.id);
    const target = rows.find(r => r.npcId && r.npcId === req.npcId);
    if (req.npcId && !target) throw new GameError('not_found');
    if (req.action === 'reset') {
      await tx.update(partyMembers).set({ npcPlan: null }).where(eq(partyMembers.id, target!.id));
      return;
    }
    if (req.npcId) {
      const npc = getNpc(req.npcId);
      const career = await readNpcCareer(tx, req.npcId);
      if (!npc || career?.activity === 'dead') throw new GameError('not_found');
      if (npcLeadership(npc, career) < NPC_COMMAND_MIN) throw new GameError('leadership_required');
    }
    if (req.action === 'reply') {
      if (target?.fieldDuty !== 'captain') throw new GameError('invalid_request');
      await tx.update(partyMembers).set({ fieldDuty: req.accept ? 'accepted' : 'declined' })
        .where(eq(partyMembers.id, membership.member.id));
      return;
    }
    if (target?.fieldDuty === 'captain') return;
    await tx.update(partyMembers).set({ fieldDuty: null }).where(eq(partyMembers.partyId, p.id));
    if (target) await tx.update(partyMembers).set({ fieldDuty: 'captain' }).where(eq(partyMembers.id, target.id));
  });
}

export async function dismissMember(db: Db, accountId: string, memberId: string, now: Date) {
  return db.transaction(async (tx) => {
    const { ch, p } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    const [m] = await tx.select().from(partyMembers).where(and(eq(partyMembers.id, memberId), eq(partyMembers.partyId, p.id)));
    if (!m || m.characterId === ch.id) throw new GameError('not_found');
    if (m.fieldDuty === 'captain') await tx.update(partyMembers).set({fieldDuty: null}).where(eq(partyMembers.partyId, p.id));
    if (m.characterId) {
      const [who] = await tx.select({ id: characters.id, name: characters.name }).from(characters).where(eq(characters.id, m.characterId));
      await takeOut(tx, p, [who!], 'dismissed', now);
      await addEvent(tx, who!.id, 'party_dismissed', { party: p.name }, now);
    } else await tx.delete(partyMembers).where(eq(partyMembers.id, m.id));
  });
}

export async function setRole(db: Db, accountId: string, role: RoleId) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m) throw new GameError('not_in_party');
    if (m.party.status !== 'forming') throw new GameError('battle_running');
    await tx.update(partyMembers).set({ role, fieldDuty: role === m.member.role ? m.member.fieldDuty : null }).where(eq(partyMembers.id, m.member.id));
  });
}

/* ------------------------------------------------------------ directives and knowledge */

export async function commanderKnowledge(db: Db | Tx, accountId: string, enc: EncounterDef): Promise<Record<string, Confidence>> {
  const k = await knowledgeMap(db, accountId, enc.enemies.map((e) => `monster:${e.monsterId}:`));
  return Object.fromEntries([...k].map(([id, f]) => [id, f.confidence]));
}

/** Requirement lines never reveal undiscovered content: unknown monsters and abilities stay generic. */
function requirementsFor(def: DirectiveDef, enc: EncounterDef | undefined, known: Record<string, Confidence>) {
  if (!def.requires || !enc) return def.requires ? [{ labelKo: P.requires, met: false }] : [];
  const req = def.requires;
  const types = [...new Set(enc.enemies.map((e) => e.monsterId))];
  const name = (id: string) => (known[`monster:${id}:sighted`] ? getMonster(id)!.nameKo : P.unknownMonster);
  if (req.fact === 'interval') {
    return types.map((id) => ({ labelKo: P.reqInterval(name(id)), met: atLeast(known[`monster:${id}:interval`], req.min) }));
  }
  const met = types.some((id) => getMonster(id)!.abilities.some((ab) => ab.telegraphed && atLeast(known[`monster:${id}:ability:${ab.id}`], req.min)));
  return [{ labelKo: P.reqAbility(enc.nameKo), met }];
}

export function directiveUnlocked(def: DirectiveDef, enc: EncounterDef | undefined, known: Record<string, Confidence>) {
  return requirementsFor(def, enc, known).every((r) => r.met);
}

export function directiveViews(
  tactics: Tactics, enc: EncounterDef | undefined, known: Record<string, Confidence>,
  pending: { category: DirectiveCategory; directive: string; applyAt: number }[] = [],
): DirectiveCategoryView[] {
  return DIRECTIVE_CATEGORIES.map((category) => {
    const p = pending.find((x) => x.category === category);
    return {
      category, labelKo: P.category[category], active: tactics[category] ?? DEFAULT_DIRECTIVES[category],
      pending: p ? { directiveId: p.directive, applyAt: p.applyAt } : null,
      options: DIRECTIVES.filter((d) => d.category === category).map((d) => {
        const requirements = requirementsFor(d, enc, known);
        return { id: d.id, nameKo: d.nameKo, effectKo: d.effectKo, locked: !requirements.every((r) => r.met), requirements };
      }),
    };
  });
}

export async function setPartyDirective(db: Db, accountId: string, category: DirectiveCategory, directiveId: string, encounterId: string | undefined) {
  return db.transaction(async (tx) => {
    const { p } = await leaderParty(tx, accountId);
    if (p.status !== 'forming') throw new GameError('battle_running');
    if (p.raidId && isRaidCategory(category)) throw new GameError('not_raid_leader');
    const def = getDirective(category, directiveId);
    if (!def) throw new GameError('invalid_request');
    const enc = encounterId ? getEncounter(encounterId) : undefined;
    // Without a chosen target, knowledge-gated directives stay locked (they depend on the enemy).
    if (def.requires && (!enc || !directiveUnlocked(def, enc, await commanderKnowledge(tx, accountId, enc)))) throw new GameError('directive_locked');
    await tx.update(parties).set({ tactics: { ...p.tactics, [category]: directiveId } }).where(eq(parties.id, p.id));
  });
}

/* ------------------------------------------------------------ views */

export function encounterView(enc: EncounterDef, known: Record<string, Confidence>): EncounterView {
  const named = enc.enemies.filter((e) => known[`monster:${e.monsterId}:sighted`]);
  return {
    id: enc.id, nameKo: enc.nameKo, areaNameKo: getHuntingArea(enc.areaId)?.nameKo ?? '', level: enc.level,
    enemies: named.map((e) => ({ nameKo: getMonster(e.monsterId)!.nameKo, count: e.count })),
    unknownEnemies: enc.enemies.filter((e) => !known[`monster:${e.monsterId}:sighted`]).reduce((n, e) => n + e.count, 0),
    bonusCol: enc.bonusCol,
    boss: Boolean(enc.boss),
  };
}

/** `floor`: where to look for a party and for people; absent: the character's own, 0: every open floor. */
export async function partyResponse(db: Db, accountId: string, now: Date, ask: { encounter?: string; floor?: number } = {}): Promise<PartyResponse> {
  const ch = await findLivingCharacter(db, accountId);
  const all = await knowledgeMap(db, accountId, ['monster:']);
  const known = Object.fromEntries([...all].map(([id, f]) => [id, f.confidence]));
  const floor = ch?.floor ?? 1;
  const encounters = ENCOUNTERS.filter((e) => e.floor <= floor).map((e) => encounterView(e, known));
  const enc = getEncounter(ask.encounter ?? '') ?? ENCOUNTERS.find((e) => e.floor <= floor);
  // of the whole account: whoever died in one can still read afterwards how it went on
  const recent = ch
    ? await db.select({ id: battles.id, encounterId: battles.encounterId, status: battles.status, startedAt: battles.startedAt }).from(battleParticipants)
      .innerJoin(battles, eq(battles.id, battleParticipants.battleId)).where(eq(battleParticipants.accountId, accountId))
      .orderBy(desc(battles.startedAt)).limit(5)
    : [];
  const recentBattles = recent.map((r) => ({ id: r.id, encounterNameKo: getEncounter(r.encounterId)?.nameKo ?? '', status: r.status, startedAt: r.startedAt.toISOString() }));
  const top = await openFieldFloor(db);
  const floors = Array.from({ length: top }, (_, i) => top - i);
  const none = { party: null, openParties: [], floors, floor, letters: [], seeking: null, seekers: [], grounds: [], npcs: [], encounters, recentBattles, inTown: true };
  if (!ch) return none;
  const looked = ask.floor === 0 ? floors : [ask.floor && ask.floor <= top ? ask.floor : floor];
  const m = await membershipOf(db, ch.id);
  const [{ facts, barred }, careers, occupied, acts, heard] = await Promise.all([
    sharedFacts(db, ch, ['map:', 'town:', 'npc:']), readNpcCareers(db), hiredNpcIds(db),
    db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, ch.id)),
    heardFrom(db, accountId),
  ]);
  const party = m ? await partyView(db, m.party, ch.id, accountId, enc, facts, barred, now) : null;
  const hired = new Map(party?.members.flatMap((x) => (x.npcId ? [[x.npcId, { plan: x.npcPlan, fee: x.fee ?? 0 }] as const] : [])));
  const [open, letters, people, at] = await Promise.all([
    openParties(db, ch, party?.id ?? null, looked, facts, barred, now),
    party ? [] : myLetters(db, ch.id, now),
    party?.isLeader ? seekers(db, party.id, looked, now) : [],
    party?.isLeader ? whereabouts(db, ch) : null,
  ]);
  return {
    ...none, party, openParties: open, floor: ask.floor ?? floor, letters, seeking: ch.seeking, seekers: people,
    grounds: at ? HUNTING_GROUNDS.filter((a) => a.floor === ch.floor && at.open(a.id)).map((a) => ({ id: a.id, nameKo: a.nameKo })) : [],
    npcs: companionViews(ch, facts, barred, careers, occupied, hired, heard),
    inTown: acts[0]?.type !== 'hunting',
  };
}

async function partyView(db: Db, p: PartyRow, meId: string, accountId: string, enc: EncounterDef | undefined, facts: Facts, barred: Barred, now: Date): Promise<PartyView | null> {
  const ms = await members(db, p.id);
  const me = ms.find((m) => m.characterId === meId);
  if (!me) return null; // out of it since the caller looked: dead, dismissed or gone
  const charIds = ms.map((x) => x.characterId).filter((x): x is string => Boolean(x));
  const chars = charIds.length ? await db.select().from(characters).where(inArray(characters.id, charIds)) : [];
  const acts = charIds.length ? await db.select({ characterId: activities.characterId, type: activities.type, params: activities.params }).from(activities).where(inArray(activities.characterId, charIds)) : [];
  const potions = charIds.length
    ? await db.select().from(inventoryItems).where(and(inArray(inventoryItems.characterId, charIds), eq(inventoryItems.itemId, 'healingPotion')))
    : [];
  const isLeader = p.leaderCharacterId === meId;
  const leaderAccount = chars.find((c) => c.id === p.leaderCharacterId)?.accountId ?? accountId;
  const known = enc ? await commanderKnowledge(db, leaderAccount, enc) : {};
  const [running] = await db.select({ id: battles.id }).from(battles)
    .where(and(eq(battles.status, 'running'), sql`${battles.init}->'tactics' ? ${p.id}`)).limit(1);
  // Each member's field timeline: what hunting together will actually run (A32).
  const careers=await readNpcCareers(db);
  const timelines = new Map<string, MemberTimelineView | null>();
  const captain = getNpc(ms.find(m => m.fieldDuty === 'captain')?.npcId ?? '');
  const commander = captain && careers.get(captain.id)?.activity !== 'dead' ? captain : undefined;
  for (const m of ms) {
    if (m.npcId) {
      const n = getNpc(m.npcId);
      timelines.set(m.id, n ? timelineOf(npcAlly(n, m.npcPlan,careers.get(n.id))) : null);
      continue;
    }
    const c = chars.find((x) => x.id === m.characterId);
    const loaded = c ? await loadHuntState(db, c, null, false) : null;
    const suggestion = commander && m.fieldDuty === 'accepted' && fieldSuggestion(commander, m.role, careers.get(commander.id));
    const policy = c?.huntingPolicy ?? STARTING_POLICY;
    timelines.set(m.id, c && loaded ? timelineOf(playerAlly(`pc:${c.id}`, c.name, m.role, loaded.state,
      suggestion ? { ...policy, position: suggestion.position, switch: 'mutual' } : policy)) : null);
  }
  const views: PartyMemberView[] = ms.map((m) => {
    if (m.npcId) {
      const n = getNpc(m.npcId)!;
      const build = adventurer(n,careers.get(n.id));
      return {
        id: m.id, npcId: n.id, npcPlan: m.npcPlan ?? undefined, kind: 'npc', name: n.nameKo, role: build.role, level: build.level,
        hp: build.hp, maxHp: build.hp, isLeader: false, isMe: false, timeline: timelines.get(m.id) ?? null,
        fee: agreedFee(m, careers), share: npcShare(n), retreatAt: null, potions: null, floor: null, hunting: null, awayHours: null, ready: true, notReadyReason: null,
      };
    }
    const c = chars.find((x) => x.id === m.characterId)!;
    const out = acts.find((a) => a.characterId === c.id && a.type === 'hunting'), hunting = Boolean(out);
    const area = out?.params.areaId, ground = area ? groundName(area, facts, barred) : null;
    const away = Math.floor((now.getTime() - c.lastSeenAt.getTime()) / 3_600_000);
    const lowHp = c.hp < c.maxHp * BALANCE.combat.minHpToStart;
    const reason = c.status !== 'alive' ? P.notReady.dead : hunting ? P.notReady.hunting : lowHp ? P.notReady.hp : null;
    return {
      id: m.id, kind: 'player', name: c.name, role: m.role, level: c.level, hp: c.hp, maxHp: c.maxHp, isLeader: c.id === p.leaderCharacterId, isMe: c.id === meId,
      timeline: timelines.get(m.id) ?? null,
      fee: null, share: null, retreatAt: c.huntingPolicy?.retreatAt ?? 25, potions: potions.find((x) => x.characterId === c.id)?.quantity ?? 0, floor: c.floor,
      hunting: hunting ? { areaId: ground ? area! : null, nameKo: ground } : null, awayHours: c.status === 'alive' && away >= BALANCE.party.awayHours ? away : null,
      ready: reason === null, notReadyReason: reason,
    };
  });
  const asked = views.reduce((s, v) => s + (v.fee ?? 0), 0), totalFee = enc ? raidFee(asked, await worksNow(db, enc.floor)) : asked;
  return {
    id: p.id, name: p.name, status: p.status, isLeader, members: views, maxMembers: BALANCE.capacity.partyMembers,
    myLeadership: chars.find(c => c.id === meId)?.familiarity.abilityPractice?.leadership?.value ?? 0,
    ...(commander && { fieldSuggestion: { ...fieldSuggestion(commander, me.role, careers.get(commander.id)),
      reply: me.fieldDuty === 'accepted' || me.fieldDuty === 'declined' ? me.fieldDuty : null } }),
    directives: directiveViews(p.tactics, enc, known), battleId: running?.id ?? null,
    totalFee, ...(totalFee < asked && { feePaidFor: asked - totalFee }),
    raidId: p.raidId,
    notice: { purpose: p.purpose, entry: p.entry, areaId: p.areaId, minLevel: p.minLevel, roles: p.wanted, areaNameKo: p.areaId ? groundName(p.areaId, facts, barred) : null },
    letters: isLeader ? await partyLettersOf(db, p.id, now) : [],
    canTakeLead: !isLeader && p.status === 'forming' && leaderAway(chars.find((c) => c.id === p.leaderCharacterId && c.status === 'alive'), now) && !(await leadsRaid(db, p)),
    lockReasons: Object.fromEntries(DIRECTIVE_CATEGORIES.flatMap((c) =>
      p.raidId && isRaidCategory(c) ? [[c, ko.raid.raidLeaderOnly]] : !isLeader ? [[c, P.leaderOnly]] : [])),
  };
}


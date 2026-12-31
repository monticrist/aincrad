import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { setNpcPlanSchema, type OriginView, type StageSubscription } from '@aincrad/shared';
import { changeFieldCommand, setNpcPlan } from '../services/party.ts';
import { INVITE_CODE, cameByInvite, inviteView, inviter } from '../services/invites.ts';
import { atTheDoor, atTheScreen, report } from '../services/visits.ts';
import { fieldCommandSchema } from '@aincrad/shared';
import { workshop } from '../services/workshop.ts';
import { eveningSchema, lifeActionSchema, WAY_IDS, type EveningResponse, type RoomView } from '@aincrad/shared';
import { and, asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  type ClimbResponse, type FloorsResponse, climbQuerySchema, travelSchema, eveWordsSchema, lastAttackSchema, advanceQuestSchema, decideChestSchema, openingSchema, pursueQuestSchema, applyPresetSchema, bookRaidSchema, createPresetSchema, createRaidSchema, raidDirectiveSchema, raidTownSchema, raidPlanStepsSchema, battleOrderSchema,
  bidSchema, buySchema, createPartySchema, directiveSchema, hireNpcSchema, joinPartySchema, setRoleSchema, startBattleSchema, chooseGrowthSchema, createAuctionSchema, createInfoListingSchema, equipSchema, sellSchema, slotSkillSchema, startActivitySchema, stopActivitySchema, unequipSchema, updateHuntPolicySchema,
  type DashboardResponse, type HuntingAreasResponse, type KnowledgeResponse, type MarketResponse, type PartyResponse, type BattleView, type QuestsResponse, type QuestAdvanceResult, type MeetingResponse, type RaidResponse, type RaidPathResponse,
  knowledgeSeenSchema, answerLetterSchema, invitePlayerSchema, leadPartySchema, partyNoticeSchema, seekPartySchema,
  type PresetsResponse, type PresetApplyResult, type ShopResponse, type WorldNewsResponse, type WorksResponse, type WorkGivenResponse, thanksSchema, seekBeastSchema, workGiftSchema,
} from '@aincrad/shared';
import type { AppContext } from '../app.ts';
import { requireAccount } from '../auth/sessions.ts';
import { readActivity } from '../db/kept.ts';
import { accountKnowledge, activities, characterQuests, characters, inventoryItems, partyMembers, worldFloors } from '../db/schema.ts';
import { BALANCE, QUESTS, getBeast, getTownWork, getHuntingArea, getItem, incident } from '@aincrad/game-data';
import { factKind, getTown, maxHpFor } from '@aincrad/game-engine';
import { GameError } from '../errors.ts';
import { devAdvance, headHome, keepWorld, settleAccount, startActivity, stopActivity, updateHuntPolicy } from '../services/activity.ts';
import { stageBout, buildCharacterView, chooseGrowth, createCharacter, createPendingChoices, devPinOrigin, findLivingCharacter, readOrigin, redrawOrigin, setSkillSlot } from '../services/characters.ts';
import { acknowledgeDeath, pendingDeathView } from '../services/death.ts';
import { PLAQUE_TOWN, plaqueLine } from '../services/life.ts';
import { awayMark, awayView, cameBack, readAbsence } from '../services/absence.ts';
import { areaViews } from '../services/hunting.ts';
import { buyItem, equipItem, grantItem, lendWeapon, repairWeapon, sellItem, unequip } from '../services/inventory.ts';
import { addObservations, fieldKnowledge } from '../services/knowledge.ts';
import { knowledgeSeenAt, knowledgeView, markKnowledgeSeen } from '../services/knowledgeViews.ts';
import { membershipOf, createParty, dismissMember, hireNpc, partyResponse, runningBattleOf, setPartyDirective, setRole } from '../services/party.ts';
import { chestToDecide, decideChest, devOpenChests } from '../services/chests.ts';
import { answerLetter, askToJoin, endParty, handLead, invitePlayer, joinParty, leaveParty, letterParties, postNotice, seekParty, waitingLetters, wasSeen } from '../services/partyPeople.ts';
import { battleView, settleMembers, devAdvanceBattle, issueCommand, issueOrder, settleBattlesOf, startBattle } from '../services/battle.ts';
import { answerOpening, openingView } from '../services/opening.ts';
import { acceptQuest, advanceQuest, copyNotice, publishQuest, pursueQuest, questGlance, questMarks, questsResponse, readQuest, seeQuests, settleQuests } from '../services/questLog.ts';
import { errandMarks, handErrand, leaveErrand, takeErrand } from '../services/errands.ts';
import { climbResponse } from '../services/climb.ts';
import { askTown, bookRaid, createRaid, devDepart, joinRaid, keepAppointments, leaveRaid, raidResponse, setLastAttack, setRaidDirective, setRaidPlan } from '../services/raid.ts';
import { eveHasCome, sayWords } from '../services/eve.ts';
import { eveningDo, eveningMark, eveningView } from '../services/evening.ts';
import { roomView } from '../services/room.ts';
import { meetingIsOn, meetingView } from '../services/meeting.ts';
import { departureOf } from '../services/raidRoster.ts';
import { raidPathResponse } from '../services/raidPath.ts';
import { devOpenFloors, floorsResponse, travel } from '../services/travel.ts';
import { townOf, townViews, whereabouts } from '../services/towns.ts';
import { leftStanding } from '../services/barred.ts';
import { devBeast, seekBeast } from '../services/beasts.ts';
import { devWork, giveToWork, worksOf } from '../services/works.ts';
import { devThanks, devWorld, forgetSteps, shopItems, takeThanks, worldMarks, worldNewsOf, worldView } from '../services/world.ts';
import { applyPresetInBattle, applyPresetToParty, createPreset, deletePreset, presetsResponse } from '../services/presets.ts';
import { buyInfo, cancelAuction, closeInfoListing, createAuction, createInfoListing, marketView, placeBid } from '../services/market.ts';

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new GameError('invalid_request');
  return r.data;
}

export async function gameRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;
  const mutateLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

  async function dashboard(accountId: string, sub: StageSubscription = { interest: 'stage' }): Promise<DashboardResponse> {
    const t = now();
    await settleAccount(db, accountId, t, sub.interest === 'stage');
    await settleBattlesOf(db, accountId, t);
    await settleQuests(db, accountId, t);
    const ch = await findLivingCharacter(db, accountId);
    const [floors, knowledge] = await Promise.all([
      db.select({ floor: worldFloors.floor, state: worldFloors.state }).from(worldFloors).orderBy(asc(worldFloors.floor)),
      db.select({ n: count() }).from(accountKnowledge).where(eq(accountKnowledge.accountId, accountId)),
    ]);
    const frontier = floors.filter((f) => f.state !== 'locked').reduce((m, f) => Math.max(m, f.floor), 1);
    const raid = ch ? await departureOf(db, ch.id) : null;
    if (ch) await cameBack(db, ch, t);
    if (ch) await wasSeen(db, ch, t);
    const character = ch ? await buildCharacterView(db, ch, t, sub) : null;
    return {
      character,
      death: ch ? null : await pendingDeathView(db, accountId),
      world: { frontier, floors: floors.filter((f) => f.floor <= frontier + 1) },
      knowledge: { fragments: Number(knowledge[0]?.n ?? 0) },
      battleId: ch ? await runningBattleOf(db, ch.id) : null,
      departure: raid ? { raidName: raid.name, startsAt: raid.startsAt.toISOString(), ...(!raid.words && eveHasCome(raid.startsAt, now()) && { quiet: true as const }) } : null,
      partyLetters: ch ? await waitingLetters(db, ch.id, t) : 0,
      quests: ch ? await questGlance(db, ch, t) : null,
      meeting: ch ? await meetingIsOn(db, ch) : false,
      evening: ch ? await eveningMark(db, ch, t) : null,
      around: ch ? await worldView(db, ch, t) : null,
      opening: ch ? await openingView(db, ch, t) : null,
      away: ch ? await awayMark(db, ch.id) : null,
      chest: character?.activity?.areaId ? await chestToDecide(db, ch!, character.activity.areaId) : null,
    };
  }

  const compress = promisify(gzip);
  /** The answers asked for again and again (the dashboard, a running battle) and the long ones go out packed. */
  async function packed(req: FastifyRequest, reply: FastifyReply, data: unknown) {
    reply.header('cache-control','private, no-store').header('vary','Accept-Encoding');
    if (!req.headers['accept-encoding']?.split(',').some(x => x.trim() === 'gzip')) return data;
    const body = JSON.stringify(data);
    if (body.length < 1024) return reply.type('application/json').send(body);
    const packet = await compress(body,{level: 3});
    return reply.header('content-encoding','gzip').type('application/json').send(packet);
  }
  const subscription = z.object({
    interest: z.enum(['stage','summary']).default('stage'),
    after: z.coerce.number().int().nonnegative().optional(),
  });
  app.get('/api/dashboard', async (req, reply) => {
    const sub = parse(subscription, req.query), account = requireAccount(req);
    atTheScreen(db, account.id, now());
    return packed(req, reply, await dashboard(account.id, sub));
  });

  /** What happened while one was away, with the fight that came nearest to a death (A62); null when there is nothing to tell. */
  app.get('/api/away', async (req, reply) => packed(req, reply, { away: await awayView(db, requireAccount(req).id) }));
  app.post('/api/away/read', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await readAbsence(db, account.id);
    return dashboard(account.id);
  });

  // Progress is committed before validation or mutation can roll its transaction back.
  // Party roster changes must not retroactively alter an offline member's earlier encounters.
  app.addHook('preHandler', async req => {
    if (req.method !== 'POST' || !req.account) return;
    const path = req.url.split('?')[0]!;
    if (!/^\/api\/(party|raid|quests|errands|presets|activity|hunting|market|knowledge|world|opening)(\/|$)/.test(path)) return;
    const at = now();
    await settleAccount(db, req.account.id, at);
    await settleBattlesOf(db, req.account.id, at);
    if (/^\/api\/(party|activity|hunting)(\/|$)/.test(path)) {
      const ch = await findLivingCharacter(db, req.account.id);
      if (!ch) return;
      const ids = (await db.select({ id: partyMembers.partyId }).from(partyMembers)
        .where(eq(partyMembers.characterId, ch.id))).map(p => p.id);
      const answering = path.match(/^\/api\/party\/letters\/([^/]+)\/answer$/);
      const letter = answering && z.string().uuid().safeParse(answering[1]).success ? await letterParties(db, answering[1]!) : null;
      if (letter) {
        ids.push(letter.partyId);
        if (letter.accountId !== req.account.id) await settleAccount(db, letter.accountId, at);
      }
      const joining = path.match(/^\/api\/party\/([^/]+)\/join$/);
      if (joining && z.string().uuid().safeParse(joining[1]).success) ids.push(joining[1]!);
      if (ids.length) await settleMembers(db, ids, at);
    }
  });

  app.get('/api/characters/origin', async (req): Promise<OriginView> => {
    const account = requireAccount(req);
    return readOrigin(db, account.id);
  });
  // Meant to be pressed again and again: four a second before it has to wait.
  app.post('/api/characters/origin', { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } }, async (req): Promise<OriginView> => {
    const account = requireAccount(req);
    return redrawOrigin(db, account.id);
  });
  app.post('/api/characters', mutateLimit, async (req, reply) => {
    const account = requireAccount(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.name !== 'string' || typeof body.startingWeapon !== 'string') throw new GameError('invalid_request');
    const { invite, ...asked } = body;
    const id = await createCharacter(db, account.id, asked as never, now(), req.ip);
    // whose link they came by: whatever becomes of it, the character is there
    if (typeof invite === 'string' && INVITE_CODE.test(invite)) await cameByInvite(db, account.id, id, invite, now()).catch((err) => req.log.error({ err }, 'an invitation came to nothing'));
    reply.code(201);
    return dashboard(account.id);
  });

  /** One's own link, and who has come by it (A81). */
  app.get('/api/invites', async (req) => inviteView(db, requireAccount(req).id));
  /** Whose link somebody has come by, asked before they are signed in. */
  app.get('/api/invites/:code', async (req) => {
    const { code } = req.params as { code: string }, by = INVITE_CODE.test(code) ? await inviter(db, code) : null;
    if (!by) throw new GameError('not_found');
    if (!req.account) atTheDoor(db, 'invited', now());
    return by;
  });
  /** For whoever runs the game (ADMIN_ACCOUNTS); nobody else is told that there is one. */
  app.get('/api/report', async (req) => {
    if (requireAccount(req).role !== 'admin') throw new GameError('not_found');
    return report(db, now());
  });

  app.post('/api/character/growth', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { choiceId, optionIndex } = parse(chooseGrowthSchema, req.body);
    await settleAccount(db, account.id, now());
    await chooseGrowth(db, account.id, choiceId, optionIndex, now());
    return dashboard(account.id);
  });

  app.post('/api/character/life', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const action = parse(lifeActionSchema, req.body);
    const at = now();
    await settleAccount(db, account.id, at);
    await workshop(db, account.id, action, at);
    return dashboard(account.id);
  });

  app.post('/api/character/skills/slot', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { skillId, slot } = parse(slotSkillSchema, req.body);
    await settleAccount(db, account.id, now());
    await setSkillSlot(db, account.id, skillId, slot, now());
    return dashboard(account.id);
  });

  app.post('/api/activity/start', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await startActivity(db, account.id, parse(startActivitySchema, req.body), now());
    return dashboard(account.id);
  });

  app.post('/api/activity/stop', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await stopActivity(db, account.id, now(), 'player', parse(stopActivitySchema, req.body ?? {}).town);
    return dashboard(account.id);
  });

  app.post('/api/hunting/policy', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { policy, saveOnly, acknowledgeRisk } = parse(updateHuntPolicySchema, req.body);
    await updateHuntPolicy(db, account.id, policy, now(), saveOnly, acknowledgeRisk);
    return dashboard(account.id);
  });

  app.get('/api/knowledge', async (req): Promise<KnowledgeResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    return knowledgeView(db, account.id, now());
  });

  /** Clears "새로 발견" markers of what had been shown by then: the client calls this once the player turns to something else. */
  app.post('/api/knowledge/seen', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { until } = parse(knowledgeSeenSchema, req.body ?? {}), at = now();
    await markKnowledgeSeen(db, account.id, until && Date.parse(until) < at.getTime() ? new Date(until) : at);
    return { ok: true };
  });

  /* ---------------------------------------------------------------- market */
  const market = (accountId: string) => marketView(db, accountId, now());
  app.get('/api/market', async (req): Promise<MarketResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    return market(account.id);
  });
  app.post('/api/market/auctions', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await createAuction(db, account.id, parse(createAuctionSchema, req.body), now());
    return market(account.id);
  });
  const idParam = z.object({ id: z.string().uuid() });
  app.post('/api/market/auctions/:id/bid', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await placeBid(db, account.id, parse(idParam, req.params).id, parse(bidSchema, req.body).amount, now());
    return market(account.id);
  });
  app.post('/api/market/auctions/:id/buyout', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await placeBid(db, account.id, parse(idParam, req.params).id, 'buyout', now());
    return market(account.id);
  });
  app.post('/api/market/auctions/:id/cancel', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await cancelAuction(db, account.id, parse(idParam, req.params).id, now());
    return market(account.id);
  });
  app.post('/api/market/info', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await createInfoListing(db, account.id, parse(createInfoListingSchema, req.body), now());
    return market(account.id);
  });
  app.post('/api/market/info/:id/buy', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    const result = await buyInfo(db, account.id, parse(idParam, req.params).id, now());
    return { result, market: await market(account.id) };
  });
  app.post('/api/market/info/:id/close', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await closeInfoListing(db, account.id, parse(idParam, req.params).id);
    return market(account.id);
  });

  /* ---------------------------------------------------------------- party + battle (M4) */
  const encQuery = z.object({ encounter: z.string().max(32).optional(), floor: z.coerce.number().int().min(0).max(100).optional() });
  const partyOut = (accountId: string, encounter?: string) => partyResponse(db, accountId, now(), { encounter });
  app.get('/api/party', async (req): Promise<PartyResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await settleBattlesOf(db, account.id, now());
    return partyResponse(db, account.id, now(), parse(encQuery, req.query));
  });
  // A member may follow a teammate's resolved field encounter in which they participated.
  // Only the owner settles it. Reuse its committed trace, never run a second fight for a viewer.
  app.get('/api/party/members/:id/stage', async (req, reply): Promise<import('@aincrad/shared').StageView> => {
    const viewer = requireAccount(req).id;
    const memberId = parse(idParam,req.params).id;
    const { after, interest } = parse(subscription,req.query);
    if (interest !== 'stage') throw new GameError('invalid_request');
    const t = now();
    await settleAccount(db,viewer,t,true);
    const access = async () => {
      const self = await findLivingCharacter(db,viewer);
      const group = self && await membershipOf(db,self.id);
      if (!self || !group) throw new GameError('not_found');
      const [owner] = await db.select({ ch:characters }).from(partyMembers)
        .innerJoin(characters,eq(characters.id,partyMembers.characterId))
        .where(and(eq(partyMembers.id,memberId),eq(partyMembers.partyId,group.party.id),eq(characters.status,'alive')));
      if (!owner) throw new GameError('not_found');
      return { self, owner:owner.ch };
    };
    const before = await access();
    await settleAccount(db,before.owner.accountId,t,true);
    const { self, owner } = await access();
    const act = await readActivity(db, owner.id);
    const area = act?.type==='hunting' && getHuntingArea(act.params.areaId ?? '');
    if (!act || !area) throw new GameError('not_found');
    const known = await fieldKnowledge(db,viewer,area.spawns.map(sp=>'monster:'+sp.monsterId+':'));
    const facts = new Set(known.keys());
    const cursor = act.checkpointAt.getTime();
    const bouts = (act.state.trace??[]).filter(b=>
      (after===undefined || after>cursor || b.at>=after) &&
      (self.id===owner.id || b.party?.some(p=>p.key==='pc:'+self.id))
    ).map(b=>{
      const view=stageBout(b,facts,owner.id);
      for(const e of view.ev) {
        if(e.k==='hit') delete e.aff;
        if(e.k==='kill') { e.col=0; e.xp=0; e.drops=[]; }
      }
      return view;
    });
    reply.header('cache-control','private, no-store');
    const [weapon] = await db.select({ id: inventoryItems.itemId }).from(inventoryItems)
      .where(and(eq(inventoryItems.characterId,owner.id),eq(inventoryItems.equippedSlot,'weapon')));
    return {version:1, cursor, scene:area.scene, weapon:getItem(weapon?.id ?? '')?.weapon?.type ?? null,
      boutMs:BALANCE.hunting.boutSeconds*1000,bouts};
  });
  app.post('/api/party', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const body = parse(createPartySchema, req.body);
    await createParty(db, account.id, body.name, body.role, { ...(body.purpose && { purpose: body.purpose }), ...(body.entry && { entry: body.entry }) });
    return partyOut(account.id);
  });
  app.post('/api/party/:id/join', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await joinParty(db, account.id, parse(idParam, req.params).id, parse(joinPartySchema, req.body).role, now());
    return partyOut(account.id);
  });
  app.post('/api/party/leave', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await leaveParty(db, account.id, now());
    return partyOut(account.id);
  });
  /* people finding each other (A57) */
  app.post('/api/party/disband', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await endParty(db, account.id, now());
    return partyOut(account.id);
  });
  app.post('/api/party/notice', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await postNotice(db, account.id, parse(partyNoticeSchema, req.body));
    return partyOut(account.id);
  });
  app.post('/api/party/:id/ask', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await askToJoin(db, account.id, parse(idParam, req.params).id, parse(joinPartySchema, req.body).role, now());
    return partyOut(account.id);
  });
  app.post('/api/party/invite', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await invitePlayer(db, account.id, parse(invitePlayerSchema, req.body).name, now());
    return partyOut(account.id);
  });
  app.post('/api/party/letters/:id/answer', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await answerLetter(db, account.id, parse(idParam, req.params).id, parse(answerLetterSchema, req.body), now());
    return partyOut(account.id);
  });
  app.post('/api/party/lead', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await handLead(db, account.id, parse(leadPartySchema, req.body).memberId, now());
    return partyOut(account.id);
  });
  app.post('/api/party/seek', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await seekParty(db, account.id, parse(seekPartySchema, req.body).seeking);
    return partyOut(account.id);
  });
  app.post('/api/party/hire', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await hireNpc(db, account.id, parse(hireNpcSchema, req.body).npcId, now());
    return partyOut(account.id);
  });
  app.post('/api/party/field-command', mutateLimit, async req => {
    const account = requireAccount(req);
    await changeFieldCommand(db, account.id, parse(fieldCommandSchema, req.body), now());
    return partyOut(account.id);
  });
  app.post('/api/party/npc-plan', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { npcId, plan } = parse(setNpcPlanSchema, req.body);
    await setNpcPlan(db, account.id, npcId, plan);
    return partyOut(account.id);
  });
  app.post('/api/party/members/:id/dismiss', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await dismissMember(db, account.id, parse(idParam, req.params).id, now());
    return partyOut(account.id);
  });
  app.post('/api/party/role', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await setRole(db, account.id, parse(setRoleSchema, req.body).role);
    return partyOut(account.id);
  });
  app.post('/api/party/directive', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const body = parse(directiveSchema.extend({ encounterId: z.string().max(32).optional() }), req.body);
    await setPartyDirective(db, account.id, body.category, body.directiveId, body.encounterId);
    return partyOut(account.id, body.encounterId);
  });
  app.post('/api/party/battle', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const body = parse(startBattleSchema, req.body);
    const battleId = await startBattle(db, account.id, body.encounterId, now());
    return { battleId };
  });
  const sinceQuery = z.object({ since: z.coerce.number().int().min(0).max(100_000).default(0) });
  app.get('/api/battles/:id', async (req, reply) => {
    const account = requireAccount(req);
    const view: BattleView = await battleView(db, account.id, parse(idParam, req.params).id, parse(sinceQuery, req.query).since, now());
    return packed(req, reply, view);
  });
  app.post('/api/battles/:id/command', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req) => {
    const account = requireAccount(req);
    const id = parse(idParam, req.params).id;
    const body = parse(directiveSchema, req.body);
    await issueCommand(db, account.id, id, body.category, body.directiveId, now());
    return { ok: true };
  });

  app.post('/api/battles/:id/order', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const account = requireAccount(req);
    const id = parse(idParam, req.params).id;
    const body = parse(battleOrderSchema, req.body);
    return issueOrder(db, account.id, id, body.partyId, body.order, body.requestId, now());
  });

  /* ---------------------------------------------------------------- quests, raids, presets (M5) */
  const questParam = z.object({ id: z.string().max(40) });
  /** Every answer about quests is given after what time alone has brought about. */
  const questsOut = async (accountId: string) => {
    await settleQuests(db, accountId, now());
    return questsResponse(db, accountId, now());
  };
  app.get('/api/quests', async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await settleBattlesOf(db, account.id, now());
    return questsOut(account.id);
  });
  /** The evening after a hunt with companions (A73); null when there is none. */
  app.get('/api/evening', async (req): Promise<EveningResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    return { evening: await eveningView(db, account.id) };
  });
  app.post('/api/evening', mutateLimit, async (req): Promise<EveningResponse> => ({ evening: await eveningDo(db, requireAccount(req).id, parse(eveningSchema, req.body), now()) }));
  /** The room one stays in, and what one has brought home (A74). */
  app.get('/api/room', async (req): Promise<RoomView> => {
    const account = requireAccount(req), ch = await findLivingCharacter(db, account.id);
    if (!ch) throw new GameError('no_character');
    return roomView(db, ch);
  });
  /** The meeting before the floor's boss (A72); it is finished like any step of a quest. */
  app.get('/api/meeting', async (req): Promise<MeetingResponse> => ({ meeting: await meetingView(db, requireAccount(req).id) }));
  app.post('/api/quests/:id/accept', mutateLimit, async (req): Promise<QuestAdvanceResult> => {
    const account = requireAccount(req);
    await acceptQuest(db, account.id, parse(questParam, req.params).id, now());
    return { quests: await questsOut(account.id), rewardKo: null, completed: false };
  });
  app.post('/api/quests/:id/advance', mutateLimit, async (req): Promise<QuestAdvanceResult> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await settleQuests(db, account.id, now());
    const { homeward, ...r } = await advanceQuest(db, account.id, parse(questParam, req.params).id, parse(advanceQuestSchema, req.body).branch, now());
    if (homeward) await headHome(db, account.id, homeward, now());
    return { quests: await questsOut(account.id), ...r };
  });
  /** What a new character answers whoever stops it at the gate, and how the two of them part (A61). */
  app.post('/api/opening', mutateLimit, async (req): Promise<DashboardResponse> => {
    const account = requireAccount(req);
    const { answer, acknowledgeRisk } = parse(openingSchema, req.body);
    await answerOpening(db, account.id, answer, acknowledgeRisk, now());
    return dashboard(account.id);
  });
  app.post('/api/quests/:id/pursue', mutateLimit, async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await pursueQuest(db, account.id, parse(questParam, req.params).id, parse(pursueQuestSchema, req.body).seek);
    return questsOut(account.id);
  });
  /** Going for a sealed chest one has found, or leaving it for now (A68). */
  app.post('/api/chests/:id', mutateLimit, async (req): Promise<DashboardResponse> => {
    const account = requireAccount(req);
    await decideChest(db, account.id, parse(questParam, req.params).id, parse(decideChestSchema, req.body).go ? 'seek' : 'left', now());
    return dashboard(account.id);
  });
  app.post('/api/quests/:id/publish', mutateLimit, async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await publishQuest(db, account.id, parse(questParam, req.params).id, now());
    return questsOut(account.id);
  });
  app.post('/api/quests/:id/copy', mutateLimit, async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await copyNotice(db, account.id, parse(questParam, req.params).id, now());
    return questsOut(account.id);
  });
  /* errands (A49): each of them ends in the same list */
  app.post('/api/errands/:id/take', mutateLimit, async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await takeErrand(db, account.id, parse(questParam, req.params).id, now());
    return questsOut(account.id);
  });
  app.post('/api/errands/:id/hand', mutateLimit, async (req): Promise<QuestAdvanceResult> => {
    const account = requireAccount(req);
    const { rewardKo } = await handErrand(db, account.id, parse(questParam, req.params).id, now());
    return { quests: await questsOut(account.id), rewardKo, completed: false };
  });
  app.post('/api/errands/:id/leave', mutateLimit, async (req): Promise<QuestsResponse> => {
    const account = requireAccount(req);
    await leaveErrand(db, account.id, parse(questParam, req.params).id);
    return questsOut(account.id);
  });
  /** Clears what the page marks as new, after it was shown. */
  app.post('/api/quests/:id/read', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await readQuest(db, account.id, parse(questParam, req.params).id);
    return { ok: true };
  });
  app.post('/api/quests/seen', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await seeQuests(db, account.id, now());
    return { ok: true };
  });

  app.get('/api/climb', async (req): Promise<ClimbResponse> => {
    const account = requireAccount(req);
    await settleBattlesOf(db, account.id, now());
    return climbResponse(db, account.id, parse(climbQuerySchema, req.query).floor);
  });
  app.post('/api/raid/last-attack', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await setLastAttack(db, account.id, parse(lastAttackSchema, req.body).seek);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/words', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await sayWords(db, account.id, parse(eveWordsSchema, req.body).line, now());
    return raidResponse(db, account.id, now());
  });
  app.get('/api/raid-path', async (req): Promise<RaidPathResponse> => raidPathResponse(db, requireAccount(req).id));
  app.get('/api/raid', async (req): Promise<RaidResponse> => {
    const account = requireAccount(req);
    await settleBattlesOf(db, account.id, now());
    await keepAppointments(db, now());
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await createRaid(db, account.id, parse(createRaidSchema, req.body).name);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/:id/join', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await joinRaid(db, account.id, parse(idParam, req.params).id, now());
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/leave', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await leaveRaid(db, account.id);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/town', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { town, along } = parse(raidTownSchema, req.body);
    await askTown(db, account.id, town, along);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/directive', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const body = parse(raidDirectiveSchema, req.body);
    await setRaidDirective(db, account.id, body.category, body.directiveId);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/plan', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const body = parse(z.object({ partyId: z.string().min(1).max(64), steps: raidPlanStepsSchema.shape.steps.nullable() }), req.body);
    await setRaidPlan(db, account.id, body.partyId, body.steps);
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/book', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await bookRaid(db, account.id, new Date(parse(bookRaidSchema, req.body).startsAt), now());
    return raidResponse(db, account.id, now());
  });
  app.post('/api/raid/unbook', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await bookRaid(db, account.id, null, now());
    return raidResponse(db, account.id, now());
  });

  app.get('/api/presets', async (req): Promise<PresetsResponse> => presetsResponse(db, requireAccount(req).id));
  app.post('/api/presets', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await createPreset(db, account.id, parse(createPresetSchema, req.body).name);
    return presetsResponse(db, account.id);
  });
  app.post('/api/presets/:id/delete', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await deletePreset(db, account.id, parse(idParam, req.params).id);
    return presetsResponse(db, account.id);
  });
  app.post('/api/party/preset', mutateLimit, async (req): Promise<PresetApplyResult> => {
    const account = requireAccount(req);
    const body = parse(applyPresetSchema, req.body);
    return applyPresetToParty(db, account.id, body.presetId, body.encounterId);
  });
  app.post('/api/battles/:id/preset', mutateLimit, async (req): Promise<PresetApplyResult> => {
    const account = requireAccount(req);
    return applyPresetInBattle(db, account.id, parse(idParam, req.params).id, parse(applyPresetSchema, req.body).presetId, now());
  });

  app.get('/api/hunting/areas', async (req): Promise<HuntingAreasResponse> => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    const ch = await findLivingCharacter(db, account.id);
    if (!ch) throw new GameError('no_character');
    const [at, seenAt, marks] = await Promise.all([whereabouts(db, ch), knowledgeSeenAt(db, account.id), questMarks(db, ch, now())]);
    const [errands, world, plaque, stays] = await Promise.all([errandMarks(db, ch, at.facts, at.barred), worldMarks(db, ch, now()), plaqueLine(db, account.id), leftStanding(db, ch.floor)]);
    return {
      areas: areaViews(at.facts, ch.level, ch.floor, seenAt, at.barred, at.here, at.told, at.works).map((a) => {
        const spared = marks.spared(a.id);
        return {
          ...a, ...(marks.areas.has(a.id) && { stories: marks.areas.get(a.id) }), ...(errands.areas.has(a.id) && { errands: errands.areas.get(a.id) }), now: world.ground(a.id),
          ...(stays.has(a.id) && { stays: { nameKo: stays.get(a.id)!.nameKo, textKo: stays.get(a.id)!.textKo } }),
          // said only of a creature the player already knows by name
          ...(spared.size > 0 && { knownMonsters: a.knownMonsters.map((m) => ({ ...m, ...(spared.has(m.id) && { sparedFor: spared.get(m.id) }) })) }),
        };
      }),
      towns: townViews(at, ch.level).map((t) => {
        const traces = [...(plaque && t.id === PLAQUE_TOWN ? [plaque] : []), ...(marks.traces.get(t.id) ?? []), ...(errands.traces.get(t.id) ?? [])];
        return {
          ...t, ...(marks.towns.has(t.id) && { stories: marks.towns.get(t.id) }), ...(errands.towns.has(t.id) && { errands: errands.towns.get(t.id) }), now: world.town(t.id),
          ...(traces.length > 0 && { traces }),
        };
      }),
    };
  });

  app.get('/api/floors', async (req): Promise<FloorsResponse> => floorsResponse(db, requireAccount(req).id));
  app.post('/api/travel', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { floor } = parse(travelSchema, req.body);
    // a hunt that has just come home, or a fight that is over, no longer holds one back
    await settleAccount(db, account.id, now());
    await settleBattlesOf(db, account.id, now());
    await travel(db, account.id, floor, now());
    return dashboard(account.id);
  });

  app.get('/api/shop', async (req): Promise<ShopResponse> => {
    const account = requireAccount(req), t = now();
    await keepWorld(db, t);
    const ch = await findLivingCharacter(db, account.id);
    if (!ch) throw new GameError('no_character');
    const town = townOf(ch), [items, world] = await Promise.all([shopItems(db, ch, t), worldMarks(db, ch, t)]);
    return { floor: ch.floor, townKo: town.nameKo, now: world.town(town.id) ?? null, items };
  });

  /* ---------------------------------------------------------------- the world goes on (A55) */
  app.get('/api/world/news', async (req): Promise<WorldNewsResponse> => {
    const account = requireAccount(req), t = now();
    await settleAccount(db, account.id, t);
    const ch = await findLivingCharacter(db, account.id);
    if (!ch) throw new GameError('no_character');
    return worldNewsOf(db, ch, t);
  });
  /** Going after the great beast of the floor (A76), or leaving it be. */
  app.post('/api/beasts/:id', mutateLimit, async (req): Promise<DashboardResponse> => {
    const account = requireAccount(req), t = now();
    // what was hunted until now was hunted as decided before
    await settleAccount(db, account.id, t);
    await seekBeast(db, account.id, parse(questParam, req.params).id, parse(seekBeastSchema, req.body).seek, t);
    return dashboard(account.id);
  });
  /** The works of the towns (A85): how they stand, and Col or a voice for one of them. */
  app.get('/api/world/works', async (req): Promise<WorksResponse> => {
    const account = requireAccount(req), t = now();
    await settleAccount(db, account.id, t);
    const ch = await findLivingCharacter(db, account.id);
    if (!ch) throw new GameError('no_character');
    return worksOf(db, ch, t);
  });
  app.post('/api/world/works/:id', mutateLimit, async (req): Promise<WorkGivenResponse> => {
    const account = requireAccount(req), t = now();
    await settleAccount(db, account.id, t);
    const did = await giveToWork(db, account.id, parse(questParam, req.params).id, parse(workGiftSchema, req.body), t);
    const works = await worksOf(db, (await findLivingCharacter(db, account.id))!, t);
    return { ...did, works, dashboard: await dashboard(account.id) };
  });
  app.post('/api/world/thanks', mutateLimit, async (req): Promise<{ dashboard: DashboardResponse; rewardKo: string }> => {
    const account = requireAccount(req);
    const { rewardKo } = await takeThanks(db, account.id, parse(thanksSchema, req.body).id, now());
    return { dashboard: await dashboard(account.id), rewardKo };
  });

  app.post('/api/shop/buy', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { itemId, quantity, price, request } = parse(buySchema, req.body);
    await settleAccount(db, account.id, now());
    await buyItem(db, account.id, itemId, quantity, now(), price, request);
    return dashboard(account.id);
  });

  app.post('/api/shop/sell', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { inventoryId, quantity, request } = parse(sellSchema, req.body);
    await settleAccount(db, account.id, now());
    await sellItem(db, account.id, inventoryId, quantity, now(), request);
    return dashboard(account.id);
  });

  app.post('/api/inventory/basic-weapon', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await settleAccount(db, account.id, now());
    await lendWeapon(db, account.id, now());
    return dashboard(account.id);
  });

  app.post('/api/inventory/repair', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { inventoryId } = parse(equipSchema, req.body);
    await settleAccount(db, account.id, now());
    await repairWeapon(db, account.id, inventoryId);
    return dashboard(account.id);
  });

  app.post('/api/inventory/equip', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { inventoryId } = parse(equipSchema, req.body);
    await settleAccount(db, account.id, now());
    await equipItem(db, account.id, inventoryId, now());
    return dashboard(account.id);
  });

  app.post('/api/inventory/unequip', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { slot } = parse(unequipSchema, req.body);
    await settleAccount(db, account.id, now());
    await unequip(db, account.id, slot);
    return dashboard(account.id);
  });

  app.post('/api/death/acknowledge', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await acknowledgeDeath(db, account.id, now());
    return dashboard(account.id);
  });

  if (ctx.config.devLoginEnabled) {
    /** QA only: put a character at a level and give items, so later content can be reached quickly */
    app.post('/api/dev/character', async (req) => {
      const account = requireAccount(req);
      const body = parse(z.object({ level: z.number().int().min(1).max(BALANCE.xp.maxLevel).optional(), items: z.record(z.string().max(40), z.number().int().min(1).max(99)).optional(),
        /** stories it has seen through to their (first) end */
        stories: z.array(z.string().max(40)).max(40).optional(),
        /** with a level: its choices on the way there wait for it, as if it had hunted its way up */
        grow: z.boolean().optional(),
        /** the ways of fighting it has made its own, chosen as early as each could be */
        ways: z.array(z.enum(WAY_IDS)).max(BALANCE.ways.most).optional(),
        /** the story it is in the middle of, and the step it has come to */
        at: z.object({ story: z.string().max(40), step: z.string().max(40) }).optional(),
        /** the chests it has opened (A68): everything on its account's maps that is not sealed */
        chests: z.literal(true).optional(),
        /** how worn the weapon in its hand is */
        durability: z.number().int().min(1).max(BALANCE.weapon.maxDurability).optional() }), req.body);
      const ch = await findLivingCharacter(db, account.id);
      if (!ch) throw new GameError('no_character');
      await db.transaction(async (tx) => {
        if (body.level) {
          const maxHp = maxHpFor(body.level, ch.attributes);
          await tx.update(characters).set({ level: body.level, xp: 0, maxHp, hp: maxHp }).where(eq(characters.id, ch.id));
          if (body.grow) await createPendingChoices(tx, ch, Array.from({ length: Math.max(0, body.level - ch.level) }, (_, i) => ch.level + 1 + i), now());
        }
        if (body.ways) await tx.update(characters).set({ ways: body.ways.map((id, i) => ({ id, level: BALANCE.ways.first + i * BALANCE.ways.every })) }).where(eq(characters.id, ch.id));
        if (body.durability) await tx.update(inventoryItems).set({ durability: body.durability }).where(and(eq(inventoryItems.characterId, ch.id), eq(inventoryItems.equippedSlot, 'weapon')));
        if (body.chests) await devOpenChests(tx, ch, now());
        const at = now(), lived = QUESTS.filter((q) => body.stories?.includes(q.id));
        if (lived.length) {
          await tx.insert(characterQuests).values(lived.map((q) => ({ characterId: ch.id, questId: q.id, step: q.steps.at(-1)!.id, status: 'done' as const, ending: q.endings?.[0]?.id ?? null, startedAt: at, updatedAt: at }))).onConflictDoNothing();
        }
        const mid = body.at && QUESTS.find((q) => q.id === body.at!.story && q.steps.some((s) => s.id === body.at!.step));
        if (mid) await tx.insert(characterQuests).values({ characterId: ch.id, questId: mid.id, step: body.at!.step, status: 'active', opened: [{ step: body.at!.step, at: at.getTime() }], startedAt: at, updatedAt: at }).onConflictDoNothing();
        for (const [itemId, q] of Object.entries(body.items ?? {})) if (getItem(itemId)) await grantItem(tx, ch.id, itemId, q);
      });
      return { ok: true };
    });
    /** QA only: what the account has seen, by fragment id, without the fights it takes (a raid ends differently every time) */
    app.post('/api/dev/knowledge', async (req) => {
      const account = requireAccount(req);
      const { counts } = parse(z.object({ counts: z.record(z.string().max(80).refine((id) => factKind(id) !== null), z.number().int().min(1).max(99)) }), req.body);
      await db.transaction((tx) => addObservations(tx, account.id, counts, 'battle', now()));
      return { ok: true };
    });
    app.post('/api/dev/battle-advance', async (req) => {
      const account = requireAccount(req);
      const body = parse(z.object({ battleId: z.string().uuid(), seconds: z.number().int().min(1).max(600) }), req.body);
      await devAdvanceBattle(db, account.id, body.battleId, body.seconds);
      return { ok: true };
    });
    /** QA only: the caller's raid sets out now, whatever hour it has booked */
    app.post('/api/dev/raid-depart', async (req) => ({ battleId: await devDepart(db, requireAccount(req).id, now()) }));
    /** QA only: the world some floors on (see devOpenFloors) */
    app.post('/api/dev/floor', async (req) => {
      requireAccount(req);
      await devOpenFloors(db, parse(z.object({ frontier: z.number().int().min(1).max(5) }), req.body).frontier, now());
      return { ok: true };
    });
    /** QA only: how the world stands on the caller's floor in this step (see devWorld), and thanks that wait for the caller */
    app.post('/api/dev/world', async (req) => {
      const account = requireAccount(req), known = z.string().refine((id) => !!incident(id));
      const { thanks, ...as } = parse(z.object({
        pressure: z.record(z.string().refine((id) => !!getHuntingArea(id)), z.number().min(0).max(100)).optional(), going: z.array(known).max(3).optional(),
        won: z.array(known).max(3).optional(), lost: z.array(known).max(3).optional(), trader: z.string().refine((id) => !!getTown(id)).nullable().optional(),
        thanks: z.object({ id: known, kills: z.number().int().min(BALANCE.world.incident.thanks.from).max(999) }).optional(),
      }), req.body);
      const ch = await findLivingCharacter(db, account.id);
      if (!ch) throw new GameError('no_character');
      await keepWorld(db, now());
      await devWorld(db, ch.floor, now(), as);
      if (thanks) await devThanks(db, ch.id, thanks.id, thanks.kills, now());
      return { ok: true };
    });
    /** QA only: how a work of a town stands on the caller's floor (see devWork) */
    app.post('/api/dev/work', async (req) => {
      requireAccount(req);
      const { id, ...as } = parse(z.object({
        id: z.string().refine((x) => !!getTownWork(x)), stands: z.string().optional(), worn: z.boolean().optional(), given: z.number().int().min(0).optional(), people: z.number().int().min(1).max(60).optional(),
      }), req.body);
      if (as.stands && !getTownWork(id)!.ways.some((w) => w.id === as.stands)) throw new GameError('invalid_request');
      await keepWorld(db, now());
      await devWork(db, id, as, now());
      forgetSteps(db);
      return { ok: true };
    });
    /** QA only: wounds the caller has left a great beast in the steps before this one; as many as it has bring it down */
    app.post('/api/dev/beast', async (req) => {
      const account = requireAccount(req);
      const { id, wounds, round } = parse(z.object({ id: z.string().refine((x) => !!getBeast(x)), wounds: z.number().int().min(0).max(30), round: z.number().int().min(1).max(5).optional() }), req.body);
      const ch = await findLivingCharacter(db, account.id);
      if (!ch) throw new GameError('no_character');
      await devBeast(db, ch, id, wounds, now(), round);
      return { ok: true };
    });
    /** QA only: pin the origin (attributes, features, character seed) of the next character this account creates */
    app.post('/api/dev/origin', async (req) => {
      const account = requireAccount(req);
      const { seed } = parse(z.object({ seed: z.number().int().min(0).max(2 ** 31 - 1) }), req.body);
      await devPinOrigin(db, account.id, seed);
      return { ok: true };
    });
    app.post('/api/dev/advance', async (req) => {
      const account = requireAccount(req);
      const { minutes, rngState, away } = parse(z.object({ minutes: z.number().int().min(1).max(60 * 24 * 7),
        rngState: z.number().int().min(0).max(2 ** 31 - 1).optional(), away: z.boolean().optional() }), req.body);
      await devAdvance(db, account.id, minutes, rngState, away);
      return dashboard(account.id);
    });
  }
}

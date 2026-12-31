import type {
  InviteView, ReportView,
  ApiError, ClimbResponse, FloorsResponse, CreateAuctionRequest, CreateInfoListingRequest, DashboardResponse, HuntingAreasResponse, HuntingPolicy, InfoPurchaseResult,
  KnowledgeResponse, MarketResponse, MeResponse, ShopResponse, WorksResponse, WorkGivenResponse, WorldNewsResponse, WeaponType, PartyEntry, PartyNotice, PartyPurpose, PartyResponse, BattleView, RoleId, DirectiveCategoryId,
  AwayView, OpeningAnswer, QuestsResponse, EveningAct, EveningResponse, RoomView, MeetingResponse, RaidPathResponse, QuestAdvanceResult, RaidResponse, PresetsResponse, PresetApplyResult, NpcPlan, OriginView, MissionStep, LiveOrder,
} from '@aincrad/shared';

export class ApiFailure extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function call<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(0, 'network');
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'generic' }))) as Partial<ApiError>;
    throw new ApiFailure(res.status, err.error ?? 'generic');
  }
  return (await res.json()) as T;
}

export const api = {
  invites: () => call<InviteView>('GET', '/api/invites'),
  inviter: (code: string) => call<{ name: string }>('GET', `/api/invites/${encodeURIComponent(code)}`),
  report: () => call<ReportView>('GET', '/api/report'),
  climb: (floor?: number) => call<ClimbResponse>('GET', `/api/climb${floor ? `?floor=${floor}` : ''}`),
  setLastAttack: (seek: boolean) => call<RaidResponse>('POST', '/api/raid/last-attack', { seek }),
  sayWords: (line: string | null) => call<RaidResponse>('POST', '/api/raid/words', { line }),
  raidPath: () => call<RaidPathResponse>('GET', '/api/raid-path'),
  quests: () => call<QuestsResponse>('GET', '/api/quests'),
  meeting: () => call<MeetingResponse>('GET', '/api/meeting'),
  evening: () => call<EveningResponse>('GET', '/api/evening'),
  room: () => call<RoomView>('GET', '/api/room'),
  eveningDo: (act: EveningAct) => call<EveningResponse>('POST', '/api/evening', act),
  acceptQuest: (id: string) => call<QuestAdvanceResult>('POST', `/api/quests/${encodeURIComponent(id)}/accept`, {}),
  answerOpening: (answer: OpeningAnswer, acknowledgeRisk = false) => call<DashboardResponse>('POST', '/api/opening', { answer, acknowledgeRisk }),
  advanceQuest: (id: string, branch?: string) => call<QuestAdvanceResult>('POST', `/api/quests/${encodeURIComponent(id)}/advance`, branch ? { branch } : {}),
  pursueQuest: (id: string, seek: boolean) => call<QuestsResponse>('POST', `/api/quests/${encodeURIComponent(id)}/pursue`, seek ? { seek, acknowledgeRisk: true } : { seek }),
  publishQuest: (id: string) => call<QuestsResponse>('POST', `/api/quests/${encodeURIComponent(id)}/publish`, {}),
  copyNotice: (id: string) => call<QuestsResponse>('POST', `/api/quests/${encodeURIComponent(id)}/copy`, {}),
  readQuest: (id: string) => call<unknown>('POST', `/api/quests/${encodeURIComponent(id)}/read`, {}),
  takeErrand: (id: string) => call<QuestsResponse>('POST', `/api/errands/${encodeURIComponent(id)}/take`, {}),
  handErrand: (id: string) => call<QuestAdvanceResult>('POST', `/api/errands/${encodeURIComponent(id)}/hand`, {}),
  leaveErrand: (id: string) => call<QuestsResponse>('POST', `/api/errands/${encodeURIComponent(id)}/leave`, {}),
  seeQuests: () => call<unknown>('POST', '/api/quests/seen', {}),
  raid: () => call<RaidResponse>('GET', '/api/raid'),
  createRaid: (name: string) => call<RaidResponse>('POST', '/api/raid', { name }),
  joinRaid: (id: string) => call<RaidResponse>('POST', `/api/raid/${encodeURIComponent(id)}/join`, {}),
  askTown: (town: string, along: boolean) => call<RaidResponse>('POST', '/api/raid/town', { town, along }),
  leaveRaid: () => call<RaidResponse>('POST', '/api/raid/leave', {}),
  setRaidDirective: (category: DirectiveCategoryId, directiveId: string) => call<RaidResponse>('POST', '/api/raid/directive', { category, directiveId }),
  bookRaid: (startsAt: string) => call<RaidResponse>('POST', '/api/raid/book', { startsAt, acknowledgeRisk: true }),
  unbookRaid: () => call<RaidResponse>('POST', '/api/raid/unbook', {}),
  devRaidDepart: () => call<{ battleId: string }>('POST', '/api/dev/raid-depart', {}),
  setRaidPlan: (partyId: string, steps: MissionStep[] | null) => call<RaidResponse>('POST', '/api/raid/plan', { partyId, steps }),
  presets: () => call<PresetsResponse>('GET', '/api/presets'),
  createPreset: (name: string) => call<PresetsResponse>('POST', '/api/presets', { name }),
  deletePreset: (id: string) => call<PresetsResponse>('POST', `/api/presets/${encodeURIComponent(id)}/delete`, {}),
  applyPresetToParty: (presetId: string, encounterId?: string) => call<PresetApplyResult>('POST', '/api/party/preset', { presetId, encounterId }),
  applyPresetInBattle: (battleId: string, presetId: string) => call<PresetApplyResult>('POST', `/api/battles/${encodeURIComponent(battleId)}/preset`, { presetId }),
  /** `floor`: where to look for parties and people; null: the character's own, 0: every open floor */
  party: (floor: number | null = null) => call<PartyResponse>('GET', `/api/party${floor === null ? '' : `?floor=${floor}`}`),
  createParty: (name: string, role: RoleId, notice: { purpose?: PartyPurpose; entry?: PartyEntry } = {}) => call<PartyResponse>('POST', '/api/party', { name, role, ...notice }),
  postNotice: (notice: PartyNotice) => call<PartyResponse>('POST', '/api/party/notice', notice),
  askParty: (id: string, role: RoleId) => call<PartyResponse>('POST', `/api/party/${encodeURIComponent(id)}/ask`, { role }),
  invitePlayer: (name: string) => call<PartyResponse>('POST', '/api/party/invite', { name }),
  answerLetter: (id: string, answer: { accept: boolean; role?: RoleId }) => call<PartyResponse>('POST', `/api/party/letters/${encodeURIComponent(id)}/answer`, answer),
  leadParty: (memberId: string) => call<PartyResponse>('POST', '/api/party/lead', { memberId }),
  endParty: () => call<PartyResponse>('POST', '/api/party/disband', {}),
  seekParty: (seeking: { role: RoleId; purpose: PartyPurpose } | null) => call<PartyResponse>('POST', '/api/party/seek', { seeking }),
  joinParty: (id: string, role: RoleId) => call<PartyResponse>('POST', `/api/party/${encodeURIComponent(id)}/join`, { role }),
  leaveParty: () => call<PartyResponse>('POST', '/api/party/leave', {}),
  hireNpc: (npcId: string) => call<PartyResponse>('POST', '/api/party/hire', { npcId }),
  setNpcPlan: (npcId: string, plan: NpcPlan) => call<PartyResponse>('POST', '/api/party/npc-plan', { npcId, plan }),
  fieldCommand: (command: import('@aincrad/shared').FieldCommandRequest) => call<PartyResponse>('POST', '/api/party/field-command', command),
  dismissMember: (id: string) => call<PartyResponse>('POST', `/api/party/members/${encodeURIComponent(id)}/dismiss`, {}),
  setPartyRole: (role: RoleId) => call<PartyResponse>('POST', '/api/party/role', { role }),
  setPartyDirective: (category: DirectiveCategoryId, directiveId: string, encounterId?: string) =>
    call<PartyResponse>('POST', '/api/party/directive', { category, directiveId, encounterId }),
  startBattle: (encounterId: string) => call<{ battleId: string }>('POST', '/api/party/battle', { encounterId, acknowledgeRisk: true }),
  battle: (id: string, since = 0) => call<BattleView>('GET', `/api/battles/${encodeURIComponent(id)}?since=${since}`),
  battleCommand: (id: string, category: DirectiveCategoryId, directiveId: string) =>
    call<{ ok: true }>('POST', `/api/battles/${encodeURIComponent(id)}/command`, { category, directiveId }),
  battleOrder: (id: string, partyId: string, order: LiveOrder, requestId: string) =>
    call<{ seq: number; atTick: number; duplicate: boolean }>('POST', `/api/battles/${encodeURIComponent(id)}/order`, { partyId, order, requestId }),
  devBattleAdvance: (battleId: string, seconds: number) => call<{ ok: true }>('POST', '/api/dev/battle-advance', { battleId, seconds }),
  knowledge: () => call<KnowledgeResponse>('GET', '/api/knowledge'),
  knowledgeSeen: (until: string) => call<{ ok: true }>('POST', '/api/knowledge/seen', { until }),
  market: () => call<MarketResponse>('GET', '/api/market'),
  createAuction: (req: CreateAuctionRequest) => call<MarketResponse>('POST', '/api/market/auctions', req),
  bid: (id: string, amount: number) => call<MarketResponse>('POST', `/api/market/auctions/${encodeURIComponent(id)}/bid`, { amount }),
  buyout: (id: string) => call<MarketResponse>('POST', `/api/market/auctions/${encodeURIComponent(id)}/buyout`, {}),
  cancelAuction: (id: string) => call<MarketResponse>('POST', `/api/market/auctions/${encodeURIComponent(id)}/cancel`, {}),
  createInfoListing: (req: CreateInfoListingRequest) => call<MarketResponse>('POST', '/api/market/info', req),
  buyInfo: (id: string) => call<{ result: InfoPurchaseResult; market: MarketResponse }>('POST', `/api/market/info/${encodeURIComponent(id)}/buy`, {}),
  closeInfo: (id: string) => call<MarketResponse>('POST', `/api/market/info/${encodeURIComponent(id)}/close`, {}),
  me: () => call<MeResponse>('GET', '/api/me'),
  devLogin: (name: string, accessCode?: string) => call<{ ok: true }>('POST', '/api/auth/dev-login', { name, accessCode }),
  signUp: (name: string, password: string) => call<{ ok: true }>('POST', '/api/auth/register', { name, password }),
  signIn: (name: string, password: string) => call<{ ok: true }>('POST', '/api/auth/login', { name, password }),
  logout: () => call<{ ok: true }>('POST', '/api/auth/logout', {}),
  dashboard: (watch = false, after?: number) => call<DashboardResponse>('GET',
    '/api/dashboard?interest=' + (watch ? 'stage' : 'summary') + (watch && after ? '&after=' + after : '')),
  origin: () => call<OriginView>('GET', '/api/characters/origin'),
  rerollOrigin: () => call<OriginView>('POST', '/api/characters/origin', {}),
  /** `origin`: the draw on the screen, so that no other one becomes the character */
  createCharacter: (name: string, startingWeapon: string, origin: string, invite: string | null) =>
    call<DashboardResponse>('POST', '/api/characters', { name, startingWeapon, origin, ...(invite && { invite }) }),
  chooseGrowth: (choiceId: string, optionIndex: number) =>
    call<DashboardResponse>('POST', '/api/character/growth', { choiceId, optionIndex }),
  life: (action: import('@aincrad/shared').LifeAction) =>
    call<DashboardResponse>('POST', '/api/character/life', action),
  slotSkill: (skillId: string, slot: number | null) =>
    call<DashboardResponse>('POST', '/api/character/skills/slot', { skillId, slot }),
  startTraining: (skillId: string, opponentWeapon?: WeaponType, swordSkillId?: string) =>
    call<DashboardResponse>('POST', '/api/activity/start', { type: 'training', skillId, opponentWeapon, swordSkillId }),
  startHunting: (areaId: string, policy: HuntingPolicy, acknowledgeRisk: boolean) =>
    call<DashboardResponse>('POST', '/api/activity/start', { type: 'hunting', areaId, policy, acknowledgeRisk }),
  huntingAreas: () => call<HuntingAreasResponse>('GET', '/api/hunting/areas'),
  floors: () => call<FloorsResponse>('GET', '/api/floors'),
  travel: (floor: number) => call<DashboardResponse>('POST', '/api/travel', { floor }),
  shop: () => call<ShopResponse>('GET', '/api/shop'),
  /** `price`: the one on the screen; the shop never takes more */
  buy: (itemId: string, quantity: number, price: number, request?: string) => call<DashboardResponse>('POST', '/api/shop/buy', { itemId, quantity, price, request }),
  worldNews: () => call<WorldNewsResponse>('GET', '/api/world/news'),
  works: () => call<WorksResponse>('GET', '/api/world/works'),
  giveToWork: (id: string, give: { amount?: number; way?: string; request?: string }) => call<WorkGivenResponse>('POST', `/api/world/works/${encodeURIComponent(id)}`, give),
  decideChest: (id: string, go: boolean) => call<DashboardResponse>('POST', `/api/chests/${encodeURIComponent(id)}`, go ? { go, acknowledgeRisk: true } : { go }),
  seekBeast: (id: string, seek: boolean) => call<DashboardResponse>('POST', `/api/beasts/${encodeURIComponent(id)}`, seek ? { seek, acknowledgeRisk: true } : { seek }),
  takeThanks: (id: string) => call<{ dashboard: DashboardResponse; rewardKo: string }>('POST', '/api/world/thanks', { id }),
  sell: (inventoryId: string, quantity: number, request?: string) => call<DashboardResponse>('POST', '/api/shop/sell', { inventoryId, quantity, request }),
  basicWeapon: () => call<DashboardResponse>('POST', '/api/inventory/basic-weapon', {}),
  repair: (inventoryId: string) => call<DashboardResponse>('POST', '/api/inventory/repair', { inventoryId }),
  equip: (inventoryId: string) => call<DashboardResponse>('POST', '/api/inventory/equip', { inventoryId }),
  unequip: (slot: 'weapon' | 'armor') => call<DashboardResponse>('POST', '/api/inventory/unequip', { slot }),
  acknowledgeDeath: () => call<DashboardResponse>('POST', '/api/death/acknowledge', {}),
  walkTo: (town: string, policy: HuntingPolicy, acknowledgeRisk: boolean) =>
    call<DashboardResponse>('POST', '/api/activity/start', { type: 'travel', town, policy, acknowledgeRisk }),
  /** training and work end at once; a hunt turns home, to the nearest known town or the one named */
  /** stand before the rock of a story and strike it with bare hands (A69) */
  strikeRock: (questId: string) => call<DashboardResponse>('POST', '/api/activity/start', { type: 'strike', questId }),
  stopActivity: (town?: string) => call<DashboardResponse>('POST', '/api/activity/stop', { town }),
  updateHuntPolicy: (policy: HuntingPolicy, saveOnly = false, acknowledgeRisk = false) => call<DashboardResponse>('POST', '/api/hunting/policy', { policy, acknowledgeRisk, saveOnly }),
  away: () => call<{ away: AwayView | null }>('GET', '/api/away').then((r) => r.away),
  awayRead: () => call<DashboardResponse>('POST', '/api/away/read', {}),
  devAdvance: (minutes: number) => call<DashboardResponse>('POST', '/api/dev/advance', { minutes }),
};

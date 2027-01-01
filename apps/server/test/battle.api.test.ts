import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { BattleView, DashboardResponse, PartyResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { inventoryItems, accountKnowledge, battles, characters, parties } from '../src/db/schema.ts';
import { launch } from '../src/services/battle.ts';
import { grantItem } from '../src/services/inventory.ts';
import { DEFAULT_POLICY, strainPercent } from '@aincrad/game-engine';
import { getEncounter } from '@aincrad/game-data';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);

let t = new Date('2026-12-01T00:00:00Z').getTime();
const advanceSec = (s: number) => { t += s * 1000; };

let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 16), startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const dash = async () => (await get('/api/dashboard')).json() as DashboardResponse;
  const party = async (enc?: string) => (await get(`/api/party${enc ? `?encounter=${enc}` : ''}`)).json() as PartyResponse;
  const d = await dash();
  const [row] = await handle.db.select().from(characters).where(eq(characters.id, d.character!.id));
  return { get, post, dash, party, characterId: d.character!.id, accountId: row!.accountId };
}

/** A companion that is or was in the player's party: all of it is known. */
const acquainted = (r: PartyResponse, id: string) => {
  const n = r.npcs.find((x) => x.id === id)!;
  if (!n.known) throw new Error(`${id} is a stranger`);
  return n;
};

describe('parties', () => {
  it('delegates only field command, keeps consent personal, and gates full rewrites by leadership', async () => {
    const owner = await player('fieldLead'), member = await player('fieldMember');
    const url = '/api/party/field-command';
    await owner.post('/api/party', { name: '지휘실', role: 'striker' });
    const pid = (await owner.party()).party!.id;
    await member.post('/api/party/' + pid + '/join', { role: 'support' });
    const npcId = 'npc-tank-1';
    await owner.post('/api/party/hire', { npcId });
    await owner.post('/api/party/hire', { npcId: 'npc-striker-1' });
    const plan = { delayMs: 0, steps: ['basic'] };
    const submit = () => owner.post('/api/party/npc-plan', {npcId, plan});
    expect((await submit()).json().error).toBe('leadership_required');
    await handle.db.update(characters).set({ familiarity: { weapons: {}, patterns: {},
      abilityPractice: { leadership: { value: 2, encounters: 12 } } } }).where(eq(characters.id, owner.characterId));
    expect((await submit()).statusCode).toBe(200);
    expect((await owner.post(url, { action:'reset', npcId })).statusCode).toBe(200);
    const hired = acquainted(await owner.party(), npcId);
    expect(hired.plan).toEqual(hired.ownPlan);
    expect((await member.post(url, {action:'appoint', npcId})).json().error).toBe('not_leader');
    expect((await owner.post(url, {action:'appoint', npcId:'npc-striker-1'})).json().error).toBe('leadership_required');
    expect((await owner.post(url, {action:'appoint', npcId})).statusCode).toBe(200);
    expect((await member.party()).party!.fieldSuggestion).toMatchObject({ npcId, reply:null, position:'rear' });
    expect((await member.post(url, { action:'reply', npcId, accept:true })).statusCode).toBe(200);
    expect((await owner.post(url, { action:'reply', npcId, accept:false })).statusCode).toBe(200);
    expect((await owner.party()).party!.fieldSuggestion?.reply).toBe('declined');
    expect((await member.party()).party!.fieldSuggestion?.reply).toBe('accepted');
    expect((await owner.party()).party!.isLeader).toBe(true);
    await owner.post(url, {action:'appoint', npcId:null});
    expect((await member.party()).party!.fieldSuggestion).toBeUndefined();
    await owner.post(url, {action:'appoint', npcId});
    expect((await member.party()).party!.fieldSuggestion?.reply).toBeNull();
  });
  it('uses the member’s own saved threshold and charges exactly one crystal across replay reads', async () => {
    const p = await player('crystalTrip');
    await p.post('/api/party', { name: '귀환', role: 'striker' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.characterId));
    const hp = Math.floor((await p.dash()).character!.maxHp * 0.8);
    await handle.db.update(characters).set({ hp, huntingPolicy: { ...DEFAULT_POLICY, crystalAt: 85 } })
      .where(eq(characters.id, p.characterId));
    const id = await handle.db.transaction(async tx => {
      await grantItem(tx, p.characterId, 'teleportCrystal', 2);
      return launch(tx, p.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t));
    });
    advanceSec(4);
    for (let read = 0; read < 2; read++) {
      const replay = (await p.get('/api/battles/' + id)).json() as BattleView;
      expect(replay.events.find(e => e.k === 'crystal')).toMatchObject({ t: 0, until: 20 });
      expect(replay.events.find(e => e.k === 'teleport')).toMatchObject({ t: 20 });
      expect((await p.dash()).character!.inventory.find(i => i.itemId === 'teleportCrystal')?.quantity).toBe(1);
    }
  });

  it('locks the exact weapon through battle, applies wear once and keeps item ids out of replay', async () => {
    const p = await player('raidWear');
    await p.post('/api/party', { name: '교차', role: 'striker' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.characterId));
    const weapon = (await p.dash()).character!.inventory.find(i => i.weapon)!;
    const id = await handle.db.transaction(tx => launch(tx, p.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
    const [battle] = await handle.db.select().from(battles).where(eq(battles.id, id));
    const init = battle!.init;
    const hero = init.combatants[0]!, enemy = init.combatants[1]!;
    expect(hero.weaponId).toBe(weapon.id);
    expect(hero.weaponDurability).toBe(100);
    // Align both preparations deterministically and end the fight on the first contact.
    init.combatants = [hero, enemy];
    init.tactics[team!.id]!.swordSkill = 'aggressive';
    hero.skills[0]!.startupMs = 400;
    Object.assign(enemy, { pos: { ...hero.pos }, hp: 1, evade: 0, atk: 2, abilities: [] });
    await handle.db.update(battles).set({ init }).where(eq(battles.id, id));
    expect((await p.post('/api/inventory/repair', { inventoryId: weapon.id })).json().error).toBe('in_battle');
    expect((await p.post('/api/inventory/unequip', { slot: 'weapon' })).json().error).toBe('in_battle');
    advanceSec(8);
    const replay = await p.get('/api/battles/' + id);
    expect(replay.body).not.toContain(weapon.id);
    // combat-1.4: the blades meet once; the enemy's blow is resolved once for those who met it (a clash of one here)
    const evs = (replay.json() as BattleView).events;
    expect(evs.filter(e => e.k === 'hit' && e.res === 'clash')).toHaveLength(1);
    expect(evs.filter(e => e.k === 'guardClash')).toHaveLength(1);
    await p.get('/api/battles/' + id);
    expect((await p.dash()).character!.inventory.find(i => i.id === weapon.id)!.weapon?.durability).toBe(99);
  });

  it('a strained fighter comes to it weaker in everything, and one who has slept it off does not (A88)', async () => {
    const p = await player('raidWeary');
    await p.post('/api/party', { name: '지침', role: 'striker' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.characterId));
    const [row] = await handle.db.select().from(characters).where(eq(characters.id, p.characterId));
    const fighter = async (psyche?: { stress: number; safeSince?: number }) => {
      await handle.db.update(characters).set({ familiarity: { ...row!.familiarity, psyche } }).where(eq(characters.id, p.characterId));
      const id = await handle.db.transaction((tx) => launch(tx, p.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
      const [b] = await handle.db.select().from(battles).where(eq(battles.id, id));
      await handle.db.delete(battles).where(eq(battles.id, id));
      return b!.init.combatants[0]!;
    };
    const calm = await fighter(), worn = await fighter({ stress: 75 }), k = 1 - strainPercent(75) / 100;
    expect(worn.atk).toBeCloseTo(calm.atk * k);
    expect(worn.attributes!.agility).toBeCloseTo(calm.attributes!.agility * k);
    expect(worn.maxHp).toBe(calm.maxHp);
    expect((await fighter({ stress: 75, safeSince: t - 4 * 3_600_000 })).atk).toBe(calm.atk);
    // it is the fight that is weaker, not the character
    expect((await p.dash()).character!.attributes).toEqual(row!.attributes);
  });

  it('a weapon that breaks in battle is gone, and the one drawn is in hand afterwards (A58)', async () => {
    const p = await player('raidBreaks');
    await p.post('/api/party', { name: '파손', role: 'striker' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.characterId));
    const weapon = (await p.dash()).character!.inventory.find((i) => i.weapon)!;
    await handle.db.update(inventoryItems).set({ durability: 1 }).where(eq(inventoryItems.id, weapon.id));
    await handle.db.transaction((tx) => grantItem(tx, p.characterId, 'smallSword', 1));
    const spare = (await p.dash()).character!.inventory.find((i) => i.weapon && i.id !== weapon.id)!;
    const id = await handle.db.transaction((tx) => launch(tx, p.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
    const [battle] = await handle.db.select().from(battles).where(eq(battles.id, id));
    const init = battle!.init, hero = init.combatants[0]!, enemy = init.combatants[1]!;
    expect(hero.hands).toHaveLength(2);
    expect(hero.hands!.at(-1)).toMatchObject({ bare: true, skills: [] });
    init.combatants = [hero, enemy];
    init.tactics[team!.id]!.swordSkill = 'aggressive';
    hero.skills[0]!.startupMs = 400;
    Object.assign(enemy, { pos: { ...hero.pos }, hp: 1, evade: 0, atk: 2, abilities: [] });
    await handle.db.update(battles).set({ init }).where(eq(battles.id, id));
    advanceSec(8);
    const replay = await p.get('/api/battles/' + id);
    expect((replay.json() as BattleView).events.filter((e) => e.k === 'broke')).toMatchObject([{ u: hero.id, res: 'spare' }]);
    expect(replay.body).not.toContain(spare.id);
    const inv = (await p.dash()).character!.inventory;
    expect(inv.some((i) => i.id === weapon.id)).toBe(false);
    expect(inv.find((i) => i.equippedSlot === 'weapon')?.id).toBe(spare.id);
  });

  it('identifies hired adventurers by catalogue ID and saves only the leader’s valid timetable', async () => {
    const p = await player('npcPlan1');
    const other = await player('npcPlan2');
    const npcId = 'npc-tank-1';
    const plan = { delayMs: 1000, steps: ['slant', 'basic', 'vertical'] };
    const url = '/api/party/npc-plan';
    await p.post('/api/party', { name: '시간표', role: 'striker' });
    const pid = (await p.party()).party!.id;
    await other.post(`/api/party/${pid}/join`, { role: 'striker' });
    expect((await p.post(url, { npcId, plan })).statusCode).toBe(404);
    await p.post('/api/party/hire', { npcId });
    const list = (await p.party()).npcs;
    expect(list.filter((n) => n.hired).map((n) => n.id)).toEqual([npcId]);
    expect((await other.post(url, { npcId, plan })).json().error).toBe('not_leader');
    expect((await p.post(url, { npcId, plan: { ...plan, delayMs: 123 } })).statusCode).toBe(400);
    expect((await p.post(url, { npcId, plan: { ...plan, steps: ['slant', 'basic', 'horizontal'] } })).json().error).toBe('sword_skill_unavailable');
    expect((await p.post(url, { npcId, plan })).statusCode).toBe(200);
    const saved = await p.party();
    expect(acquainted(saved, npcId).plan).toEqual(plan);
    const member = saved.party!.members.find((m) => m.npcId === npcId)!;
    expect(member.id).not.toBe(npcId);
    expect((await p.post(`/api/party/members/${member.id}/dismiss`)).statusCode).toBe(200);
    expect((await p.party()).npcs.some((n) => n.hired)).toBe(false);
    expect((await p.post('/api/party/hire', { npcId })).statusCode).toBe(200);
    expect(acquainted(await p.party(), npcId).plan.delayMs).toBe(0);
  });

  it('forms a party with NPC adventurers; knowledge-gated directives stay locked', async () => {
    const p = await player('pt1');
    expect((await p.post('/api/party', { name: '선발대', role: 'striker' })).statusCode).toBe(200);
    expect((await p.post('/api/party', { name: '둘째', role: 'tank' })).json().error).toBe('already_in_party');
    await p.post('/api/party/hire', { npcId: 'npc-tank-1' });
    const res = (await (await p.post('/api/party/hire', { npcId: 'npc-support-1' })).json()) as PartyResponse;
    expect(res.party!.members.map((m) => m.role).sort()).toEqual(['striker', 'support', 'tank']);
    // what each of them asks follows its strength: Lv 3 with 60 and with 52 proficiency, the second one a helper (A53)
    expect(res.party!.members.map((m) => m.fee).filter((f) => f !== null)).toEqual([35, 30]);
    expect(res.party!.totalFee).toBe(65);

    // encounter list names nothing unseen
    const view = await p.get('/api/party?encounter=f1-e3');
    expect(view.body).not.toContain('코볼트');
    expect(view.body).not.toContain('ruinKobold');
    const enc = (view.json() as PartyResponse).encounters.find((e) => e.id === 'f1-e3')!;
    expect(enc.enemies).toHaveLength(0);
    expect(enc.unknownEnemies).toBe(3);
    const offense = (view.json() as PartyResponse).party!.directives.find((d) => d.category === 'offense')!;
    const cautious = offense.options.find((o) => o.id === 'cautious')!;
    expect(cautious.locked).toBe(true);
    expect(cautious.requirements[0]!.labelKo).toContain('아직 확인하지 못한 몬스터');
    expect((await p.post('/api/party/directive', { category: 'offense', directiveId: 'cautious', encounterId: 'f1-e3' })).json().error).toBe('directive_locked');
    expect((await p.post('/api/party/directive', { category: 'defense', directiveId: 'guard' })).statusCode).toBe(200);

    // with knowledge the directive opens
    await handle.db.insert(accountKnowledge).values({ accountId: p.accountId, fragmentId: 'monster:ruinKoboldTrooper:interval', observations: 9, confidence: 'inferred', source: 'test' });
    const unlocked = (await p.party('f1-e3')).party!.directives.find((d) => d.category === 'offense')!.options.find((o) => o.id === 'cautious')!;
    expect(unlocked.locked).toBe(false);
  });

  it('a party fights by hunting together: no separate skirmish, and every member shows its field timeline (A32)', async () => {
    const leader = await player('bt1');
    const member = await player('bt2');
    await leader.post('/api/party', { name: '토벌대', role: 'striker' });
    const pid = (await leader.party()).party!.id;
    expect((await member.post(`/api/party/${pid}/join`, { role: 'tank' })).statusCode).toBe(200);
    await leader.post('/api/party/hire', { npcId: 'npc-striker-1' });
    expect((await leader.post('/api/party/battle', { encounterId: 'f1-e1', acknowledgeRisk: true })).json().error).toBe('hunt_together');
    expect((await leader.post('/api/party/battle', { encounterId: 'f1-boss', acknowledgeRisk: true })).json().error).toMatch(/raid_required|not_found/);

    const view = (await leader.party()).party!;
    const me = view.members.find((m) => m.isMe)!;
    const mate = view.members.find((m) => m.kind === 'player' && !m.isMe)!;
    const npc = view.members.find((m) => m.npcId === 'npc-striker-1')!;
    // a striker leads, a tank anchors, a hired striker takes over as the pivot
    expect([me.timeline!.position, mate.timeline!.position, npc.timeline!.position]).toEqual(['vanguard', 'anchor', 'pivot']);
    expect(npc.timeline!.openMs).toBe(600);
    expect(npc.timeline!.weapon).toBe('rapier');
    expect(npc.timeline!.steps.length).toBeGreaterThan(0);
    for (const step of npc.timeline!.steps) expect(step.ms).toBeGreaterThan(0);
    expect(mate.timeline!.style).toBe('swordShield');

    // the leader sets the companion's style, position and a six-step timeline with a hold
    const plan = { delayMs: 0, steps: ['linear', 'wait', 'basic', 'rapierTwinThrust', 'basic', 'basic'], style: 'rapierFlurry', position: 'flank' as const };
    expect((await leader.post('/api/party/npc-plan', { npcId: 'npc-striker-1', plan })).statusCode).toBe(200);
    expect((await leader.post('/api/party/npc-plan', { npcId: 'npc-striker-1', plan: { ...plan, style: 'swordShield' } })).statusCode).toBe(400);
    const after = (await leader.party()).party!.members.find((m) => m.npcId === 'npc-striker-1')!.timeline!;
    expect(after.position).toBe('flank');
    expect(after.openMs).toBe(1000);
    expect(after.steps.map((x) => x.kind)).toEqual(['skill', 'wait', 'basic', 'skill', 'basic', 'basic']);
  });

  it('outsiders cannot view a battle that does not exist for them', async () => {
    const outsider = await player('bt5');
    expect((await outsider.get('/api/battles/00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
  });
});

describe('a battle being watched', () => {
  it('is read from the database once, not with every question of everybody who watches; each still gets their own view', async () => {
    const lead = await player('watchLead'), mate = await player('watchMate'), outsider = await player('watchOut');
    await lead.post('/api/party', { name: '관전', role: 'striker' });
    const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, lead.characterId));
    await mate.post(`/api/party/${team!.id}/join`, { role: 'support' });
    const id = await handle.db.transaction((tx) => launch(tx, lead.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
    const [battle] = await handle.db.select().from(battles).where(eq(battles.id, id));
    const { init } = battle!;
    for (const c of init.combatants) Object.assign(c, { hp: 50_000, maxHp: 50_000 }); // nobody falls in these few seconds
    await handle.db.update(battles).set({ init }).where(eq(battles.id, id));
    const url = `/api/battles/${id}`;
    const view = async (p: typeof lead) => (await p.get(url)).json() as BattleView;
    advanceSec(1);
    expect((await view(lead)).status).toBe('running');

    const select = vi.spyOn(handle.db, 'select');
    try {
      for (let second = 0; second < 3; second++) {
        advanceSec(1);
        for (const [p, isLeader] of [[lead, true], [mate, false]] as const) {
          select.mockClear();
          expect(await view(p)).toMatchObject({ status: 'running', isLeader, partyId: team!.id });
          // who asks and the battle as it stands; when a technique was announced, what the viewer knew of it (two questions)
          expect(select.mock.calls.length).toBeLessThanOrEqual(4);
          expect(select.mock.calls.some(([fields]) => fields && 'init' in fields)).toBe(false);
        }
      }
    } finally {
      select.mockRestore();
    }
    // what is remembered of a battle is for those who were in it
    expect((await outsider.get(url)).statusCode).toBe(404);

    // and a battle that was written to is read again
    await handle.db.update(battles).set({ init: { ...init, maxTicks: 777 } }).where(eq(battles.id, id));
    expect((await view(mate)).maxTicks).toBe(777);
  });
});

describe('rate limit', () => {
  it('counts signed-in clients separately even from one IP', async () => {
    const a = await player('rl1');
    const b = await player('rl2');
    let ra = 0;
    for (let i = 0; i < 20; i++) ra = Number((await a.get('/api/party')).headers['x-ratelimit-remaining']);
    const rb = Number((await b.get('/api/party')).headers['x-ratelimit-remaining']);
    // with a shared per-IP budget rb would be ra − 1; per account, b still has nearly all of its own
    expect(rb).toBeGreaterThan(ra + 10);
  });
});

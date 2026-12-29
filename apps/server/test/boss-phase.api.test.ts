import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { ABILITY_SHAPES, BOSS_PATTERNS, MONSTERS, bossPhases } from '@aincrad/game-data';
import { confidenceFor, monsterCombatant, runCombat } from '@aincrad/game-engine';
import { ko, type BattleView, type InfoPurchaseResult, type KnowledgeResponse, type MarketResponse, type RaidResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { accountKnowledge, battles, characterQuests, characters } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { addObservations } from '../src/services/knowledge.ts';

/**
 * A floor boss changes as its health falls. Whoever saw it change finds it again in the archive before the next raid;
 * whoever did not gets no trace of it: no slot, no count, no name.
 */
const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
let t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

const LORD = MONSTERS.koboldLord!;
const PHASES = bossPhases(LORD);
const fact = (rest: string) => `monster:koboldLord:${rest}`;
/** all there is to know of this boss but how it changes */
const REST = Object.fromEntries([
  'sighted', 'habitat:f1-labyrinth-outskirts', 'attack', 'interval', 'defense', 'pursuit', 'affinity:slash', 'affinity:thrust', 'drop:koboldScrap',
  ...LORD.abilities.map((a) => `ability:${a.id}`), ...BOSS_PATTERNS.koboldLord!.map((p) => `ability:${p.id}`),
].map((rest) => [fact(rest), 30]));
/** whatever would tell that it changes at all */
const TRACES = ['phase', ko.knowledge.slot.phase, ...Object.values(ko.knowledge.value.phaseSeen), ...PHASES.flatMap((p) => [p.nameKo, p.factKo])];

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  await handle.db.update(characters).set({ level: 6, col: 100 }).where(eq(characters.id, ch!.id));
  const learn = (counts: Record<string, number>) => handle.db.transaction((tx) => addObservations(tx, ch!.accountId, counts, 'battle', new Date(t)));
  /** the archive as sent, the boss's entry in it, and the slots that tell how it changes */
  const archive = async () => {
    const { body } = await get('/api/knowledge');
    const lord = (JSON.parse(body) as KnowledgeResponse).monsters.find((m) => m.id === 'koboldLord')!;
    return { body, lord, phases: lord.slots.filter((s) => s.category === 'phase') };
  };
  return { get, post, learn, archive, id: ch!.id, accountId: ch!.accountId };
}

describe('how a boss changes, in the archive', () => {
  it('leaves no trace for an account that has not seen it, however well it knows the boss', async () => {
    const p = await player('PhUnseen');
    await p.learn(REST);
    const before = await p.archive();
    for (const trace of TRACES) expect(before.body).not.toContain(trace);
    // Seeing it adds slots of its own and alters nothing else: the entry had not hinted at them by its shape either.
    await p.learn(Object.fromEntries(PHASES.map((ph) => [fact(`phase:${ph.id}`), 1])));
    const after = await p.archive();
    expect(after.phases).toHaveLength(PHASES.length);
    expect(after.lord.slots.filter((s) => s.category !== 'phase')).toEqual(before.lord.slots);
  });

  it.each([
    ['guardsFirst', '근위병 호출 · 전투 초반',
      '근위병 호출 — 체력이 4분의 3쯤 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.',
      '근위병 호출 — 체력이 75% 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다. (한 번에 3명)'],
    ['guards', '근위병 호출 · 전투 중반',
      '근위병 호출 — 체력이 절반쯤 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.',
      '근위병 호출 — 체력이 50% 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다. (한 번에 3명)'],
    ['guardsLast', '근위병 호출 · 전투 후반',
      '근위병 호출 — 체력이 4분의 1쯤 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.',
      '근위병 호출 — 체력이 25% 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다. (한 번에 3명)'],
    ['weapon', '무기 교체 · 전투 후반',
      '무기 교체 — 체력이 4분의 1쯤 남으면 도끼와 방패를 버리고 한 손에 창을 든다. 공격 간격이 짧아진다.',
      '무기 교체 — 체력이 25% 남으면 도끼와 방패를 버리고 한 손에 창을 든다. 공격 간격이 짧아진다.'],
  ])('%s: seen once, a few times, often, it is told ever more exactly, and never tells of another', async (id, observed, inferred, verified) => {
    const p = await player(`Ph${id}`);
    await p.learn({ [fact('sighted')]: 1 });
    const { nameKo } = PHASES.find((ph) => ph.id === id)!;
    for (const [state, valueKo, more, total] of [['observed', observed, 1, 1], ['inferred', inferred, 2, 3], ['verified', verified, 7, 10]] as const) {
      await p.learn({ [fact(`phase:${id}`)]: more });
      const { body, phases } = await p.archive();
      // its place among all of them would say how many are still to be seen
      expect(phases).toEqual([{ key: 'phase-0', category: 'phase', labelKo: '단계 변화', state, valueKo, observations: total, isNew: true, effectKo: null }]);
      for (const other of PHASES) if (other.nameKo !== nameKo) expect(body).not.toContain(other.nameKo);
      // nor does it send what no fight shows: ids, multipliers, thresholds as they are stored
      expect(body).not.toMatch(/guards|weapon|atHp|Mult|1\.15|0\.75|0\.5|0\.25/);
    }
  });

  it('numbers several among those seen, in the order they come, and names a new attack only to whoever knows it', async () => {
    const p = await player('PhSome');
    await p.learn({ [fact('sighted')]: 1, [fact('phase:weapon')]: 10, [fact('phase:guards')]: 1 });
    let { body, phases } = await p.archive();
    expect(phases.map((s) => [s.key, s.valueKo!.split(' ')[0], s.state])).toEqual([['phase-0', '근위병', 'observed'], ['phase-1', '무기', 'verified']]);
    expect(body).not.toContain('도약');
    await p.learn({ [fact('ability:lordLeap')]: 1 });
    ({ body, phases } = await p.archive());
    expect(phases[1]!.valueKo).toMatch(/공격 간격이 짧아진다\. \(새 공격: 도약 내려찍기\)$/);
  });

  it('has a place for every change a fight can record, today and under older rules, and words that keep to that change', () => {
    for (const m of Object.values(MONSTERS).filter((x) => x.phases || x.raidWaves)) {
      const told = bossPhases(m);
      const met = (raidPacing: boolean) => monsterCombatant(m, 'boss', { x: 0, y: 0 }, ABILITY_SHAPES, { raidPacing }).phases!.map((p) => p.id);
      expect(told.map((p) => p.id)).toEqual(met(true));
      expect(met(false).filter((id) => !told.some((p) => p.id === id))).toEqual([]);
      // when it comes is told by how well it is known, never by the text
      for (const p of told) expect(p.factKo).not.toMatch(/체력|분의|%|때마다/);
    }
  });
});

describe('how a boss changes, on the market', () => {
  it('is counted, sold and capped like the rest of what is known of the boss, and shown as changed after the purchase', async () => {
    const seller = await player('PhSeller'), buyer = await player('PhBuyer');
    await seller.learn({ [fact('sighted')]: 1, [fact('phase:guardsFirst')]: 12, [fact('phase:weapon')]: 1, [fact('ability:lordCrusher')]: 3, [fact('ability:lordSlash')]: 5 });
    await buyer.learn({ [fact('sighted')]: 1, [fact('phase:weapon')]: 2 });
    expect(((await seller.get('/api/market')).json() as MarketResponse).sellableSubjects).toContainEqual({ kind: 'monster', id: 'koboldLord', nameKo: LORD.nameKo, fragments: 5 });
    const listed = (await seller.post('/api/market/info', { subjectKind: 'monster', subjectId: 'koboldLord', price: 9 })).json() as MarketResponse;
    const id = listed.myInfoListings[0]!.id;

    // before the purchase: how much of it is new, nothing of what it is
    const offer = await buyer.get('/api/market');
    expect((offer.json() as MarketResponse).infoListings.find((l) => l.id === id)).toMatchObject({ offered: 5, alreadyKnown: 2, newCount: 3, upgrades: 0, pricePerNew: 3 });
    for (const trace of TRACES) expect(offer.body).not.toContain(trace);
    expect((await buyer.archive()).phases).toHaveLength(1);

    const { result } = (await buyer.post(`/api/market/info/${id}/buy`)).json() as { result: InfoPurchaseResult };
    expect(result).toMatchObject({ newFragments: 3, upgraded: 0 });
    // the guards come before the weapon it already knew, and only what the purchase brought is marked
    expect(result.monster!.slots.filter((s) => s.category === 'phase').map((s) => [s.key, s.state, s.observations])).toEqual([['phase-0', 'inferred', 9], ['phase-1', 'observed', 2]]);
    const marked = result.monster!.slots.filter((s) => result.changed.includes(s.key));
    expect(marked.map((s) => s.valueKo!.split(' — ')[0])).toEqual(['도끼 휘두르기', '대지 가르기', '근위병 호출']);
    expect(result.changed).toHaveLength(marked.length);
    // heard, not seen: a purchase stops short of certainty
    const [row] = await handle.db.select().from(accountKnowledge).where(and(eq(accountKnowledge.accountId, buyer.accountId), eq(accountKnowledge.fragmentId, fact('phase:guardsFirst'))));
    expect(row).toMatchObject({ observations: 9, confidence: 'inferred', source: 'trade' });
    expect((await buyer.post(`/api/market/info/${id}/buy`)).json().error).toBe('nothing_new');
  });

  it('marks a change the buyer had seen and now knows better', async () => {
    const seller = await player('PhSurer'), buyer = await player('PhOnce');
    await seller.learn({ [fact('sighted')]: 1, [fact('phase:guards')]: 4 });
    await buyer.learn({ [fact('sighted')]: 1, [fact('phase:guards')]: 1 });
    const { myInfoListings } = (await seller.post('/api/market/info', { subjectKind: 'monster', subjectId: 'koboldLord', price: 4 })).json() as MarketResponse;
    const { result } = (await buyer.post(`/api/market/info/${myInfoListings[0]!.id}/buy`)).json() as { result: InfoPurchaseResult };
    expect(result).toMatchObject({ newFragments: 0, upgraded: 1, changed: ['phase-0'] });
  });
});

describe('how a boss changes, after a raid', () => {
  it('is in the archive of those who were there, as far as the fight went, and of nobody else', async () => {
    const lead = await player('PhLead'), away = await player('PhAway');
    await away.learn({ [fact('sighted')]: 1 });
    const heard = (await away.archive()).body;
    for (const trace of TRACES) expect(heard).not.toContain(trace);

    await lead.post('/api/party', { name: '관측조', role: 'striker' });
    await lead.post('/api/party/hire', { npcId: 'npc-tank-1' });
    await handle.db.insert(characterQuests).values({ characterId: lead.id, questId: 'f1-strategy', step: 'report', status: 'done', startedAt: new Date(t), updatedAt: new Date(t) });
    expect((await lead.post('/api/raid', { name: '관측대' })).statusCode).toBe(200);
    const { timetable } = (await lead.get('/api/raid')).json() as RaidResponse;
    expect((await lead.post('/api/raid/book', { startsAt: timetable!.from, acknowledgeRisk: true })).statusCode).toBe(200);
    t = Date.parse(timetable!.from);
    const battleId = ((await lead.get('/api/raid')).json() as RaidResponse).raid!.battleId!;

    // A boss one blow away from its first change and far too hardy for the second, fought for a minute by two who last.
    const [battle] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
    const { init } = battle!;
    for (const c of init.combatants) {
      if (c.side === 'ally') Object.assign(c, { hp: 50_000, maxHp: 50_000 });
      if (c.monsterId === 'koboldLord') Object.assign(c, { hp: 300_001, maxHp: 400_000 });
    }
    init.maxTicks = 600;
    const changesSeen = () => Object.entries(runCombat(init, [], init.maxTicks).state.observations).filter(([id]) => id.includes(':phase:'));
    // (another seed: the server already holds the first ticks of the battle as it was; and one with which the two land a
    // blow in that minute, as they do in all but one battle of two hundred)
    do init.seed += 1; while (!changesSeen().length);
    await handle.db.update(battles).set({ init }).where(eq(battles.id, battleId));
    t += 120_000;
    const end = (await lead.get(`/api/battles/${battleId}`)).json() as BattleView;
    expect(end.status).not.toBe('running');

    const { observations } = runCombat(init, [], init.maxTicks).state;
    expect(changesSeen()).toEqual([[fact('phase:guardsFirst'), 1]]);
    const told = await lead.archive();
    expect(told.phases).toMatchObject([{ key: 'phase-0', state: 'observed', valueKo: '근위병 호출 · 전투 초반', observations: 1, isNew: true }]);
    expect(told.body).not.toContain('무기 교체');
    // its ordinary swing, which a raid records under a name of its own, is what the slot for its ordinary attack tells of
    const swings = observations[fact('ability:lordSlash')]!;
    expect(observations[fact('attack')]).toBeUndefined();
    expect(told.lord.slots.find((s) => s.key === 'attack')).toMatchObject({
      labelKo: '기본 공격', state: confidenceFor(fact('ability:lordSlash'), swings), valueKo: expect.stringMatching(/^도끼 휘두르기/), observations: swings, isNew: true,
    });
    // the one who stayed away: the very same answer as before the raid
    const timeless = (body: string) => body.replace(/"asOf":"[^"]+"/, '');
    expect(timeless((await away.archive()).body)).toBe(timeless(heard));

    // it stays with the account when the character is gone
    await handle.db.update(characters).set({ status: 'dead', diedAt: new Date(t) }).where(eq(characters.id, lead.id));
    expect((await lead.archive()).phases).toEqual(told.phases);
  });
});

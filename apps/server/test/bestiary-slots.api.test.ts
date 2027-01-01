import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { ABILITY_SHAPES, BOSS_BASICS, BOSS_PATTERNS, MONSTERS, bossPhases, type MonsterDef } from '@aincrad/game-data';
import { monsterCombatant } from '@aincrad/game-engine';
import type { InfoPurchaseResult, KnowledgeResponse, MarketResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { characters } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { addObservations } from '../src/services/knowledge.ts';
import { monsterView } from '../src/services/knowledgeViews.ts';

/**
 * What a slot of the bestiary gives away. A floor boss's ordinary swing is told to whoever met it and to nobody else (that a
 * real raid leads there: boss-phase.api.test.ts), and the key of a slot never says how many the account has yet to earn.
 */
const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const now = new Date('2026-12-01T00:00:00Z');
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;

beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => now });
});
afterAll(async () => { await app.close(); await handle.close(); });

const LORD = MONSTERS.koboldLord!;
const SWING = BOSS_BASICS.koboldLord!;
const counts = (seen: Record<string, number>) => Object.fromEntries(Object.entries(seen).map(([rest, n]) => [`monster:koboldLord:${rest}`, n]));

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  await handle.db.update(characters).set({ col: 100 }).where(eq(characters.id, ch!.id));
  /** what the account sees of the boss */
  const learn = (seen: Record<string, number>) => handle.db.transaction((tx) => addObservations(tx, ch!.accountId, counts(seen), 'battle', now));
  /** the archive as sent, the boss's slots in it, and the one for its ordinary attack */
  const archive = async () => {
    const { body } = await get('/api/knowledge');
    const { slots } = (JSON.parse(body) as KnowledgeResponse).monsters.find((m) => m.id === 'koboldLord')!;
    return { body, slots, attack: slots.find((s) => s.key === 'attack')! };
  };
  return { get, post, learn, archive };
}

/** the slots of somebody who has seen a monster and these facts of it, once each */
const slotsOf = (m: MonsterDef, facts: string[]) => monsterView(m, new Map(['sighted', ...facts].map((rest) =>
  [`monster:${m.id}:${rest}`, { observations: 1, confidence: 'observed' as const, changedAt: now, acquiredAt: now, source: 'battle' }])), null).slots;

describe("a floor boss's ordinary swing", () => {
  /** whatever would tell of it */
  const TRACES = [SWING.id, SWING.nameKo, SWING.factKo];
  const UNKNOWN = { key: 'attack', category: 'attack', labelKo: '기본 공격', state: 'unknown', valueKo: null, observations: 0, isNew: false, effectKo: null };

  it('leaves no trace for an account that has not met it, however well it knows the boss, and then fills its one slot', async () => {
    const p = await player('SwUnseen');
    await p.learn(Object.fromEntries([
      'sighted', 'interval', 'defense', 'pursuit', 'affinity:slash', 'drop:koboldScrap',
      ...BOSS_PATTERNS.koboldLord!.map((x) => `ability:${x.id}`), ...bossPhases(LORD).map((x) => `phase:${x.id}`),
    ].map((rest) => [rest, 30])));
    const before = await p.archive();
    for (const trace of TRACES) expect(before.body).not.toContain(trace);
    expect(before.attack).toEqual(UNKNOWN);

    await p.learn({ [`ability:${SWING.id}`]: 1 });
    const after = await p.archive();
    expect(after.attack.valueKo).toBe(SWING.nameKo);
    expect(after.slots.filter((s) => s.key !== 'attack')).toEqual(before.slots.filter((s) => s.key !== 'attack'));
  });

  it('is told ever more exactly the better it is known, without the numbers behind it', async () => {
    const p = await player('SwSeen');
    await p.learn({ sighted: 1 });
    const fact = '도끼 휘두르기 — 틈틈이 도끼를 짧게 휘둘러 앞쪽 가까이를 넓게 벤다. 막거나 물러서면 덜 다친다.';
    for (const [state, valueKo, helps, more, observations] of [
      ['observed', '도끼 휘두르기', 2, 1, 1], ['inferred', fact, 6, 1, 2], ['verified', `${fact} (예고 동작이 있음)`, 12, 4, 6],
    ] as const) {
      await p.learn({ [`ability:${SWING.id}`]: more });
      const { body, attack } = await p.archive();
      expect(attack).toEqual({ ...UNKNOWN, state, valueKo, observations, isNew: true, effectKo: `예고 동작을 더 잘 피합니다 (+${helps}%)` });
      expect(body).not.toContain(SWING.id);
    }
  });

  it('leaves what fights under older rules recorded to whoever knows only that', async () => {
    const p = await player('SwOlder');
    await p.learn({ sighted: 1, attack: 5 });
    const { body, attack } = await p.archive();
    expect(attack).toMatchObject({ state: 'inferred', valueKo: '베기 공격 · 위력 강함', observations: 5 });
    for (const trace of TRACES) expect(body).not.toContain(trace);
    await p.learn({ [`ability:${SWING.id}`]: 1 });
    expect((await p.archive()).attack).toMatchObject({ state: 'observed', valueKo: SWING.nameKo, observations: 1 });
  });

  it('has its slot for every boss that swings like this in a raid', () => {
    const swinging: string[] = [];
    for (const m of Object.values(MONSTERS)) {
      const basic = monsterCombatant(m, 'boss', { x: 0, y: 0 }, ABILITY_SHAPES, { raidPacing: true }).bossBasic;
      if (!basic) continue;
      swinging.push(m.id);
      expect(slotsOf(m, [`ability:${basic.id}`]).find((s) => s.key === 'attack')).toMatchObject({ state: 'observed', valueKo: basic.nameKo });
    }
    expect(swinging.sort()).toEqual(Object.keys(BOSS_BASICS).sort());
  });
});

describe('what knowing a habit is good for', () => {
  const effect = (m: MonsterDef, ability: string) => monsterView(m, new Map(['sighted', `ability:${ability}`].map((rest) =>
    [`monster:${m.id}:${rest}`, { observations: 20, confidence: 'verified' as const, changedAt: now, acquiredAt: now, source: 'battle' }])), null)
    .slots.find((s) => s.key === 'ability-0')!.effectKo;

  it('is getting out of its way where there is a blow to get out of, and nowhere else (A89)', () => {
    const noBlow: string[] = [];
    for (const m of Object.values(MONSTERS)) for (const a of m.abilities.filter((x) => x.telegraphed)) {
      if (a.power > 0) expect(effect(m, a.id), a.nameKo).toBe('예고 동작을 더 잘 피합니다 (+12%)');
      else { noBlow.push(a.id); expect(effect(m, a.id), a.nameKo).toBeNull(); }
    }
    expect(noBlow.sort()).toEqual(['cowCall', 'lookoutWhistle', 'playDead', 'springAway']);
  });
});

describe('the keys of the slots', () => {
  it('depend on how many facts of a kind an account knows, never on which: nothing tells how many it does not', () => {
    for (const m of Object.values(MONSTERS)) {
      const attacks = new Set([...m.abilities, ...(BOSS_PATTERNS[m.id] ?? [])].map((a) => `ability:${a.id}`));
      for (const all of [[...attacks], bossPhases(m).map((x) => `phase:${x.id}`), m.drops.map((d) => `drop:${d.itemId}`)]) {
        const byCount = new Map<number, string[]>();
        for (let pick = 1; pick < 2 ** all.length; pick++) {
          const facts = all.filter((_, i) => pick & (1 << i));
          const slots = slotsOf(m, facts), keys = slots.map((s) => s.key);
          // each fact has a slot of its own (beside the sighting's)
          expect(slots.filter((s) => s.state !== 'unknown'), `${m.id} ${facts}`).toHaveLength(facts.length + 1);
          expect(new Set(keys).size).toBe(keys.length);
          expect(keys, `${m.id} ${facts}`).toEqual(byCount.get(facts.length) ?? keys);
          byCount.set(facts.length, keys);
        }
      }
    }
  });

  it('number what an account knows from the start, in the order the monster has them', async () => {
    const p = await player('KeyOne');
    const known = async () => (await p.archive()).slots.filter((s) => s.category === 'ability' && s.state !== 'unknown').map((s) => [s.key, s.valueKo]);
    await p.learn({ sighted: 1, 'ability:lordCrusher': 1 });
    expect(await known()).toEqual([['ability-0', '대지 가르기']]);
    await p.learn({ 'ability:lordSweep': 1, 'ability:lordCleave': 1 });
    expect(await known()).toEqual([['ability-0', '회전 베기'], ['ability-1', '전방 휩쓸기'], ['ability-2', '대지 가르기']]);
  });

  it('mark, after a purchase, what it brought and not what moved along to make room', async () => {
    const seller = await player('KeySeller'), buyer = await player('KeyBuyer');
    await seller.learn({ sighted: 1, [`ability:${SWING.id}`]: 125, 'ability:lordSweep': 2, 'ability:lordCleave': 1, 'ability:lordCrusher': 1 });
    await buyer.learn({ sighted: 1, 'ability:lordCrusher': 1 });
    const { myInfoListings } = (await seller.post('/api/market/info', { subjectKind: 'monster', subjectId: 'koboldLord', price: 9 })).json() as MarketResponse;
    const offer = await buyer.get('/api/market');
    expect((offer.json() as MarketResponse).infoListings.find((l) => l.id === myInfoListings[0]!.id)).toMatchObject({ offered: 5, alreadyKnown: 2, newCount: 3 });
    expect(offer.body).not.toContain(SWING.nameKo);

    const { result } = (await buyer.post(`/api/market/info/${myInfoListings[0]!.id}/buy`)).json() as { result: InfoPurchaseResult };
    expect(result).toMatchObject({ newFragments: 3, upgraded: 0, changed: ['attack', 'ability-0', 'ability-1'] });
    // (heard, not seen: a purchase stops short of certainty)
    expect(result.monster!.slots.filter((s) => result.changed.includes(s.key)).map((s) => [s.labelKo, s.state, s.observations, s.valueKo!.split(' — ')[0]])).toEqual([
      ['기본 공격', 'inferred', 5, '도끼 휘두르기'], ['능력', 'inferred', 2, '회전 베기'], ['능력', 'observed', 1, '전방 휩쓸기'],
    ]);
    expect(result.monster!.slots.find((s) => s.key === 'ability-2')!.valueKo).toBe('대지 가르기');
  });
});

describe('the floors of a monster', () => {
  const floorsOf = (id: string, facts: string[]) => monsterView(MONSTERS[id]!, new Map(facts.map((rest) =>
    [`monster:${id}:${rest}`, { observations: 1, confidence: 'observed' as const, changedAt: now, acquiredAt: now, source: 'battle' }])), null).floors;

  it('are those one has seen it on, and nothing is told of the others', () => {
    expect(floorsOf('tremblingCow', ['sighted', 'habitat:f2-savanna'])).toEqual([2]);
    // heard of, or bought: where it lives is one of the facts, and that one is still open
    expect(floorsOf('tremblingCow', ['sighted', 'attack'])).toEqual([]);
  });

  it('go with the grounds one has seen it on, and never with another', () => {
    const view = (facts: string[]) => monsterView(MONSTERS.frenzyBoar!, new Map(facts.map((rest) =>
      [`monster:frenzyBoar:${rest}`, { observations: 1, confidence: 'observed' as const, changedAt: now, acquiredAt: now, source: 'battle' }])), null).places;
    expect(view(['sighted', 'habitat:f1-west-field'])).toEqual([{ id: 'f1-west-field', nameKo: '시작의 도시 서쪽 평원' }]);
    expect(view(['sighted', 'attack'])).toEqual([]);
  });

  it('of a floor boss and its guard are told to whoever has seen them, as the raid page does', () => {
    for (const id of ['koboldLord', 'ruinKoboldSentinel']) {
      expect(floorsOf(id, ['sighted'])).toEqual([1]);
      expect(floorsOf(id, ['drop:koboldScrap'])).toEqual([]);
    }
  });
});

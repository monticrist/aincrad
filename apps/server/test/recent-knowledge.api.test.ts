import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { BALANCE, HUNTING_AREAS, MONSTERS } from '@aincrad/game-data';
import { factKind, type FactKind } from '@aincrad/game-engine';
import { ko, type KnowledgeResponse, type RecentKnowledgeView } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { accountKnowledge, accounts, characters, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { addObservations, fieldKnowledge } from '../src/services/knowledge.ts';

/**
 * What is new to an account since it last looked. The archive marks that there is something (`summary.newCount`) and lists
 * what it is (`recent`): the two are one count, whatever kinds of knowledge there are, and nothing the account has not come
 * upon is named in the list.
 */
const config = loadConfig({
  // an account for every kind of fragment
  AUTH_RATE_MAX: '40', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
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

const unnamed = ko.knowledge.unnamed;
const sum = (recent: RecentKnowledgeView[]) => recent.reduce((n, r) => n + r.count, 0);

async function player(name: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  expect((await app.inject({ method: 'POST', url: '/api/characters', payload: { name, startingWeapon: 'oneHandedSword' }, headers: { cookie } })).statusCode).toBe(201);
  const [ch] = await handle.db.select().from(characters).where(eq(characters.name, name));
  const { accountId } = ch!;
  const learn = async (...ids: string[]) => {
    t += 1000;
    await handle.db.transaction((tx) => addObservations(tx, accountId, Object.fromEntries(ids.map((id) => [id, 1])), 'battle', new Date(t)));
  };
  /** Leaves the archive: whatever it showed has been looked at. */
  const look = async () => {
    t += 1000;
    expect((await app.inject({ method: 'POST', url: '/api/knowledge/seen', headers: { cookie } })).statusCode).toBe(200);
  };
  /** The archive as sent. Every time it is opened, its marker and its list are held against what is new by the records. */
  const archive = async () => {
    const { body } = await app.inject({ method: 'GET', url: '/api/knowledge', headers: { cookie } });
    const { summary, recent } = JSON.parse(body) as KnowledgeResponse;
    const [{ seenAt } = { seenAt: null }] = await handle.db.select({ seenAt: accounts.knowledgeSeenAt }).from(accounts).where(eq(accounts.id, accountId));
    const changed = [...(await fieldKnowledge(handle.db, accountId)).values()].filter((f) => !seenAt || f.changedAt > seenAt);
    expect(summary.newCount).toBe(changed.length);
    expect(sum(recent)).toBe(summary.newCount);
    // one entry for each thing, and none that says nothing
    expect(new Set(recent.map((r) => `${r.kind} ${r.id}`)).size).toBe(recent.length);
    for (const r of recent) expect(r.count, r.nameKo).toBeGreaterThan(0);
    return { body, summary, recent };
  };
  return { accountId, learn, look, archive };
}

/**
 * A fragment of every kind there is, what has to be known for it to have a name, and where it is listed. Towns, stories and
 * errands came to the game after the archive did, and were counted as new without being listed: a kind that comes next does
 * not pass here until it has its place.
 */
const west = { kind: 'area', id: 'f1-west-field', nameKo: '시작의 도시 서쪽 평원' } as const;
const story = { kind: 'quest', id: 'f1-runaway', nameKo: '서문을 나간 아이' } as const;
const lord = { kind: 'monster', id: 'koboldLord', nameKo: '일루팡 더 코볼트 로드' } as const;
const heard = 'quest:f1-runaway:lead', sighted = 'monster:koboldLord:sighted';
const EVERY_KIND: Record<FactKind, { id: string; after?: string; under: Omit<RecentKnowledgeView, 'count'> }> = {
  visited: { id: 'map:f1-west-field:visited', under: west },
  cell: { id: 'map:f1-west-field:1.1', under: west },
  place: { id: 'town:f1-razel:place', under: { kind: 'town', id: 'f1-razel', nameKo: '라젤 마을' } },
  lead: { id: heard, under: story },
  step: { id: 'quest:f1-runaway:step:rock', after: heard, under: story },
  ending: { id: 'quest:f1-runaway:ending:home', after: heard, under: story },
  heard: { id: 'errand:f1-thread:heard', under: { kind: 'errand', id: 'f1-thread', nameKo: '첫 싸움에 입을 옷' } },
  met: { id: 'npc:npc-tank-1:met', under: { kind: 'companion', id: 'npc-tank-1', nameKo: '바렌' } },
  sighted: { id: sighted, under: lord },
  habitat: { id: 'monster:koboldLord:habitat:f1-labyrinth-outskirts', after: sighted, under: lord },
  attack: { id: 'monster:koboldLord:attack', after: sighted, under: lord },
  interval: { id: 'monster:koboldLord:interval', after: sighted, under: lord },
  defense: { id: 'monster:koboldLord:defense', after: sighted, under: lord },
  pursuit: { id: 'monster:koboldLord:pursuit', after: sighted, under: lord },
  ability: { id: 'monster:koboldLord:ability:lordSlash', after: sighted, under: lord },
  drop: { id: 'monster:koboldLord:drop:koboldScrap', after: sighted, under: lord },
  affinity: { id: 'monster:koboldLord:affinity:slash', after: sighted, under: lord },
  break: { id: 'monster:koboldLord:break:lordCleave', after: sighted, under: lord },
  phase: { id: 'monster:koboldLord:phase:guards', after: sighted, under: lord },
};

describe('what is new to an account', () => {
  it('is listed under its name, whatever kind it is of', async () => {
    expect(Object.keys(EVERY_KIND).sort()).toEqual(Object.keys(BALANCE.knowledge.thresholds).sort());
    for (const [kind, { id, after, under }] of Object.entries(EVERY_KIND)) {
      expect(factKind(id)).toBe(kind);
      const p = await player(`Kn${kind}`);
      if (after) await p.learn(after);
      await p.look();
      expect(await p.archive(), kind).toMatchObject({ summary: { newCount: 0 }, recent: [] });
      await p.learn(id);
      expect((await p.archive()).recent, kind).toEqual([{ ...under, count: 1 }]);
    }
  });

  it('is gathered by what it is about, in the same order every time, until it has been looked at', async () => {
    const p = await player('KnTogether');
    // an account that never looked: all it knows is new
    await p.learn(...Object.values(EVERY_KIND).reverse().map((x) => x.id));
    const all = await p.archive();
    expect(all.summary.newCount).toBe(all.summary.total);
    expect(all.recent).toEqual([
      { ...west, count: 2 }, { ...EVERY_KIND.place.under, count: 1 }, { ...story, count: 3 }, { ...EVERY_KIND.heard.under, count: 1 }, { ...lord, count: 11 },
      { ...EVERY_KIND.met.under, count: 1 },
    ]);
    await p.look();
    expect((await p.archive()).recent).toEqual([]);
    // known better is news as well; seen once more is not
    await p.learn('monster:koboldLord:phase:guards');
    expect((await p.archive()).recent).toEqual([]);
    await p.learn('monster:koboldLord:phase:guards', heard);
    expect((await p.archive()).recent).toEqual([{ ...lord, count: 1 }]);
  });

  it('is listed without a name where the account has not come upon the thing itself, and does not tell how many those are', async () => {
    const p = await player('KnHearsay');
    // of a boss, a ground and a story it knows something, but has not met, found or heard of them; twice each, of two of them
    await p.learn(
      'monster:koboldLord:phase:guards', 'monster:koboldLord:attack', 'monster:littleNepenthes:ability:fruit',
      'map:f1-nepent-grove:1.1', 'map:f1-nepent-grove:2.1', 'map:f1-labyrinth-halls:1.1',
      'quest:f1-runaway:step:rock', 'quest:f1-letters:step:camp',
    );
    const { body, recent } = await p.archive();
    expect(recent).toEqual([
      { kind: 'area', id: null, nameKo: unnamed.area, count: 3 }, { kind: 'quest', id: null, nameKo: unnamed.quest, count: 2 },
      { kind: 'monster', id: null, nameKo: unnamed.monster, count: 3 },
    ]);
    for (const trace of [
      'koboldLord', 'littleNepenthes', 'f1-nepent-grove', 'f1-labyrinth-halls', 'f1-runaway', 'f1-letters',
      MONSTERS.koboldLord!.nameKo, MONSTERS.littleNepenthes!.nameKo, HUNTING_AREAS['f1-nepent-grove']!.nameKo, HUNTING_AREAS['f1-labyrinth-halls']!.nameKo, story.nameKo, '마지막 한 통',
    ]) expect(body).not.toContain(trace);

    // once it comes upon them, they have their names, and what was known before goes with them
    await p.learn(sighted, heard);
    expect((await p.archive()).recent).toEqual([
      { kind: 'area', id: null, nameKo: unnamed.area, count: 3 }, { ...story, count: 2 }, { kind: 'quest', id: null, nameKo: unnamed.quest, count: 1 },
      { ...lord, count: 3 }, { kind: 'monster', id: null, nameKo: unnamed.monster, count: 1 },
    ]);
  });

  it('is counted and listed even where the game no longer knows what it was about', async () => {
    const p = await player('KnRetired');
    await p.look();
    t += 1000;
    const at = new Date(t);
    await handle.db.insert(accountKnowledge).values(['monster:retiredBeast:sighted', 'map:f0-lost-field:1.1', 'lore:lost'].map((fragmentId) => (
      { accountId: p.accountId, fragmentId, observations: 1, confidence: 'observed' as const, source: 'battle', acquiredAt: at, changedAt: at })));
    const { body, recent } = await p.archive();
    expect(recent).toEqual([{ kind: 'other', id: null, nameKo: unnamed.other, count: 3 }]);
    expect(body).not.toMatch(/retiredBeast|lost/);
  });

  it('includes what everybody learns when a floor is broken through', async () => {
    const guide = await player('KnGuide'), p = await player('KnReader');
    // somebody knows the way to a ground, and a corner of one further on, for certain
    const known = ['map:f1-west-field:1.1', 'map:f1-nepent-grove:1.1'];
    await handle.db.transaction((tx) => addObservations(tx, guide.accountId, Object.fromEntries(known.map((id) => [id, 60])), 'exploration', new Date(t)));
    await p.look();
    expect((await p.archive()).recent).toEqual([]);
    t += 1000;
    const [first] = await handle.db.select().from(worldFloors).where(eq(worldFloors.floor, 1));
    try {
      await handle.db.update(worldFloors).set({ state: 'boss_defeated', bossDefeatedAt: new Date(t) }).where(eq(worldFloors.floor, 1));
      const { body, recent } = await p.archive();
      expect(recent.filter((r) => r.kind === 'town').map((r) => r.nameKo)).toEqual(expect.arrayContaining(['라젤 마을', '호른카 마을', '메다이 마을', '톨바나']));
      expect(recent.filter((r) => r.kind === 'area')).toEqual([{ ...west, count: 1 }, { kind: 'area', id: null, nameKo: unnamed.area, count: 1 }]);
      expect(body).not.toContain(HUNTING_AREAS['f1-nepent-grove']!.nameKo);
    } finally {
      await handle.db.update(worldFloors).set(first!).where(eq(worldFloors.floor, 1));
    }
  });
});

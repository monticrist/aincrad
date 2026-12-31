import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { BALANCE, FIELD_BEASTS, HUNTING_AREAS, MONSTERS, beastWounds, getBeast } from '@aincrad/game-data';
import { STARTING_POLICY, beastGround, beastThanks, cellFragment, worldStepAt, worldStepStart } from '@aincrad/game-engine';
import { type DashboardResponse, type HuntingAreasResponse, type RoomView, type WorldNewsResponse } from '@aincrad/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { activities, characterEvents, characters, fieldBeastHunters, fieldBeastMeetings, fieldBeasts, worldFloors } from '../src/db/schema.ts';
import { seedWorld } from '../src/db/seed.ts';
import { settleOverdue } from '../src/services/activity.ts';
import { mergeObservations } from '../src/services/knowledge.ts';

/** The great beasts of the field (A76): one on a floor, met on an ordinary hunt and brought down by everybody's wounds together. */
const config = loadConfig({ AUTH_RATE_MAX: '60', NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
const HOUR = 3_600_000, TREE = getBeast('f1-wisteria')!, BOLT = getBeast('f2-bolt')!, GORGE = 'f2-horn-gorge', TARAN = 'f2-taran', LABYRINTH = 'f2-labyrinth';
/** the step in which the first beast stands on the first ground of its round */
const BASE = (() => { let s = worldStepAt(Date.parse('2026-12-01T00:00:00Z')); while (beastGround(TREE, s) !== TREE.grounds[0]) s++; return s; })();
/** met as soon as it can be: how rare a sight it is belongs to the engine's own tests */
const quest = BALANCE.quest as { quarryChance: number }, usual = quest.quarryChance;
/** beaten by whoever meets them: how strong they are is measured elsewhere (scripts/beast-trials.mjs) */
for (const b of FIELD_BEASTS) for (const s of b.stages) MONSTERS[s.monsterId]!.hp = 60;

async function server(name: string) {
  let t = worldStepStart(BASE);
  const handle = await openDb('pglite://memory'), { db } = handle;
  await seedWorld(db);
  await db.update(worldFloors).set({ state: 'open_unexplored' }).where(eq(worldFloors.floor, 2));
  const app: FastifyInstance = await buildApp({ db, config, now: () => new Date(t) });
  async function player(who: string, { floor = 1, level = 8, team = true } = {}) {
    const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `${name} ${who}` } });
    const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
    const says = async (url: string, payload: unknown = {}) => { const r = await app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } }); return r.statusCode < 300 ? 'ok' : r.json().error as string; };
    const post = async (url: string, payload: unknown = {}) => {
      const r = await app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
      if (r.statusCode >= 400) throw new Error(`${url} ${r.statusCode} ${r.body}`);
      return r.json();
    };
    const get = async <T,>(url: string) => (await app.inject({ method: 'GET', url, headers: { cookie } })).json() as T;
    await post('/api/characters', { name: who, startingWeapon: 'oneHandedSword' });
    await post('/api/opening', { answer: 'alone' });
    if (team) { await post('/api/party', { name: `${who} 파티`, role: 'striker' }); for (const npcId of ['npc-tank-1', 'npc-support-1']) await post('/api/party/hire', { npcId }); }
    const [ch] = await db.select().from(characters).where(eq(characters.name, who)), { id, accountId } = ch!;
    await db.update(characters).set({ level, floor, town: floor === 2 ? 'f2-urbus' : null, hp: 90_000, maxHp: 90_000 }).where(eq(characters.id, id));
    const learn = (...facts: string[]) => db.transaction((tx) => mergeObservations(tx, accountId, Object.fromEntries(facts.map((f) => [f, 5])), 'exploration', new Date(t)));
    const dash = () => get<DashboardResponse>('/api/dashboard');
    return {
      id, accountId, says, post, get, learn, dash, beast: async () => (await dash()).around!.beast, grounds: async () => (await get<HuntingAreasResponse>('/api/hunting/areas')),
      seek: (beast: string, seek = true) => says(`/api/beasts/${beast}`, seek ? { seek, acknowledgeRisk: true } : { seek }),
      hunt: (areaId: string) => post('/api/activity/start', { type: 'hunting', areaId, policy: { ...STARTING_POLICY, retreatAt: 0, crystalAt: null }, acknowledgeRisk: true }),
      met: () => db.select().from(fieldBeastMeetings).where(eq(fieldBeastMeetings.characterId, id)),
      events: async (type: string) => (await db.select().from(characterEvents).where(and(eq(characterEvents.characterId, id), eq(characterEvents.type, type)))).map((e) => e.payload),
    };
  }
  return { app, db, player, now: () => new Date(t), at: (step: number, hours = 0) => { t = worldStepStart(step) + hours * HOUR; }, close: async () => { await app.close(); await handle.close(); } };
}
const cells = (areaId: string) => HUNTING_AREAS[areaId]!.map.flatMap((row, y) => [...row].map((_, x) => cellFragment(areaId, x, y)));
const visited = (areaId: string) => `map:${areaId}:visited`;

describe('a great beast that roams the first floor (A76)', () => {
  let w: Awaited<ReturnType<typeof server>>;
  beforeAll(async () => { quest.quarryChance = 1; w = await server('Tree'); });
  afterAll(async () => { quest.quarryChance = usual; await w.close(); });

  it('is heard of by whoever has got far enough, and only where it can be found is it said where', async () => {
    const young = await w.player('Young', { level: TREE.level - 1, team: false });
    expect(await young.beast()).toBeNull();
    expect(await young.seek(TREE.id)).toBe('not_found');
    const p = await w.player('Hearer', { team: false });
    expect(await p.beast()).toMatchObject({ id: TREE.id, wounds: 0, stages: [5, 5, 5], mine: 0, seeking: false, met: null, least: 3, moves: [], barsKo: null, fallenAt: null });
    // of a ground nobody told one of there is not a word, nor of what it will become, nor of the one on the next floor
    const unknown = TREE.grounds.findIndex((g) => HUNTING_AREAS[g]!.trail && !HUNTING_AREAS[g]!.trail!.from.includes('nothing'));
    w.at(BASE + unknown);
    const text = JSON.stringify(await p.dash());
    expect((await p.beast())!.area).toBeNull();
    for (const hidden of [HUNTING_AREAS[TREE.grounds[unknown]!]!.nameKo, ...TREE.stages.slice(1).flatMap((s) => [MONSTERS[s.monsterId]!.nameKo, s.signKo, s.monsterId]), BOLT.nameKo, TREE.stages[0]!.monsterId]) expect(text).not.toContain(hidden);
    w.at(BASE);
  });

  it('is gone after only by whoever says so and accepts the risk', async () => {
    const p = await w.player('Asker');
    expect(await p.says(`/api/beasts/${TREE.id}`, { seek: true })).toBe('invalid_request');
    expect(await p.seek(BOLT.id)).toBe('not_found');
    await p.learn(visited(TREE.grounds[0]!), visited('f1-west-field'), ...cells('f1-west-field'));
    await p.hunt(TREE.grounds[0]!);
    w.at(BASE, 3);
    await p.dash();
    expect(await p.met()).toEqual([]);
    w.at(BASE);
  });

  it('is met once in a step, keeps every wound, and moves on', async () => {
    const p = await w.player('Hunter');
    await p.learn(visited(TREE.grounds[0]!), visited('f1-west-field'), ...cells('f1-west-field'));
    expect(await p.seek(TREE.id)).toBe('ok');
    await p.hunt(TREE.grounds[0]!);
    w.at(BASE, 5.9);
    const d = await p.dash();
    expect(await p.met()).toMatchObject([{ beast: TREE.id, step: BASE, stage: 0, won: true, areaId: TREE.grounds[0], name: 'Hunter' }]);
    expect(d.around!.beast).toMatchObject({ wounds: 1, mine: 1, seeking: true, met: 'won', area: { id: TREE.grounds[0] } });
    expect(await p.events('beast_met')).toEqual([{ beast: TREE.id, nameKo: '등나무', areaId: TREE.grounds[0], won: true }]);
    // the next step it is elsewhere, and whoever stays behind meets nothing
    w.at(BASE + 1, 5.9);
    expect(await p.beast()).toMatchObject({ wounds: 1, met: null });
    expect(await p.met()).toHaveLength(1);
    await p.says('/api/activity/stop', {});
    w.at(BASE);
  });

  it('is left alone by fewer than three', async () => {
    const p = await w.player('Loner', { team: false });
    await p.learn(visited(TREE.grounds[0]!), visited('f1-west-field'), ...cells('f1-west-field'));
    await p.seek(TREE.id);
    await p.hunt(TREE.grounds[0]!);
    w.at(BASE, 5.9);
    await p.dash();
    expect(await p.met()).toEqual([]);
    w.at(BASE);
  });

  it('changes with its wounds when a step is over, falls at once, and is remembered by everybody who wounded it', async () => {
    const [a, b] = [await w.player('Early'), await w.player('Late')], other = await w.player('Onlooker', { team: false }), total = beastWounds(TREE);
    // those of the tests before have been out for days, and settling them is not the subject
    await w.db.delete(activities);
    const wound = (p: typeof a, step: number) => w.db.insert(fieldBeastMeetings).values({ beast: TREE.id, characterId: p.id, step, stage: 0, won: true, areaId: beastGround(TREE, step), name: p === a ? 'Early' : 'Late', at: new Date(worldStepStart(step) + HOUR) });
    const before = (await w.db.select().from(fieldBeastMeetings)).length, from = BASE + 7 - total;
    for (let i = before; i < total - 1; i++) await wound(a, from + i);
    await w.db.insert(fieldBeasts).values({ beast: TREE.id, wounds: total - 1 }).onConflictDoUpdate({ target: [fieldBeasts.beast, fieldBeasts.round], set: { wounds: total - 1 } });
    await w.db.insert(fieldBeastHunters).values({ characterId: a.id, beast: TREE.id, seeking: true });
    // back on the first ground of its round, with one wound to go
    w.at(BASE + 7);
    expect(await b.beast()).toMatchObject({ wounds: total - 1, textKo: TREE.stages[2]!.signKo, mine: 0 });
    await b.learn(visited(TREE.grounds[0]!), visited('f1-west-field'), ...cells('f1-west-field'));
    await b.seek(TREE.id);
    await b.hunt(TREE.grounds[0]!);
    // nobody looks at it: whoever goes after a beast is settled all the same
    w.at(BASE + 7, 5.9);
    // (the worker does so much at a time and comes again, until nothing is left to do)
    while (await settleOverdue(w.db, w.now()));
    const [row] = await w.db.select().from(fieldBeasts);
    expect(row).toMatchObject({ wounds: total, areaId: TREE.grounds[0] });
    expect(await b.events('beast_met')).toMatchObject([{ nameKo: MONSTERS[TREE.stages[2]!.monsterId]!.nameKo, won: true, felled: true }]);
    expect(await b.seek(TREE.id)).toBe('beast_fallen');

    // the news, with the names in the order they came; nobody else is written to
    await other.learn(visited(TREE.grounds[0]!), visited('f1-west-field'), ...cells('f1-west-field'));
    expect(await other.beast()).toBeNull();
    const news = await other.get<WorldNewsResponse>('/api/world/news');
    expect(news.steps[0]!.news.map((n) => n.textKo)).toContain(TREE.stages[2]!.overKo);
    expect(news.beast!.names).toEqual([{ name: 'Early' }, { name: 'Hunter' }, { name: 'Late', last: true }]);
    expect(news.beast).toMatchObject({ textKo: TREE.stays.textKo, area: { id: TREE.grounds[0] }, leavesAt: null });
    expect(await a.events('beast_met')).toEqual([]);
    expect((await other.grounds()).areas.find((x) => x.id === TREE.grounds[0])!.stays).toEqual({ nameKo: TREE.stays.nameKo, textKo: TREE.stays.textKo });

    // thanks wait in the town, once, and for nobody who had no part in it
    const id = `beast:${TREE.id}`;
    expect(await other.says('/api/world/thanks', { id })).toBe('not_found');
    expect((await a.dash()).around!.thanks).toMatchObject([{ id, wounds: total - 2, ready: true }]);
    const col = (await a.dash()).character!.col;
    expect(await a.says('/api/world/thanks', { id })).toBe('ok');
    expect((await a.dash()).character!.col - col).toBe(beastThanks(TREE, total).col);
    expect(await a.says('/api/world/thanks', { id })).toBe('not_found');
    expect(await b.says('/api/world/thanks', { id })).not.toBe('ok');
    expect((await a.get<RoomView>('/api/room')).things.map((x) => x.kind)).toContain('bough');
    expect((await other.get<RoomView>('/api/room')).things.map((x) => x.kind)).not.toContain('bough');
  });

  it('is followed by another of its kind, which nobody goes after without saying so again (A82)', async () => {
    const rest = BALANCE.world.beast.rest[0]!, fell = BASE + 7, a = await w.player('Again'), b = await w.player('Newer');
    const old = await w.db.select().from(fieldBeastMeetings);
    // settling five days of the hunts from before is not the subject
    await w.db.delete(activities);
    // so long nothing is there, and its page says that it may not have been the last
    w.at(fell + rest - 1, 1);
    expect(await a.beast()).toBeNull();
    expect((await a.get<WorldNewsResponse>('/api/world/news')).beast).toMatchObject({ round: 1, leadKo: TREE.again.waitKo, textKo: TREE.stays.textKo });
    expect(await a.seek(TREE.id)).toBe('beast_fallen');

    // then there it is, whole again, on the ground whose turn it is, and the way the first one was is not lost
    const step = fell + rest, here = beastGround(TREE, step);
    w.at(step, 0.5);
    for (const p of [a, b]) await p.learn(visited('f1-west-field'), ...cells('f1-west-field'), ...TREE.grounds.map(visited));
    expect(await a.beast()).toMatchObject({ round: 2, wounds: 0, mine: 0, seeking: false, met: null, fallenAt: null, textKo: TREE.stages[0]!.signKo, leadKo: TREE.again.leadKo, area: { id: here } });
    const news = await a.get<WorldNewsResponse>('/api/world/news');
    expect(news.steps[0]!.news.map((n) => n.textKo)).toContain(TREE.again.comesKo);
    expect(news.beast!.names).toEqual([]);
    expect(news.beast!.before).toMatchObject([{ round: 1, names: [{ name: 'Early' }, { name: 'Hunter' }, { name: 'Late', last: true }] }]);
    expect((await a.grounds()).areas.find((x) => x.id === TREE.grounds[0])!.stays?.nameKo).toBe(TREE.stays.nameKo);

    // whoever went after the first has not said it of this one
    const [late] = await w.db.select().from(characters).where(eq(characters.name, 'Late'));
    expect((await w.db.select().from(fieldBeastHunters).where(eq(fieldBeastHunters.characterId, late!.id))).map((h) => [h.round, h.seeking])).toEqual([[1, true]]);
    expect(await a.seek(TREE.id)).toBe('ok');
    await a.hunt(here);
    await b.hunt(here);
    w.at(step, 5.9);
    await a.dash();
    await b.dash();
    expect(await a.met()).toMatchObject([{ round: 2, step, stage: 0, won: true, areaId: here }]);
    expect(await b.met()).toEqual([]);
    expect((await w.db.select().from(fieldBeasts)).map((r) => [r.round, r.wounds, !!r.fallenAt]).sort()).toEqual([[1, beastWounds(TREE), true], [2, 1, false]]);
    expect((await w.db.select().from(fieldBeastMeetings)).filter((m) => m.round === 1)).toEqual(old);

    // it falls like the first, both stay standing, and each is thanked for by itself
    for (const p of [a, b]) await p.says('/api/activity/stop', {});
    await w.db.update(fieldBeasts).set({ wounds: beastWounds(TREE), fallenAt: w.now(), areaId: here }).where(eq(fieldBeasts.round, 2));
    w.at(step + 1, 1);
    const stands = (await a.grounds()).areas.filter((x) => x.stays).map((x) => x.id);
    expect(stands.sort()).toEqual([...new Set([TREE.grounds[0]!, here])].sort());
    await w.db.update(characters).set({ town: TREE.town }).where(eq(characters.id, a.id));
    const id = `beast:${TREE.id}`, col = (await a.dash()).character!.col;
    expect((await a.dash()).around!.thanks).toMatchObject([{ id, wounds: 1, ready: true }]);
    expect(await a.says('/api/world/thanks', { id })).toBe('ok');
    expect((await a.dash()).character!.col - col).toBe(beastThanks(TREE, 1).col);
    expect(await a.says('/api/world/thanks', { id })).toBe('not_found');
    expect(await a.beast()).toBeNull();
    expect((await a.get<WorldNewsResponse>('/api/world/news')).beast).toMatchObject({ round: 2, names: [{ name: 'Again', mine: true, last: true }], before: [{ round: 1 }] });
  });
});

describe('a great beast that stands in the way on the second floor (A76)', () => {
  let w: Awaited<ReturnType<typeof server>>;
  beforeAll(async () => { quest.quarryChance = 1; w = await server('Bolt'); });
  afterAll(async () => { quest.quarryChance = usual; await w.close(); });
  const known = [visited('f2-savanna'), visited('f2-east-crags'), visited(GORGE), ...cells('f2-east-crags'), ...cells(GORGE)];

  it('keeps everybody from what lies behind it, however good their map, until it has fallen', async () => {
    const old = await w.player('Old', { floor: 2, level: 12, team: false }), p = await w.player('New', { floor: 2, level: 12 });
    await old.learn(...known, `town:${TARAN}:place`);
    await p.learn(...known);
    const towns = async (x: typeof p) => (await x.grounds()).towns.map((t) => t.id), areas = async (x: typeof p) => (await x.grounds()).areas.map((a) => a.id);
    expect(await areas(p)).toContain(GORGE);
    expect(await areas(p)).not.toContain(LABYRINTH);
    expect(await towns(p)).not.toContain(TARAN);
    expect(await p.beast()).toMatchObject({ id: BOLT.id, barsKo: BOLT.bars!.wordKo, leavesAt: null });
    expect(JSON.stringify([await p.dash(), await p.grounds()])).not.toMatch(/타란|미궁의 문|f2-taran|f2-labyrinth/);
    // whoever knew the town before still does, and is not told that nobody finds it
    expect(await towns(old)).toContain(TARAN);
    expect((await old.beast())!.barsKo).toBeNull();

    // a hunt on the very road does not find it either
    await p.seek(BOLT.id);
    await p.hunt(GORGE);
    w.at(BASE, 5.9);
    await p.dash();
    expect(await p.met()).toMatchObject([{ beast: BOLT.id, won: true }]);
    expect(await towns(p)).not.toContain(TARAN);
    // the last wounds: from the next step on the way is found with the map one has
    await w.db.update(fieldBeasts).set({ wounds: beastWounds(BOLT) - 1 }).where(eq(fieldBeasts.beast, BOLT.id));
    w.at(BASE + 1, 5.9);
    await p.dash();
    expect((await w.db.select().from(fieldBeasts))[0]!.fallenAt).not.toBeNull();
    w.at(BASE + 2, 1);
    await p.dash();
    expect(await towns(p)).toContain(TARAN);
    expect(await areas(p)).toContain(LABYRINTH);
    expect(await p.events('town_found')).toContainEqual({ town: TARAN, by: 'map', areaId: GORGE });

    // the next one stands in the same gorge and bars nothing any more, not even to whoever comes late (A82)
    w.at(BASE + 1 + BALANCE.world.beast.rest[1]!, 1);
    const late = await w.player('Latecomer', { floor: 2, level: 12, team: false });
    await late.learn(...known);
    expect(await late.beast()).toMatchObject({ id: BOLT.id, round: 2, wounds: 0, barsKo: null, leadKo: BOLT.again.leadKo });
    expect((await late.grounds()).areas.find((a) => a.id === GORGE)!.stays).toMatchObject({ nameKo: BOLT.stays.nameKo });
    expect(await areas(late)).toContain(LABYRINTH);
  });
});

it('every beast names real grounds, towns and creatures, and none of them lives anywhere else', () => {
  for (const b of FIELD_BEASTS) {
    for (const id of [...b.grounds, ...b.bars?.areas ?? []]) expect(HUNTING_AREAS[id]?.floor, id).toBe(b.floor);
    for (const s of b.stages) {
      expect(MONSTERS[s.monsterId]!.named).toEqual({ great: true });
      expect(Object.values(HUNTING_AREAS).some((a) => a.spawns.some((x) => x.monsterId === s.monsterId))).toBe(false);
    }
  }
});

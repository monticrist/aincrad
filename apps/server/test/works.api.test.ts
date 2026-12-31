import { afterEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { BALANCE, FLOORS, HUNTING_AREAS, TOWN_WORKS, getNpc, getTownWork, type TownWorkDef } from '@aincrad/game-data';
import { townFragment, workNeed, workOwn } from '@aincrad/game-engine';
import type { HuntingAreasResponse, PartyResponse, WorkGivenResponse, WorldNewsResponse, WorksResponse } from '@aincrad/shared';
import { activities, townWorkGifts, townWorks } from '../src/db/schema.ts';
import { turnWorld } from '../src/services/activity.ts';
import { mergeObservations } from '../src/services/knowledge.ts';
import { world } from './helpers/moving-world.ts';

/** The works of the towns (A85): paid for by everybody together, standing for everybody, and seen to again and again. */
const W = BALANCE.world.work, ROAD = getTownWork('f1-gate-road')!, REST = getTownWork('f1-forest-rest')!, STORE = getTownWork('f1-front-store')!;
const FOREST = 'f1-horunka-forest', [PAVING, LAMPS] = ROAD.ways.map((x) => x.id) as [string, string];

describe('the works of the towns', () => {
  let w: Awaited<ReturnType<typeof world>>;
  afterEach(() => w.close());
  async function town(name: string) { w = await world(name); w.at(w.base, 1); return w; }
  type Player = Awaited<ReturnType<Awaited<ReturnType<typeof world>>['player']>>;
  const rich = async (who: string, col = 50_000) => {
    const p = await w.player(who);
    await p.post('/api/opening', { answer: 'alone' });
    await p.set({ col, level: 8, hp: 900, maxHp: 900 });
    return p;
  };
  const knows = async (p: Player, ...towns: string[]) => { const { accountId } = await p.row(); await w.db.transaction((tx) => mergeObservations(tx, accountId, Object.fromEntries(towns.map((t) => [townFragment(t), 1])), 'exploration', w.now())); };
  /** has come through the first field to the wood */
  const finds = async (p: Player) => { const { accountId } = await p.row(); await w.db.transaction((tx) => mergeObservations(tx, accountId, Object.fromEntries([`map:${FOREST}:visited`, ...Array.from({ length: 40 }, (_, i) => `map:f1-west-field:c${i % 8}-${Math.floor(i / 8)}`)].map((f) => [f, 3])), 'exploration', w.now())); };
  const list = (p: Player) => p.get<WorksResponse>('/api/world/works');
  const work = async (p: Player, def: TownWorkDef) => (await list(p)).works.find((x) => x.id === def.id)!;
  const give = async (p: Player, def: TownWorkDef, body: object) => (await p.post(`/api/world/works/${def.id}`, body)) as WorkGivenResponse;
  const says = async (p: Player, def: TownWorkDef, body: object) => { const r = await p.send(`/api/world/works/${def.id}`, body); return r.statusCode < 300 ? 'ok' : (r.json().error as string); };
  const rounds = (def: TownWorkDef) => w.db.select().from(townWorks).where(eq(townWorks.work, def.id)).orderBy(asc(townWorks.round));

  it('are asked for by the towns one knows, and say nothing of the others or of grounds one has not found', async () => {
    await town('Known');
    const p = await rich('Known');
    const first = await list(p), text = JSON.stringify(first);
    expect(first.works.map((x) => x.id)).toEqual([ROAD.id]);
    for (const d of TOWN_WORKS) if (d !== ROAD) for (const said of [d.id, d.nameKo, d.needKo, d.ways[0].nameKo]) expect(text.includes(said), said).toBe(false);
    for (const t of FLOORS[1]!.towns) if (t.id !== ROAD.town && t.id !== 'f1-training-ground') expect(text.includes(t.nameKo), t.nameKo).toBe(false);
    const found = (await p.get<HuntingAreasResponse>('/api/hunting/areas')).areas.map((a) => a.id);
    for (const a of Object.values(HUNTING_AREAS)) if (!found.includes(a.id)) expect(text.includes(a.nameKo), a.nameKo).toBe(false);
    expect(first.works[0]).toMatchObject({ round: 1, need: workNeed(ROAD, 1, 1), have: 0, mine: 0, open: true, stands: null, next: null, names: [], here: true });
    expect(await says(p, REST, { amount: 100 })).toBe('not_found');
    expect(await says(p, getTownWork('f2-stair-rails')!, { amount: 100 })).toBe('not_found');
    await knows(p, REST.town);
    expect((await list(p)).works.map((x) => x.id)).toEqual([ROAD.id, REST.id]);
    // what one is told of on the first page is the work of the town one stands in
    expect((await p.dash()).around!.work).toMatchObject({ id: ROAD.id, have: 0, mine: 0 });
  });

  it('take Col from whoever stands in a town, never more than is missing, and once for one press of a button', async () => {
    await town('Give');
    const p = await rich('Give', 1500), need = workNeed(ROAD, 1, 1);
    expect(await says(p, ROAD, {})).toBe('invalid_request');
    expect(await says(p, ROAD, { way: PAVING })).toBe('work_voice');
    expect(await says(p, ROAD, { amount: 100, way: 'nothing' })).toBe('invalid_request');
    expect(await says(p, ROAD, { amount: W.least - 1 })).toBe('invalid_request');
    for (let i = 0; i < 2; i++) await give(p, ROAD, { amount: 300, way: PAVING, request: 'the-same-press' });
    expect(await work(p, ROAD)).toMatchObject({ have: 300, mine: 300, most: need - 300, names: [{ name: 'Give', mine: true }] });
    expect((await p.row()).col).toBe(1200);
    await p.hunt();
    expect(await says(p, ROAD, { amount: 100 })).toBe('not_in_town');
    expect((await list(p)).inTown).toBe(false);
    await w.db.delete(activities).where(eq(activities.characterId, p.id));
    await p.set({ col: 50 });
    expect(await says(p, ROAD, { amount: 100 })).toBe('insufficient_col');
    await p.set({ col: 1200 });
    const last = await give(p, ROAD, { amount: 5000 });
    expect(last).toMatchObject({ given: need - 300, paid: true });
    expect((await p.row()).col).toBe(1200 - (need - 300));
    expect(await p.col('work')).toBe(-need);
    expect(await says(p, ROAD, { amount: 100 })).toBe('work_over');
  });

  it('stand from the next step of the world on, the way most were for, and are then asked for again', async () => {
    await town('Stand');
    const many = [await rich('One'), await rich('Two'), await rich('Three')] as const, [one, two, three] = many;
    await finds(one);
    // reckoned when the collecting began, and before that nobody was here
    await w.db.update(townWorks).set({ people: W.most + 1, need: workNeed(ROAD, 1, W.most + 1) }).where(eq(townWorks.work, ROAD.id));
    const need = workNeed(ROAD, 1, W.most + 1), walk = async () => (await one.get<HuntingAreasResponse>('/api/hunting/areas')).areas.find((a) => a.id === FOREST)!.towns.find((t) => t.id === ROAD.town)!.bouts, far = await walk();
    // nobody can do it for the others
    expect((await give(one, ROAD, { amount: 999_999, way: PAVING })).given).toBe(W.most * need / (W.most + 1));
    expect(await says(one, ROAD, { amount: 10 })).toBe('work_enough');
    w.later(0.1);
    await give(two, ROAD, { amount: 50, way: PAVING });
    w.later(0.1);
    await give(three, ROAD, { amount: 10, way: LAMPS });
    await give(two, ROAD, { way: LAMPS });
    expect((await work(one, ROAD)).ways.map((x) => [x.voices, x.mine ?? false])).toEqual([[1, true], [2, false]]);
    expect(JSON.stringify(await list(three))).not.toContain(String(W.most * need / (W.most + 1)));
    expect((await give(three, ROAD, { amount: 999_999, way: PAVING })).paid).toBe(true);
    let is = await work(one, ROAD);
    expect(is).toMatchObject({ open: false, most: 0, have: need, stands: null, next: { wayKo: ROAD.ways[0].nameKo } });
    expect(is.names.map((n) => n.name)).toEqual(['One', 'Two', 'Three']);
    // not in the step it was paid for in: whoever is out has been hunting on the ground as it was
    expect(await walk()).toBe(far);
    w.at(w.base + 1, 0.1);
    expect(await walk()).toBeLessThan(far);
    is = await work(one, ROAD);
    expect(is).toMatchObject({ round: 2, need: workNeed(ROAD, 2, 3), have: 0, mine: 0, open: true, names: [], stands: { wayKo: ROAD.ways[0].nameKo } });
    expect(is.ways[0]!.before).toBe(true);
    for (const p of many) expect((await p.events('work_paid')).map((e) => e.payload.wayKo)).toEqual([ROAD.ways[0].nameKo]);
    const { steps } = await one.get<WorldNewsResponse>('/api/world/news');
    expect(steps.flatMap((s) => s.news).filter((n) => n.kind === 'work').map((n) => n.textKo)).toEqual([ROAD.ways[0].doneKo]);
    expect((await one.get<HuntingAreasResponse>('/api/hunting/areas')).towns.find((t) => t.here)!.now!.work).toMatchObject({ nameKo: ROAD.ways[0].nameKo });
  });

  it('go on without a gap when they are seen to in time, and do nothing while they are not', async () => {
    await town('Keep');
    const p = await rich('Keep');
    await give(p, ROAD, { amount: 99_999, way: LAMPS });
    w.at(w.base + 1, 1);
    await turnWorld(w.db, w.now());
    await give(p, ROAD, { amount: 99_999, way: PAVING });
    const [, second] = await rounds(ROAD), end = w.base + 1 + W.lasts;
    expect(second).toMatchObject({ way: PAVING, fromStep: end, untilStep: end + W.lasts });
    // until then nothing more is asked for, and it stands as it was built
    expect(await work(p, ROAD)).toMatchObject({ open: false, stands: { wayKo: ROAD.ways[1].nameKo }, next: { wayKo: ROAD.ways[0].nameKo } });
    const turn = async (step: number) => { for (let s = Math.max(...(await rounds(ROAD)).map((r) => r.since)); s <= step; s += 8) { w.at(Math.min(s, step), 1); await turnWorld(w.db, w.now()); } w.at(step, 1); await turnWorld(w.db, w.now()); };
    await turn(end - 1);
    expect((await rounds(ROAD)).length).toBe(2);
    await turn(end);
    expect(await work(p, ROAD)).toMatchObject({ open: true, round: 3, stands: { wayKo: ROAD.ways[0].nameKo } });
    // nobody gives: it wears out, and the town alone gets it done in its own time
    await turn(end + W.lasts);
    const worn = await work(p, ROAD);
    expect(worn).toMatchObject({ open: true, round: 3, stands: { wayKo: ROAD.ways[0].nameKo, worn: true } });
    expect(worn.have).toBe(workOwn(worn.need, end, end + W.lasts));
    await turn(end + Math.ceil(1 / W.own));
    expect(await work(p, ROAD)).toMatchObject({ round: 4, stands: { wayKo: ROAD.ways[0].nameKo } });
    expect((await work(p, ROAD)).stands!.worn).toBeUndefined();
  }, 60_000);

  it('are the same for a hunt however often it is settled, also over the step they begin in', async () => {
    await town('Same');
    const often = await rich('Often'), once = await rich('Once'), same = await often.row();
    for (const p of [often, once]) {
      await knows(p, REST.town);
      await p.set({ attributes: same.attributes, familiarity: same.familiarity, rngSeed: same.rngSeed, town: REST.town, level: 9, hp: 1500, maxHp: 1500 });
      await finds(p);
    }
    await give(often, REST, { amount: 99_999, way: 'bells' });
    w.at(w.base, 4);
    for (const p of [often, once]) {
      await p.hunt(FOREST);
      await w.db.update(activities).set({ rngState: 99 }).where(eq(activities.characterId, p.id));
    }
    for (let i = 0; i < 16; i++) { w.later(0.25); await often.dash(); }
    await once.dash();
    const [a, b] = [(await often.dash()).character!.activity, (await once.dash()).character!.activity];
    expect(a!.totals).toEqual(b!.totals);
    expect(a!.report!.kills).toEqual(b!.report!.kills);
    expect((await often.row()).hp).toBe((await once.row()).hp);
  }, 60_000);

  it('are paid for once when several give the last of it together', async () => {
    await town('Race');
    const ps = await Promise.all(['Ann', 'Ben', 'Cho', 'Dee'].map((n) => rich(n))), need = workNeed(ROAD, 1, 4);
    await list(ps[0]!);
    await w.db.update(townWorks).set({ people: 4, need }).where(eq(townWorks.work, ROAD.id));
    const all = await Promise.all(ps.map((p) => p.send(`/api/world/works/${ROAD.id}`, { amount: need / 2, way: PAVING })));
    const [row] = await rounds(ROAD), gifts = await w.db.select().from(townWorkGifts).where(eq(townWorkGifts.work, ROAD.id));
    expect(row!.given).toBe(need);
    expect(gifts.reduce((n, g) => n + g.amount, 0)).toBe(need);
    expect(all.filter((r) => r.statusCode === 200 && r.json().paid).length).toBe(1);
    expect((await Promise.all(ps.map((p) => p.col('work')))).reduce((n, c) => n + c, 0)).toBe(-need);
    expect((await Promise.all(ps.map(async (p) => (await p.row()).col))).reduce((n, c) => n + c, 0)).toBe(200_000 - need);
  });

  it('pay a part of the fees for a raid, and say so', async () => {
    await town('Store');
    const p = await rich('Store');
    await p.post('/api/party', { name: 'Store', role: 'striker' });
    await p.post('/api/party/hire', { npcId: 'npc-tank-1' });
    const party = async () => (await p.get<PartyResponse>('/api/party')).party!, asked = (await party()).totalFee;
    expect(getNpc('npc-tank-1')).toBeTruthy();
    expect((await party()).feePaidFor).toBeUndefined();
    await p.post('/api/dev/work', { id: STORE.id, stands: 'store' });
    const paid = await party();
    expect(paid.totalFee).toBe(Math.ceil(asked * (1 - W.does.raid)));
    expect(paid.totalFee + paid.feePaidFor!).toBe(asked);
  });
});

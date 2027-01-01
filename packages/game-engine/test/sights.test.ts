import { describe, expect, it } from 'vitest';
import { BALANCE, CHESTS, HUNTING_AREAS, MONSTERS, QUESTS, SIGHTS, SOURCE_PEOPLE, chestId, getSight, habitsOf, sightId, sightsOn } from '@aincrad/game-data';
import { STARTING_POLICY, cellFragment, factKind, sightFragment, simulateHunting, townFragment, type HuntSight, type HuntState, type HuntingPolicy } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

const FIELD = HUNTING_AREAS['f1-west-field']!, PLAIN = HUNTING_AREAS['f1-north-plain']!, FOREST = HUNTING_AREAS['f1-horunka-forest']!;
const SURVEY: HuntingPolicy = { ...STARTING_POLICY, engage: 'scout', scoutFocus: 'area' };
const ahead = (areaId: string): HuntSight[] => sightsOn(areaId).map((s) => ({ id: sightId(s), x: s.x, y: s.y, ...(s.view && { view: s.view }), ...(s.teaches && { teaches: s.teaches }), ...(s.town && { town: s.town }) }));
const strong = (): HuntState => ({ ...liveState({ level: 10, prof: 260, weapon: 'ironSword', armorDef: 4, potions: 20 }), knowledge: {}, knowledgeCounts: {} });
const cells = (area: typeof FIELD) => area.map.flatMap((row, y) => [...row].map((_, x) => cellFragment(area.id, x, y)));

describe('places as they lie (A77)', () => {
  it('stand on dry ground inside the map, one to a cell, and never where a chest is', () => {
    expect(new Set(SIGHTS.map(sightId)).size).toBe(SIGHTS.length);
    const chests = new Set(CHESTS.map(chestId));
    for (const s of SIGHTS) {
      const code = HUNTING_AREAS[s.areaId]?.map[s.y]?.[s.x];
      expect(code, sightId(s)).toBeDefined();
      expect('WE', sightId(s)).not.toContain(code);
      expect(chests.has(sightId(s)), sightId(s)).toBe(false);
    }
    // the first two floors have something to find on every ground
    for (const a of Object.values(HUNTING_AREAS).filter((x) => x.floor <= 2)) expect(sightsOn(a.id).length, a.id).toBeGreaterThanOrEqual(2);
  });

  it('leave something with whoever stops: something one now knows, or the beginning of a story (A78)', () => {
    const begins = new Map(QUESTS.flatMap((q) => (q.lead?.knows?.startsWith('sight:') ? [[q.lead.knows.slice('sight:'.length), q] as const] : [])));
    expect(begins.size).toBeGreaterThanOrEqual(7);
    for (const s of SIGHTS) expect(Boolean(s.view || s.teaches || s.town || begins.has(sightId(s))), sightId(s)).toBe(true);
    for (const [id, q] of begins) {
      const s = getSight(id);
      expect(s, q.id).toBeDefined();
      expect(HUNTING_AREAS[s!.areaId]!.floor, q.id).toBe(q.floor);
      // whoever asks for help lives where a road from that ground leads
      if (q.giver) expect(HUNTING_AREAS[s!.areaId]!.roads.some((r) => r.town === q.giver!.town), q.id).toBe(true);
    }
  });

  it('tell of what lives there, of its own map, and of towns it has a road to', () => {
    for (const s of SIGHTS) {
      const area = HUNTING_AREAS[s.areaId]!;
      for (const f of s.teaches ?? []) {
        const [kind, id, what, which] = f.split(':') as [string, string, string, string?];
        expect(factKind(f), f).not.toBeNull();
        if (kind === 'map') { expect(id, f).toBe(s.areaId); expect('CD', f).toContain(area.map[+what.split('.')[1]!]![+what.split('.')[0]!]); continue; }
        expect(area.spawns.some((x) => x.monsterId === id), f).toBe(true);
        if (what === 'ability') expect(habitsOf(MONSTERS[id]!).some((a) => a.id === which) || which === 'fruit', f).toBe(true);
      }
      if (s.town) expect(area.roads.some((r) => r.town === s.town && r.cells > 0), sightId(s)).toBe(true);
    }
  });

  it('are named and described shortly, and name nobody from the source works', () => {
    expect(new Set(SIGHTS.map((s) => s.nameKo)).size).toBe(SIGHTS.length);
    for (const s of SIGHTS) {
      expect(s.nameKo.length, s.nameKo).toBeLessThanOrEqual(16);
      expect(s.noteKo.length, s.nameKo).toBeGreaterThan(40);
      expect(s.noteKo.length, s.nameKo).toBeLessThanOrEqual(110);
      for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(`${s.nameKo}${s.noteKo}`.includes(who), who).toBe(false);
    }
  });
});

describe('coming upon a place', () => {
  it('leaves the fights of a hunt exactly as they are without one', () => {
    // something one knows changes how one fights, so only a height is set out here, and the map plays no part in a fight
    const height = ahead(FIELD.id).filter((s) => s.view);
    for (const seed of [3, 11, 58]) {
      const without = simulateHunting(strong(), FIELD, STARTING_POLICY, 240, seed), r = simulateHunting({ ...strong(), sights: height }, FIELD, STARTING_POLICY, 240, seed);
      expect([r.rngState, r.xpGained, r.kills, r.drops, r.damageTaken, r.state.hp]).toEqual([without.rngState, without.xpGained, without.kills, without.drops, without.damageTaken, without.state.hp]);
    }
  });

  it('happens once, when its cell is drawn, and shows the cells around a height', () => {
    const height = ahead(FIELD.id).filter((s) => s.view), [s] = height as [HuntSight];
    const r = simulateHunting({ ...strong(), sights: height }, FIELD, SURVEY, 400, 5, { traceBouts: 400 });
    expect(r.sights).toEqual([s.id]);
    expect(r.state.sights).toEqual([]);
    expect(r.trace.flatMap((b) => b.ev).filter((e) => e.k === 'sight')).toEqual([{ t: 0, k: 'sight', id: s.id }]);
    for (let y = s.y - 1; y <= s.y + 1; y++) for (let x = s.x - 1; x <= s.x + 1; x++) expect(r.observations[cellFragment(FIELD.id, x, y)], `${x}.${y}`).toBeGreaterThan(0);
    expect(r.observations[sightFragment(s.id)]).toBe(1);
  });

  it('is told of on a map one already has, too, and then it is only the place that is new', () => {
    const counts = Object.fromEntries(cells(FIELD).map((id) => [id, 9])), knowledge = Object.fromEntries(cells(FIELD).map((id) => [id, 'verified' as const]));
    const height = ahead(FIELD.id).filter((s) => s.view);
    const r = simulateHunting({ ...strong(), knowledge, knowledgeCounts: counts, sights: height }, FIELD, { ...SURVEY, scoutFocus: 'monster' }, 600, 9);
    expect(r.sights).toEqual([height[0]!.id]);
    expect(Object.keys(r.observations).filter((id) => id.startsWith('map:') && !id.endsWith(':visited'))).toEqual([]);
  });

  it('gives a guess at how something moves, and no more than a guess', () => {
    // one of the tracks of the field: which of several one comes to first is another matter
    const tracks = ahead(FIELD.id).filter((s) => s.teaches).slice(0, 1), fact = tracks[0]!.teaches![0]!;
    const seed = Array.from({ length: 40 }, (_, i) => i + 1).find((n) => simulateHunting({ ...strong(), sights: tracks }, FIELD, SURVEY, 1, n).sights)!;
    const r = simulateHunting({ ...strong(), sights: tracks }, FIELD, SURVEY, 1, seed);
    expect(r.observations[fact]).toBeGreaterThanOrEqual(BALANCE.knowledge.thresholds.ability[0]);
    expect(r.observations[fact]).toBeLessThan(BALANCE.knowledge.thresholds.ability[1]);
    // whoever knows it better than that has nothing to learn there
    const sure = simulateHunting({ ...strong(), knowledge: { [fact]: 'verified' }, knowledgeCounts: { [fact]: 50 }, sights: tracks }, FIELD, SURVEY, 1, seed);
    expect(sure.sights).toEqual([tracks[0]!.id]);
    expect(sure.state.knowledgeCounts![fact]).toBeLessThanOrEqual(51);
  });

  it('shows the way to a town, unless the way is barred', () => {
    const post = ahead(PLAIN.id).filter((s) => s.town), town = post[0]!.town!;
    const r = simulateHunting({ ...strong(), sights: post }, PLAIN, SURVEY, 400, 5);
    expect(r.townsFound).toEqual([{ id: town, by: expect.stringMatching(/^(sight|map)$/) }]);
    expect(r.observations[townFragment(town)]).toBe(1);
    const barred = simulateHunting({ ...strong(), sights: post }, { ...PLAIN, roads: PLAIN.roads.filter((x) => x.town !== town) }, SURVEY, 400, 5);
    expect(barred.sights).toEqual([post[0]!.id]);
    expect(barred.townsFound).toEqual([]);
  });

  it('comes to the same in one go and in many', () => {
    const state = { ...strong(), sights: ahead(FOREST.id) }, once = simulateHunting(state, FOREST, STARTING_POLICY, 480, 22);
    let s = state as HuntState, seed = 22;
    const found: string[] = [];
    for (let i = 0; i < 160; i++) {
      const r = simulateHunting(s, FOREST, STARTING_POLICY, 3, seed);
      found.push(...r.sights ?? []);
      ({ state: s, rngState: seed } = r);
      if (r.outcome !== 'continue') break;
    }
    expect(found).toEqual(once.sights);
    expect(found.length).toBeGreaterThan(0);
    expect(s.knowledgeCounts).toEqual(once.state.knowledgeCounts);
    expect(s.hp).toBe(once.state.hp);
  });
});

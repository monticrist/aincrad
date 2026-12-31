import { describe, expect, it } from 'vitest';
import { CHESTS, HUNTING_AREAS, SOURCE_PEOPLE, chestId, chestsOn, getItem } from '@aincrad/game-data';
import { STARTING_POLICY, alarmCalls, cellFragment, npcAlly, simulateHunting, type HuntChest, type HuntState, type HuntingPolicy } from '../src/index.ts';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { liveState } from './hunting-helpers.ts';

const KEEP = HUNTING_AREAS['f1-fallen-keep']!, FOREST = HUNTING_AREAS['f1-horunka-forest']!;
const SURVEY: HuntingPolicy = { ...STARTING_POLICY, engage: 'scout', scoutFocus: 'area' };
const shut = (areaId: string, seek = false): HuntChest[] =>
  chestsOn(areaId).map((c) => ({ id: chestId(c), x: c.x, y: c.y, ...(c.sealed && { sealed: true as const, ...(seek && { seek: true as const }) }) }));
const whole = (area: typeof KEEP) => Object.fromEntries(area.map.flatMap((row, y) => [...row].map((_, x) => [cellFragment(area.id, x, y), 'observed' as const])));
const strong = (): HuntState => ({ ...liveState({ level: 10, prof: 260, weapon: 'ironSword', armorDef: 4, potions: 20 }), knowledge: {}, knowledgeCounts: {} });
const crew = () => ({ role: 'striker' as const, leader: true, allies: ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!)) });

describe('chests as they lie (A68)', () => {
  it('lie on dry ground inside the map of a ground that exists, one to a cell', () => {
    expect(new Set(CHESTS.map(chestId)).size).toBe(CHESTS.length);
    for (const c of CHESTS) {
      const code = HUNTING_AREAS[c.areaId]?.map[c.y]?.[c.x];
      expect(code, chestId(c)).toBeDefined();
      expect('WE', chestId(c)).not.toContain(code);
    }
    // every ground has something to find on it, and only what is walled in is sealed
    for (const a of Object.values(HUNTING_AREAS)) expect(chestsOn(a.id).some((c) => !c.sealed), a.id).toBe(true);
    for (const c of CHESTS.filter((x) => x.sealed)) expect(HUNTING_AREAS[c.areaId]!.kind, chestId(c)).not.toBe('field');
  });

  it('hold things that exist, and name nobody from the source works', () => {
    for (const c of CHESTS) {
      expect(Object.keys(c.holds).length, chestId(c)).toBeGreaterThan(0);
      expect(c.holds.xp, chestId(c)).toBeUndefined();
      for (const id of Object.keys(c.holds.items ?? {})) expect(getItem(id)?.stackable, id).toBe(true);
      for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(`${c.nameKo}${c.noteKo}`.includes(who), who).toBe(false);
    }
  });
});

describe('coming past a chest', () => {
  it('leaves a hunt exactly as it is without one', () => {
    const chests = shut(FOREST.id), state = strong();
    for (const seed of [3, 11, 58]) {
      const without = simulateHunting(state, FOREST, STARTING_POLICY, 240, seed), r = simulateHunting({ ...state, chests }, FOREST, STARTING_POLICY, 240, seed);
      const { chests: found, state: { chests: left, ...after }, ...rest } = r;
      expect({ ...rest, state: after }).toEqual(without);
      expect((found ?? []).length + left!.length).toBe(chests.length);
    }
  });

  it('puts what was in it to use at once, so that it comes to the same in one go and bit by bit', () => {
    const chests = shut(FOREST.id).map((c) => ({ ...c, brings: { healingPotion: 3, teleportCrystal: 1, blackBread: 2 } })), start = { ...strong(), potions: 0, crystals: 0, pantry: {} };
    const whole = simulateHunting({ ...start, chests }, FOREST, SURVEY, 400, 5);
    expect(whole.chests!.length).toBe(2);
    expect(whole.state.potions + whole.potionsUsed).toBe(6);
    expect(whole.state.crystals).toBe(2);
    let state: typeof whole.state = { ...start, chests }, seed = 5, used = 0;
    for (let i = 0; i < 20; i++) { const r = simulateHunting(state, FOREST, SURVEY, 20, seed); state = r.state; seed = r.rngState; used += r.potionsUsed; }
    expect([state.hp, state.xp, state.potions, used]).toEqual([whole.state.hp, whole.state.xp, whole.state.potions, whole.potionsUsed]);
  });

  it('opens a plain one when its cell is drawn, and not before', () => {
    const r = simulateHunting({ ...strong(), chests: shut(FOREST.id) }, FOREST, SURVEY, 400, 5, { traceBouts: 400 });
    expect(r.chests!.map((c) => c.how)).toEqual(['opened', 'opened']);
    for (const c of chestsOn(FOREST.id)) {
      expect(r.observations[cellFragment(FOREST.id, c.x, c.y)]).toBeGreaterThan(0);
      expect(r.trace.flatMap((b) => b.ev).filter((e) => e.k === 'chest' && e.id === chestId(c))).toEqual([{ t: 0, k: 'chest', id: chestId(c), how: 'opened' }]);
    }
    expect(r.state.chests).toEqual([]);
  });

  it('opens it on a map one already has, however one hunts there', () => {
    const r = simulateHunting({ ...strong(), knowledge: whole(FOREST), chests: shut(FOREST.id) }, FOREST, { ...SURVEY, scoutFocus: 'monster' }, 600, 9);
    expect(r.chests!.map((c) => c.how)).toEqual(['opened', 'opened']);
  });

  it('comes to the same in one go and in many', () => {
    const chests = shut(KEEP.id, true), state = { ...strong(), party: crew(), chests };
    const once = simulateHunting(state, KEEP, STARTING_POLICY, 120, 21);
    let s = state as HuntState, seed = 21;
    const found = [];
    for (let i = 0; i < 40; i++) {
      const r = simulateHunting(s, KEEP, STARTING_POLICY, 3, seed);
      found.push(...r.chests ?? []);
      ({ state: s, rngState: seed } = r);
      if (r.outcome !== 'continue') break;
    }
    expect(found).toEqual(once.chests);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe('a sealed chest', () => {
  it('is only taken note of, once, by whoever has not decided to open it', () => {
    const r = simulateHunting({ ...strong(), chests: shut(KEEP.id) }, KEEP, SURVEY, 500, 4);
    const sealed = shut(KEEP.id).find((c) => c.sealed)!;
    expect(r.chests!.filter((c) => c.id === sealed.id)).toEqual([{ id: sealed.id, how: 'seen' }]);
    expect(r.state.chests).toEqual([sealed]);
  });

  it('calls in more of them than there are hunters, and opens once they are beaten', () => {
    const chests = shut(KEEP.id, true), sealed = chests.find((c) => c.sealed)!;
    const r = simulateHunting({ ...strong(), party: crew(), chests }, KEEP, STARTING_POLICY, 200, 21, { traceBouts: 200 });
    const bout = r.trace.find((b) => b.ev.some((e) => e.k === 'chest' && e.how === 'call'))!;
    expect(bout.ev.find((e) => e.k === 'enc')).toMatchObject({ pack: alarmCalls(1, 6) });
    expect(alarmCalls(1, 6)).toBe(7);
    expect(bout.ev.filter((e) => e.k === 'chest' && e.id === sealed.id).map((e) => 'how' in e && e.how)).toEqual(['call', 'opened']);
    expect(bout.ev.filter((e) => e.k === 'kill').length).toBeGreaterThanOrEqual(1);
    expect(r.state.chests!.some((c) => c.id === sealed.id)).toBe(false);
  });

  it('stays shut when the ring is not beaten, and is not tried again unasked', () => {
    const weak = { ...liveState({ level: 3, prof: 60, potions: 5 }), chests: shut(KEEP.id, true).filter((c) => c.sealed) };
    const lost = Array.from({ length: 60 }, (_, i) => simulateHunting(weak, KEEP, STARTING_POLICY, 60, i + 1)).find((r) => r.outcome !== 'dead' && r.chests?.some((c) => c.how === 'lost'))!;
    expect(lost.chests!.filter((c) => c.how !== 'seen')).toEqual([{ id: weak.chests[0]!.id, how: 'lost' }]);
    expect(lost.state.chests![0]).not.toHaveProperty('seek');
  });

  it('is left for another time while scouting, hurt or out of potions', () => {
    const chests = shut(KEEP.id, true).filter((c) => c.sealed);
    const tries = (state: HuntState, policy = STARTING_POLICY) => [1, 2, 3].some((seed) => simulateHunting(state, KEEP, policy, 150, seed).chests?.some((c) => c.how !== 'seen'));
    expect(tries({ ...strong(), chests }, SURVEY)).toBe(false);
    expect(tries({ ...strong(), chests, potions: 0 })).toBe(false);
    expect(tries({ ...strong(), chests })).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { BALANCE, FLOORS, NPC_ADVENTURERS, NPC_WAYS, getItem, type NpcAdventurerDef } from '@aincrad/game-data';
import {
  advanceNpcCareer, adventurer, createNpcCareer, followsLeader, gateTown, guessedLevel, hasSettled, npcFee, npcShare, npcStepMs, NPC_CAREER_STEP_MS, townFragment, type NpcCareer,
} from '../src/index.ts';

/** A53: companions are people of the world, and differ for reasons of their own. */
const MIN = NPC_CAREER_STEP_MS;
function live(n: NpcAdventurerDef, minutes: number, from = createNpcCareer(n)): NpcCareer {
  let c = from;
  while (c.steps < minutes && c.activity !== 'dead') c = advanceNpcCareer(c, n);
  return c;
}
const at = (id: string) => NPC_ADVENTURERS.find((n) => n.id === id)!;

describe('companions of the world (A53)', () => {
  it('live in towns that exist, with a way of life, a name of their own and equipment they can wear', () => {
    expect(new Set(NPC_ADVENTURERS.map((n) => n.id)).size).toBe(NPC_ADVENTURERS.length);
    expect(new Set(NPC_ADVENTURERS.map((n) => n.nameKo)).size).toBe(NPC_ADVENTURERS.length);
    for (const n of NPC_ADVENTURERS) {
      expect(FLOORS[n.floor]!.towns.some((t) => t.id === n.home), n.id).toBe(true);
      expect(NPC_WAYS).toContain(n.way);
      expect(n.reach, n.id).toBeGreaterThanOrEqual(n.level);
      expect(getItem(n.item)!.weapon!.type, n.id).toBe(n.weapon);
      for (const id of [n.item, n.armor]) expect(getItem(id)!.gear?.level ?? 1, `${n.id} ${id}`).toBeLessThanOrEqual(n.level);
    }
  });

  it('leave a newcomer a whole party to hire from, in the town everybody knows, for good', () => {
    // even when everybody there has got as far as they mean to
    const willing = NPC_ADVENTURERS.filter((n) => n.home === gateTown(1) && followsLeader(n.reach, 1));
    expect(willing.length).toBeGreaterThanOrEqual(BALANCE.capacity.partyMembers - 1);
    expect(new Set(willing.map((n) => adventurer(n).role))).toEqual(new Set(['tank', 'striker', 'support']));
  });

  it('spend as much of their time outside as their way of life says', () => {
    for (const id of ['npc-t-bram', 'npc-tank-1', 'npc-support-1', 'npc-b-tabi']) {
      const n = at(id);
      let c = createNpcCareer(n), out = 0;
      while (c.steps < 4000 && c.activity !== 'dead') {
        c = advanceNpcCareer(c, n);
        if (c.lastAction === 'hunt' || c.lastAction === 'return' || c.lastAction === 'train') out++;
      }
      expect(c.activity, `${id} lives`).not.toBe('dead');
      const share = BALANCE.npc.ways[n.way];
      // rest after a hard day comes on top, so it can be less, and never much more
      expect(out / c.steps, id).toBeLessThan(share * 1.1);
      expect(out / c.steps, id).toBeGreaterThan(share * 0.6);
    }
  });

  it('say when they are due next, and time at home passes in one step', () => {
    const n = at('npc-b-tabi');
    let c = createNpcCareer(n);
    for (let i = 0; i < 200 && !c.home; i++) c = advanceNpcCareer(c, n);
    expect(npcStepMs(c)).toBe((1 + c.home!) * MIN);
    const before = c.steps, away = c.home!;
    c = advanceNpcCareer(c, n);
    expect(c.steps).toBe(before + 1 + away);
    expect(npcStepMs(createNpcCareer(n))).toBe(MIN);
  });

  it('stop growing where they meant to get, so they stay as different as they are', () => {
    const n = { ...at('npc-tank-1'), reach: 3 };
    const start = createNpcCareer(n), later = live(n, 3 * 1440);
    expect(hasSettled(n, later.hunt.level)).toBe(true);
    expect(later.kills).toBeGreaterThan(50);
    expect(later.hunt).toMatchObject({ level: start.hunt.level, attributes: start.hunt.attributes });
    expect(later.hunt.weaponSkill!.proficiency).toBe(start.hunt.weaponSkill!.proficiency);
    // one that means to go further does
    expect(live({ ...n, reach: 9 }, 3 * 1440).hunt.level).toBeGreaterThan(3);
  });

  it('carry on from a career saved before towns, homes and close calls were part of it', () => {
    const n = at('npc-striker-2'), saved = createNpcCareer(n);
    saved.hunt.level = 9;
    saved.hunt.knowledge = {};
    const c = live(n, 600, JSON.parse(JSON.stringify(saved)) as NpcCareer);
    expect(c.hunt.level).toBeGreaterThanOrEqual(9);
    expect(c.steps).toBeGreaterThanOrEqual(600);
  });

  it('know their way home', () => {
    for (const n of NPC_ADVENTURERS) expect(createNpcCareer(n).hunt.knowledge).toMatchObject({ [townFragment(n.home)]: 'verified' });
  });

  it('ask more the stronger they are, more yet if they live for money, and less if they live to help', () => {
    const fees = Array.from({ length: 12 }, (_, i) => npcFee(i + 1, (i + 1) * 20, []));
    expect(fees).toEqual([...fees].sort((a, b) => a - b));
    expect(new Set(fees).size).toBe(fees.length);
    expect(npcFee(8, 200, ['profitSeeker'])).toBeGreaterThan(npcFee(8, 200, []));
    expect(npcFee(8, 200, ['helper'])).toBeLessThan(npcFee(8, 200, []));
    for (const f of fees) expect(f % BALANCE.npc.fee.step).toBe(0);
  });

  it('keep a tenth of what a hunt brings, more or less by who they are and never by how strong (A84)', () => {
    expect(npcShare({ features: [] })).toBe(BALANCE.npc.share);
    expect(npcShare({ features: ['profitSeeker'] })).toBeGreaterThan(BALANCE.npc.share);
    expect(npcShare({ features: ['helper'] })).toBeLessThan(BALANCE.npc.share);
    // the dearest five of them still leave their leader a good part
    const dearest = NPC_ADVENTURERS.map(npcShare).sort((a, b) => b - a).slice(0, BALANCE.capacity.partyMembers - 1);
    expect(dearest.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(65);
  });

  it('give a stranger a guess at their level that holds, and is not always in the same place of it', () => {
    const places = new Set<number>();
    for (const n of NPC_ADVENTURERS) {
      for (const level of [1, n.level, n.reach]) {
        const { from, to } = guessedLevel(n, level);
        expect(from).toBeLessThanOrEqual(level);
        expect(to).toBeGreaterThanOrEqual(level);
        expect(to - from).toBe(BALANCE.npc.guessWidth);
        expect(guessedLevel(n, level)).toEqual({ from, to });
      }
      places.add(n.reach - guessedLevel(n, n.reach).from);
    }
    expect(places.size).toBeGreaterThan(1);
  });

  it('follow nobody far below them, and nothing of the leader makes them stronger', () => {
    const margin = BALANCE.npc.followMargin;
    expect(followsLeader(1 + margin, 1)).toBe(true);
    expect(followsLeader(2 + margin, 1)).toBe(false);
    expect(followsLeader(1, 12)).toBe(true);
  });
});

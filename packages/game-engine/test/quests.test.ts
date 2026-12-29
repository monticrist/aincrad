import { describe, expect, it } from 'vitest';
import { BALANCE, QUESTS, getNpc, type QuestDef } from '@aincrad/game-data';
import {
  asLived, beginQuest, besideOf, deadlineOf, goalOf, goalProgress, leadsTo, openStep, passTime, pathsFrom, simulateHunting, throughHunt,
  type HuntAccount, type HuntDeed, type HuntingPolicy, type QuestRun,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const WEST = 'f1-west-field', FOREST = 'f1-horunka-forest';
const MINUTE = 60_000, BOUT = BALANCE.hunting.boutSeconds * 1000;
const none = () => 0;

const TALE: QuestDef = {
  id: 'tale', floor: 1, nameKo: '이야기', summaryKo: '', canon: false,
  lead: { textKo: '' },
  steps: [
    { id: 'look', nameKo: '', textKo: '', requirement: { kind: 'search', areaId: WEST, minutes: 2 } },
    { id: 'fight', nameKo: '', textKo: '', requirement: { kind: 'slay', areaId: WEST, count: 3, monsterId: 'frenzyBoar' } },
    { id: 'rest', nameKo: '', textKo: '', requirement: { kind: 'wait', minutes: 10 } },
    { id: 'fork', nameKo: '', textKo: '', branches: [
      { id: 'left', nameKo: '', textKo: '', next: 'draw' }, { id: 'right', nameKo: '', textKo: '', next: 'end:short' },
    ] },
    { id: 'draw', nameKo: '', textKo: '', requirement: { kind: 'map', areaId: WEST, cells: 5 } },
    { id: 'tell', nameKo: '', textKo: '', requirement: { kind: 'meet', town: 'f1-town-of-beginnings' }, next: 'end:long' },
  ],
  endings: ['short', 'long'].map((id) => ({ id, nameKo: '', textKo: '', reward: {}, trace: { town: 'f1-town-of-beginnings', textKo: '' } })),
};
/** a part of a hunt, one deed a bout unless told otherwise */
const hunt = (deeds: HuntDeed[], x: Partial<HuntAccount> = {}): HuntAccount =>
  ({ areaId: WEST, deeds, from: 0, boutMs: BOUT, until: (deeds.at(-1)?.bout ?? -1) * BOUT + BOUT, scouting: false, cells: {}, ...x });
const bouts = (n: number, kills?: Record<string, number>, first = 0): HuntDeed[] => Array.from({ length: n }, (_, i) => ({ bout: first + i, ground: true, ...(kills && { kills }) }));

describe('a quest that goes on by itself (A46)', () => {
  it('counts what a bout did for the step that was open when it began', () => {
    // two minutes of looking are eight bouts; the kills of the eighth still belong to the search
    const run = throughHunt(TALE, beginQuest(TALE, 0), hunt(bouts(9, { frenzyBoar: 1 })));
    expect(run).toMatchObject({ step: 'fight', have: 1, stepAt: 8 * BOUT });
    expect(run.opened.map((o) => [o.step, o.at])).toEqual([['look', 0], ['fight', 8 * BOUT]]);
    expect(goalProgress(goalOf(TALE, run)!, run, none, 0)).toEqual({ have: 1, need: 3 });
  });

  it('comes out the same however the hunt is cut into parts', () => {
    const deeds = [...bouts(8), ...bouts(2, { frenzyBoar: 1 }, 8), { bout: 10, ground: true as const, kills: { frenzyBoar: 1, greenWorm: 2 } }, ...bouts(60, undefined, 11)];
    const whole = throughHunt(TALE, beginQuest(TALE, 0), hunt(deeds));
    expect(whole.step).toBe('fork');
    for (const size of [1, 3, 7]) {
      let run = beginQuest(TALE, 0);
      for (let i = 0; i < deeds.length; i += size) {
        const part = deeds.slice(i, i + size).map((d) => ({ ...d, bout: d.bout - i }));
        run = throughHunt(TALE, run, hunt(part, { from: i * BOUT, until: (i + part.length) * BOUT }));
      }
      expect(run, String(size)).toEqual(whole);
    }
  });

  it('looks twice as fast when out to look, only on the ground itself, and only there', () => {
    const after = (deeds: HuntDeed[], x: Partial<HuntAccount> = {}) => throughHunt(TALE, beginQuest(TALE, 0), hunt(deeds, x));
    expect(BALANCE.quest.scoutSearch).toBe(2);
    expect(after(bouts(4), { scouting: true }).step).toBe('fight');
    expect(after(bouts(4)).have).toBe(4);
    expect(after(bouts(20), { areaId: FOREST }).have).toBe(0);
    // the walk there and back is not the ground
    expect(after(bouts(20).map(({ bout }) => ({ bout, kills: { frenzyBoar: 1 } }))).have).toBe(0);
  });

  it('starts looking anew when a creature to be spared is killed', () => {
    const spare: QuestDef = { ...TALE, steps: [{ ...TALE.steps[0]!, requirement: { kind: 'search', areaId: WEST, minutes: 2, spare: 'greenWorm' } }, ...TALE.steps.slice(1)] };
    const deeds = [...bouts(5, { frenzyBoar: 1 }), { bout: 5, ground: true as const, kills: { greenWorm: 1 } }, ...bouts(3, undefined, 6)];
    expect(throughHunt(spare, beginQuest(spare, 0), hunt(deeds))).toMatchObject({ step: 'look', have: 3 });
  });

  it('lets time and drawn maps do their part without a hunt, and stops where the player is asked', () => {
    let run = openStep(beginQuest(TALE, 0), 'rest', 5 * MINUTE);
    expect(passTime(TALE, run, none, 15 * MINUTE - 1)).toBe(run);
    run = passTime(TALE, run, none, 60 * MINUTE);
    expect(run).toMatchObject({ step: 'fork', stepAt: 15 * MINUTE });
    // nobody chooses but the player, however long it takes
    expect(passTime(TALE, run, () => 40, 1e12)).toBe(run);
    // a map that was drawn before is a map
    run = openStep(run, 'draw', 60 * MINUTE);
    expect(passTime(TALE, run, () => 4, 61 * MINUTE)).toBe(run);
    expect(passTime(TALE, run, () => 5, 61 * MINUTE)).toMatchObject({ step: 'tell', stepAt: 61 * MINUTE });
    // and one drawn during a hunt is finished in the very bout of its last cell
    const drawn = throughHunt(TALE, run, hunt([{ bout: 0, ground: true, cells: 1 }, { bout: 3, ground: true, cells: 1 }], { from: 60 * MINUTE, cells: { [WEST]: 3 }, until: 70 * MINUTE }));
    expect(drawn).toMatchObject({ step: 'tell', stepAt: 60 * MINUTE + 4 * BOUT });
  });

  it('turns when its hours run out, whether anybody is there or not', () => {
    const urgent: QuestDef = { ...TALE, limit: { hours: 1, steps: ['look', 'fight'], late: 'tell' } };
    const run = beginQuest(urgent, 0);
    expect(deadlineOf(urgent, run)).toBe(60 * MINUTE);
    expect(passTime(urgent, run, none, 60 * MINUTE - 1)).toBe(run);
    expect(passTime(urgent, run, none, 5000 * MINUTE)).toMatchObject({ step: 'tell', stepAt: 60 * MINUTE });
    expect(throughHunt(urgent, run, hunt([], { until: 60 * MINUTE }))).toMatchObject({ step: 'tell' });
    // past the steps it names there is no hurry any more
    expect(deadlineOf(urgent, openStep(run, 'rest', 0))).toBeNull();
  });

  it('knows where a choice leads, and what can still come of it', () => {
    expect(leadsTo(TALE, 'look')).toEqual({ step: 'fight' });
    expect(leadsTo(TALE, 'fork', 'right')).toEqual({ ending: 'short' });
    expect(leadsTo(TALE, 'tell')).toEqual({ ending: 'long' });
    expect([...pathsFrom(TALE, 'look').endings].sort()).toEqual(['long', 'short']);
    expect(pathsFrom(TALE, 'fork', 'left')).toEqual({ steps: new Set(['draw', 'tell']), endings: new Set(['long']) });
  });
});

describe('what a hunt tells its quests (A46, A47)', () => {
  const POLICY: HuntingPolicy = { potionAt: 55, disengageAt: 35, retreatAt: 40, crystalAt: null, swordSkills: 'balanced' };
  const strong = () => makeState({ level: 8, weapon: 'ironSword', armorDef: 8, potions: 60, prof: 200, attrs: { strength: 14, agility: 14, endurance: 14, vitality: 14 } as never });
  const wind = area('f1-wind-grassland');
  const stats = ({ deeds: _, ...r }: ReturnType<typeof simulateHunting>) => r;

  it('lists every bout without changing the hunt', () => {
    const plain = simulateHunting(strong(), wind, POLICY, 240, 7), told = simulateHunting(strong(), wind, POLICY, 240, 7, { deeds: true });
    expect(stats(told)).toEqual(plain);
    expect(plain.deeds).toBeUndefined();
    const sum = (key: 'kills' | 'drops') => told.deeds!.reduce<Record<string, number>>((all, d) => { for (const [id, n] of Object.entries(d[key] ?? {})) all[id] = (all[id] ?? 0) + n; return all; }, {});
    expect(sum('kills')).toEqual(told.kills);
    expect(sum('drops')).toEqual(told.drops);
    const cells = new Set(told.fragments.filter((f) => /:\d+\.\d+$/.test(f)));
    expect(told.deeds!.reduce((n, d) => n + (d.cells ?? 0), 0)).toBe(cells.size);
    expect(new Set(told.deeds!.map((d) => d.bout)).size).toBe(told.deeds!.length);
  });

  it('counts a cell once, and never one the account had', () => {
    const known = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`map:${wind.id}:${i % 8}.${Math.floor(i / 8)}`, 'observed' as const]));
    const r = simulateHunting({ ...strong(), knowledge: known }, wind, POLICY, 240, 7, { deeds: true });
    expect(r.deeds!.some((d) => d.cells)).toBe(false);
  });

  it('meets a named monster only when it is after it, and only until it falls', () => {
    const met = (seed: number, quarry?: string[]) => simulateHunting({ ...strong(), ...(quarry && { quarry }) }, wind, POLICY, 900, seed, { deeds: true });
    let fell = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const without = met(seed), after = met(seed, ['greyMuzzle']);
      expect(without.kills['greyMuzzle']).toBeUndefined();
      expect(Object.keys(without.observations).some((id) => id.includes('greyMuzzle'))).toBe(false);
      expect(after.kills['greyMuzzle'] ?? 0).toBeLessThanOrEqual(1);
      if (after.kills['greyMuzzle']) { fell++; expect(after.state.quarry).toEqual([]); }
      else if (after.outcome === 'continue') expect(after.state.quarry).toEqual(['greyMuzzle']);
    }
    expect(fell).toBeGreaterThan(5);
  });

  it('only watches it when it is out to look', () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = simulateHunting({ ...strong(), quarry: ['greyMuzzle'], searching: { id: 'searching', proficiency: 200, recent: {} } }, wind, { ...POLICY, engage: 'scout' }, 600, seed, { deeds: true });
      if (r.observations['monster:greyMuzzle:sighted']) seen++;
    }
    expect(seen).toBeGreaterThan(4);
  });
});

/** kept as a type check: what the server stores is what the rules read */
const stored: QuestRun = { step: 'look', startedAt: 0, stepAt: 0, have: 0, opened: [{ step: 'look', at: 0, choice: 'left' }] };
void stored;

/** A story gone through with a companion at one's side (A61) is the same story: what is written over it must fit what it is written over. */
describe('a story with somebody at one\'s side', () => {
  const told = QUESTS.filter((q) => q.beside);
  it('exists, and names only steps, ways and endings that are there', () => {
    expect(told.length).toBeGreaterThan(0);
    for (const q of told) {
      const steps = new Map(q.steps.map((s) => [s.id, s]));
      for (const [id, over] of Object.entries(q.beside!.steps)) {
        expect(steps.has(id), `${q.id} ${id}`).toBe(true);
        for (const branch of Object.keys(over.branches ?? {})) expect(steps.get(id)!.branches!.map((b) => b.id), `${q.id} ${id} ${branch}`).toContain(branch);
      }
      for (const id of Object.keys(q.beside!.endings)) expect(q.endings!.map((e) => e.id), `${q.id} ${id}`).toContain(id);
    }
  });
  it('keeps every step, way and ending, whoever it is, and calls them by their own name', () => {
    for (const q of told) for (const by of q.beside!.who) {
      const mine = besideOf(q, by), name = getNpc(by)!.nameKo, first = getNpc(q.beside!.who[0]!)!.nameKo;
      expect(mine.steps.map((s) => [s.id, s.next, s.requirement?.kind, s.branches?.map((b) => [b.id, b.next])])).toEqual(q.steps.map((s) => [s.id, s.next, s.requirement?.kind, s.branches?.map((b) => [b.id, b.next])]));
      expect(mine.endings!.map((e) => e.id)).toEqual(q.endings!.map((e) => e.id));
      const text = JSON.stringify([mine.steps, mine.endings, mine.beside]);
      expect(text).toContain(name);
      if (name !== first) expect(text).not.toContain(first);
      // the particles in the texts are those of a name that ends in a vowel
      expect((name.charCodeAt(name.length - 1) - 0xac00) % 28, name).toBe(0);
    }
  });
  it('is only for whoever began it so, and for the companions it was written for', () => {
    for (const q of told) {
      expect(asLived(q, beginQuest(q, 0))).toBe(q);
      expect(asLived(q)).toBe(q);
      expect(besideOf(q, 'npc-tank-1')).toBe(q);
      const by = q.beside!.who[0]!;
      expect(asLived(q, beginQuest(q, 0, by))).toBe(besideOf(q, by));
    }
  });
});

import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { DEFAULT_POLICY, huntRules, planTimetable, playerAlly, simulateHunting, type HuntingPolicy, type PlanHunter } from '../src/index.ts';
import { area, liveState, makeState } from './hunting-helpers.ts';

const field = { ...area('f1-labyrinth-outskirts'), encounterChance: 1, surroundChance: 0 };
const hero = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword' });
const orders: HuntingPolicy = { ...DEFAULT_POLICY, chain: ['slant', 'basic'], position: 'vanguard' };
const ally = playerAlly('pc:b', 'B', 'striker', hero, orders);
const pair = { ...hero, party: { role: 'striker' as const, allies: [ally] } };
const run = (tempo: HuntingPolicy['tempo'], seed: number, extras: Partial<HuntingPolicy> = {}) =>
  simulateHunting(pair, field, { ...orders, tempo, ...extras }, 1, seed, { traceBouts: 1 }).trace[0]!.ev;

describe('overlapping sword skills', () => {
  it('waits before preparation, hits inside the stagger and protects the first recovery', () => {
    const ev = run('disciplined', 4);
    const skills = ev.filter(e => e.k === 'act' && e.a === 'skill');
    const lead = ev.find(e => e.k === 'hit' && e.ss === 'slant')!;
    const follow = ev.find(e => e.k === 'ally' && e.ss === 'slant')!;
    expect(ev.find(e => e.k === 'act' && e.a === 'wait')).toMatchObject({ i: 1, d: 500 });
    expect(skills[0]!.t).toBeLessThan(skills[1]!.t);
    expect(skills[1]!.t).toBeLessThan(lead.t);
    expect(ev.find(e => e.k === 'switch')).toMatchObject({ t: lead.t, from: 0, to: 1, prepared: 1 });
    expect(follow.t - lead.t).toBeGreaterThan(0);
    expect(follow.t - lead.t).toBeLessThan(BALANCE.hunting.switch.staggerMs);
    const act = skills[0]!;
    if (act.k !== 'act') throw new Error('missing skill');
    expect(follow.t).toBeLessThan(act.t + act.d);
    expect(ev.some(e => e.k === 'mon' && e.t >= lead.t && e.t < act.t + act.d)).toBe(false);
    expect(ev.find(e => e.k === 'wind')).toMatchObject({ tgt: 1 });
    const fast = run('efficient', 4).filter(e => e.k === 'act' && e.a === 'skill');
    expect(fast[0]!.t).toBe(fast[1]!.t);
    expect(run('disciplined', 4, { switch: 'off' }).some(e => e.k === 'switch')).toBe(false);
  });

  it('shares timing with the preview and never advances a late partner through a cooldown', () => {
    const lane: PlanHunter = { openMs: 0, order: 0, switch: 'mutual', windowMs: 0, intervalMs: 1785,
      steps: [{ kind: 'skill', startupMs: 530, postMs: 950 }, { kind: 'basic', startupMs: 0, postMs: 0 }] };
    for (const tempo of ['efficient', 'disciplined'] as const) {
      const preview = planTimetable([lane, lane], 2000, tempo);
      const actual = run(tempo, 4).filter(e => e.k === 'act' && e.t <= 2000 && e.a === 'skill');
      expect(preview.actions.filter(a => a.kind === 'skill').map(a => a.start)).toEqual(actual.map(e => e.t));
    }
    const late = planTimetable([lane, { ...lane, openMs: 1500 }], 2000, 'disciplined');
    expect(late.actions.find(a => a.hunter === 1 && a.kind === 'skill')!.start).toBeGreaterThanOrEqual(1500);
  });

  it('cancels player preparation on an enemy technique and lets a faster counter cancel the enemy', () => {
    const solo = (seed: number, policy: Partial<HuntingPolicy>) =>
      simulateHunting(hero, field, { ...DEFAULT_POLICY, ...policy }, 1, seed, { traceBouts: 1 }).trace[0]!.ev;
    const orders: Partial<HuntingPolicy> = { chain: ['slant'], swordSkills: 'aggressive' };
    // The earlier fixture now meets the heavy cleave within 70 ms. It is a clash, not a startup interrupt.
    expect(solo(2, orders)).toContainEqual(expect.objectContaining({ k: 'clash', t: 3500 }));
    const ev = solo(4, orders);
    const cut = ev.findIndex(e => e.k === 'cut');
    expect(ev[cut - 1]).toMatchObject({ k: 'mon', ab: 'arcCut', startup: 1, res: 'counter' });
    expect(ev[cut]).toMatchObject({ ss: 'slant' });
    expect(ev.slice(cut + 1).find(e => e.k === 'hit' || e.k === 'act')?.k).not.toBe('hit');
    // Novices need not fit an unfamiliar 1250 ms wind-up after recall and judgment.
    // Exercise reactive counters with a trained, informed hunter; do not grant
    // confirmed breakability to the ordinary opportunistic rotation.
    const trained = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword',
      attrs: { reaction: 25, judgment: 25, endurance: 25 } });
    trained.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'verified' };
    const arcField = { ...field, spawns: [{ monsterId: 'ruinKoboldTrooper', weight: 1 }] };
    const counters = (interrupt: boolean) => Array.from({ length: 96 }, (_, i) =>
      simulateHunting(trained, arcField, { ...DEFAULT_POLICY, interrupt, swordSkills: 'opportunistic' },
        1, i + 1, { traceBouts: 1 }).trace[0]!.ev
    ).flat().filter(e => e.k === 'break' && e.ab === 'arcCut').length;
    expect(counters(true)).toBeGreaterThan(counters(false));
  });

  it("cancels player preparation on an enemy technique and lets a faster counter cancel the enemy (today's rules)", () => {
    const today = { ...hero, ...huntRules() };
    let cuts = 0, clashes = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const ev = simulateHunting(today, field, { ...DEFAULT_POLICY, chain: ['slant'], swordSkills: 'aggressive' }, 1, seed, { traceBouts: 1 }).trace[0]!.ev;
      for (const [i, e] of ev.entries()) {
        // A blow that arrives together with the technique meets the blade: a clash, not an interrupted startup.
        if (e.k === 'clash') {
          clashes++;
          expect(ev.some((x) => x.t === e.t && (x.k === 'cut' || (x.k === 'mon' && x.startup)))).toBe(false);
        }
        if (e.k !== 'cut') continue;
        cuts++;
        expect(e.ss).toBe('slant');
        expect(ev[i - 1]).toMatchObject({ k: 'mon', ab: 'arcCut', startup: 1, res: 'counter' });
        // What was cut off never lands.
        expect(ev.slice(i + 1).find((x) => x.k === 'hit' || x.k === 'act')?.k).not.toBe('hit');
      }
    }
    expect(cuts).toBeGreaterThan(10);
    expect(clashes).toBeGreaterThan(5);
    const trained = liveState({ prof: 90, armorDef: 4, weapon: 'ironSword', attrs: { reaction: 25, judgment: 25, endurance: 25 } });
    trained.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'verified' };
    const counters = (interrupt: boolean) => Array.from({ length: 96 }, (_, i) =>
      simulateHunting(trained, field, { ...DEFAULT_POLICY, interrupt, swordSkills: 'opportunistic' }, 1, i + 1, { traceBouts: 1 }).trace[0]!.ev)
      .flat().filter((e) => e.k === 'break' && e.ab === 'arcCut').length;
    // A few of its techniques break by the ordinary weight of the blows (poise). Whoever reacts to it breaks clearly more.
    expect(counters(true)).toBeGreaterThan(counters(false) * 1.2);
  });
});

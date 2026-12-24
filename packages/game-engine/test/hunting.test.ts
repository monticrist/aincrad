import { describe, expect, it } from 'vitest';
import { huntingPolicySchema } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { DEFAULT_POLICY, normalizePolicy, simulateHunting, swordSkillRotation, validatePolicy, type HuntingPolicy } from '../src/index.ts';
import { area, GOING_HOME, liveState, makeState, NO_POLICY } from './hunting-helpers.ts';
import { getMonster } from '@aincrad/game-data';
import { moveConditions, readingChance } from '../src/moveConditions.ts';
import { getNpc } from '@aincrad/game-data';
import { fieldSuggestion, npcAlly } from '../src/index.ts';
import { executionDelay, selectSpeciesTable, timetablePrecision } from '../src/timing.ts';

const deathRate = (mk: () => ReturnType<typeof makeState>, areaId: string, policy: HuntingPolicy, n = 300, bouts = 240) => {
  let dead = 0;
  for (let s = 0; s < n; s++) if (simulateHunting(mk(), area(areaId), policy, bouts, s * 7919 + 13).outcome === 'dead') dead++;
  return dead / n;
};

describe('scouting and species rules', () => {
  const west = { ...area('f1-west-field'), encounterChance: 1 };
  const scout = { ...DEFAULT_POLICY, engage: 'scout' } as const;

  it('uses the accepted NPC position for both the opening action and replay without replacing the saved position', () => {
    const state = makeState({ level: 5, armorDef: 35 });
    const baren = getNpc('npc-tank-1')!;
    const command = fieldSuggestion(baren, 'support');
    const policy: HuntingPolicy = { ...DEFAULT_POLICY, position: 'vanguard', chain: ['basic'] };
    const run = (accepted: boolean) => simulateHunting({ ...state, party: {
      role: 'support', allies: [npcAlly(baren)], command: accepted ? command : undefined,
    } }, west, policy, 1, 66, { traceBouts: 1 }).trace[0]!;
    const own = run(false), led = run(true);
    expect(own.me?.position).toBe('vanguard');
    expect(led.me?.position).toBe('rear');
    const first = (bout: typeof own) => bout.ev.find(e => e.k === 'act' && !e.i)!.t;
    expect(first(led)).toBeGreaterThan(first(own));
    expect(policy.position).toBe('vanguard');
  });

  it('teaches species-specific tells without inventing a target for a howl', () => {
    const wolf = getMonster('forestWolf')!, boar = getMonster('frenzyBoar')!;
    const howl = moveConditions(wolf, id => id.endsWith('ability:packHowl') ? 'verified' : undefined);
    expect(howl.map(c => c.phase)).toEqual(['prepare', 'recover']);
    const charge = moveConditions(boar, id => id.endsWith('ability:charge') ? 'observed' : undefined);
    expect(charge.map(c => c.key)).toEqual(['cue:charge:prepare']);
    const a = makeState().attributes;
    expect(readingChance(charge[0]!, { ...a, anticipation: 18 }, boar))
      .toBeGreaterThan(readingChance(charge[0]!, { ...a, anticipation: 2 }, boar));
  });

  it('executes an identified cue once per opportunity, skips unknown cues, and respects recovery limits', () => {
    const run = (known: boolean, delay: number) => {
      const state = makeState({ level: 4, armorDef: 45, attrs: {
        observation: 18, anticipation: 18, judgment: 18, reaction: 18, accuracy: 18,
      } });
      state.knowledge = { 'monster:frenzyBoar:sighted': 'verified', ...(known ? {
        'monster:frenzyBoar:attack': 'verified' as const, 'monster:frenzyBoar:ability:charge': 'verified' as const,
      } : {}) };
      return simulateHunting(state, west, { ...DEFAULT_POLICY, monsterRules: [{ monsterId: 'frenzyBoar',
        timetables: { 1: { offsetMs: 0, chain: ['basic'] },
          2: { when: 'cue:basic:prepare', offsetMs: delay, chain: ['slant'] },
          3: { when: 'cue:charge:recover', offsetMs: delay, chain: ['slant'] } },
      }] }, 120, 66, { traceBouts: 120 });
    };
    expect(run(false, 0).tableReads).toBeUndefined();
    const slow = run(true, 2000);
    expect(slow.tableReads?.late).toBeGreaterThan(0);
    expect(slow.tableReads?.used).toBeUndefined();
    const fast = run(true, 0);
    expect(fast.tableReads?.used).toBeGreaterThan(0);
    expect((fast.tableUses?.['2'] ?? 0) + (fast.tableUses?.['3'] ?? 0)).toBe(fast.tableReads!.used);
    expect(fast.tableReads).toEqual(run(true, 0).tableReads);
  });

  it('chooses one table by contact conditions and preserves a disabled slot', () => {
    const base = { offsetMs: 0, chain: ['basic'] };
    const tables = { 1: base, 2: { ...base, when: 'ambush' as const }, 3: { ...base, when: 'surrounded' as const } };
    const context = { ambushed: false, pack: 3, hpFraction: 1, party: false };
    expect(selectSpeciesTable(tables, context)?.slot).toBe('3');
    expect(selectSpeciesTable(tables, { ...context, ambushed: true })?.slot).toBe('2');
    expect(selectSpeciesTable(tables, { ...context, pack: 1 })?.slot).toBe('1');
    expect(selectSpeciesTable({ 1: { ...base, when: 'off' } }, context)).toBeUndefined();
    expect(selectSpeciesTable({ 1: base, 2: { ...base, when: 'lowHp' } }, { ...context, hpFraction: .5 })?.slot).toBe('2');
    const valid = (timetables: object) => huntingPolicySchema.safeParse({
      ...DEFAULT_POLICY, monsterRules: [{ monsterId: 'frenzyBoar', timetables }],
    }).success;
    expect(valid(tables)).toBe(true);
    expect(valid({ 1: base, 3: base })).toBe(false);
    expect(valid({ 3: { ...base, gapsMs: [250] } })).toBe(false);
    expect(valid({ 3: { ...base, chain: ['basic', 'basic'], gapsMs: [-250] } })).toBe(false);
  });

  it('schedules a gap after a wait in table three and leaves scouts alone', () => {
    const state = makeState({ level: 9, prof: 80, armorDef: 44 });
    state.knowledge = { 'monster:frenzyBoar:sighted': 'observed' };
    const run = (gap: number, scouting = false) => simulateHunting(state, west, {
      ...DEFAULT_POLICY, engage: scouting ? 'scout' : 'all', monsterRules: [{ monsterId: 'frenzyBoar',
        timetables: { 1: { offsetMs: 0, chain: ['basic'] },
          3: { when: 'solo', offsetMs: 0, chain: ['wait', 'slant'], gapsMs: [gap] } },
      }],
    }, 2, 66, { traceBouts: 2 });
    const firstAttack = (gap: number) => run(gap).trace.flatMap(b => b.ev).find(e => e.k === 'act' && e.a !== 'wait')!;
    expect(firstAttack(500)).toMatchObject({ t: firstAttack(0).t + 500, ss: 'slant' });
    expect(run(500).tableUses?.['3']).toBeGreaterThan(0);
    expect(run(500).tableUses?.['1']).toBeUndefined();
    expect(run(500, true).tableUses).toBeUndefined();
  });

  it('delays a discovered species opener, repeats its own steps and preserves deterministic execution', () => {
    const state = makeState({ level: 9, prof: 80, armorDef: 44 });
    state.knowledge = { 'monster:frenzyBoar:sighted': 'observed' };
    const run = (offsetMs: number) => {
      const policy: HuntingPolicy = { ...DEFAULT_POLICY, doctrine: 'autonomous', swordSkills: 'aggressive',
        monsterRules: [{ monsterId: 'frenzyBoar', timetable: { offsetMs, chain: ['wait', 'slant'] } }] };
      const result = simulateHunting(state, west, policy, 8, 66, { traceBouts: 8 });
      const events = result.trace.flatMap(b => b.ev).filter(e => e.k === 'act');
      expect(result.timetableAttempts).toBe(events.filter(e => e.a !== 'wait').length);
      expect(result.timetableLate ?? 0).toBeLessThanOrEqual(result.timetableAttempts!);
      return events;
    };
    const early = run(0), delayed = run(500);
    expect(delayed[0]).toMatchObject({ a: 'wait', t: early[0]!.t + 500 });
    expect(delayed[1]).toMatchObject({ a: 'skill', ss: 'slant' });
    expect(delayed).toEqual(run(500));
    for (const [offsetMs, chain] of [[10, ['basic']], [30250, ['basic']], [0, ['wait']]] as const) {
      expect(huntingPolicySchema.safeParse({ ...DEFAULT_POLICY, monsterRules: [
        { monsterId: 'frenzyBoar', timetable: { offsetMs, chain } },
      ] }).success).toBe(false);
    }
  });

  it('bases lateness on timing attributes and individual mastery', () => {
    const a = makeState().attributes;
    expect(timetablePrecision(a, 3)).toBeLessThan(timetablePrecision(a, 16));
    expect(timetablePrecision({ ...a, combination: 20 })).toBeGreaterThan(timetablePrecision(a));
    const p = timetablePrecision(a);
    expect([0, p, .999].map(r => executionDelay(a, undefined, r))).toEqual([0, 250, 500]);
  });

  it('maps more ground than hunting does', () => {
    // On the ground as it is and over a dozen hunts: a single one maps some thirty cells, give or take six, and with an enemy
    // every fifteen seconds a scout spends most of its time getting over the ones it could not slip away from.
    const field = area('f1-west-field');
    const cells = (policy: HuntingPolicy) => Array.from({ length: 12 }, (_, i) => simulateHunting(liveState({ level: 12, prof: 80, armorDef: 30 }), field, policy, 300, 357 + i * 101))
      .flatMap((r) => Object.entries(r.observations))
      .reduce((n, [id, count]) => n + (id.startsWith('map:') && !id.endsWith(':visited') ? count : 0), 0);
    expect(cells(scout)).toBeGreaterThan(cells(DEFAULT_POLICY) * 1.5);
  });

  it('attempts escape before fighting and retries after damage without a Sword Skill', () => {
    // Keep the observer in the field long enough to sample repeated escape attempts.
    const state = liveState({ level: 12, prof: 80, armorDef: 30 });
    const run = (policy: HuntingPolicy) => simulateHunting(state, west, policy, 300, 357, { traceBouts: 300 });
    const normal = run(DEFAULT_POLICY);
    const observed = run(scout);
    expect([observed.xpGained, normal.xpGained]).toEqual([0, 0]); // capped, scouting still matters
    expect(observed.trace.flatMap(b => b.ev).filter(e => e.k === 'kill').length)
      .toBeLessThan(normal.trace.flatMap(b => b.ev).filter(e => e.k === 'kill').length);
    expect(observed.observations['monster:frenzyBoar:interval']).toBeGreaterThan(100);
    const events = observed.trace.flatMap((b) => b.ev);
    expect(events.some((e) => e.k === 'avoid' && e.ok)).toBe(true);
    expect(events.some((e) => e.k === 'flee' && !e.ok)).toBe(true);
    expect(events.some((e) => (e.k === 'hit' || e.k === 'miss' || e.k === 'cut') && e.ss)).toBe(false);
    expect(observed.trace.some(({ ev }) => ev.some((e, i) => e.k === 'mon' && e.dmg > 0 && ev[i + 1]?.k === 'flee'))).toBe(true);
    // per encounter (a bout can hold more than one when a fight ends early)
    const encounters = observed.trace.flatMap(({ ev }) => ev.reduce<(typeof ev)[]>((out, e) => {
      if (e.k === 'enc' || out.length === 0) out.push([]);
      out.at(-1)!.push(e);
      return out;
    }, []));
    for (const ev of encounters) {
      const action = ev.find((e) => e.k === 'flee' || e.k === 'hit' || e.k === 'miss');
      if (action) expect(action.k).toBe('flee');
      if (ev.some((e) => e.k === 'avoid' && e.ok)) expect(ev.some((e) => e.k === 'kill')).toBe(false);
    }
  });

  it('scouting still returns at the HP safety threshold', () => {
    const state = makeState({ level: 6 });
    state.hp = Math.floor(state.maxHp * 0.4);
    const result = simulateHunting(state, west, { ...scout, disengageAt: 80, recoverIn: 'town' }, 1, 256);
    expect(result.state.phase).toBe('returning');
  });

  it('uses a pinned technique for a discovered species only, and keeps scouting all other species', () => {
    const state = makeState({ level: 9, prof: 80, armorDef: 44 });
    const rule = { monsterId: 'forestWolf', mode: 'guard', swordSkills: 'aggressive', swordSkillId: 'slant' } as const;
    const policy: HuntingPolicy = { ...scout, swordSkills: 'none', chain: ['vertical'], swordSkillWeights: { slant: 'never', vertical: 'often' }, monsterRules: [rule] };
    const run = () => simulateHunting(state, area('f1-horunka-forest'), policy, 100, 66, { traceBouts: 100 });
    expect(run().trace.flatMap((b) => b.ev).filter((e) => e.k === 'enc').every((e) => e.scout)).toBe(true);
    state.knowledge = { 'monster:forestWolf:sighted': 'observed' };
    const result = run();
    const enc = result.trace.flatMap((b) => b.ev).filter((e) => e.k === 'enc');
    expect(enc.some((e) => e.mon === 'littleNepenthes' && e.scout)).toBe(true);
    expect(enc.some((e) => e.mon === 'forestWolf' && !e.scout)).toBe(true);
    expect(result.attackStats.slant?.uses).toBeGreaterThan(0);
    expect(result.attackStats.vertical).toBeUndefined();
    expect(result.kills.forestWolf).toBeGreaterThan(0);
    expect(huntingPolicySchema.safeParse({ ...policy, monsterRules: [rule, rule] }).success).toBe(false);
  });
});

describe('hunting simulation', () => {
  it('is deterministic for the same inputs', () => {
    const a = simulateHunting(makeState(), area('f1-horunka-forest'), DEFAULT_POLICY, 50, 99);
    const b = simulateHunting(makeState(), area('f1-horunka-forest'), DEFAULT_POLICY, 50, 99);
    expect(b).toEqual(a);
  });

  it('splitting a pass in two gives the same result (checkpoint-safe)', () => {
    const st = makeState({ level: 6 });
    // The split must happen mid-hunt: take the first fixed seed whose opening two bouts survive.
    const seed = [4242, ...Array.from({ length: 64 }, (_, i) => 5000 + i)]
      .find((x) => simulateHunting(st, area('f1-west-field'), DEFAULT_POLICY, 2, x).outcome === 'continue')!;
    const whole = simulateHunting(st, area('f1-west-field'), DEFAULT_POLICY, 80, seed);
    const h1 = simulateHunting(st, area('f1-west-field'), DEFAULT_POLICY, 2, seed);
    expect(h1.outcome).toBe('continue');
    expect(whole.boutsUsed).toBeGreaterThan(2);
    const h2 = simulateHunting(h1.state, area('f1-west-field'), DEFAULT_POLICY, 78, h1.rngState);
    expect(h2.state).toEqual(whole.state);
    expect(h1.xpGained + h2.xpGained).toBe(whole.xpGained);
  });

  it('rests below 15% and keeps recovering even for saves with an empty legacy reserve', () => {
    const exhausted = { ...makeState(), hp: 12, recoveryLeft: 0, potions: 0 };
    const field = { ...area('f1-west-field'), encounterChance: 1 };
    const pause = simulateHunting(exhausted, field, NO_POLICY, 1, 7, { traceBouts: 1 });
    expect(pause.trace[0]!.ev).toMatchObject([{ t: 0, k: 'camp', why: 'rest' }, { k: 'regen', i: 0 }]);
    expect(pause.state.hp).toBeGreaterThan(12);
    const next = simulateHunting(pause.state, { ...field, encounterChance: 0 }, { ...NO_POLICY, potionAt: 50 }, 100, pause.rngState);
    expect(next.state.phase).toBe('hunting');
    expect(next.state.hp).toBe(next.state.maxHp);
    expect(next.stopReason).toBeNull();
  });

  it('two flanks attack independently during a triple encounter, while scouts avoid packs', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 1 };
    const events = (policy: HuntingPolicy) => simulateHunting(makeState(), field, { ...policy, groupSearch: 'packs' }, 1, 13, { traceBouts: 1 }).trace[0]!.ev;
    const ev = events(DEFAULT_POLICY);
    expect(ev.find(e => e.k === 'enc')).toMatchObject({ pack: 3 });
    expect(new Set(ev.flatMap(e => e.k === 'flank' ? [e.side] : []))).toEqual(new Set([1, 2]));
    expect(events({ ...DEFAULT_POLICY, engage: 'scout' }).some(e => e.k === 'flank')).toBe(false);
  });

  it('safety policy meaningfully reduces deaths (but never to zero in dangerous areas)', () => {
    const hunter = () => liveState({ level: 3, potions: 5 });
    const rates = (areaId: string) => {
      const withPolicy = deathRate(hunter, areaId, GOING_HOME), without = deathRate(hunter, areaId, NO_POLICY);
      // The orders alone are deadly: obeyed to the letter (Phase 12 psyche off), nearly everyone dies.
      BALANCE.psyche.enabled = false;
      let obeyed: number;
      try {
        obeyed = deathRate(hunter, areaId, NO_POLICY);
      } finally {
        BALANCE.psyche.enabled = true;
      }
      expect(obeyed, areaId).toBeGreaterThan(0.9);
      // Self-preservation (panic or a composed withdrawal) saves some.
      expect(without, areaId).toBeLessThan(obeyed);
      expect(withPolicy, areaId).toBeLessThan(without * 0.25);
      return { withPolicy, without };
    };
    rates('f1-horunka-forest');
    // Where the enemies are far above the hunter such orders stay deadly all the same, and no policy makes the ground safe. (The
    // forest was such a place until floor 1's quick monsters were given lighter blows; PSYCHE_PHASE_12.md has the numbers.)
    const { withPolicy, without } = rates('f4-sunken');
    expect(without).toBeGreaterThan(0.75);
    expect(withPolicy).toBeGreaterThan(0.05);
    expect(deathRate(() => liveState({ level: 1, potions: 5 }), 'f1-labyrinth-outskirts', GOING_HOME)).toBeGreaterThan(0.05);
  });

  it('character build changes outcomes in the same area', () => {
    const frail = () => makeState({ level: 1, potions: 3, attrs: { evasion: 6, guarding: 6, parrying: 6, agility: 6, concealment: 6, reaction: 6 } });
    const sturdy = () => makeState({ level: 1, potions: 3, attrs: { evasion: 16, guarding: 16, parrying: 16, agility: 16, concealment: 16, reaction: 16 } });
    expect(deathRate(sturdy, 'f1-labyrinth-outskirts', GOING_HOME)).toBeLessThan(deathRate(frail, 'f1-labyrinth-outskirts', GOING_HOME) * 0.7);
  });

  it('a teleport crystal is an emergency escape when the policy allows it', () => {
    let escaped = 0;
    for (let s = 0; s < 200; s++) {
      const r = simulateHunting(makeState({ level: 1, crystals: 1, potions: 0 }), area('f1-labyrinth-outskirts'),
        { ...DEFAULT_POLICY, retreatAt: 0, disengageAt: 0, crystalAt: 40 }, 60, s + 1, { traceBouts: 60 });
      if (r.outcome === 'escaped') {
        escaped++;
        expect(r.crystalsUsed).toBe(1);
        const cast = r.trace.flatMap(b => b.ev).filter(e => e.k === 'crystal');
        expect(cast).toHaveLength(2);
        expect(cast[1]!.t - cast[0]!.t).toBe(2000);
      }
    }
    expect(escaped).toBeGreaterThan(100);
  });

  it('withdraws to town at the disengage threshold and consumes potions', () => {
    const r = simulateHunting(makeState({ level: 1, potions: 2 }), area('f1-horunka-forest'), GOING_HOME, 300, 7);
    expect(['withdrawn', 'dead', 'escaped']).toContain(r.outcome);
    expect(r.potionsUsed).toBeLessThanOrEqual(2);
    expect(r.state.potions).toBe(2 - r.potionsUsed);
  });

  it('records death cause and permanent HP 0', () => {
    for (let s = 0; s < 100; s++) {
      const r = simulateHunting(makeState({ level: 1, potions: 0 }), area('f1-labyrinth-outskirts'), NO_POLICY, 60, s);
      if (r.outcome === 'dead') {
        expect(r.state.hp).toBe(0);
        expect(r.deathCause?.monsterId).toBe('ruinKoboldTrooper');
        expect(r.log.at(-1)).toContain('사망');
        return;
      }
    }
    throw new Error('expected at least one death');
  });

  it('records knowledge fragments by id and grows weapon proficiency through use', () => {
    const r = simulateHunting(makeState({ level: 6 }), area('f1-west-field'), DEFAULT_POLICY, 60, 3);
    expect(r.fragments).toContain('map:f1-west-field:visited');
    expect(r.fragments).toContain('monster:frenzyBoar:sighted');
    expect(r.state.weaponSkill!.proficiency).toBeGreaterThan(0);
    expect(new Set(r.fragments).size).toBe(r.fragments.length);
  });

  it('validates policies', () => {
    expect(validatePolicy(DEFAULT_POLICY)).toBeNull();
    expect(validatePolicy({ ...DEFAULT_POLICY, retreatAt: 60, disengageAt: 40 })).toBe('retreat_above_disengage');
    expect(validatePolicy({ ...DEFAULT_POLICY, potionAt: 95 })).toBe('range');
  });

  it('tracing only observes: identical results with or without the trace', () => {
    const plain = simulateHunting(makeState({ level: 3 }), area('f1-horunka-forest'), DEFAULT_POLICY, 120, 77);
    const traced = simulateHunting(makeState({ level: 3 }), area('f1-horunka-forest'), DEFAULT_POLICY, 120, 77, { traceBouts: 8 });
    expect({ ...traced, trace: [] }).toEqual(plain);
    expect(plain.trace).toEqual([]);
  });

  it('the trace covers the last bouts and agrees with the result', () => {
    const r = simulateHunting(makeState({ level: 6 }), area('f1-west-field'), DEFAULT_POLICY, 40, 11, { traceBouts: 40 });
    expect(r.trace.map((b) => b.i)).toEqual(Array.from({ length: r.boutsUsed }, (_, i) => i));
    const kills = r.trace.flatMap((b) => b.ev).filter((e) => e.k === 'kill').length;
    expect(kills).toBe(Object.values(r.kills).reduce((x, y) => x + y, 0));
    const col = r.trace.flatMap((b) => b.ev).reduce((s, e) => s + (e.k === 'kill' ? e.col : 0), 0);
    expect(col).toBe(r.col);
    for (const b of r.trace) {
      // whoever rests recovers (and may be found), everything else starts with a meeting
      const first = b.ev.find((e) => e.k !== 'camp' && e.k !== 'regen');
      if (first) expect(first.k).toBe('enc');
      // events are in time order within a bout
      expect(b.ev.map((e) => e.t)).toEqual([...b.ev.map((e) => e.t)].sort((x, y) => x - y));
    }
  });

  it('a traced death ends with the dead event', () => {
    for (let s = 0; s < 100; s++) {
      const r = simulateHunting(makeState({ level: 1, potions: 0 }), area('f1-labyrinth-outskirts'), NO_POLICY, 60, s, { traceBouts: 4 });
      if (r.outcome === 'dead') {
        expect(r.trace.at(-1)!.ev.at(-1)!.k).toBe('dead');
        return;
      }
    }
    throw new Error('expected a death');
  });

  describe('Sword Skill usage policy', () => {
    const run = (policy: Partial<HuntingPolicy>, seed: number, lv = 6, areaId = 'f1-labyrinth-outskirts') =>
      simulateHunting(makeState({ level: lv, potions: 5, prof: 100 }), area(areaId), { ...DEFAULT_POLICY, lowHpSwordSkills: 'same', ...policy }, 60, seed, { traceBouts: 60 });
    const events = (r: ReturnType<typeof run>) => r.trace.flatMap((b) => b.ev);
    const skillUses = (r: ReturnType<typeof run>) => events(r).filter((e) => (e.k === 'hit' || e.k === 'miss') && e.ss);

    it("'none' never uses a Sword Skill", () => {
      for (let s = 0; s < 20; s++) expect(skillUses(run({ swordSkills: 'none' }, s))).toEqual([]);
    });

    it('openings-only is rarely counter-hit; aggressive use trades safety for speed (rules before combat-1.4)', () => {
      let oppSkills = 0, oppCounters = 0, aggSkills = 0, aggCounters = 0;
      for (let s = 0; s < 60; s++) {
        const o = run({ swordSkills: 'opportunistic' }, s);
        const a = run({ swordSkills: 'aggressive' }, s);
        oppSkills += skillUses(o).length;
        oppCounters += events(o).filter((e) => e.k === 'mon' && e.res === 'counter').length;
        aggSkills += skillUses(a).length;
        aggCounters += events(a).filter((e) => e.k === 'mon' && e.res === 'counter').length;
      }
      expect(aggSkills).toBeGreaterThan(oppSkills);
      expect(oppCounters / oppSkills).toBeLessThan((aggCounters / aggSkills) * 0.25);
    });

    it("openings-only is rarely counter-hit; aggressive use trades safety for speed (today's rules)", () => {
      // With a dagger: the gaps field monsters leave today are too short for any sword technique (affinity.test.ts, "broken today").
      const use = (swordSkills: HuntingPolicy['swordSkills']) => {
        let skills = 0, counters = 0;
        for (let s = 0; s < 60; s++) {
          const r = simulateHunting(liveState({ level: 6, potions: 5, prof: 100, weapon: 'ironDagger' }), area('f1-labyrinth-outskirts'),
            { ...DEFAULT_POLICY, lowHpSwordSkills: 'same', swordSkills }, 60, s, { traceBouts: 60 });
          skills += skillUses(r).length;
          counters += events(r).filter((e) => e.k === 'mon' && e.res === 'counter').length;
        }
        return { skills, exposed: counters / skills };
      };
      const careful = use('opportunistic'), bold = use('aggressive');
      expect(careful.skills).toBeGreaterThan(0);
      expect(bold.skills).toBeGreaterThan(careful.skills);
      expect(careful.exposed).toBeLessThan(bold.exposed * 0.25);
    });

    it('picks techniques by weight and skips the ones set to never', () => {
      const weights = { slant: 'never', vertical: 'often', horizontal: 'sometimes' } as const;
      const rot = swordSkillRotation({ ...DEFAULT_POLICY, swordSkillWeights: weights }, [{ id: 'slant' }, { id: 'vertical' }, { id: 'horizontal' }]);
      expect(rot.map((x) => x.id)).toEqual(['vertical', 'vertical', 'vertical', 'horizontal']);
      const used = new Map<string, number>();
      // The rotation restarts every fight. Use fights long enough to reach the fourth entry ('horizontal');
      // short first-field fights rarely get past three techniques, which would make the ratio vacuous.
      for (let s = 0; s < 20; s++) {
        for (const e of skillUses(run({ swordSkills: 'aggressive', swordSkillWeights: weights }, s))) {
          const id = (e as { ss: string }).ss;
          used.set(id, (used.get(id) ?? 0) + 1);
        }
      }
      expect(used.has('slant')).toBe(false);
      expect(used.get('horizontal') ?? 0).toBeGreaterThan(0);
      expect(used.get('vertical')!).toBeGreaterThan(used.get('horizontal')! * 2);
    });

    it('legacy policies keep working', () => {
      expect(swordSkillRotation({ ...DEFAULT_POLICY }, [{ id: 'slant' }, { id: 'vertical' }]).map((x) => x.id)).toEqual(['vertical']);
      expect(swordSkillRotation({ ...DEFAULT_POLICY, swordSkillId: 'slant' }, [{ id: 'slant' }, { id: 'vertical' }]).map((x) => x.id)).toEqual(['slant']);
      expect(normalizePolicy({ ...DEFAULT_POLICY, swordSkills: 'conservative' as never }).swordSkills).toBe('finisher');
      expect(huntingPolicySchema.parse({ ...DEFAULT_POLICY, swordSkills: 'conservative' }).swordSkills).toBe('finisher');
    });
  });

  describe('behaviour choices', () => {
    const evs = (policy: Partial<HuntingPolicy>, areaId: string, lv: number, n = 40, floor = 1) => {
      const out: ReturnType<typeof simulateHunting>['trace'][number]['ev'] = [];
      for (let s = 0; s < n; s++) {
        const r = simulateHunting(makeState({ level: lv, potions: 5 }), { ...area(areaId), floor }, { ...DEFAULT_POLICY, ...policy }, 120, s, { traceBouts: 120 });
        out.push(...r.trace.flatMap((b) => b.ev));
      }
      return out;
    };
    const count = (e: ReturnType<typeof evs>, res: string) => e.filter((x) => x.k === 'mon' && x.res === res).length;

    it('a guarding stance guards more and evades less than an evading one', () => {
      const guard = evs({ defenseStyle: 'guard' }, 'f1-horunka-forest', 3);
      const evade = evs({ defenseStyle: 'evade' }, 'f1-horunka-forest', 3);
      expect(count(guard, 'guard')).toBeGreaterThan(count(evade, 'guard') * 1.5);
      expect(count(evade, 'evade')).toBeGreaterThan(count(guard, 'evade') * 1.5);
    });

    it('engage rules slip past stronger monsters only', () => {
      // slipping out of a closing ring is not a choice of enemies (A48)
      expect(evs({ engage: 'weakOnly' }, 'f1-west-field', 2).some((e) => e.k === 'avoid' && !e.ring)).toBe(false);
      const forest = evs({ engage: 'avoidStrong' }, 'f1-horunka-forest', 1, 40, 4);
      expect(forest.some((e) => e.k === 'avoid' && e.ok)).toBe(true);
      expect(evs({}, 'f1-horunka-forest', 1).some((e) => e.k === 'avoid' && !e.ring)).toBe(false);
    });

    it('resting sits out bouts below the rest line and recovers faster', () => {
      const r = simulateHunting({ ...makeState({ level: 3, potions: 5 }), hp: 130 }, area('f1-horunka-forest'), { ...DEFAULT_POLICY, rest: 'full' }, 240, 3, { traceBouts: 240 });
      const rests = r.trace.filter((b) => b.ev.some((e) => e.k === 'camp'));
      expect(rests.length).toBeGreaterThan(0);
      // a rest begins at or below the line, and is over once the character is back on its feet
      const begins = (trace: typeof r.trace) => trace.filter((b) => b.ev.some((e) => e.k === 'camp' && e.setup === BALANCE.hunting.rest.setup && e.why === 'rest'));
      expect(begins(r.trace).length).toBeGreaterThan(0);
      for (const b of begins(r.trace)) expect(b.h0 / b.maxHp).toBeLessThan(0.9);
      // told never to: only somebody on its last legs sits down all the same
      const never = Array.from({ length: 10 }, (_, s) => simulateHunting(makeState({ level: 9, potions: 5 }), area('f1-west-field'),
        { ...DEFAULT_POLICY, rest: 'none', disengageAt: 0, breakAt: null }, 120, s, { traceBouts: 120 }).trace).flat();
      expect(never.some((b) => b.ev.some((e) => e.k === 'kill'))).toBe(true);
      for (const b of begins(never)) expect(b.h0 / b.maxHp).toBeLessThanOrEqual(BALANCE.hunting.field.forcedRest);
    });
  });
});

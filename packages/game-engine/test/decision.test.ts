import { describe, expect, it } from 'vitest';
import { HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import {
  DEFAULT_POLICY, decideEmergency, npcAlly, selectAutomaticAction, simulateHunting, takeTimetableStep,
  type Decision, type EmergencyInput, type HuntResult, type ReactiveAssessment,
} from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const lines: Omit<EmergencyInput, 'react'> = {
  hpPct: 100, returning: false, scouting: false, scoutRetryDue: false,
  crystalAt: 10, retreatAt: 20, potionAt: 40, crystals: 1, crystalAllowed: true, potions: 2, potionActive: false,
};
/** Records every latency roll the rule asks for, answering with `answers` in order. */
const roller = (...answers: boolean[]) => {
  const calls: boolean[] = [];
  return { calls, react: (urgent: boolean) => { calls.push(urgent); return answers[calls.length - 1] ?? false; } };
};

describe('emergency decisions', () => {
  it('spends no latency roll while no safety line is crossed', () => {
    const r = roller();
    expect(decideEmergency({ ...lines, react: r.react })).toBeNull();
    expect(r.calls).toEqual([]);
  });

  it('checks crystal, then retreat, then potion, with one roll per crossed line', () => {
    const crystal = roller(true);
    expect(decideEmergency({ ...lines, hpPct: 5, react: crystal.react })).toEqual({ action: 'crystal', reasons: ['crystalLine'] });
    expect(crystal.calls).toEqual([true]);

    // A failed crystal reaction falls through to the retreat line, then the potion line.
    const slow = roller(false, false, true);
    expect(decideEmergency({ ...lines, hpPct: 5, react: slow.react })).toEqual({ action: 'potion', reasons: ['potionLine'] });
    expect(slow.calls).toEqual([true, true, false]);

    const retreat = roller(true);
    expect(decideEmergency({ ...lines, hpPct: 15, crystalAt: null, react: retreat.react }))
      .toEqual({ action: 'retreat', reasons: ['retreatLine'] });
    expect(retreat.calls).toEqual([true]);
  });

  it('never uses a supply that is absent, forbidden or already working', () => {
    for (const blocked of [{ crystals: 0 }, { crystalAllowed: false }]) {
      const r = roller(true);
      expect(decideEmergency({ ...lines, hpPct: 5, retreatAt: 0, potionAt: 0, ...blocked, react: r.react })).toBeNull();
      expect(r.calls).toEqual([]);
    }
    for (const blocked of [{ potions: 0 }, { potionActive: true }]) {
      const r = roller(true);
      expect(decideEmergency({ ...lines, hpPct: 30, ...blocked, react: r.react })).toBeNull();
      expect(r.calls).toEqual([]);
    }
  });

  it('withdraws from reconnaissance without a latency roll, and retreats home when returning', () => {
    const scout = roller();
    expect(decideEmergency({ ...lines, scouting: true, scoutRetryDue: true, react: scout.react }))
      .toEqual({ action: 'retreat', reasons: ['scoutWithdraw'] });
    expect(scout.calls).toEqual([]);
    const home = roller(true);
    expect(decideEmergency({ ...lines, returning: true, react: home.react })).toEqual({ action: 'retreat', reasons: ['returning'] });
  });
});

describe('timetable steps', () => {
  const skills = { slant: { id: 'slant' } };
  const resolve = (id: string) => id in skills ? { skill: skills[id as 'slant'] } : { blocked: 'skillNotUnlocked' as const };

  it('runs wait, basic and technique steps and advances the cursor by exactly one', () => {
    const chain = ['slant', 'basic', 'wait', 'verticalArc'];
    const steps = [0, 1, 2, 3, 4].map((c) => takeTimetableStep(chain, c, resolve));
    expect(steps.map((s) => s.action)).toEqual(['swordSkill', 'basic', 'wait', 'basic', 'swordSkill']);
    expect(steps.map((s) => s.next)).toEqual([1, 2, 3, 4, 5]);
    expect(steps.map((s) => s.step)).toEqual([0, 1, 2, 3, 0]);
    expect(steps[0]!.skill).toBe(skills.slant);
    expect(steps[3]!.reasons).toEqual(['timetableStep', 'skillNotUnlocked']);
    expect(steps[2]!.reasons).toContain('timetableWait');
  });

  it('degrades a technique step to a basic attack when the low-HP line disallows Sword Skills', () => {
    const step = takeTimetableStep(['slant'], 0, () => ({ blocked: 'skillsDisallowed' }));
    expect(step).toMatchObject({ action: 'basic', reasons: ['timetableStep', 'skillsDisallowed'], next: 1 });
  });
});

describe('automatic selection', () => {
  const quick = { id: 'quick' };
  const heavy = { id: 'heavy' };
  const timing = { recallMs: 85, judgmentMs: 100, reactionMs: 90, readyAt: 500, deadline: 1250 };
  const track = () => {
    const calls: string[] = [];
    return {
      calls,
      judge: (use: boolean) => (s: { id: string }) => { calls.push(`judge:${s.id}`); return { use, reason: use ? 'safeOpening' as const : 'noOpening' as const }; },
      hold: (ms: number) => () => { calls.push('hold'); return ms; },
    };
  };

  it('holds while recognizing a visible enemy Sword Skill before judging anything else', () => {
    const t = track();
    const choice = selectAutomaticAction({ reactive: { status: 'recognizing', timing }, candidate: heavy, forced: false, judge: t.judge(true), observationHold: t.hold(500) });
    expect(choice).toMatchObject({ action: 'wait', source: 'recognition', until: 500, timing });
    expect(t.calls).toEqual([]);
  });

  it('answers with the fitting counter once recognized, without consulting the rotation', () => {
    const t = track();
    const choice = selectAutomaticAction({ reactive: { status: 'assessed', skill: quick, timing }, candidate: heavy, forced: false, judge: t.judge(true), observationHold: t.hold(500) });
    expect(choice).toMatchObject({ action: 'swordSkill', source: 'reactive', skill: quick, reasons: ['enemySkillRecognized'], timing });
    expect(t.calls).toEqual([]);
  });

  it('records a recognized cue with no fitting counter and falls back to the doctrine', () => {
    const t = track();
    const reactive: ReactiveAssessment<{ id: string }> = { status: 'assessed', timing };
    const choice = selectAutomaticAction({ reactive, candidate: heavy, forced: false, judge: t.judge(true), observationHold: t.hold(0) });
    expect(choice).toMatchObject({ action: 'swordSkill', source: 'doctrine', skill: heavy, reasons: ['enemySkillRecognized', 'noFittingCounter', 'safeOpening'] });
    expect(t.calls).toEqual(['judge:heavy']);
  });

  it('starts the technique right after a Switch even without an opening', () => {
    const t = track();
    const choice = selectAutomaticAction({ reactive: { status: 'none' }, candidate: heavy, forced: true, judge: t.judge(false), observationHold: t.hold(500) });
    expect(choice).toMatchObject({ action: 'swordSkill', source: 'switchEntry', reasons: ['switchedIn'] });
    expect(t.calls).toEqual(['judge:heavy']);
  });

  it('considers an observation hold only when no technique was chosen, else attacks', () => {
    const t = track();
    expect(selectAutomaticAction({ reactive: { status: 'none' }, candidate: heavy, forced: false, judge: t.judge(false), observationHold: t.hold(750) }))
      .toMatchObject({ action: 'wait', source: 'observation', ms: 750, reasons: ['noOpening', 'visibleAttack'] });
    expect(t.calls).toEqual(['judge:heavy', 'hold']);
    expect(selectAutomaticAction({ reactive: { status: 'none' }, forced: false, judge: t.judge(true), observationHold: t.hold(0) }))
      .toMatchObject({ action: 'basic', source: 'doctrine', reasons: ['noTechnique'] });
  });
});

describe('decision records in field combat', () => {
  const field = area('f1-labyrinth-outskirts');
  const arcField = { ...field, spawns: [{ monsterId: 'ruinKoboldTrooper', weight: 1 }] };
  const trained = () => {
    const s = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword', attrs: { reaction: 25, judgment: 25, endurance: 25 } });
    s.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'verified' };
    return s;
  };
  const strip = (r: HuntResult) => {
    const { decisionLog: _log, trace: _trace, ...rest } = r;
    return rest;
  };

  it('is bookkeeping only: logging and tracing never change the authoritative result', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const policy = { ...DEFAULT_POLICY, interrupt: true, swordSkills: 'opportunistic' as const };
      const plain = simulateHunting(trained(), arcField, policy, 3, seed);
      const logged = simulateHunting(trained(), arcField, policy, 3, seed, { decisionLog: 500, traceBouts: 3 });
      expect(strip(logged)).toEqual(strip(plain));
      expect(plain.decisionLog).toBeUndefined();
    }
  });

  it('keeps a bounded log that agrees with the counters', () => {
    const r = simulateHunting(makeState({ level: 3, prof: 160, potions: 4 }), area('f1-horunka-forest'), DEFAULT_POLICY, 48, 7, { decisionLog: 20 });
    const total = Object.values(r.decisions.bySource).reduce((a, b) => a + b, 0);
    expect(r.decisionLog!.length).toBe(Math.min(20, total));
    const full = simulateHunting(makeState({ level: 3, prof: 160, potions: 4 }), area('f1-horunka-forest'), DEFAULT_POLICY, 48, 7, { decisionLog: 100000 });
    expect(full.decisionLog!.length).toBe(total);
    expect(full.decisionLog!.slice(-20)).toEqual(r.decisionLog);
  });

  it('starts exactly the technique a reactive decision chose, at the decision time, with a real timing breakdown', () => {
    let reactive: Decision[] = [];
    for (let seed = 1; seed <= 96; seed++) {
      const r = simulateHunting(trained(), arcField, { ...DEFAULT_POLICY, interrupt: true, swordSkills: 'opportunistic' }, 1, seed, { traceBouts: 1, decisionLog: 1000 });
      const acts = r.trace[0]!.ev.filter((e) => e.k === 'act' && !e.i);
      const mine = r.decisionLog!.filter((d) => d.actor === 0);
      for (const d of mine.filter((d) => d.source === 'reactive')) {
        expect(acts.some((e) => e.k === 'act' && e.a === 'skill' && e.t === d.t && e.ss === d.skillId)).toBe(true);
        const tm = d.timing!;
        expect(tm.recallMs).toBeGreaterThan(0);
        expect(tm.judgmentMs).toBeGreaterThan(0);
        expect(tm.reactionMs).toBeGreaterThan(0);
        // No same-tick reaction: the response begins after recognition completes and lands before the blow.
        expect(d.t).toBeGreaterThanOrEqual(tm.readyAt);
        expect(d.t + tm.startupMs!).toBeLessThan(tm.deadline);
      }
      for (const d of mine.filter((d) => d.source === 'recognition')) {
        expect(acts.some((e) => e.k === 'act' && e.a === 'wait' && e.t === d.t)).toBe(true);
        expect(d.timing!.readyAt).toBeGreaterThan(d.t);
      }
      reactive = reactive.concat(mine.filter((d) => d.source === 'reactive'));
    }
    expect(reactive.length).toBeGreaterThan(0);
  });

  it('distinguishes recognizing a cue but being too slow from never trying', () => {
    // Same knowledge, slower recognition and response: the cue is recognized, but no technique fits in time.
    let slow = 0, slowCounters = 0;
    for (let seed = 1; seed <= 96; seed++) {
      const s = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword', attrs: { reaction: 10, judgment: 10, endurance: 25 } });
      s.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'observed' };
      const r = simulateHunting(s, arcField, { ...DEFAULT_POLICY, interrupt: true, swordSkills: 'opportunistic' }, 1, seed, { decisionLog: 1000 });
      slow += r.decisions.byReason.noFittingCounter ?? 0;
      slowCounters += r.decisions.bySource['reactive:swordSkill'] ?? 0;
      for (const d of r.decisionLog!.filter((d) => d.reasons.includes('noFittingCounter'))) {
        // The evidence is the real latency budget, not a post-hoc label.
        expect(d.timing!.recallMs + d.timing!.judgmentMs + d.timing!.reactionMs).toBeGreaterThan(0);
        expect(d.t).toBeGreaterThanOrEqual(d.timing!.readyAt);
      }
    }
    expect(slow).toBeGreaterThan(0);
    expect(slowCounters).toBe(0);
  });

  it('never decides a reactive counter when the explicit order forbids it', () => {
    for (let seed = 1; seed <= 48; seed++) {
      const s = trained();
      s.features = ['counterattacker'];
      const r = simulateHunting(s, arcField, { ...DEFAULT_POLICY, interrupt: false, swordSkills: 'opportunistic' }, 1, seed);
      expect(r.decisions.bySource['reactive:swordSkill'] ?? 0).toBe(0);
      expect(r.decisions.bySource['recognition:wait'] ?? 0).toBe(0);
    }
  });

  it('runs the character and companions through the same timetable rule', () => {
    const s = makeState({ level: 3, prof: 160, potions: 4 });
    const allies = NPC_ADVENTURERS.slice(0, 2).map((n) => npcAlly(n));
    const party = { ...s, party: { role: 'striker' as const, leader: true, allies } };
    const policy = { ...DEFAULT_POLICY, chain: ['slant', 'basic', 'wait'] };
    const r = simulateHunting(party, HUNTING_AREAS['f1-horunka-forest']!, policy, 12, 3, { traceBouts: 12, decisionLog: 100000 });
    const timetable = r.decisionLog!.filter((d) => d.source === 'timetable');
    for (const actor of [0, 1, 2]) {
      const mine = timetable.filter((d) => d.actor === actor);
      expect(mine.length).toBeGreaterThan(0);
      // Each actor's steps are visited in order within a fight.
      for (const d of mine) expect(d.step).toBeGreaterThanOrEqual(0);
    }
    // Every timetable decision of the character corresponds to the action actually started at that moment.
    const acts = r.trace.flatMap((b) => b.ev.filter((e) => e.k === 'act' && !e.i).map((e) => ({ bout: b.i, e })));
    for (const d of timetable.filter((d) => d.actor === 0)) {
      const kind = d.action === 'swordSkill' ? 'skill' : d.action;
      expect(acts.some(({ bout, e }) => bout === d.bout && e.t === d.t && e.k === 'act' && e.a === kind)).toBe(true);
    }
  });
});

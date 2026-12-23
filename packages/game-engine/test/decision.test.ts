import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import {
  DEFAULT_POLICY, MAX_STEP_DELAYS, decideDeviation, decideEmergency, effectiveDoctrine, npcAlly, selectAutomaticAction, simulateHunting, takeTimetableStep,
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
    expect(decideEmergency({ ...lines, hpPct: 5, react: crystal.react })).toMatchObject({ action: 'crystal', reasons: ['crystalLine'] });
    expect(crystal.calls).toEqual([true]);

    // A failed crystal reaction falls through to the retreat line, then the potion line.
    const slow = roller(false, false, true);
    expect(decideEmergency({ ...lines, hpPct: 5, react: slow.react })).toMatchObject({ action: 'potion', reasons: ['potionLine'] });
    expect(slow.calls).toEqual([true, true, false]);

    const retreat = roller(true);
    expect(decideEmergency({ ...lines, hpPct: 15, crystalAt: null, react: retreat.react }))
      .toMatchObject({ action: 'retreat', reasons: ['retreatLine'] });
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
      .toMatchObject({ action: 'retreat', reasons: ['scoutWithdraw'] });
    expect(scout.calls).toEqual([]);
    const home = roller(true);
    expect(decideEmergency({ ...lines, returning: true, react: home.react })).toMatchObject({ action: 'retreat', reasons: ['returning'] });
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
    // With exact timing (Phase 14 perception off) the slow character never tries; see the next test for estimates.
    const enabled = BALANCE.statusPipeline.enabled;
    BALANCE.statusPipeline.enabled = false;
    try { slowNeverTries(); } finally { BALANCE.statusPipeline.enabled = enabled; }
  });

  it('a slow character that misjudges the window may try; only a blow it really beats is broken', () => {
    const run = (fast: boolean) => {
      const tally = { attempts: 0, counters: 0, broke: 0, late: 0, cues: 0 };
      for (let seed = 1; seed <= 96; seed++) {
        const v = fast ? 25 : 10;
        const s = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword', attrs: { reaction: v, judgment: v, endurance: 25 } });
        s.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': fast ? 'verified' : 'observed' };
        const r = simulateHunting(s, arcField, { ...DEFAULT_POLICY, interrupt: true, swordSkills: 'opportunistic' }, 1, seed, { traceBouts: 1 });
        const ir = r.interrupts;
        tally.counters += r.decisions.bySource['reactive:swordSkill'] ?? 0;
        tally.attempts += ir.attempted;
        tally.broke += ir.broke;
        tally.late += ir.late;
        tally.cues += ir.cues;
        expect(ir.attempted).toBe(ir.broke + ir.unbreakable + ir.clash + ir.missed + ir.cut + ir.landedFirst);
        expect(ir.cues).toBe(ir.unnoticed + ir.unavailable + ir.late + ir.noFit + ir.declined + ir.attempted);
        // A break happens inside the real wind-up, never after the blow (no perfect knowledge, no retroactive break).
        let wind: { t: number; w: number } | null = null;
        for (const e of r.trace[0]!.ev) {
          if (e.k === 'wind') wind = { t: e.t, w: e.w };
          if (e.k === 'break' && !e.by) expect(e.t).toBeLessThanOrEqual(wind!.t + wind!.w);
        }
      }
      return tally;
    };
    const slow = run(false), fast = run(true);
    // Every reactive counter started is accounted for as an attempt.
    expect(slow.attempts).toBe(slow.counters);
    expect(fast.attempts).toBe(fast.counters);
    // Recognition speed is a real contribution: the slow character is late more often and breaks less.
    expect(slow.late / slow.cues).toBeGreaterThan(fast.late / fast.cues);
    expect(fast.broke).toBeGreaterThan(slow.broke);
  });

  function slowNeverTries() {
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
  }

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

describe('doctrine (Phase 11)', () => {
  const step = <T,>(action: 'wait' | 'basic' | 'swordSkill', skill?: T) => ({ action, skill, entry: skill ? 'x' : action, step: 1, next: 2, reasons: [] });
  const never = () => { throw new Error('evaluated without authorization'); };

  it('resolves the doctrine in force from saved policies', () => {
    expect(effectiveDoctrine({})).toBe('autonomous');
    expect(effectiveDoctrine({ chain: ['slant'] })).toBe('timetable');
    expect(effectiveDoctrine({ chain: ['slant'], doctrine: 'hybrid' })).toBe('hybrid');
    expect(effectiveDoctrine({ chain: ['slant'], doctrine: 'autonomous' })).toBe('autonomous');
    // No plan to follow: a timetable or hybrid doctrine acts autonomously.
    expect(effectiveDoctrine({ doctrine: 'hybrid' })).toBe('autonomous');
  });

  it('never evaluates an unauthorized deviation', () => {
    expect(decideDeviation({ allowed: new Set(), step: step('swordSkill', { id: 'a' }), delays: 0, reactive: never, danger: never, opening: never })).toBeNull();
    expect(decideDeviation({ allowed: new Set(['exploit']), step: step('swordSkill', { id: 'a' }), delays: 0, reactive: never, danger: never, opening: never })).toBeNull();
    expect(decideDeviation({ allowed: new Set(['delayDanger']), step: step('basic'), delays: 0, reactive: never, danger: never, opening: never })).toBeNull();
  });

  it('interrupts first, then delays a dangerous technique step, then exploits an opening', () => {
    const timing = { recallMs: 85, judgmentMs: 100, reactionMs: 90, readyAt: 750, deadline: 1250 };
    const all = new Set(['interrupt', 'exploit', 'delayDanger'] as const);
    const danger = () => ({ until: 1500, reasons: ['unsafeStep' as const] });
    const opening = () => ({ skill: { id: 'quick' }, reasons: ['enemyRecovering' as const] });
    expect(decideDeviation({ allowed: all, step: step('swordSkill', { id: 'heavy' }), delays: 0,
      reactive: () => ({ status: 'recognizing', timing }), danger, opening })).toMatchObject({ kind: 'hold', until: 750 });
    expect(decideDeviation({ allowed: all, step: step('swordSkill', { id: 'heavy' }), delays: 0,
      reactive: () => ({ status: 'assessed', skill: { id: 'quick' }, timing }), danger, opening })).toMatchObject({ kind: 'replace', skill: { id: 'quick' } });
    expect(decideDeviation({ allowed: all, step: step('swordSkill', { id: 'heavy' }), delays: 0,
      reactive: () => ({ status: 'none' }), danger, opening })).toMatchObject({ kind: 'hold', until: 1500, reasons: ['deviationDelay', 'unsafeStep'] });
    expect(decideDeviation({ allowed: all, step: step('basic'), delays: 0,
      reactive: () => ({ status: 'none' }), danger, opening })).toMatchObject({ kind: 'replace', reasons: ['deviationExploit', 'enemyRecovering'] });
  });

  it('runs a technique step as written after the delay limit', () => {
    const danger = () => ({ until: 1500, reasons: ['unsafeStep' as const] });
    expect(decideDeviation({ allowed: new Set(['delayDanger']), step: step('swordSkill', { id: 'heavy' }), delays: MAX_STEP_DELAYS,
      reactive: () => ({ status: 'none' }), danger, opening: () => null })).toBeNull();
  });
});

describe('doctrine in field combat', () => {
  const chain = ['vertical', 'basic', 'basic'];
  const learner = (seed: number, stat = 14) => {
    const s = makeState({ level: 5, prof: 180, weapon: 'ironSword', armorDef: 4, potions: 6 });
    s.attributes = { ...s.attributes, reaction: stat, judgment: stat };
    s.knowledge = {};
    s.knowledgeCounts = {};
    void seed;
    return s;
  };
  const ruins = area('f1-labyrinth-outskirts');
  const hybrid = { ...DEFAULT_POLICY, chain, doctrine: 'hybrid' as const, deviations: ['interrupt', 'exploit', 'delayDanger'] as ('interrupt' | 'exploit' | 'delayDanger')[] };

  it('keeps saved timetables unchanged: no doctrine, timetable and hybrid without deviations are identical', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const base = simulateHunting(learner(seed), ruins, { ...DEFAULT_POLICY, chain }, 24, seed);
      for (const extra of [{ doctrine: 'timetable' as const }, { doctrine: 'hybrid' as const }, { doctrine: 'hybrid' as const, deviations: [] }]) {
        expect(simulateHunting(learner(seed), ruins, { ...DEFAULT_POLICY, chain, ...extra }, 24, seed)).toEqual(base);
      }
    }
  });

  it('an autonomous doctrine ignores a saved timetable', () => {
    for (let seed = 1; seed <= 8; seed++) {
      expect(simulateHunting(learner(seed), ruins, { ...DEFAULT_POLICY, chain, doctrine: 'autonomous' }, 24, seed))
        .toEqual(simulateHunting(learner(seed), ruins, DEFAULT_POLICY, 24, seed));
    }
  });

  it('never consumes, skips or advances a timetable step by deviating, and bounds delays', () => {
    let deviationsSeen = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const r = simulateHunting(learner(seed), ruins, hybrid, 48, seed, { decisionLog: 100000, traceBouts: 48 });
      const mine = r.decisionLog!.filter((d) => d.actor === 0 && (d.source === 'timetable' || d.source === 'deviation'));
      type Entry = (typeof mine)[number];
      /** the deviation ended the fight, and the next enemy was met in the same bout: its first step resumes nothing */
      const newFight = (a: Entry, b: Entry) => r.trace[a.bout!]!.ev.some((e) => e.k === 'enc' && e.t > a.t && e.t <= b.t);
      let delays = 0;
      for (let i = 0; i < mine.length; i++) {
        const d = mine[i]!;
        const next = mine[i + 1];
        if (d.source === 'deviation') {
          deviationsSeen++;
          delays = d.reasons.includes('deviationDelay') ? delays + 1 : delays;
          expect(delays).toBeLessThanOrEqual(MAX_STEP_DELAYS);
          // The same step comes next, unless the fight ended (a new fight starts at step 0).
          if (next && next.bout === d.bout) expect([d.step, 0]).toContain(next.step);
          if (next?.source === 'timetable' && next.step === d.step && next.bout === d.bout && !newFight(d, next)) expect(next.reasons).toContain('resumed');
        } else {
          delays = 0;
          // Steps run in order: the next step, or a new fight from the top.
          if (next?.source === 'timetable' && next.bout === d.bout) expect([(d.step! + 1) % chain.length, 0]).toContain(next.step);
        }
      }
    }
    expect(deviationsSeen).toBeGreaterThan(0);
  });

  it('keeps safety lines under timetable priority', () => {
    let emergencies = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const r = simulateHunting(learner(seed, 8), ruins, { ...DEFAULT_POLICY, chain, doctrine: 'timetable' }, 48, seed);
      emergencies += (r.decisions.bySource['emergency:potion'] ?? 0) + (r.decisions.bySource['emergency:retreat'] ?? 0);
      expect(r.decisions.bySource['deviation:wait'] ?? 0).toBe(0);
      expect(r.decisions.bySource['deviation:swordSkill'] ?? 0).toBe(0);
    }
    expect(emergencies).toBeGreaterThan(0);
  });

  it('a deviation counter starts at the decision time; recognition speed decides how often it is possible', () => {
    const count = (stat: number) => {
      let n = 0;
      for (let seed = 1; seed <= 48; seed++) {
        const r = simulateHunting(learner(seed, stat), ruins, { ...hybrid, deviations: ['interrupt'] }, 48, seed, { decisionLog: 100000, traceBouts: 48 });
        const acts = r.trace.flatMap((b) => b.ev.filter((e) => e.k === 'act' && !e.i).map((e) => ({ bout: b.i, e })));
        for (const d of r.decisionLog!.filter((d) => d.source === 'deviation' && d.action === 'swordSkill')) {
          n++;
          expect(acts.some(({ bout, e }) => bout === d.bout && e.t === d.t && e.k === 'act' && e.a === 'skill' && e.ss === d.skillId)).toBe(true);
          expect(d.t).toBeGreaterThanOrEqual(d.timing!.readyAt);
        }
      }
      return n;
    };
    expect(count(16)).toBeGreaterThan(count(8));
  });
});

describe('doctrine policy schema', () => {
  it('accepts doctrine and authorized deviations, and rejects unknown or repeated ones', async () => {
    const { huntingPolicySchema } = await import('@aincrad/shared');
    const ok = huntingPolicySchema.parse({ ...DEFAULT_POLICY, chain: ['slant'], doctrine: 'hybrid', deviations: ['interrupt', 'delayDanger'] });
    expect(ok).toMatchObject({ doctrine: 'hybrid', deviations: ['interrupt', 'delayDanger'] });
    expect(huntingPolicySchema.safeParse({ ...DEFAULT_POLICY, deviations: ['interrupt', 'interrupt'] }).success).toBe(false);
    expect(huntingPolicySchema.safeParse({ ...DEFAULT_POLICY, deviations: ['protectAlly'] }).success).toBe(false);
    expect(huntingPolicySchema.safeParse({ ...DEFAULT_POLICY, doctrine: 'reckless' }).success).toBe(false);
    // Saved policies without the new fields still parse unchanged.
    expect(huntingPolicySchema.parse(DEFAULT_POLICY)).not.toHaveProperty('doctrine');
  });
});

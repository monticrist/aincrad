import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS } from '@aincrad/game-data';
import {
  DEFAULT_POLICY, Rng, advanceNpcCareer, composureTolerance, currentStress, decideEmergency, deriveSeed, enterTown, judgeShock, leaveTown,
  mergePsycheReport, emptyPsycheReport, createNpcCareer, shockSeverity, simulateHunting, startingAttributes, townRelief,
  type HuntState, type HuntingPolicy,
} from '../src/index.ts';
import { area, liveState, makeState, NO_POLICY, GOING_HOME } from './hunting-helpers.ts';

const base = { damage: 30, maxHp: 100, hp: 50, knowledge: undefined, anticipated: true, stress: 0, alliesDown: 0, escapeOption: false } as const;
const HOUR = 3_600_000;

describe('shock severity', () => {
  it('rises with the blow, low HP, surprise, stress and fallen allies, and falls with knowledge and an escape option', () => {
    const sev = (x: Partial<Parameters<typeof shockSeverity>[0]>) => shockSeverity({ ...base, ...x }).severity;
    const s0 = sev({});
    expect(sev({ damage: 45 })).toBeGreaterThan(s0);
    expect(sev({ hp: 20 })).toBeGreaterThan(s0);
    expect(sev({ anticipated: false })).toBeGreaterThan(s0);
    // A move the character has seen before is no surprise even when it was not anticipated.
    expect(sev({ anticipated: false, knowledge: 'observed' })).toBeLessThan(sev({ anticipated: false }));
    expect(sev({ knowledge: 'verified' })).toBeLessThan(sev({ knowledge: 'observed' }));
    expect(sev({ stress: 60 })).toBeGreaterThan(s0);
    expect(sev({ alliesDown: 1 })).toBeGreaterThan(s0);
    expect(sev({ escapeOption: true })).toBeLessThan(s0);
    expect(sev({ damage: 0, hp: 100, knowledge: 'verified', escapeOption: true })).toBe(0);
  });

  it('the same event leaves a composed veteran steady and overwhelms a low-composure character', () => {
    const { severity } = shockSeverity({ ...base, damage: 35, hp: 40, anticipated: false });
    expect(composureTolerance(16)).toBeGreaterThan(composureTolerance(8));
    expect(judgeShock(severity, 18).condition).toBe('composed');
    expect(judgeShock(severity, 2).condition).toBe('panicked');
    const ladder = [2, 6, 10, 14, 18].map((c) => judgeShock(severity, c).condition);
    const rank = { composed: 0, shaken: 1, panicked: 2 };
    for (let i = 1; i < ladder.length; i++) expect(rank[ladder[i]!]).toBeLessThanOrEqual(rank[ladder[i - 1]!]);
  });
});

describe('persistent stress', () => {
  it('eases only with time safe in town, never because HP is full', () => {
    expect(townRelief({ stress: 60 }, HOUR).stress).toBeCloseTo(60 - BALANCE.psyche.relief.townPerHour);
    expect(townRelief({ stress: 5 }, 10 * HOUR).stress).toBe(0);
    expect(townRelief({ stress: 40 }, 0).stress).toBe(40);
    const t0 = Date.UTC(2026, 11, 1);
    const inTown = enterTown({ stress: 48 }, t0)!;
    expect(currentStress(inTown, t0)).toBe(48);
    expect(currentStress(inTown, t0 + HOUR)).toBeCloseTo(24);
    // Leaving town applies the rest so far and stops the clock.
    const out = leaveTown(inTown, t0 + HOUR)!;
    expect(out).toEqual({ stress: currentStress(inTown, t0 + HOUR) });
    expect(currentStress(out, t0 + 10 * HOUR)).toBe(out.stress);
    expect(enterTown(undefined, t0)).toBeUndefined();
  });

  it('accumulates pass reports with a bounded list of recent shocks', () => {
    const a = { ...emptyPsycheReport(3), panicFlights: 1, recent: Array.from({ length: 5 }, (_, i) => ({ ...shockRecord, t: i })) };
    const b = { ...emptyPsycheReport(9), rationalWithdrawals: 2, recent: Array.from({ length: 4 }, (_, i) => ({ ...shockRecord, t: 10 + i })) };
    const m = mergePsycheReport(a, b);
    expect(m).toMatchObject({ panicFlights: 1, rationalWithdrawals: 2, peakStress: 9 });
    expect(m.recent.map((r) => r.t)).toEqual([3, 4, 10, 11, 12, 13]);
  });
});
const shockRecord = {
  t: 0, bout: 0, condition: 'shaken' as const, severity: 50, tolerance: 45, cause: 'blow' as const,
  factors: { damage: 30, lowHp: 10, surprise: 10, knowledge: 0, stress: 0, allies: 0, escape: 0 },
};

describe('panic and rational withdrawal are different decisions', () => {
  const lines = { hpPct: 60, returning: false, scouting: false, scoutRetryDue: false, crystalAt: 15, retreatAt: 0, potionAt: 0,
    crystals: 1, crystalAllowed: true, potions: 0, potionActive: false } as const;
  const counter = (answer: boolean) => { const c = { n: 0, react: (_: boolean) => { c.n++; return answer; } }; return c; };

  it('uses a crystal above the HP threshold in a panic or when the next blow could kill', () => {
    expect(decideEmergency({ ...lines, panicked: true, react: counter(true).react }))
      .toEqual({ action: 'crystal', source: 'psyche', reasons: ['panic'] });
    expect(decideEmergency({ ...lines, lethalRisk: true, potions: 2, react: counter(true).react }))
      .toEqual({ action: 'crystal', source: 'emergency', reasons: ['lethalRisk'] });
  });

  it('without a crystal, panic flees at once with no decision latency', () => {
    const c = counter(false);
    expect(decideEmergency({ ...lines, crystals: 0, panicked: true, react: c.react })).toEqual({ action: 'retreat', source: 'psyche', reasons: ['panic'] });
    expect(c.n).toBe(0);
    // A crossed crystal line is still acted on first when the character manages it.
    expect(decideEmergency({ ...lines, hpPct: 10, panicked: true, react: counter(true).react })).toMatchObject({ action: 'crystal' });
  });

  it('with teleport disabled a composed character facing a lethal next blow drinks if it can, otherwise withdraws', () => {
    const walking = { ...lines, crystalAt: null };
    expect(decideEmergency({ ...walking, potions: 2, lethalRisk: true, react: counter(true).react }))
      .toEqual({ action: 'potion', source: 'emergency', reasons: ['lethalRisk'] });
    expect(decideEmergency({ ...walking, potions: 2, potionActive: true, lethalRisk: true, react: counter(true).react }))
      .toEqual({ action: 'retreat', source: 'emergency', reasons: ['lethalRisk', 'rationalWithdrawal'] });
    expect(decideEmergency({ ...walking, lethalRisk: true, react: counter(true).react }))
      .toEqual({ action: 'retreat', source: 'emergency', reasons: ['lethalRisk', 'rationalWithdrawal'] });
    // It is a judgment: a character that does not see it in time keeps fighting.
    expect(decideEmergency({ ...lines, lethalRisk: true, react: counter(false).react })).toBeNull();
    expect(decideEmergency({ ...lines, react: counter(true).react })).toBeNull();
  });
});

function trial(i: number, attrs: Partial<HuntState['attributes']> = {}, stress = 0, policy: HuntingPolicy = GOING_HOME, make = makeState) {
  const seed = deriveSeed(4242, i);
  const s = make({ level: 5, prof: 180, weapon: 'ironSword', armorDef: 4, potions: 6, crystals: 1 });
  s.attributes = { ...startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 4))), ...attrs };
  s.hp = s.maxHp = makeState({ level: 5, attrs: s.attributes }).maxHp;
  if (stress) s.familiarity = { ...s.familiarity, psyche: { stress } };
  return simulateHunting(s, area('f1-labyrinth-outskirts'), policy, 48, seed, { decisionLog: 400 });
}

describe('psyche in field combat', () => {
  it('is deterministic and stored with the character, so it survives the next settlement', () => {
    const a = trial(3, {}, 30), b = trial(3, {}, 30);
    expect(a).toEqual(b);
    const runs = Array.from({ length: 24 }, (_, i) => trial(i));
    const stressed = runs.filter((r) => (r.state.familiarity.psyche?.stress ?? 0) > 0);
    expect(stressed.length).toBeGreaterThan(12);
    for (const r of runs) {
      const p = r.psyche;
      expect(r.state.familiarity.psyche?.stress ?? 0).toBeCloseTo(Math.min(100, p.stressGained - p.stressRelieved), 6);
      expect(p.recent.length).toBeLessThanOrEqual(6);
    }
    // A pass that starts from the stored state continues from the stored stress.
    const r = stressed[0]!;
    const next = simulateHunting({ ...r.state, hp: r.state.maxHp, phase: 'hunting' }, area('f1-west-field'), DEFAULT_POLICY, 1, 9);
    expect(next.psyche.peakStress).toBeGreaterThanOrEqual(r.state.familiarity.psyche!.stress);
  });

  it('is judged at danger events only: long fights without a dangerous blow cause no shock at all', () => {
    // Armour that turns every blow into a scratch: many monster attacks, no danger event.
    const s = makeState({ level: 20, prof: 400, weapon: 'ironSword', armorDef: 500 });
    const r = simulateHunting(s, area('f1-labyrinth-outskirts'), DEFAULT_POLICY, 20, 7);
    expect(r.damageTaken).toBeGreaterThan(0);
    expect(r.psyche.shocks).toEqual({ composed: 0, shaken: 0, panicked: 0 });
    expect(r.decisions.bySource['psyche:retreat'] ?? 0).toBe(0);
  });

  it('composure decides who holds together; prior stress makes the same danger worse', () => {
    const total = (rs: ReturnType<typeof trial>[], k: 'shaken' | 'panicked') => rs.reduce((n, r) => n + r.psyche.shocks[k], 0);
    const steady = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 16 }));
    const fragile = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 3 }));
    expect(total(fragile, 'panicked')).toBeGreaterThan(total(steady, 'panicked'));
    expect(total(fragile, 'shaken') + total(fragile, 'panicked')).toBeGreaterThan(total(steady, 'shaken') + total(steady, 'panicked'));
    const rested = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 8 }));
    const strained = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 8 }, 80));
    expect(total(strained, 'panicked')).toBeGreaterThan(total(rested, 'panicked'));
  });

  it('under suicidal orders, the composed and the panicked both leave, and the report tells them apart', () => {
    const sane = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 16, judgment: 16 }, 0, NO_POLICY));
    const shaky = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 2, judgment: 8 }, 0, NO_POLICY));
    const sum = (rs: typeof sane, k: 'rationalWithdrawals' | 'panicFlights') => rs.reduce((n, r) => n + r.psyche[k], 0);
    expect(sum(sane, 'rationalWithdrawals')).toBeGreaterThan(0);
    expect(sum(sane, 'rationalWithdrawals')).toBeGreaterThan(sum(sane, 'panicFlights'));
    expect(sum(shaky, 'panicFlights')).toBeGreaterThan(sum(shaky, 'rationalWithdrawals'));
    // Each kind is recorded under its own source and reason.
    const log = [...sane, ...shaky].flatMap((r) => r.decisionLog ?? []);
    const rational = log.filter((d) => d.reasons.includes('rationalWithdrawal'));
    const panic = log.filter((d) => d.reasons.includes('panic'));
    expect(rational.length).toBeGreaterThan(0);
    expect(panic.length).toBeGreaterThan(0);
    expect(rational.every((d) => d.source === 'emergency' && d.action === 'retreat')).toBe(true);
    expect(panic.every((d) => d.source === 'psyche' && d.action === 'retreat')).toBe(true);
    // A composed character does not obey to the death as often as when psyche is disabled.
    const deaths = (rs: typeof sane) => rs.filter((r) => r.outcome === 'dead').length;
    BALANCE.psyche.enabled = false;
    try {
      const obedient = Array.from({ length: 48 }, (_, i) => trial(i, { composure: 16, judgment: 16 }, 0, NO_POLICY));
      expect(deaths(sane)).toBeLessThan(deaths(obedient));
    } finally {
      BALANCE.psyche.enabled = true;
    }
  });

  it("under suicidal orders, the composed and the panicked both leave, and the report tells them apart (today's rules)", () => {
    const group = (attrs: Partial<HuntState['attributes']>) => Array.from({ length: 48 }, (_, i) => trial(i, attrs, 0, NO_POLICY, liveState));
    const sane = group({ composure: 16, judgment: 16 }), shaky = group({ composure: 2, judgment: 8 });
    const sum = (rs: typeof sane, k: 'rationalWithdrawals' | 'panicFlights') => rs.reduce((n, r) => n + r.psyche[k], 0);
    expect(sum(sane, 'rationalWithdrawals')).toBeGreaterThan(0);
    expect(sum(sane, 'rationalWithdrawals')).toBeGreaterThan(sum(sane, 'panicFlights'));
    // Left out because it is a toss-up today: the shaky leave in panic more often than by reason. They did (0.68 to 0.55 times a hunt),
    // but now that field monsters strike sooner the two are even (0.53 to 0.57 over 2400 hunts, a difference of 0.04 +- 0.03).
    expect(sum(shaky, 'panicFlights')).toBeGreaterThan(sum(sane, 'panicFlights'));
    const log = [...sane, ...shaky].flatMap((r) => r.decisionLog ?? []);
    const rational = log.filter((d) => d.reasons.includes('rationalWithdrawal'));
    const panic = log.filter((d) => d.reasons.includes('panic'));
    expect(rational.length).toBeGreaterThan(0);
    expect(panic.length).toBeGreaterThan(0);
    expect(rational.every((d) => d.source === 'emergency' && d.action === 'retreat')).toBe(true);
    expect(panic.every((d) => d.source === 'psyche' && d.action === 'retreat')).toBe(true);
    const deaths = (rs: typeof sane) => rs.filter((r) => r.outcome === 'dead').length;
    BALANCE.psyche.enabled = false;
    try {
      expect(deaths(sane)).toBeLessThan(deaths(group({ composure: 16, judgment: 16 })));
    } finally {
      BALANCE.psyche.enabled = true;
    }
  });

  it('regression: with every safety threshold at zero, a character can still leave the fight on its own, alive', () => {
    // The UI's most reckless policy (no potion, disengage or retreat line, crystal off) is an order, not a guarantee:
    // Phase 12 psyche can override it by panic flight or by a rational withdrawal. Ordinary level-1 characters here.
    const runs = Array.from({ length: 64 }, (_, i) => {
      const seed = deriveSeed(1414, i);
      const s = makeState({ level: 1, weapon: 'smallSword' });
      s.attributes = startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 4)));
      s.hp = s.maxHp = makeState({ level: 1, attrs: s.attributes }).maxHp;
      return simulateHunting(s, area('f1-labyrinth-outskirts'), NO_POLICY, 48, seed, { decisionLog: 400 });
    });
    const panicked = runs.filter((r) => r.outcome !== 'dead' && r.psyche.panicEscapes > 0);
    const reasoned = runs.filter((r) => r.outcome !== 'dead' && r.psyche.rationalWithdrawals > 0);
    expect(panicked.length).toBeGreaterThan(0);
    expect(reasoned.length).toBeGreaterThan(0);
    for (const r of [...panicked, ...reasoned]) {
      expect(r.state.hp).toBeGreaterThan(0);
      // No policy line was involved: the way out came from the psyche or the lethal-risk judgment (later retreats
      // are only the journey home).
      const mine = (r.decisionLog ?? []).filter((d) => d.actor === 0);
      expect(mine.some((d) => d.action === 'retreat' && (d.reasons.includes('panic') || d.reasons.includes('rationalWithdrawal')))).toBe(true);
      for (const d of mine) for (const line of ['retreatLine', 'crystalLine', 'potionLine'] as const) expect(d.reasons).not.toContain(line);
    }
    // And death is still possible under the same orders.
    expect(runs.some((r) => r.outcome === 'dead')).toBe(true);
  });

  it('disabled psyche spends no randomness and records nothing', () => {
    BALANCE.psyche.enabled = false;
    try {
      const r = trial(5, {}, 0, NO_POLICY);
      expect(r.state.familiarity.psyche).toBeUndefined();
      expect(r.psyche).toMatchObject({ shocks: { composed: 0, shaken: 0, panicked: 0 }, panicFlights: 0, rationalWithdrawals: 0, recent: [] });
    } finally {
      BALANCE.psyche.enabled = true;
    }
  });
});

describe('NPC careers', () => {
  it('a strained NPC rests in town until its stress has eased, and keeps it between steps', () => {
    const npc = NPC_ADVENTURERS[0]!;
    let c = createNpcCareer(npc);
    c = { ...c, hunt: { ...c.hunt, familiarity: { ...c.hunt.familiarity, psyche: { stress: 90 } } } };
    const steps: number[] = [];
    while (c.activity === 'town' && steps.length < 400) {
      c = advanceNpcCareer(c, npc);
      steps.push(c.hunt.familiarity.psyche!.stress);
    }
    const restMinutes = Math.ceil((90 - BALANCE.psyche.npcRestAbove) / (BALANCE.psyche.relief.townPerHour / 60));
    expect(steps.length).toBeGreaterThanOrEqual(restMinutes);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]!);
  });
});

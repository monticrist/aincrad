import { describe, expect, it } from 'vitest';
import { BALANCE, getSwordSkill } from '@aincrad/game-data';
import { ASSAULT_RULES_VERSION, conflict, reservationFor, skillGeometry } from '../src/assault.ts';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatSkill, type CombatState } from '../src/combat.ts';
import { illfangScenario, runIllfangLab } from '../src/illfangLab.ts';
import { SWEEP_RULES_VERSION } from '../src/sweep.ts';
import { bossRaid, PARTY6 } from './boss.helpers.ts';

/** combat-1.8: Sword Skill preparation, technique space, reservations and coordinated assault. */

const A = BALANCE.combat.assault;
const TICK = BALANCE.combat.tickMs;
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const stepped = (init: CombatInit, each?: (s: CombatState, e: CombatEvent[]) => void) => {
  const s = initCombat(init);
  const events: CombatEvent[] = [];
  while (s.tick < init.maxTicks && !s.outcome) {
    const e = stepCombat(init, s, [], s.tick + 1);
    each?.(s, e);
    events.push(...e);
  }
  return { s, events };
};
const unit = (s: CombatState, id: string) => s.units.find((u) => u.id === id)!;
const skillOf = (s: CombatState, id: string, skill: string): CombatSkill => unit(s, id).skills.find((k) => k.id === skill)
  ?? (() => { throw new Error(`${id} has no ${skill}`); })();

describe('technique geometry', () => {
  it('each technique occupies its own lateral space: thrusts narrow, horizontal and rotating cuts wide', () => {
    const s = initCombat(illfangScenario('assaultD', 1));
    const lat = (id: string, skill: string) => skillGeometry(unit(s, id), skillOf(s, id, skill)).space.lateral;
    expect(lat('m1', 'linear')).toBeLessThan(lat('m3', 'vertical'));
    expect(lat('m3', 'vertical')).toBeLessThan(lat('m3', 'slant'));
    expect(lat('m3', 'slant')).toBeLessThan(lat('m3', 'horizontal'));
    expect(lat('m3', 'horizontal')).toBeLessThan(lat('m2', 'spearSweep'));
    expect(lat('m2', 'spearLineThrust')).toBeLessThan(lat('m3', 'slant'));
  });

  it('a novice needs more room for the same technique than a master (frozen weapon proficiency)', () => {
    const s = initCombat(illfangScenario('assaultA', 1));
    const u = unit(s, 'r1');
    const skill = skillOf(s, 'r1', 'linear');
    const at = (m: number) => skillGeometry({ ...u, weaponMastery: m }, skill).lateral;
    expect(at(0)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(1));
    expect(at(1)).toBeCloseTo(skillGeometry({ ...u, weaponMastery: 1 }, skill).space.lateral);
    expect(at(0) / at(1)).toBeCloseTo(1 + A.noviceMargin, 5);
  });

  it('two thrusts into the same target from beside each other do not conflict: hitting one hurtbox is not a conflict', () => {
    const s = initCombat(illfangScenario('assaultA', 1));
    const [r1, r2, boss] = [unit(s, 'r1'), unit(s, 'r2'), s.units.find((u) => u.side === 'enemy')!];
    const a = reservationFor(r1, boss, skillOf(s, 'r1', 'linear'), r1.pos, 5, 0, 'committed');
    const b = reservationFor(r2, boss, skillOf(s, 'r2', 'linear'), r2.pos, 5, 0, 'committed');
    expect(conflict(a, b)).toBeNull();
    // the same two fighters' wide horizontal cuts would cross
    const wide = { ...a, motion: 'horizontal' as const, lateral: 1.3, blade: 1.3 };
    expect(conflict(wide, { ...b, motion: 'horizontal' as const, lateral: 1.3, blade: 1.3 })).not.toBeNull();
  });
});

describe('the preparation lifecycle', () => {
  it('a technique is prepared (held), armed, then committed before it strikes; nothing strikes uncommitted', () => {
    for (const id of ['assaultA', 'assaultD', 'assaultE'] as const) {
      const { events } = stepped(illfangScenario(id, 1));
      const stage = new Map<string, 'pre' | 'armed' | 'committed'>();
      for (const e of events) {
        if (e.k === 'prep' && e.act === 'skill' && e.held) stage.set(e.u, 'pre');
        if (e.k === 'arm') { expect(stage.get(e.u)).toBe('pre'); stage.set(e.u, 'armed'); }
        if (e.k === 'commit') { expect(stage.get(e.u)).toBe('armed'); stage.set(e.u, 'committed'); }
        if (e.k === 'release') { expect(['pre', 'armed']).toContain(stage.get(e.u)); stage.delete(e.u); }
        if (e.k === 'hit' && e.skill && stage.has(e.u)) { expect(stage.get(e.u)).toBe('committed'); stage.delete(e.u); }
      }
      expect(events.some((e) => e.k === 'commit')).toBe(true);
    }
  });

  it('giving a technique up never shortens its cooldown and locks it for at least the cancel lock', () => {
    let checked = 0;
    for (const seed of seeds(3)) {
      let before = new Map<string, Record<string, number>>();
      stepped(illfangScenario('assaultG', seed), (s, evs) => {
        for (const e of evs) {
          if (e.k !== 'release') continue;
          const u = unit(s, e.u);
          const lock = e.why === 'lapse' ? A.lapseLockMs : e.why === 'cut' ? A.cutLockMs : A.cancelLockMs;
          expect(u.skillReady[e.skill]).toBeGreaterThanOrEqual(Math.max(before.get(e.u)?.[e.skill] ?? 0, e.t + Math.round(lock / TICK)));
          checked++;
        }
        before = new Map(s.units.map((u) => [u.id, { ...u.skillReady }]));
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('an armed stance is finite: every preparation ends in a commitment or a release (or the fighter falls)', () => {
    const { s, events } = stepped(illfangScenario('assaultE', 2));
    const open = new Set<string>();
    let prepared = 0, ended = 0;
    for (const e of events) {
      if (e.k === 'prep' && e.held) { prepared++; open.add(e.u); }
      if ((e.k === 'commit' || e.k === 'release' || e.k === 'down') && open.delete(e.u)) ended++;
    }
    const holding = s.units.filter((u) => u.act?.assault && u.act.assault.stage !== 'committed').length;
    expect(ended + holding).toBe(prepared);
    for (const u of s.units) if (u.act?.assault) expect(u.act.assault.lapseAt - u.act.assault.armAt).toBeLessThanOrEqual(Math.round(2000 * 1.3 / TICK));
  });
});

describe('space and reservations', () => {
  it('compatible thrusts strike together without an artificial queue (three Linear users)', () => {
    const max = Math.max(...seeds(3).map((seed) => runIllfangLab(illfangScenario('assaultA', seed), 'A').assault.maxSimultaneous));
    expect(max).toBeGreaterThanOrEqual(3);
  });

  it('reservations prevent most actual interference; without them the same fighters cut into each other', () => {
    for (const id of ['assaultC', 'assaultD'] as const) {
      const on = runIllfangLab(illfangScenario(id, 1), id).assault.interference;
      const init = illfangScenario(id, 1);
      init.lab = { ...(init.lab ?? {}), assault: { reserve: false } };
      const off = runIllfangLab(init, id).assault.interference;
      expect(off).toBeGreaterThan(on * 3 + 5);
    }
  });

  it('defenders squaring up to a heavy sweep lead others to prepare for the opening (anticipation happens)', () => {
    const total = seeds(4).reduce((n, seed) => n + runIllfangLab(illfangScenario('assaultF', seed), 'F').assault.anticipated, 0)
      + seeds(4).reduce((n, seed) => n + runIllfangLab(illfangScenario('assaultE', seed), 'E').assault.anticipated, 0);
    expect(total).toBeGreaterThan(0);
  });
});

describe('rules and replays', () => {
  it('combat-1.7 never prepares in the 1.8 way; 1.8 is deterministic', () => {
    const r17 = runCombat(bossRaid({ parties: 2, npcs: PARTY6, seed: 3, rules: SWEEP_RULES_VERSION }), [], 600, 1);
    expect(r17.events.some((e) => e.k === 'arm' || e.k === 'commit' || e.k === 'release')).toBe(false);
    const init = bossRaid({ parties: 2, npcs: PARTY6, seed: 3, rules: ASSAULT_RULES_VERSION });
    const a = runCombat(init, [], 600, 1), b = runCombat(init, [], 600, 1);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    expect(a.events.some((e) => e.k === 'commit')).toBe(true);
  });

  it('the frozen weapon mastery comes from the weapon proficiency at launch', () => {
    const init = bossRaid({ parties: 1, npcs: PARTY6, seed: 1, rules: ASSAULT_RULES_VERSION });
    const allies = init.combatants.filter((c) => c.side === 'ally');
    expect(allies.every((c) => c.weaponMastery === undefined || (c.weaponMastery >= 0 && c.weaponMastery <= 1))).toBe(true);
    expect(getSwordSkill('linear')).toBeDefined();
  });
});

import { describe, expect, it } from 'vitest';
import { calibrationRoom, enduranceCall, expectedHeavyLoss, initCombat, noteHeavyBlow, packedPlaces, runCombat, stepCombat, type CalibrationFighter } from '../src/index.ts';

function contacts(spec: Parameters<typeof calibrationRoom>[0]) {
  const init = calibrationRoom(spec);
  const s = initCombat(init);
  stepCombat(init, s, [], init.maxTicks);
  return s.contactLog ?? [];
}

/** Mean max-HP loss of the first contact over seeds, by result. */
function firstLoss(f: Omit<CalibrationFighter, 'id' | 'at'>, seeds = 16) {
  const by: Record<string, number[]> = {};
  for (let seed = 1; seed <= seeds; seed++) {
    for (const c of contacts({ seed, pattern: 'lordCleave', fighters: [{ id: 'd1', at: [0, 2.4], ...f }] }).filter((x) => x.order === 1)) (by[c.res] ??= []).push(c.dmg / c.maxHp);
  }
  return Object.fromEntries(Object.entries(by).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / xs.length]));
}

describe('combat-1.9 damage calibration (level-3 defender, first full-momentum heavy contact)', () => {
  it('lands near the reference losses: unprotected ≈90 %, guard ≈60 %, full clash ≈30 %, partial 40–50 %', () => {
    expect(firstLoss({ profile: 'defender', mode: 'hold' }).hit).toBeGreaterThan(0.8);
    expect(firstLoss({ profile: 'defender', mode: 'hold' }).hit).toBeLessThan(1);
    const g = firstLoss({ profile: 'defender', mode: 'guard' }).guard!;
    expect(g).toBeGreaterThan(0.5);
    expect(g).toBeLessThan(0.68);
    const c = firstLoss({ profile: 'defender', mode: 'clash' });
    expect(c.clashFull).toBeGreaterThan(0.25);
    expect(c.clashFull).toBeLessThan(0.35);
    const p = firstLoss({ profile: 'defender', mode: 'clash', weapon: 'spear' }).clashPartial!;
    expect(p).toBeGreaterThan(0.38);
    expect(p).toBeLessThan(0.52);
  });

  it('a failed clash mitigates nothing, and a technique caught in its startup is lethal', () => {
    const f = firstLoss({ profile: 'striker', mode: 'clash' });
    const h = firstLoss({ profile: 'striker', mode: 'hold' });
    expect(f.clashFailed).toBeCloseTo(h.hit!, 2);
    const x = contacts({ seed: 1, pattern: 'lordCleave', fighters: [{ id: 'd1', profile: 'defender', mode: 'exposed', at: [0, 2.4] }] })[0]!;
    expect(x.res).toBe('counter');
    expect(x.dmg).toBeGreaterThanOrEqual(x.hpBefore);
  });

  it('keeps the contact breakdown consistent: momentum × defence × base, minus armour', () => {
    for (const c of contacts({ seed: 3, pattern: 'lordCleave', fighters: [{ id: 'd1', profile: 'defender', mode: 'guard', at: [0, 2.4] }] })) {
      expect(Math.abs(c.base * c.mitig - c.armor - c.dmg)).toBeLessThanOrEqual(1);
    }
  });
});

describe('combat-1.9 minimum momentum (attenuation is not a victim count)', () => {
  it('a rotational sweep through 48 packed fighters reaches every one, never under half its momentum', () => {
    const places = packedPlaces(48, 360);
    const log = contacts({ seed: 1, pattern: 'lordSweep', maxTicks: 50, fighters: places.map((at, i) => ({ id: `f${i + 1}`, profile: 'striker' as const, mode: 'hold' as const, at })) });
    const first = log.filter((c) => c.inst === log[0]!.inst);
    expect(first).toHaveLength(48);
    expect(new Set(first.map((c) => c.u)).size).toBe(48);
    expect(Math.min(...first.map((c) => c.momentum))).toBe(0.5);
    for (const c of first.slice(5)) expect(c.dmg / c.maxHp).toBeGreaterThan(0.2);
  });

  const spots: [number, number][] = [[60, 2.7], [30, 2.7], [0, 2.4], [-30, 2.7], [-60, 2.7]];
  const line = (modes: CalibrationFighter['mode'][]) => spots.map((at, i) => ({ id: `f${i + 1}`, profile: (modes[i] === 'hold' ? 'striker' : 'defender') as CalibrationFighter['profile'], mode: modes[i]!, at }));

  it('an evading fighter spends no momentum: the next on the path takes the full first contact', () => {
    const log = contacts({ seed: 2, pattern: 'lordCleave', maxTicks: 30, fighters: line(['evade', 'hold', 'hold', 'hold', 'hold']) });
    expect(log.some((c) => c.u === 'f1')).toBe(false);
    expect(log[0]!.momentum).toBe(1);
  });

  it('a full clash that does not interrupt protects the next fighter but leaves the rest of the swing dangerous', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const log = contacts({ seed, pattern: 'lordCleave', maxTicks: 30, fighters: line(['clash', 'hold', 'hold', 'hold', 'hold']) });
      if (log[0]?.res !== 'clashFull') continue;
      expect(log).toHaveLength(5);
      for (const c of log.slice(1)) expect(c.dmg / c.maxHp).toBeGreaterThan(0.38);
      return;
    }
    throw new Error('no full clash in 12 seeds');
  });

  it('defenders clashing together can stop the swing: no contact after the interruption', () => {
    let stopped = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const log = contacts({ seed, pattern: 'lordCleave', maxTicks: 30, fighters: line(['clash', 'clash', 'clash', 'hold', 'hold']) });
      if (!log.some((c) => c.u === 'f4' || c.u === 'f5')) stopped++;
    }
    expect(stopped).toBeGreaterThan(0);
  });
});

describe('combat-1.9 endurance rotation', () => {
  it('expects a heavy blow from experience and seeks relief before one it could not take', () => {
    const u = { maxHp: 200, flow: {} } as never as Parameters<typeof noteHeavyBlow>[0];
    expect(expectedHeavyLoss(u)).toBeCloseTo(0.45);
    expect(enduranceCall(u, 0.9)).toBe('stay');
    expect(enduranceCall(u, 0.55)).toBe('seek');
    expect(enduranceCall(u, 0.4)).toBe('must');
    // a defender that keeps clashing cleanly (30 % a blow) learns it can stand lower
    for (let i = 0; i < 8; i++) noteHeavyBlow(u, 60);
    expect(expectedHeavyLoss(u)).toBeLessThan(0.32);
    expect(enduranceCall(u, 0.5)).toBe('stay');
  });
});

describe('combat-1.9 replay', () => {
  it('is deterministic and chunk-independent', () => {
    const init = calibrationRoom({ seed: 4, pattern: 'lordSweep', maxTicks: 50, fighters: packedPlaces(12, 360).map((at, i) => ({ id: `f${i + 1}`, profile: 'striker', mode: i % 2 ? 'guard' : 'hold', at })) });
    const a = runCombat(init, [], init.maxTicks, 1);
    const s = initCombat(init);
    const ev = [];
    for (let t = 0; t < init.maxTicks && !s.outcome; t += 7) ev.push(...stepCombat(init, s, [], Math.min(init.maxTicks, t + 7)));
    expect(JSON.stringify(ev)).toBe(JSON.stringify(a.events));
    expect(JSON.stringify(s.units)).toBe(JSON.stringify(a.state.units));
  });
});

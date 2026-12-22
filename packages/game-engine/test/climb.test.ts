import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import {
  CALIBRATION_RULES_VERSION, PARTY6, bandRadii, bossRaid, climbPoints, goesForLast, holdsForLast, initCombat, noteOwnBlow, raidContributions,
  raidMerit, stepCombat, strikesForLast, type CombatInit, type FrontSim, type Unit,
} from '../src/index.ts';

const L = BALANCE.combat.calibration.lastAttack, P = BALANCE.climb.points;

describe('raid contribution (A39)', () => {
  const unit = (id: string, stats: Record<string, number>, side = 'ally') =>
    ({ id, side, stats: { dmgDealt: 0, healed: 0, switches: 0, dmgTaken: 0, ...stats } }) as unknown as Unit;

  it('one is an even share, each kind of work counts, and damage taken does not', () => {
    const c = raidContributions({ units: [
      unit('hits', { dmgDealt: 300 }), unit('blocks', { impactMitigated: 300 }), unit('heals', { healed: 300 }), unit('switches', { switches: 3 }),
      unit('hurt', { dmgTaken: 900 }), unit('boss', { dmgDealt: 9999 }, 'enemy'),
    ] });
    expect(Object.keys(c).sort()).toEqual(['blocks', 'heals', 'hits', 'hurt', 'switches']);
    const scores = Object.values(c).map((x) => x.score);
    expect(scores.reduce((a, b) => a + b, 0) / scores.length).toBeCloseTo(1, 9);
    for (const id of ['hits', 'blocks', 'heals', 'switches']) expect(c[id]!.score).toBeGreaterThan(0);
    expect(c.hurt).toMatchObject({ score: 0, rank: 5 });
  });

  it('work nobody did leaves its weight to the rest; an idle raid divides by nothing', () => {
    const c = raidContributions({ units: [unit('a', { dmgDealt: 30 }), unit('b', { dmgDealt: 10 })] });
    expect(c.a!.score).toBeCloseTo(1.5, 9);
    expect(c.b!.score).toBeCloseTo(0.5, 9);
    expect(raidContributions({ units: [unit('a', {})] }).a!.score).toBe(0);
  });

  it('raid points follow the part played and how far the boss fell, up to a cap', () => {
    expect(raidMerit(1, 0)).toBe(P.raid);
    expect(raidMerit(1, 0.5)).toBe(P.raid / 2);
    expect(raidMerit(1, 1)).toBe(0);
    expect(raidMerit(99, 0)).toBe(P.raidMax);
    expect(climbPoints({ discoveries: 3, raidPoints: 10, cleared: false, lastAttack: false })).toBe(3 * P.discovery + 10);
    expect(climbPoints({ discoveries: 0, raidPoints: 10, cleared: true, lastAttack: true })).toBe(10 + P.clear + P.lastAttack);
  });
});

describe('going for the Last Attack (A38)', () => {
  const raid = () => bossRaid({ parties: 2, npcs: PARTY6, seed: 5, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION });

  it('is only ever the choice of the one who made it, and only in the last stretch', () => {
    const boss = { hp: L.below * 1000, maxHp: 1000 };
    const u = { seeksLast: true, flow: {} } as unknown as Unit;
    expect(goesForLast(u, boss)).toBe(true);
    expect(goesForLast(u, { ...boss, hp: boss.hp + 1 })).toBe(false);
    expect(goesForLast({ flow: {} } as unknown as Unit, boss)).toBe(false);
    // it knows only blows it has landed itself
    expect(holdsForLast(u, boss) || strikesForLast(u, boss)).toBe(false);
    noteOwnBlow(u, 15);
    noteOwnBlow(u, 9);
    expect(holdsForLast(u, boss)).toBe(true);
    expect(strikesForLast(u, { ...boss, hp: 15 })).toBe(true);
    expect(holdsForLast(u, { ...boss, hp: 15 })).toBe(false);
  });

  it('gives no number: the same fighter, standing nearer', () => {
    const init = raid(), s = initCombat(init);
    const u = s.units.find((x) => x.side === 'ally' && x.role === 'striker')!, boss = s.units.find((x) => x.monsterId === 'koboldLord')!;
    u.hp = Math.round(u.maxHp * 0.3);
    boss.hp = Math.round(boss.maxHp * L.below * 0.9);
    const sim = { init, s, t: 1, allies: () => s.units.filter((x) => x.side === 'ally'), solid: () => s.units, tac: () => s.tactics[u.partyId!]!, known: () => 'verified', v17: true, v18: true, v19: true } as unknown as FrontSim;
    const usual = bandRadii(sim, u, boss), before = { atk: u.atk, def: u.def, evade: u.evade, speed: u.speed };
    u.seeksLast = true;
    const near = bandRadii(sim, u, boss);
    expect(near.ready).toBeLessThan(usual.ready);
    expect(near.attack).toBe(usual.attack);
    expect({ atk: u.atk, def: u.def, evade: u.evade, speed: u.speed }).toEqual(before);
  });
});

describe('crystals are for the wounded (crystalRevision 2)', () => {
  const panicked = (rev: 2 | undefined, frac: number, seeks = false) => {
    const init: CombatInit = { ...bossRaid({ parties: 1, seed: 7, rules: CALIBRATION_RULES_VERSION }), ...(rev ? { crystalRevision: rev } : {}) };
    const s = initCombat(init);
    stepCombat(init, s, [], 1);
    const u = s.units[0]!, boss = s.units.find((x) => x.monsterId === 'koboldLord')!;
    u.hp = Math.floor(u.maxHp * frac);
    u.crystal = { at: 0.1, count: 1 };
    s.cohesion!.morale[u.partyId!] = 0;
    ((u.flow ??= {}).coh ??= {} as never).nerve = { state: 'panicked', until: 999 } as never;
    if (seeks) { u.seeksLast = true; boss.hp = Math.floor(boss.maxHp * L.below * 0.9); }
    return stepCombat(init, s, [], 2).some((e) => e.k === 'crystal' && e.u === u.id);
  };

  it('fear alone sends an unhurt fighter back, not home; battles stored before keep their rule', () => {
    expect(panicked(undefined, 0.95)).toBe(true);
    expect(panicked(2, 0.95)).toBe(false);
    expect(panicked(2, 0.45)).toBe(true);
  });

  it('one going for the Last Attack stays through fear, but its own crystal line still takes it out', () => {
    expect(panicked(2, 0.45, true)).toBe(false);
    expect(panicked(2, 0.09, true)).toBe(true);
  });
});

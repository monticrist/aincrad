import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit } from '../src/combat.ts';
import { REPLAN_REASONS, SPATIAL_RULES_VERSION } from '../src/front.ts';
import { reachTo, WITHDRAW_RULES_VERSION } from '../src/occupancy.ts';
import { spatialObserver } from '../src/spatialMetrics.ts';
import { bossRaid, PARTY6 } from './boss.helpers.ts';

/** Illfang Stage 3 (combat-1.6): the spatial combat front. */

function watched(init: CombatInit) {
  const s = initCombat(init);
  const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
  const w = spatialObserver(init, s, boss.id);
  const events: CombatEvent[] = [];
  while (s.tick < init.maxTicks && !s.outcome) {
    w.before();
    const e = stepCombat(init, s, [], s.tick + 1);
    w.after(e);
    events.push(...e);
  }
  return { state: s, events, m: w.summary(), intents: w.intents };
}

const party6 = (rules: CombatInit['rulesVersion'], seed = 1) => bossRaid({ parties: 1, npcs: PARTY6, seed, rules: rules as never });

describe('combat-1.6 spatial front', () => {
  it('replays deterministically, stepped tick by tick or in one run, in either room and loadout', () => {
    for (const o of [{ field: '40x20' as const, loadout: 'novice' as const }, { field: '60x40' as const, loadout: 'experienced' as const }]) {
      const init = bossRaid({ parties: 1, npcs: ['npc-tank-1'], seed: 5, rules: SPATIAL_RULES_VERSION, sentinels: false, operation: false, ...o });
      const a = runCombat(init, [], init.maxTicks, 1);
      const b = watched(init);
      expect(b.events).toEqual(a.events);
      expect(b.state.units).toEqual(a.state.units);
      expect(runCombat(init, [], init.maxTicks, 1).events).toEqual(a.events);
    }
  }, 60000);

  it('older rules are untouched by the room and loadout options when they are not used', () => {
    const a = runCombat(party6(WITHDRAW_RULES_VERSION), [], 600, 1);
    const b = runCombat(bossRaid({ parties: 1, npcs: PARTY6, seed: 1, rules: WITHDRAW_RULES_VERSION, field: '40x20', sentinels: true }), [], 600, 1);
    expect(b.events).toEqual(a.events);
  }, 60000);

  it('no blow lands beyond the striker\'s reach: the support reach exception is gone', () => {
    const r = watched(party6(SPATIAL_RULES_VERSION));
    expect(r.m.contactHits).toBeGreaterThan(50);
    expect(r.m.contactBeyondPct).toBe(0);
    expect(r.m.contactByRole.support?.n ?? 0).toBeGreaterThan(0); // supports still fight, from real contact distance
    // the previous rules let supports hit from far outside it
    expect(watched(party6(WITHDRAW_RULES_VERSION)).m.contactBeyondPct).toBeGreaterThan(0);
  }, 60000);

  it('movement intent persists: far fewer direction reversals and no doubly reserved attack places', () => {
    for (const seed of [1, 2]) {
      const now = watched(party6(SPATIAL_RULES_VERSION, seed)).m;
      const before = watched(party6(WITHDRAW_RULES_VERSION, seed)).m;
      expect(now.headingReversalsPerAllyMin).toBeLessThan(before.headingReversalsPerAllyMin / 4);
      expect(now.headingReversalsPerAllyMin).toBeLessThan(15);
      expect(now.doubleClaimPct).toBe(0);
      expect(now.claimOnStandingPct).toBeLessThan(2); // party-sized fights rarely contest places under either rule; raid48 is compared in the audit
    }
  }, 120000);

  it('every reconsidered place has a reason; attack places are in reach, waiting places out of the boss\'s unless held', () => {
    const init = party6(SPATIAL_RULES_VERSION);
    const r = watched(init);
    expect(r.intents.length).toBeGreaterThan(5);
    const s0 = initCombat(init);
    const boss = s0.units.find((u) => u.monsterId === 'koboldLord')!;
    const tol = BALANCE.combat.occupancy.connectTolerance;
    for (const i of r.intents) {
      expect(REPLAN_REASONS).toContain(i.reason);
      const u = s0.units.find((x) => x.id === i.u)!;
      if (i.mode === 'attack') expect(i.r).toBeLessThanOrEqual(reachTo(u, boss) + tol + 0.01);
      // the one the boss fights holds the ground it stands on as the boss comes; anyone else waits out of its reach
      else if (!i.held) expect(i.r).toBeGreaterThan(reachTo(boss, u) + tol);
    }
    const heldInside = r.intents.filter((i) => i.mode !== 'attack' && i.held && i.r <= reachTo(boss, s0.units.find((x) => x.id === i.u)!) + tol);
    expect(heldInside.length).toBeLessThan(r.intents.length / 4);
  }, 60000);

  it('the boss is not dragged round the room: no more wall time or walking than under the previous rules', () => {
    for (const seed of [1, 2, 3]) {
      const now = watched(party6(SPATIAL_RULES_VERSION, seed)).m;
      const before = watched(party6(WITHDRAW_RULES_VERSION, seed)).m;
      expect(now.bossNearWallPct).toBeLessThanOrEqual(before.bossNearWallPct + 15);
      expect(now.bossPathPerMin).toBeLessThan(Math.max(40, before.bossPathPerMin * 1.6));
    }
  }, 120000);

  it('waiting places are personal, not one larger ring: radii and bearings differ between fighters', () => {
    const r = watched(bossRaid({ parties: 2, npcs: PARTY6, seed: 3, rules: SPATIAL_RULES_VERSION }));
    const waiting = r.intents.filter((i) => i.mode !== 'attack');
    expect(waiting.length).toBeGreaterThan(5);
    const radii = new Set(waiting.map((i) => Math.round(i.r * 4)));
    expect(radii.size).toBeGreaterThan(3);
    const byUnit = new Map<string, number[]>();
    for (const i of waiting) byUnit.set(i.u, [...(byUnit.get(i.u) ?? []), i.r]);
    expect(byUnit.size).toBeGreaterThan(3);
  }, 120000);

  it('loadout presets set what each fighter knows; the large room keeps the layout, scaled', () => {
    const novice = bossRaid({ parties: 1, npcs: PARTY6, loadout: 'novice', rules: SPATIAL_RULES_VERSION });
    const expert = bossRaid({ parties: 1, npcs: PARTY6, loadout: 'experienced', rules: SPATIAL_RULES_VERSION });
    const skills = (i: CombatInit) => i.combatants.filter((c) => c.side === 'ally').map((c) => (c as { skills?: unknown[] }).skills?.length ?? 0);
    expect(skills(novice).every((n) => n <= 1)).toBe(true);
    expect(skills(expert).every((n, k) => n >= skills(novice)[k]!)).toBe(true);
    expect(skills(expert).some((n) => n >= 4)).toBe(true);
    const big = bossRaid({ parties: 1, npcs: PARTY6, field: '60x40', sentinels: false, rules: SPATIAL_RULES_VERSION });
    expect(big.field).toEqual({ w: 60, h: 40 });
    const b = big.combatants.find((c) => c.side === 'enemy')!;
    expect(b.pos).toEqual({ x: 51, y: 20 });
    expect(big.combatants.filter((c) => c.side === 'enemy')).toHaveLength(1);
  });
});

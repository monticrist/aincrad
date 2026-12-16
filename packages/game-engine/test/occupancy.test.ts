import { describe, expect, it } from 'vitest';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatState, type Unit } from '../src/combat.ts';
import { OCCUPANCY_RULES_VERSION, FLOW_RULES_VERSION } from '../src/combatFlow.ts';
import { dist } from '../src/geometry.ts';
import { bodyRadius, freeStep, overlaps, reachTo, ringPlaces, strikeBlocker, WITHDRAW_RULES_VERSION, withdrawWaypoint, type Body } from '../src/occupancy.ts';
import { GUARD_RULES_VERSION } from '../src/guardClash.ts';
import { around, bossDuel, bossRaid, PARTY6 } from './boss.helpers.ts';

const body = (id: string, x: number, y: number, o: Partial<Body> = {}): Body => ({ id, side: 'ally', pos: { x, y }, monsterId: null, weaponType: 'oneHandedSword', reach: 1.6, ...o });
const field = { w: 40, h: 20 };

describe('R1.6b Phase A occupancy primitives', () => {
  it('bodies cannot step into each other, but may step out of an overlap', () => {
    const a = body('a', 0, 0), b = body('b', 0.7, 0);
    expect(overlaps(a, { x: 0.2, y: 0 }, [b])).toBe(b);
    expect(overlaps(a, { x: -0.2, y: 0 }, [b])).toBeNull();
    const inside = body('c', 0.3, 0);
    expect(overlaps(inside, { x: 0.35, y: 0 }, [b])).toBe(b); // deeper: refused
    expect(overlaps(inside, { x: 0.25, y: 0 }, [b])).toBeNull(); // out of it: allowed
  });

  it('a blocked step takes the smallest detour that still gains ground, on the side used before', () => {
    const a = body('a', 0, 5), wall = body('w', 0.6, 5);
    const r = freeStep(a, { x: 5, y: 5 }, 0.45, [wall], field, -1);
    expect(r).not.toBeNull();
    expect(r!.p.y).toBeLessThan(5); // the remembered side (-1) first
    expect(r!.p.x).toBeGreaterThan(0);
    const boxed = [body('n', 0.6, 5), body('s1', 0.4, 5.55), body('s2', 0.4, 4.45), body('s3', 0, 5.6), body('s4', 0, 4.4)];
    expect(freeStep(a, { x: 5, y: 5 }, 0.45, boxed, field, 1)).toBeNull(); // nowhere to go: it waits, nobody is pushed
  });

  it('a sword swing cannot pass through an ally on the line; a spear thrust passes beside its shoulder', () => {
    const boss: Body = { id: 'e', side: 'enemy', pos: { x: 3, y: 0 }, monsterId: 'koboldLord', reach: 1.8 };
    const front = body('f', 1.5, 0);
    const sword = body('s', 0, 0);
    expect(strikeBlocker(sword, boss, [front, boss])).toBe(front);
    const spear = body('p', 0, 0.25, { weaponType: 'spear', reach: 2.6 });
    expect(strikeBlocker(spear, boss, [front, boss])).toBeNull();
    const swordBeside = body('s2', 0, 0.25);
    expect(strikeBlocker(swordBeside, boss, [front, boss])).toBe(front);
  });

  it('reach and room come from bodies and weapons, not from a fixed number of attackers', () => {
    const boss: Body = { id: 'e', side: 'enemy', pos: { x: 0, y: 0 }, monsterId: 'koboldLord', reach: 1.8 };
    const wolf: Body = { ...boss, monsterId: 'forestWolf' };
    const s = body('s', 0, 0);
    expect(reachTo(s, boss)).toBeGreaterThan(reachTo(s, wolf));
    expect(bodyRadius(boss)).toBeGreaterThan(bodyRadius(wolf));
    expect(ringPlaces(bodyRadius(boss), 1.6, 1.1)).toBeGreaterThan(ringPlaces(bodyRadius(wolf), 1.6, 1.1));
    expect(ringPlaces(bodyRadius(wolf), 1.3, 0.7)).toBeGreaterThan(ringPlaces(bodyRadius(wolf), 1.6, 1.1)); // daggers fit closer
  });
});

function overlapStats(init: CombatInit) {
  const state: CombatState = initCombat(init);
  const events: CombatEvent[] = [];
  let pairTicks = 0, allyTicks = 0, longest = 0;
  const since = new Map<string, number>();
  while (!state.outcome && state.tick < init.maxTicks) {
    events.push(...stepCombat(init, state, [], state.tick + 1));
    const solid = state.units.filter((u) => u.state === 'active' || u.state === 'withdrawing');
    allyTicks += solid.filter((u) => u.side === 'ally').length;
    const now = new Set<string>();
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i]!, b = solid[j]!;
      if (bodyRadius(a) + bodyRadius(b) - dist(a.pos, b.pos) > 0.05) {
        pairTicks++;
        const k = `${a.id}|${b.id}`;
        now.add(k);
        since.set(k, (since.get(k) ?? 0) + 1);
        longest = Math.max(longest, since.get(k)!);
      }
    }
    for (const k of [...since.keys()]) if (!now.has(k)) since.delete(k);
  }
  return { state, events, perK: (1000 * pairTicks) / Math.max(1, allyTicks), longest };
}

describe('R1.6b Phase A occupancy in the spatial engine (combat-1.2)', () => {
  it('bodies of every party and side keep out of each other; the rare overlap (a boss landing) settles quickly', () => {
    const o = overlapStats(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, rules: OCCUPANCY_RULES_VERSION }));
    expect(o.state.outcome).toBe('won');
    expect(o.perK).toBeLessThan(2);
    expect(o.longest).toBeLessThan(25);
    const old = overlapStats(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, rules: FLOW_RULES_VERSION }));
    expect(old.perK).toBeGreaterThan(100); // combat-1.1 let bodies pass through each other
  });

  it('a sword fighter behind a tank does not strike through it; a spear fighter there may', () => {
    const run = (item: string) => {
      const init = bossDuel({
        rules: OCCUPANCY_RULES_VERSION, patterns: ['lordCrusher'], cooldownMs: 60_000, knowledge: 'verified', maxTicks: 300,
        allies: [{ id: 't1', role: 'tank', at: around(180, 1.95), competency: 2 }, { id: 'b1', item, at: around(180, 3.0), competency: 2 }],
      });
      const state = initCombat(init);
      let throughTank = 0;
      while (!state.outcome && state.tick < init.maxTicks) {
        const evs = stepCombat(init, state, [], state.tick + 1);
        const b1 = state.units.find((u) => u.id === 'b1')!;
        const boss = state.units.find((u) => u.id === 'e1')!;
        const solid = state.units.filter((u) => u.state === 'active');
        for (const e of evs) if (e.k === 'hit' && e.u === 'b1' && strikeBlocker(b1, boss, solid)?.id === 't1') throughTank++;
      }
      return { b1: state.units.find((u) => u.id === 'b1')!, throughTank };
    };
    const sword = run('ironSword');
    expect(sword.throughTank).toBe(0);
    expect(sword.b1.stats.dmgDealt).toBeGreaterThan(0); // it found its own place instead
    const spear = run('ironSpear');
    expect(spear.b1.stats.dmgDealt).toBeGreaterThan(0);
  });

  it('crowded raids rotate places instead of deadlocking (48 characters)', () => {
    const init = bossRaid({ parties: 8, npcs: PARTY6, seed: 1, rules: OCCUPANCY_RULES_VERSION });
    const r = runCombat(init, [], init.maxTicks, 1);
    expect(r.state.outcome).toBe('won');
    const allies = r.state.units.filter((u) => u.side === 'ally');
    const sum = (k: keyof Unit['stats']) => allies.reduce((a, u) => a + ((u.stats[k] as number | undefined) ?? 0), 0);
    expect(sum('placeChanges')).toBeGreaterThan(allies.length); // fighters take places more than once
    expect(sum('waitTicks')).toBeGreaterThan(0); // and some wait for one
    expect(sum('blockedTicks') / (allies.length * r.state.tick)).toBeLessThan(0.15);
    expect(allies.every((u) => u.stats.dmgDealt > 0 || u.role === 'support')).toBe(true); // nobody is shut out for good
  });

  it('stationary basic-attack crowding loses to Sword Skill exchanges (same characters, same room)', () => {
    const dps = (tactics: Record<string, string>) => {
      let dealt = 0, ticks = 0;
      for (const seed of [1, 2]) {
        const init = bossRaid({ parties: 4, npcs: PARTY6, seed, rules: OCCUPANCY_RULES_VERSION, tactics });
        const r = runCombat(init, [], init.maxTicks, 1);
        dealt += r.state.units.filter((u) => u.side === 'ally').reduce((a, u) => a + u.stats.dmgDealt, 0);
        ticks += r.state.tick;
      }
      return dealt / ticks;
    };
    const crowd = dps({ swordSkill: 'finisher', timing: 'independent', formation: 'tight' });
    const exchange = dps({});
    expect(exchange).toBeGreaterThan(crowd * 1.3);
  });

  it('is deterministic', () => {
    const init = bossRaid({ parties: 2, npcs: PARTY6, seed: 4, rules: OCCUPANCY_RULES_VERSION });
    expect(JSON.stringify(runCombat(init, [], 700, 1).events)).toBe(JSON.stringify(runCombat(init, [], 700, 1).events));
  });
});

describe('R1.6b Phase E: a withdrawal blocked by bodies (combat-1.5)', () => {
  const withdrawals = (rules: string) => {
    const init = bossRaid({ parties: 1, npcs: PARTY6.slice(0, 3), seed: 3, rules: rules as never });
    const r = runCombat(init, [], init.maxTicks, 50);
    const start: Record<string, number> = {};
    const took: number[] = [];
    for (const e of r.events) {
      if (e.k === 'withdraw') start[e.u] = e.t;
      if (e.k === 'withdrawn' && start[e.u] !== undefined) took.push(e.t - start[e.u]!);
    }
    return { outcome: r.state.outcome, took };
  };

  it('combat-1.4 (kept for replays) holds a fighter in place behind enemies until the battle times out', () => {
    const r = withdrawals(GUARD_RULES_VERSION);
    expect(r.outcome).toBe('timeout');
    expect(Math.max(...r.took)).toBeGreaterThan(2000);
  });

  it('combat-1.5 goes around the bodies: every withdrawal completes and the battle ends', () => {
    const r = withdrawals(WITHDRAW_RULES_VERSION);
    expect(r.outcome).not.toBe('timeout');
    expect(Math.max(...r.took)).toBeLessThan(200);
  });

  it('the waypoint is a straight run no body crosses, ending clear of every body', () => {
    const me = body('me', 3, 10);
    const others = [body('lord', 1.8, 10, { side: 'enemy', monsterId: 'koboldLord' }), body('s1', 2.7, 8.7, { side: 'enemy', monsterId: 'ruinKoboldSentinel' }),
      body('s2', 2.1, 11.6, { side: 'enemy', monsterId: 'ruinKoboldSentinel' })];
    const p = withdrawWaypoint(me, others, field)!;
    expect(p).not.toBeNull();
    for (const b of others) expect(dist(p, b.pos)).toBeGreaterThanOrEqual(bodyRadius(me) + bodyRadius(b));
    expect(overlaps(me, p, others)).toBeNull();
  });
});

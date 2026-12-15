import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { FLOOR1_ZONES, checkOrder, floor1Template, validateOperation, type LiveOrder, type OperationPlan } from '@aincrad/shared';
import {
  OPERATION_RULES_VERSION, initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatState, type Command,
  type OrderCommand,
} from '../src/index.ts';
import { raid } from './combat.helpers.ts';

const C = BALANCE.combat;

/** The Floor 1 boss room laid out like the server's launch(): boss in the centre back, guards in a column in front. */
function floor1(parties: number, seed: number, plan?: (ids: string[]) => OperationPlan): CombatInit {
  const base = raid('f1-boss', parties, { seed, level: 9 });
  let n = 0;
  for (const c of base.combatants) {
    if (c.side !== 'enemy') continue;
    n++;
    c.pos = c.monsterId === 'koboldLord' ? { x: 34, y: C.field.h / 2 } : { x: 29, y: 3 + ((n - 2) * 7) % (C.field.h - 4) };
  }
  const ids = Object.keys(base.tactics);
  return {
    ...base, rulesVersion: OPERATION_RULES_VERSION,
    operation: { plan: (plan ?? floor1Template)(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss', ruinKoboldSentinel: 'add' } },
  };
}

const order = (atTick: number, seq: number, partyId: string, o: LiveOrder): OrderCommand =>
  ({ kind: 'order', atTick, seq, issuerAccountId: 'acc', issuerRole: 'raid', partyId, order: o, requestId: `req-${seq}-xxxxxx` });

const missionEvents = (ev: CombatEvent[], id: string) => ev.filter((e): e is Extract<CombatEvent, { k: 'mission' }> => e.k === 'mission' && e.mission === id);
const endOf = (ev: CombatEvent[], id: string, state = 'completed') => missionEvents(ev, id).find((e) => e.state === state)?.t;
const bossId = (s: CombatState) => s.units.find((u) => u.monsterId === 'koboldLord')!.id;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('raid operation R1: missions and movement (combat-0.9)', () => {
  it('without a plan nothing changes: an operation under 0.8 is ignored, and 0.9 without a plan replays like 0.8', () => {
    const plain = raid('f1-boss', 2, { seed: 4, level: 9 });
    const withOp = { ...floor1(2, 4), rulesVersion: 'combat-0.8' };
    const a = runCombat(plain, []);
    const b = runCombat({ ...withOp, combatants: plain.combatants }, []);
    expect(b.events).toEqual(a.events);
    expect(b.state.op).toBeUndefined();
    const c = runCombat({ ...plain, rulesVersion: OPERATION_RULES_VERSION }, []);
    expect(c.events).toEqual(a.events);
    // a stray order in a battle without a plan is ignored
    const d = runCombat(plain, [order(50, 1, 'A', { kind: 'move', destination: { kind: 'point', x: 2, y: 2 } })]);
    expect(d.events).toEqual(a.events);
  });

  it('A holds the boss while B clears the guards; B never strikes the boss before its objective is met', () => {
    for (const seed of [1, 2, 3]) {
      const r = runCombat(floor1(3, seed), []);
      const boss = bossId(r.state);
      const cleared = endOf(r.events, 'b-adds');
      expect(cleared, `seed ${seed}`).toBeDefined();
      const bOnBoss = r.events.filter((e) => e.k === 'hit' && e.u.startsWith('B-') && e.target === boss);
      expect(bOnBoss.every((e) => e.t > cleared!)).toBe(true);
      // A really fights the boss from the start
      expect(r.events.some((e) => e.k === 'hit' && e.u.startsWith('A-') && e.target === boss && e.t < cleared!)).toBe(true);
      // completion means every assigned guard is actually down
      const m = r.state.op!.missions.find((x) => x.id === 'b-adds')!;
      for (const id of m.targets!) {
        const down = r.events.find((e) => e.k === 'down' && e.u === id);
        expect(down && down.t < cleared!).toBe(true);
      }
    }
  });

  it("a tank on the adds mission does not pick, hit or taunt the boss even when the boss is the nearest enemy", () => {
    // B's tank starts right next to the boss
    const init = floor1(3, 5);
    const tank = init.combatants.find((c) => c.id === 'B-n0')!;
    expect(tank.role).toBe('tank');
    tank.pos = { x: 33, y: 10 };
    const s = initCombat(init);
    const ev: CombatEvent[] = [];
    let cleared: number | undefined;
    while (!s.outcome && s.tick < init.maxTicks && cleared === undefined) {
      ev.push(...stepCombat(init, s, [], s.tick + 1));
      cleared = endOf(ev, 'b-adds');
    }
    const boss = bossId(s);
    // until its objective is met (or the battle ends) the tank works on guards only
    expect(ev.some((e) => e.k === 'hit' && e.u === 'B-n0' && e.target !== boss)).toBe(true);
    expect(ev.some((e) => e.k === 'hit' && e.u === 'B-n0' && e.target === boss)).toBe(false);
    expect(ev.some((e) => e.k === 'prep' && e.u === 'B-n0' && e.target === boss)).toBe(false);
    expect(s.units.find((u) => u.id === boss)!.threat['B-n0'] ?? 0).toBe(0);
  });

  it('after clearing, B physically walks to the flank and joins only on actual arrival; nobody ever teleports', () => {
    const init = floor1(3, 2);
    const r = runCombat(init, [], init.maxTicks, 1);
    const cleared = endOf(r.events, 'b-adds')!;
    const flank = r.state.op!.missions.find((m) => m.id === 'b-flank')!;
    expect(flank.activatedAt).toBe(cleared);
    expect(flank.arrivedAt).toBeGreaterThanOrEqual(flank.activatedAt!);
    const join = missionEvents(r.events, 'b-boss').find((e) => e.state === 'mobilizing')!;
    expect(join.t).toBe(flank.arrivedAt);
    // per-tick displacement never exceeds the unit's own speed (dodges and walks alike)
    const speed = Object.fromEntries(init.combatants.map((c) => [c.id, c.speed]));
    for (let i = 1; i < r.frames.length; i++) {
      const dt = r.frames[i]!.t - r.frames[i - 1]!.t;
      for (const u of r.frames[i]!.u) {
        const prev = r.frames[i - 1]!.u.find((x) => x[0] === u[0]);
        if (!prev || !speed[u[0]] || u[0].startsWith('e')) continue;
        const moved = Math.hypot(u[1] - prev[1], u[2] - prev[2]) / 10;
        expect(moved).toBeLessThanOrEqual((speed[u[0]]! * C.tickMs * dt) / 1000 + 0.2);
      }
    }
  });

  it('arrival takes longer from further away, and waits for a member stuck in post-motion', () => {
    const init = floor1(2, 3, (ids) => ({ version: 1, parties: { [ids[0]!]: [{ id: 'a', kind: 'engageBoss' }], [ids[1]!]: [{ id: 'hold', kind: 'hold', destination: { kind: 'zone', zoneId: 'entrance' } }] } }));
    const run = (to: LiveOrder['destination'], busyTicks: number) => {
      const s = initCombat(init);
      stepCombat(init, s, [], 30);
      const b = s.units.find((u) => u.id === 'B-p1')!;
      if (busyTicks) b.act = { kind: 'skill', phase: 'recover', until: s.tick + busyTicks, target: null };
      const before = { ...b.pos };
      const cmd = order(s.tick, 1, 'B', { kind: 'move', destination: to, arrival: { quorum: 'all' } });
      const ev = stepCombat(init, s, [cmd], s.tick + 400);
      const m = s.op!.missions.find((x) => x.id === 'order-1')!;
      return { m, ev, b, before };
    };
    const near = run({ kind: 'point', x: 12, y: 10 }, 0);
    const far = run({ kind: 'point', x: 21, y: 4 }, 0);
    expect(near.m.arrivedAt).toBeDefined();
    expect(far.m.arrivedAt).toBeDefined();
    expect(far.m.arrivedAt! - far.m.activatedAt!).toBeGreaterThan(near.m.arrivedAt! - near.m.activatedAt! + 20);
    // expected (estimate) and actual are tracked separately
    expect(far.m.expectedAt).toBeDefined();
    const busy = run({ kind: 'point', x: 12, y: 10 }, 60);
    expect(busy.m.arrivedAt! - busy.m.activatedAt!).toBeGreaterThanOrEqual(60);
  });

  it("arrival counts eligible members: 'all' waits for the straggler, 'majority' does not, a downed member is not waited for", () => {
    const init = floor1(2, 6, (ids) => ({ version: 1, parties: { [ids[0]!]: [{ id: 'a', kind: 'engageBoss' }], [ids[1]!]: [{ id: 'hold', kind: 'hold', destination: { kind: 'zone', zoneId: 'entrance' } }] } }));
    const run = (quorum: 'all' | 'majority', down = false) => {
      const s = initCombat(init);
      stepCombat(init, s, [], 30);
      const lag = s.units.find((u) => u.id === 'B-n2')!;
      if (down) { lag.state = 'down'; lag.hp = 0; } else lag.act = { kind: 'skill', phase: 'recover', until: s.tick + 120, target: null };
      stepCombat(init, s, [order(s.tick, 1, 'B', { kind: 'move', destination: { kind: 'point', x: 12, y: 10 }, arrival: { quorum } })], s.tick + 300);
      return s.op!.missions.find((x) => x.id === 'order-1')!;
    };
    const all = run('all');
    const majority = run('majority');
    const downed = run('all', true);
    expect(majority.arrivedAt!).toBeLessThan(all.arrivedAt!);
    expect(all.arrivedAt! - all.activatedAt!).toBeGreaterThanOrEqual(120);
    expect(downed.required).toBe(3);
    expect(downed.arrivedAt!).toBeLessThan(all.arrivedAt!);
  });

  it('a mid-battle order replaces the mission: the old one is aborted, the party really changes targets', () => {
    const init = floor1(2, 1);
    const r = runCombat(init, [order(120, 1, 'A', { kind: 'clearAdds' })]);
    const aborted = missionEvents(r.events, 'a-boss').find((e) => e.state === 'aborted');
    expect(aborted?.t).toBe(120);
    expect(aborted?.reason).toBe('superseded');
    expect(r.events.some((e) => e.k === 'order' && e.party === 'A' && e.mission === 'order-1' && e.t === 120)).toBe(true);
    const boss = bossId(r.state);
    const done = endOf(r.events, 'order-1') ?? Infinity;
    // after the order lands, A's new blows go to guards until the new objective is met (blows already started may land)
    const late = r.events.filter((e) => e.k === 'prep' && e.u.startsWith('A-') && e.target === boss && e.t > 125 && e.t < done);
    expect(late).toHaveLength(0);
  });

  it('a reserve can only do one thing: re-tasking it aborts the first reinforcement; plans that double-book are rejected', () => {
    const init = floor1(3, 2);
    const r = runCombat(init, [order(700, 1, 'C', { kind: 'reinforce', reinforce: 'B' })]);
    const first = r.state.op!.missions.find((m) => m.id === 'c-reinforce')!;
    const second = r.state.op!.missions.find((m) => m.id === 'order-1')!;
    expect(['aborted', 'pending']).toContain(first.state);
    expect(second.step.reinforce).toBe('B');
    expect(r.state.op!.missions.filter((m) => m.partyId === 'C' && (m.state === 'executing' || m.state === 'mobilizing')).length).toBeLessThanOrEqual(1);
    const ctx = { partyIds: ['A', 'B', 'C'], field: C.field, zones: FLOOR1_ZONES };
    expect(checkOrder({ kind: 'reinforce', reinforce: 'C' }, 'C', ctx)).toEqual([{ code: 'selfReinforce', missionId: 'order' }]);
    expect(validateOperation({ version: 1, parties: { C: [
      { id: 'c1', kind: 'reinforce', reinforce: 'A' },
      { id: 'c2', kind: 'reinforce', reinforce: 'B' },
    ] } }, ctx)).toEqual([{ code: 'unreachableStep', missionId: 'c2' }]);
    expect(validateOperation({ version: 1, parties: {
      A: [{ id: 'a1', kind: 'move', destination: { kind: 'zone', zoneId: 'rally' }, start: [{ kind: 'missionComplete', missionId: 'b1' }] }],
      B: [{ id: 'b1', kind: 'move', destination: { kind: 'zone', zoneId: 'rally' }, start: [{ kind: 'missionComplete', missionId: 'a1' }] }],
    } }, ctx).map((i) => i.code)).toContain('cycle');
    expect(checkOrder({ kind: 'move', destination: { kind: 'point', x: 99, y: 3 } }, 'A', ctx)).toEqual([{ code: 'outsideField', missionId: 'order' }]);
    expect(checkOrder({ kind: 'move', destination: { kind: 'zone', zoneId: 'secretRoom' } }, 'A', ctx)).toEqual([{ code: 'unknownZone', missionId: 'order', zoneId: 'secretRoom' }]);
    expect(checkOrder({ kind: 'hold' }, 'A', ctx)).toEqual([{ code: 'missingDestination', missionId: 'order' }]);
    expect(validateOperation(floor1Template(['A', 'B', 'C', 'D']), { ...ctx, partyIds: ['A', 'B', 'C', 'D'] })).toEqual([]);
  });

  it('replays identically in one shot, in chunks and across a serialized restart, with orders', () => {
    const init = floor1(3, 5);
    const cmds: Command[] = [order(300, 1, 'C', { kind: 'move', destination: { kind: 'zone', zoneId: 'bossFlankN' } }),
      { atTick: 320, seq: 2, issuerAccountId: 'acc', scope: { kind: 'raid' }, category: 'formation', directiveId: 'spread' },
      order(500, 3, 'C', { kind: 'reinforce', reinforce: 'A' })];
    const one = runCombat(init, cmds);
    const s = initCombat(init);
    const chunked: CombatEvent[] = [];
    for (let t = 0; t < init.maxTicks && !s.outcome; t += 53) chunked.push(...stepCombat(init, s, cmds, t + 53));
    expect(chunked).toEqual(one.events);
    // restart: persist the state as JSON halfway, reload, continue
    const a = initCombat(init);
    const ev = stepCombat(init, a, cmds, 777);
    const b: CombatState = JSON.parse(JSON.stringify(a));
    ev.push(...stepCombat(init, b, cmds, init.maxTicks));
    expect(ev).toEqual(one.events);
    expect(b.op).toEqual(one.state.op);
  });

  it('the Floor 1 operation wins and every planned step really happens, with its timings recorded', () => {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = runCombat(floor1(3, seed), []);
      if (r.state.outcome === 'won') wins++;
      const ms = Object.fromEntries(r.state.op!.missions.map((m) => [m.id, m]));
      expect(ms['b-adds']!.state).toBe('completed');
      expect(ms['b-flank']!.state).toBe('completed');
      expect(ms['c-reinforce']!.activatedAt).toBe(ms['b-adds']!.endedAt);
      expect(ms['c-reinforce']!.arrivedAt).toBeGreaterThan(ms['c-reinforce']!.activatedAt!);
      for (const m of Object.values(ms)) if (m.state !== 'pending') expect(m.expectedAt).toBeDefined();
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  });
});

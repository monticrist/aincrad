import { describe, expect, it } from 'vitest';
import type { BattleEventView } from '@aincrad/shared';
import { ABILITY_SHAPES, getMonster } from '@aincrad/game-data';
import { initCombat, monsterCombatant, stepCombat, WITHDRAW_RULES_VERSION, type CombatEvent, type CombatInit } from '@aincrad/game-engine';
import { bossRaid, PARTY6 } from '../../../packages/game-engine/src/raidLabFixture.ts';
import { areaOutline, TELEGRAPH, telegraphsAt, telegraphSpans, telegraphStateAt, waveLine } from '../src/components/game/telegraph.ts';

const TICK = 100;
const cone = { shape: 'cone' as const, x: 10, y: 10, dir: 0, radius: 4, angle: 90 };
const tg = (t: number, until: number, u = 'e1'): BattleEventView => ({ t, k: 'telegraph', u, area: cone, until });

describe('telegraph spans (authoritative life from the event stream)', () => {
  it('runs to the impact tick when the attack resolves', () => {
    const [s] = telegraphSpans([tg(10, 25), { t: 25, k: 'hit', u: 'e1', target: 'a1', dmg: 10 }, { t: 25, k: 'recover', u: 'e1' }]);
    expect(s).toMatchObject({ start: 10, impact: 25, end: 25, cancelled: false });
  });

  it.each(['phase', 'cut', 'down', 'prep', 'telegraph'] as const)('ends at the caster\'s %s event before the impact', (k) => {
    const spans = telegraphSpans([tg(10, 25), { t: 17, k, u: 'e1', ...(k === 'telegraph' ? { area: cone, until: 40 } : {}) }]);
    expect(spans[0]).toMatchObject({ end: 17, cancelled: true });
  });

  it('ends when the battle ends during the wind-up, and ignores other units\' events', () => {
    expect(telegraphSpans([tg(10, 25), { t: 12, k: 'down', u: 'a1', by: null } as BattleEventView, { t: 18, k: 'end' }])[0])
      .toMatchObject({ end: 18, cancelled: true });
  });

  it('at the impact tick, a caster down after its attack resolved does not cancel it; one before does', () => {
    const resolvedFirst = telegraphSpans([tg(10, 25), { t: 25, k: 'recover', u: 'e1' }, { t: 25, k: 'down', u: 'e1' }]);
    expect(resolvedFirst[0]!.cancelled).toBe(false);
    const downFirst = telegraphSpans([tg(10, 25), { t: 25, k: 'down', u: 'e1' }]);
    expect(downFirst[0]).toMatchObject({ cancelled: true, end: 25 });
  });
});

describe('telegraph state (pure function of the battle clock)', () => {
  const [span] = telegraphSpans([tg(0, 15)]); // a 1.5 s wind-up

  it('unfolds in 0.22 s, sends the wave from the origin, and the wave reaches the boundary exactly at impact', () => {
    expect(telegraphStateAt(span!, 0, TICK)).toMatchObject({ wave: 0, pulse: 0, alpha: 1 });
    expect(telegraphStateAt(span!, 0, TICK)!.unfold).toBe(0);
    const unfolded = telegraphStateAt(span!, 2.2, TICK)!;
    expect(unfolded.unfold).toBeCloseTo(1, 6);
    expect(unfolded.wave).toBeCloseTo(0, 6);
    const mid = telegraphStateAt(span!, 8.6, TICK)!;
    expect(mid.wave).toBeCloseTo(0.5, 6);
    expect(telegraphStateAt(span!, 14.999, TICK)!.wave).toBeGreaterThan(0.999);
    expect(telegraphStateAt(span!, 15, TICK)).toMatchObject({ wave: 1, pulse: 1, alpha: 1 });
    expect(telegraphStateAt(span!, 16, TICK)!.pulse).toBeCloseTo(0.5, 6);
    expect(telegraphStateAt(span!, 17, TICK)).toBeNull();
  });

  it('a short wind-up unfolds in proportion (a fifth of it)', () => {
    const [short] = telegraphSpans([tg(0, 5)]);
    expect(telegraphStateAt(short!, 1, TICK)!.unfold).toBeCloseTo(1, 6);
    expect(telegraphStateAt(short!, 1, TICK)!.wave).toBeCloseTo(0, 6);
  });

  it('a cancelled telegraph disappears at the cancelling event, with no impact pulse', () => {
    const [c] = telegraphSpans([tg(0, 15), { t: 9, k: 'phase', u: 'e1', phase: 'weapon' } as BattleEventView]);
    expect(telegraphStateAt(c!, 8.9, TICK)).not.toBeNull();
    expect(telegraphStateAt(c!, 9, TICK)).toBeNull();
    expect(telegraphStateAt(c!, 15, TICK)).toBeNull();
  });

  it('pausing, frame steps, scrubbing and playback speed all show the same state for the same tick', () => {
    // there is no hidden state: sweeping at any step size and jumping straight to a tick agree exactly
    for (const step of [0.025, 0.05, 0.1, 1, 4]) {
      for (let t = 0; t <= 17; t += step) {
        expect(telegraphStateAt(span!, t, TICK)).toEqual(telegraphStateAt(span!, t, TICK));
      }
    }
    const direct = telegraphStateAt(span!, 11.3, TICK);
    let swept = null;
    for (let t = 0; t <= 11.3 + 1e-9; t += 0.1) swept = telegraphStateAt(span!, Math.round(t * 10) / 10, TICK);
    expect(swept).toEqual(direct);
  });

  it('reduced motion: no unfold animation and no pulse, the wave still shows the timing', () => {
    expect(telegraphStateAt(span!, 0.5, TICK, true)!.unfold).toBe(1);
    expect(telegraphStateAt(span!, 15, TICK, true)).toBeNull();
    expect(telegraphStateAt(span!, 8.6, TICK, true)!.wave).toBeGreaterThan(0);
  });
});

describe('telegraph geometry matches the hit geometry', () => {
  it('the outline is the authoritative area and the final wave line lies on its boundary', () => {
    const line = { shape: 'line' as const, x: 0, y: 0, dir: Math.PI / 2, radius: 7, width: 1.6 };
    const pts = areaOutline(line);
    expect(Math.hypot(pts[1]!.x - pts[2]!.x, pts[1]!.y - pts[2]!.y)).toBeCloseTo(1.6, 6); // full hit width
    expect(Math.hypot((pts[1]!.x + pts[2]!.x) / 2, (pts[1]!.y + pts[2]!.y) / 2)).toBeCloseTo(7, 6); // full length
    const end = waveLine(line, 1);
    expect(end).toEqual([pts[1], pts[2]]);
    for (const p of waveLine(cone, 1)) expect(Math.hypot(p.x - cone.x, p.y - cone.y)).toBeCloseTo(cone.radius, 6);
    const circle = { shape: 'circle' as const, x: 3, y: 4, dir: 0, radius: 4 };
    for (const p of waveLine(circle, 0.5)) expect(Math.hypot(p.x - 3, p.y - 4)).toBeCloseTo(2, 6);
  });
});

/** Every tick of a real battle: a telegraph is shown exactly while its caster performs that wind-up. */
function crossCheck(init: CombatInit) {
  const state = initCombat(init);
  const events: CombatEvent[] = [];
  let shownWhileNotPerformed = 0;
  let performedNotShown = 0;
  let resolved = 0, cancelled = 0;
  while (!state.outcome && state.tick < init.maxTicks) {
    events.push(...stepCombat(init, state, [], state.tick + 1));
    // the state now holds the result of processing tick `state.tick - 1` (events of that tick carry its number)
    const t = state.tick - 1;
    const spans = telegraphSpans(events as unknown as BattleEventView[]);
    const shown = telegraphsAt(spans, t, TICK).filter(({ state: s }) => s.pulse === 0).map(({ span }) => span);
    for (const s of shown) {
      const caster = state.units.find((u) => u.id === s.caster)!;
      const ability = (s.ev as unknown as { ability: string }).ability;
      const performing = caster.state === 'active' && caster.act?.phase === 'prep' && caster.act.kind === 'ability'
        && (caster.act.ability?.id === ability || caster.act.boss?.id === ability);
      if (!performing) shownWhileNotPerformed++;
    }
    for (const u of state.units) {
      if (u.side !== 'enemy' || u.state !== 'active' || u.act?.phase !== 'prep' || u.act.kind !== 'ability' || !u.act.area) continue;
      if (!shown.some((s) => s.caster === u.id)) performedNotShown++;
    }
  }
  for (const s of telegraphSpans(events as unknown as BattleEventView[])) {
    if (s.cancelled) cancelled++;
    else if (s.impact <= state.tick) {
      resolved++;
      // the attack resolves on the impact tick: the caster goes into its recovery on that very tick
      expect(events.some((e) => e.t === s.impact && e.k === 'recover' && e.u === s.caster)).toBe(true);
    }
  }
  return { shownWhileNotPerformed, performedNotShown, resolved, cancelled };
}

describe('telegraph timing against the engine (combat-1.5)', () => {
  it('Illfang: shown exactly while the wind-up is performed, removed when a phase change abandons it', { timeout: 120000 }, () => {
    let total = { shownWhileNotPerformed: 0, performedNotShown: 0, resolved: 0, cancelled: 0 };
    for (const seed of [1, 2, 3, 4]) {
      const r = crossCheck(bossRaid({ parties: 1, npcs: PARTY6, seed, knowledge: 'verified', rules: WITHDRAW_RULES_VERSION }));
      total = Object.fromEntries(Object.entries(total).map(([k, v]) => [k, v + r[k as keyof typeof r]])) as typeof total;
    }
    expect(total.shownWhileNotPerformed).toBe(0);
    expect(total.performedNotShown).toBe(0);
    expect(total.resolved).toBeGreaterThan(50);
    // the audit baseline found abandoned wind-ups on these seeds (phase change, boss down): they must be cancelled
    expect(total.cancelled).toBeGreaterThan(0);
  });

  it('Frenzy Boar charge (line): same rule for an ordinary monster', { timeout: 60000 }, () => {
    const init = bossRaid({ parties: 1, npcs: PARTY6, seed: 5, knowledge: 'verified', rules: WITHDRAW_RULES_VERSION, operation: false });
    init.combatants = [
      ...init.combatants.filter((c) => c.side === 'ally'),
      ...[0, 1, 2, 3].map((i) => monsterCombatant(getMonster('frenzyBoar')!, `b${i}`, { x: 26 + i, y: 4 + i * 4 }, ABILITY_SHAPES)),
    ];
    init.summons = {};
    const r = crossCheck(init);
    expect(r.shownWhileNotPerformed).toBe(0);
    expect(r.performedNotShown).toBe(0);
    expect(r.resolved + r.cancelled).toBeGreaterThan(0);
  });
});

it('telegraph opacities are the authored design values', () => {
  expect(TELEGRAPH.areaOpacity).toBe(0.2);
  expect(TELEGRAPH.boundaryOpacity).toBe(0.85);
  expect(TELEGRAPH.waveOpacity).toBe(1);
});

describe('directional attacks against the engine (combat-1.7)', () => {
  it('the warning line and the blade follow the authoritative path; every contact happens where the blade is drawn', async () => {
    const { illfangScenario, runCombat } = await import('@aincrad/game-engine');
    const init = illfangScenario('ordered', 1);
    const r = runCombat(init, [], init.maxTicks, 1);
    const events = r.events as unknown as BattleEventView[];
    const [span] = telegraphSpans(events);
    expect(span?.traj?.kind).toBe('sweepRL');
    const tr = span!.traj!;
    // three stages: unfold (no line), the harmless warning travelling right → left, then the blade on the same path
    expect(telegraphStateAt(span!, tr.start + 1, TICK)!.traj).toMatchObject({ warn: -1, strike: -1 });
    const warnMid = telegraphStateAt(span!, (tr.unfolded + tr.warned) / 2, TICK)!.traj!;
    expect(warnMid.warn).toBeCloseTo(0.5, 5);
    expect(warnMid.strike).toBe(-1);
    expect(events.some((e) => e.k === 'hit' && e.u === 'e1' && e.t <= tr.warned)).toBe(false);
    // each contact: the drawn blade at the contact's fractional tick is at the struck fighter's bearing
    const contacts = events.filter((e) => e.k === 'hit' && e.u === 'e1' && e.order !== undefined);
    expect(contacts.length).toBe(5);
    const s0 = initCombat(init);
    for (const c of contacts) {
      const st = telegraphStateAt(span!, c.at!, TICK)!.traj!;
      const blade = tr.a0 + tr.sweep * st.strike;
      const who = s0.units.find((u) => u.id === c.target)!;
      const bearing = Math.atan2(who.pos.y - tr.y, who.pos.x - tr.x);
      const off = Math.abs(Math.atan2(Math.sin(blade - bearing), Math.cos(blade - bearing)));
      // the blade touches the body's edge (its angular half-width at that distance), not its centre
      expect(off).toBeLessThan(Math.asin(Math.min(1, 0.45 / Math.hypot(who.pos.x - tr.x, who.pos.y - tr.y))) + 0.02);
    }
    // the span lasts to the strike's end; contacts along the way do not end it
    expect(span).toMatchObject({ impact: tr.end, cancelled: false });
  }, 60_000);

  it('a decisive clash stops the drawn blade where it was met', () => {
    const traj = { kind: 'sweepRL' as const, x: 10, y: 10, dir: Math.PI, a0: Math.PI * 1.5, sweep: -Math.PI, half: Math.PI / 2, r0: 0.6, r1: 4,
      curve: 'smoothstep' as const, start: 0, unfolded: 2.2, warned: 13, end: 17 };
    const spans = telegraphSpans([{ t: 0, k: 'telegraph', u: 'e1', area: cone, until: 17, traj }, { t: 15, k: 'sweepStop', u: 'e1', at: 14.6, p: 0.3 }]);
    expect(spans[0]).toMatchObject({ stop: { t: 14.6, p: 0.3 }, cancelled: false });
    const later = telegraphStateAt(spans[0]!, 14.65, TICK)!;
    expect(later.traj).toMatchObject({ strike: 0.3, stopped: true });
    expect(telegraphStateAt(spans[0]!, 14.6 + TELEGRAPH.impactMs / TICK + 0.01, TICK)).toBeNull();
  });
});

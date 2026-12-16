import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit } from '../src/combat.ts';
import { illfangScenario, runIllfangLab } from '../src/illfangLab.ts';
import { SWEEP_RULES_VERSION } from '../src/sweep.ts';
import { contactProgress, curveAt, strikeProgress, sweepAngles, warningProgress, type TrajectoryView } from '../src/trajectory.ts';
import { bossRaid, PARTY6 } from './boss.helpers.ts';

/** Illfang Stage 4 (combat-1.7): directional attacks, weapon momentum, Sword Skill clashes, counter vulnerability. */

const S = BALANCE.combat.sweep;
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const stepped = (init: CombatInit) => {
  const s = initCombat(init);
  const events: CombatEvent[] = [];
  while (s.tick < init.maxTicks && !s.outcome) events.push(...stepCombat(init, s, [], s.tick + 1));
  return { s, events };
};

describe('trajectories (shared by the simulation and the renderer)', () => {
  const tr = (kind: TrajectoryView['kind']): TrajectoryView => {
    const { a0, sweep } = sweepAngles(kind, Math.PI, Math.PI / 3);
    return { kind, x: 10, y: 10, dir: Math.PI, a0, sweep, half: Math.PI / 3, r0: 0.6, r1: 4, curve: 'smoothstep', start: 0, unfolded: 2.2, warned: 13, end: 17 };
  };

  it('a right-handed horizontal sweep starts on the attacker\'s right and travels to its left', () => {
    // facing west (π): its right hand is north (y −), its left south
    const t = tr('sweepRL');
    expect(Math.sin(t.a0)).toBeLessThan(0);
    expect(Math.sin(t.a0 + t.sweep)).toBeGreaterThan(0);
    const north = { x: 10 - 2, y: 10 - 2 }, south = { x: 10 - 2, y: 10 + 2 };
    expect(contactProgress(t, north, 0.3)!).toBeLessThan(contactProgress(t, south, 0.3)!);
    // the reverse swing meets them the other way round
    const back = tr('sweepLR');
    expect(contactProgress(back, north, 0.3)!).toBeGreaterThan(contactProgress(back, south, 0.3)!);
  });

  it('a full turn starts where a right-handed weapon is drawn back and covers the whole circle', () => {
    const t = tr('spin');
    expect(Math.abs(t.sweep)).toBeCloseTo(Math.PI * 2);
    for (const a of [0, 1, 2, 3, 4, 5]) expect(contactProgress(t, { x: 10 + Math.cos(a) * 2, y: 10 + Math.sin(a) * 2 }, 0.3)).not.toBeNull();
    expect(contactProgress(t, { x: 10 + 6, y: 10 }, 0.3)).toBeNull();
  });

  it('warning and strike follow the same authored curve: slow, fast, slow', () => {
    const t = tr('sweepRL');
    for (const f of [0.1, 0.25, 0.5, 0.8]) {
      expect(warningProgress(t, t.unfolded + f * (t.warned - t.unfolded))).toBeCloseTo(curveAt('smoothstep', f));
      expect(strikeProgress(t, t.warned + f * (t.end - t.warned))).toBeCloseTo(curveAt('smoothstep', f));
    }
    const step = (f: number) => strikeProgress(t, t.warned + (f + 0.05) * (t.end - t.warned)) - strikeProgress(t, t.warned + f * (t.end - t.warned));
    expect(step(0.475)).toBeGreaterThan(step(0) * 3);
    expect(step(0.475)).toBeGreaterThan(step(0.95) * 3);
  });
});

describe('sequential contacts and weapon momentum', () => {
  it('a level-3 non-tank dies to an unmitigated first contact of the heavy sweep, on ordinary and high rolls', () => {
    expect(NPC_ADVENTURERS.some((n) => n.id === 'npc-striker-1')).toBe(true);
    for (const seed of seeds(8)) {
      const r = runIllfangLab(illfangScenario('lethal', seed), 'lethal');
      expect(r.ally[0]!.role).toBe('striker');
      expect(r.contacts).toHaveLength(1);
      const c = r.contacts[0]!;
      expect(c).toMatchObject({ order: 1, mult: 1, res: 'hit', died: true });
      expect(c.dmg).toBeGreaterThanOrEqual(c.maxHp);
    }
  });

  it('five fighters on the path are struck in real contact order with the authored attenuation', () => {
    const r = runIllfangLab(illfangScenario('ordered', 1), 'ordered');
    expect(r.contacts.map((c) => c.u)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(r.contacts.map((c) => c.mult)).toEqual(S.momentum.slice(0, 5));
    const at = r.contacts.map((c) => c.at);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // contacts fall between ticks: their order is the sub-tick intersection time, not iteration order
    expect(at.some((x) => !Number.isInteger(x))).toBe(true);
    // from the boss's right (+) to its left (−)
    expect(r.contacts[0]!.angle).toBeGreaterThan(0);
    expect(r.contacts[4]!.angle).toBeLessThan(0);
    // no one is struck twice by a single-hit attack
    expect(new Set(r.contacts.map((c) => c.u)).size).toBe(5);
  });

  it('a fighter who gets out of the path spends no momentum: the next one is the first contact, at full power', () => {
    const r = runIllfangLab(illfangScenario('evadeFirst', 1), 'evadeFirst');
    expect(r.contacts.map((c) => c.u)).not.toContain('s1');
    expect(r.contacts[0]).toMatchObject({ u: 's2', order: 1, mult: 1 });
  });

  it('the full rotation accelerates and decelerates through the fighters around it', () => {
    const r = runIllfangLab(illfangScenario('spin', 1), 'spin');
    expect(r.contacts).toHaveLength(5);
    const v = r.contacts.map((c) => c.angVel);
    const mid = Math.max(...v.slice(1, 4));
    expect(mid).toBeGreaterThan(v[0]!);
    expect(mid).toBeGreaterThan(v[4]!);
  });
});

describe('Sword Skill clashes and the counter vulnerability', () => {
  it('a level-3 defender meeting the heavy sweep survives it, and fully deflects it often enough', () => {
    const lethal = runIllfangLab(illfangScenario('lethal', 1), 'lethal').contacts[0]!.base;
    const res: string[] = [];
    for (const seed of seeds(12)) {
      const r = runIllfangLab(illfangScenario('clash', seed), 'clash');
      const d = r.ally.find((a) => a.id === 'd1')!;
      expect(d.state).not.toBe('down');
      const c = r.clashes[0];
      if (!c) continue;
      res.push(c.res);
      const hit = r.contacts[0]!;
      if (c.res === 'full') expect(hit.dmg).toBeLessThan(lethal * 0.15);
      if (c.res === 'partial') expect(hit.dmg).toBeLessThan(lethal * 0.6);
    }
    expect(res.filter((x) => x === 'full').length).toBeGreaterThanOrEqual(3);
    expect(res.filter((x) => x !== 'full').length).toBeGreaterThanOrEqual(1);
  });

  it('a full clash opens one window of the authored length; partial and failed clashes open none', () => {
    for (const seed of seeds(10)) {
      const { events, s } = stepped({ ...illfangScenario('clash', seed), maxTicks: 60 });
      const clash = events.find((e) => e.k === 'clash');
      const open = events.filter((e): e is Extract<CombatEvent, { k: 'vulnerable' }> => e.k === 'vulnerable' && e.res === 'open');
      if (clash?.k === 'clash' && clash.res === 'full') {
        expect(open).toHaveLength(1);
        const w = open[0]!;
        expect((w.until! - w.t) * BALANCE.combat.tickMs).toBe(S.vulnerability.durationMs);
        if (w.until! <= s.tick) expect(events.some((e) => e.k === 'steady' && e.t === w.until)).toBe(true);
      } else expect(open).toHaveLength(0);
    }
  });

  it('only Sword Skill hits that land inside the window are amplified (never the opener, never after)', () => {
    const r = runIllfangLab(illfangScenario('window', 8), 'window');
    expect(r.windows).toHaveLength(1);
    const before = r.skillHits.filter((h) => h.rel === 'before');
    const inside = r.skillHits.filter((h) => h.rel === 'inside');
    const after = r.skillHits.filter((h) => h.rel === 'after');
    expect(before.length).toBeGreaterThan(0);
    expect(inside.length).toBeGreaterThan(0);
    expect(after.length).toBeGreaterThan(0);
    expect(before.every((h) => !h.vuln)).toBe(true);
    expect(inside.every((h) => h.vuln)).toBe(true);
    expect(after.every((h) => !h.vuln)).toBe(true);
    // the defender's own clashing technique resolved before the window: no retroactive bonus
    const { events } = stepped(illfangScenario('window', 8));
    expect(events.some((e) => e.k === 'hit' && e.res === 'met' && e.vuln)).toBe(false);
  });

  it('windows never chain: a refractory period follows each one', () => {
    const r = runIllfangLab(illfangScenario('rotation', 1), 'rotation');
    expect(r.windows.length).toBeGreaterThan(1);
    const gap = (S.vulnerability.durationMs + S.vulnerability.refractoryMs) / BALANCE.combat.tickMs;
    for (let i = 1; i < r.windows.length; i++) expect(r.windows[i]!.from - r.windows[i - 1]!.from).toBeGreaterThanOrEqual(gap);
  });
});

describe('facing, attention and rotation', () => {
  it('the boss commits its facing when the warning starts and never turns it to chase an evader', () => {
    const init = illfangScenario('rotation', 2);
    const s = initCombat(init);
    const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
    let attacks = 0;
    while (s.tick < init.maxTicks && !s.outcome) {
      stepCombat(init, s, [], s.tick + 1);
      const run = boss.act?.sweep;
      if (run && boss.act!.phase === 'prep') {
        attacks++;
        expect(boss.facing).toBeCloseTo(run.tr.dir, 9);
      }
    }
    expect(attacks).toBeGreaterThan(0);
  });

  it('two defenders hand the front over; without a second one the boss turns to the strikers', () => {
    const two = runIllfangLab(illfangScenario('rotation', 1), 'rotation');
    const held = new Set(two.attention.map((a) => a.target));
    expect(held.has('d1') && held.has('d2')).toBe(true);
    const one = runIllfangLab(illfangScenario('failedRotation', 1), 'failedRotation');
    expect(one.attention.some((a) => a.target.startsWith('s'))).toBe(true);
    // a fixed lock would never change target; attention is not one (it changes, but not every few ticks)
    expect(two.attention.length).toBeLessThan(two.ticks / 50);
  });
});

describe('rules version and replay', () => {
  it('a combat-1.7 battle replays identically in one pass and in chunks', () => {
    const init = illfangScenario('rotation', 3);
    const one = runCombat(init, [], init.maxTicks, 1);
    const s = initCombat(init);
    const ev: CombatEvent[] = [];
    for (let t = 0; t < init.maxTicks && !s.outcome; t += 37) ev.push(...stepCombat(init, s, [], Math.min(init.maxTicks, t + 37)));
    expect(JSON.stringify(ev)).toBe(JSON.stringify(one.events));
  });

  it('older rules never produce directional attacks or the new events', () => {
    const { events } = stepped({ ...bossRaid({ parties: 1, npcs: PARTY6, seed: 1, rules: 'combat-1.6' as never }), maxTicks: 600 });
    expect(events.some((e) => e.k === 'telegraph' && e.traj)).toBe(false);
    expect(events.some((e) => ['clash', 'sweepStop', 'sweepEnd', 'vulnerable', 'steady', 'attention'].includes(e.k))).toBe(false);
  });

  it('the 48-player raid runs under combat-1.7 with ordered contacts, clashes and bounded windows', () => {
    const { events } = stepped(bossRaid({ parties: 8, npcs: PARTY6, seed: 1, rules: SWEEP_RULES_VERSION, knowledge: 'observed' }));
    const contacts = events.filter((e): e is Extract<CombatEvent, { k: 'hit' }> => e.k === 'hit' && e.order !== undefined);
    expect(contacts.length).toBeGreaterThan(50);
    const clashes = events.filter((e) => e.k === 'clash');
    expect(clashes.length).toBeGreaterThan(10);
    const windows = events.filter((e) => e.k === 'vulnerable' && e.res === 'open');
    expect(windows.length).toBeGreaterThan(3);
    expect(events.some((e) => e.k === 'hit' && e.vuln)).toBe(true);
  }, 60_000);
});

import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { analyzeCombat, initCombat, inArea, runCombat, stepCombat, type Command } from '../src/combat.ts';
import { party } from './combat.helpers.ts';

// Groups that dodge survive longer and see more enemy casts. Compare hits per telegraph.
const telegraphHits = (r: ReturnType<typeof runCombat>) =>
  r.events.filter(e => e.k === 'hit' && e.ability).length / Math.max(1, r.events.filter(e => e.k === 'telegraph').length);
const sumOver = (seeds: number, f: (seed: number) => number) => Array.from({ length: seeds }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0);
const cmd = (atTick: number, category: Command['category'], directiveId: string, seq = 1): Command =>
  ({ atTick, seq, issuerAccountId: 'acc', scope: { kind: 'party', partyId: 'A' }, category, directiveId });

describe('tactical combat engine', () => {
  it('uses the exposed phase for damage and distinguishes recoil from a technique cancellation', () => {
    const contact = (phase: 'prep' | 'recover', technique: boolean, legacy = false) => {
      const init = party('f1-e3', { npcs: [] });
      if (legacy) init.rulesVersion = 'combat-0.4';
      const state = initCombat(init);
      const hunter = state.units[0]!;
      const enemy = state.units.find(u => u.monsterId === 'ruinKoboldTrooper')!;
      const ability = enemy.abilities.find(a => a.id === 'arcCut')!;
      hunter.pos = { x: enemy.pos.x - 1, y: enemy.pos.y };
      hunter.evade = hunter.parry = hunter.guard = 0;
      hunter.act = { kind: 'skill', phase, until: 10, target: enemy.id, skill: hunter.skills[0]! };
      enemy.act = { kind: technique ? 'ability' : 'attack', phase: 'prep', target: hunter.id, until: 0,
        ability, area: { shape: 'circle', ...enemy.pos, dir: 0, radius: 3 } };
      const events = stepCombat(init, state, [], 1);
      return { hunter, events, damage: hunter.maxHp - hunter.hp };
    };
    const startup = contact('prep', false);
    const after = contact('recover', false);
    const old = contact('prep', false, true);
    expect(startup.hunter.act!.until).toBeGreaterThan(10);
    expect(startup.damage).toBeGreaterThan(old.damage);
    expect(after.damage).toBeGreaterThan(startup.damage);
    expect(old.events.some(e => e.k === 'cut')).toBe(true);
    expect(contact('prep', true).hunter.act).toBeNull();
    expect(contact('recover', true).events.some(e => e.k === 'cut')).toBe(false);
  });

  it('delays a planned NPC opening from contact and records the scheduled skill in replay', () => {
    const sample = (delayMs: number) => {
      const init = party('f1-e3', { npcs: ['npc-striker-1'], tactics: { swordSkill: 'aggressive' } });
      const npc = init.combatants.find((c) => c.kind === 'npc')!;
      const enemy = init.combatants.find((c) => c.kind === 'monster')!;
      npc.pos = { x: enemy.pos.x - 1, y: enemy.pos.y };
      const skill = npc.skills[0]!;
      npc.npcPlan = { delayMs, steps: [skill.id, 'basic', 'basic'] };
      const first = runCombat(init, []).events.find((e) => e.k === 'prep' && e.u === npc.id);
      expect(first).toMatchObject({ act: 'skill', skill: skill.id });
      return first!.t;
    };
    expect(sample(1000) - sample(0)).toBe(1000 / BALANCE.combat.tickMs);
  });

  it('is deterministic and replays from init + command log', () => {
    const cmds = [cmd(40, 'offense', 'focus'), cmd(90, 'mechanic', 'hold', 2)];
    const a = runCombat(party('f1-e2', { seed: 7 }), cmds);
    const b = runCombat(party('f1-e2', { seed: 7 }), cmds);
    expect(b.events).toEqual(a.events);
    expect(b.state).toEqual(a.state);
    // stepping in pieces gives the same result as one pass
    const init = party('f1-e2', { seed: 7 });
    const s = initCombat(init);
    const ev = [...stepCombat(init, s, cmds, 123), ...stepCombat(init, s, cmds, 400), ...stepCombat(init, s, cmds, init.maxTicks)];
    expect(ev).toEqual(a.events);
    expect(s).toEqual(a.state);
  });

  it('a directive change applies only after its transition', () => {
    const r = runCombat(party('f1-e3', { seed: 2 }), [cmd(30, 'defense', 'guard')]);
    const issued = r.events.find((e) => e.k === 'tactic')!;
    const applied = r.events.find((e) => e.k === 'tacticApplied')!;
    expect(issued.t).toBe(30);
    expect(applied.t).toBe(30 + BALANCE.combat.transitionTicks.defense);
    // nothing differs from the unchanged fight before the change takes effect
    const base = runCombat(party('f1-e3', { seed: 2 }), []);
    const before = (ev: typeof r.events) => ev.filter((e) => e.t < applied.t && e.k !== 'tactic');
    expect(before(r.events)).toEqual(before(base.events));
  });

  it('a balanced party beats the beginner encounter', () => {
    let won = 0;
    for (let seed = 1; seed <= 30; seed++) if (runCombat(party('f1-e1', { seed }), []).state.outcome === 'won') won++;
    expect(won).toBeGreaterThanOrEqual(28);
  });

  it('reading telegraphs beats ignoring them, and knowing the ability does better still', () => {
    const hold = sumOver(30, (seed) => telegraphHits(runCombat(party('f1-e3', { seed, tactics: { mechanic: 'hold' } }), [])));
    const react = sumOver(30, (seed) => telegraphHits(runCombat(party('f1-e3', { seed }), [])));
    const preempt = sumOver(30, (seed) => telegraphHits(runCombat(party('f1-e3', {
      seed, tactics: { mechanic: 'preempt' }, knowledge: { 'monster:ruinKoboldTrooper:ability:heavyCleave': 'verified' },
    }), [])));
    expect(react).toBeLessThan(hold * 0.92);
    expect(preempt).toBeLessThan(react);
  });

  it('switch only happens when the directive allows it', () => {
    const on = runCombat(party('f1-e2', { seed: 4 }), []);
    const off = runCombat(party('f1-e2', { seed: 4, tactics: { switch: 'off' } }), []);
    expect(on.events.some((e) => e.k === 'switch')).toBe(true);
    expect(off.events.some((e) => e.k === 'switch')).toBe(false);
  });

  it('a combatant leaves at its own safety line instead of fighting to the death', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = runCombat(party('f1-e3', { seed, level: 2, retreatAt: 0.8 }), []);
      const p = r.state.units.find((u) => u.id === 'p1')!;
      if (r.events.some((e) => e.k === 'withdraw' && e.u === 'p1')) expect(['withdrawn', 'withdrawing', 'down']).toContain(p.state);
      expect(p.state === 'down' && p.hp > 0).toBe(false);
    }
  });

  it('records observations and explains failures from what happened', () => {
    const r = runCombat(party('f1-e3', { seed: 5, level: 2, npcs: ['npc-striker-1'] }), []);
    expect(r.state.observations['monster:ruinKoboldTrooper:attack']).toBeGreaterThan(0);
    expect(analyzeCombat(party('f1-e3', { seed: 5, level: 2, npcs: ['npc-striker-1'] }), r.state)).toContain('capability');
    const easy = runCombat(party('f1-e1', { seed: 1, level: 6 }), []);
    expect(easy.state.outcome).toBe('won');
  });

  it('cone and line areas cover what they should', () => {
    const cone = { shape: 'cone' as const, x: 0, y: 0, dir: 0, radius: 3, angle: 90 };
    expect(inArea(cone, { x: 2, y: 0.5 })).toBe(true);
    expect(inArea(cone, { x: -1, y: 0 })).toBe(false);
    expect(inArea(cone, { x: 1, y: 2 })).toBe(false);
    const line = { shape: 'line' as const, x: 0, y: 0, dir: Math.PI / 2, radius: 6, width: 2 };
    expect(inArea(line, { x: 0.5, y: 5 })).toBe(true);
    expect(inArea(line, { x: 1.5, y: 5 })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS, fieldInterval, fieldPackRange, getMonster } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting } from '../src/hunting.ts';
import { initCombat, stepCombat } from '../src/combat.ts';
import { openingWindow } from '../src/timing.ts';
import { area, liveState, makeState, NO_POLICY } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

const west = { ...area('f1-west-field'), encounterChance: 1 };
const npc = (id: string) => npcAlly(NPC_ADVENTURERS.find(n => n.id === id)!);

describe('field pressure and rotation', () => {
  it('uses the same group sizes for preview and engine without forcing packs when scouting', () => {
    const team = { ...makeState(), party: { role: 'striker' as const, allies: NPC_ADVENTURERS.slice(0, 6).map(n => npcAlly(n)) } };
    for (const groupSearch of ['cautious', 'normal', 'packs'] as const) {
      const {min, max} = fieldPackRange(7, groupSearch);
      const seen = new Set<number>();
      for (let seed = 1; seed <= 40; seed++) {
        const r = simulateHunting(team, west, { ...DEFAULT_POLICY, groupSearch }, 1, seed * 97, { traceBouts: 1 });
        const e = r.trace[0]!.ev.find(e => e.k === 'enc')!;
        if (e.k === 'enc') seen.add(e.pack!);
      }
      expect(Math.min(...seen)).toBe(min);
      expect(Math.max(...seen)).toBe(max);
    }
    expect(fieldPackRange(1, 'packs')).toEqual({ min: 2, max: 3 });
    expect(simulateHunting(team, west, { ...DEFAULT_POLICY, groupSearch: 'packs', engage: 'scout' }, 2, 7).packs).toBe(0);
  });

  // A boar on the open field strikes every 1.5 s today, so there is one hold before the Slant instead of three.
  it.each([
    { rules: 'rules before combat-1.4', make: makeState, interval: 2200, holds: 3, windup: 2000, lands: 2500, punish: 1.6 },
    { rules: "today's rules", make: liveState, interval: fieldInterval(getMonster('frenzyBoar')!), holds: 1, windup: 1250, lands: 1500, punish: BALANCE.hunting.punish.technique },
  ])('can land the opening Slant during preparation and finish the boar before it strikes ($rules)', ({ make, interval, holds, windup, lands, punish }) => {
    const timing = openingWindow(interval, 650, 0, 530);
    expect(timing.waits).toBe(holds);
    // The new damage model does not give a novice extra attack power for strength.
    // Use a trained swordsman with suitable equipment, and isolate normal boar wind-ups.
    const boar = { ...west, surroundChance: 0, spawns: [{ monsterId: 'frenzyBoar', weight: 1 }] };
    const hunter = make({ prof: 220, weapon: 'ironSword',
      attrs: { accuracy: 25, parrying: 25, evasion: 25, detection: 25 } });
    const play = (waits: number, seed: number) => simulateHunting(hunter, boar, {
      ...DEFAULT_POLICY, chain: [...Array<string>(waits).fill('wait'), 'slant', 'basic'],
    }, 1, seed, { traceBouts: 1 }).trace[0]!.ev;
    let windows = 0, kills = 0, earlyHits = 0;
    for (let seed = 1; seed <= 48; seed++) {
      const timed = play(timing.waits!, seed);
      const enc = timed.find(e => e.k === 'enc');
      const wind = timed.find(e => e.k === 'wind');
      if (enc?.k !== 'enc' || enc.amb || wind?.k !== 'wind' || wind.ab !== null || wind.t !== windup) continue;
      windows++;
      const hit = timed.find(e => e.k === 'hit');
      if (hit?.k === 'hit' && hit.t === lands && hit.ss === 'slant') {
        expect(hit).toMatchObject({ punish, m: 0 });
        expect(timed.find(e => e.k === 'mon' || e.k === 'kill')?.k).toBe('kill');
        kills++;
      }
      const early = play(0, seed).find(e => e.k === 'hit' && e.ss === 'slant' && e.t < windup);
      if (early) { expect(early).not.toHaveProperty('punish'); earlyHits++; }
    }
    expect(windows).toBeGreaterThan(0);
    expect(kills).toBeGreaterThanOrEqual(Math.ceil(windows * 0.8));
    expect(earlyHits).toBeGreaterThan(0);
  });

  it('hands over real incoming pressure and heals the outgoing hunter only after the switch', () => {
    const team = { ...makeState(), hp: 120, party: { role: 'striker' as const, allies: [npc('npc-striker-1')] } };
    const run = (mode: 'off' | 'mutual') => simulateHunting(team,
      { ...area('f1-labyrinth-outskirts'), encounterChance: 1, surroundChance: 0 },
      { ...NO_POLICY, switch: mode, chain: ['basic'] }, 1, 33, { traceBouts: 1 }).trace[0]!.ev;
    const ev = run('mutual');
    const handover = ev.find(e => e.k === 'switch' && e.cover);
    expect(handover).toMatchObject({ from: 0, to: 1 });
    const regen = ev.find(e => e.k === 'regen' && e.i === 0 && e.relieved)!;
    expect(regen.t).toBeGreaterThan(handover!.t);
    expect(run('off').some(e => e.k === 'switch' || (e.k === 'regen' && e.relieved))).toBe(false);
  });

  it('throws one non-stacking potion and spends supplies across settlement boundaries', () => {
    const s = { ...makeState({potions:0}), hp: 80, party: { role: 'striker' as const,
      allies: [npc('npc-support-1'), npc('npc-support-2')] } };
    const r = simulateHunting(s, west, NO_POLICY, 1, 15, { traceBouts: 1 });
    const ev = r.trace[0]!.ev;
    const aid = ev.find(e => e.k === 'aid')!;
    expect(aid).toMatchObject({ tgt: 0, h: 80 + Math.round(s.maxHp * BALANCE.hunting.regenPerBout) });
    expect(ev.filter(e => e.k === 'aid' && e.t === aid.t)).toHaveLength(1);
    expect(ev.some(e => e.k === 'regen' && !e.i && e.potion && e.t > aid.t)).toBe(true);
    const original = s.party.allies[0]!;
    expect(r.state.allyRecovery![original.key]!.supplies).toBe(original.supplies - 1);
    const next = simulateHunting(r.state, { ...west, encounterChance: 0 }, NO_POLICY, 1, r.rngState);
    expect(next.state.allyRecovery![original.key]!.supplies).toBe(original.supplies - 1);
  });
});

describe('tactical recovery and legacy playback', () => {
  it('applies potions over 9 seconds while retaining the immediate effect in older snapshots', () => {
    for (const legacy of [true, false]) {
      const init = party('f1-e1', { npcs: [] });
      if (legacy) init.rulesVersion = 'combat-0.5';
      const state = initCombat(init);
      const u = state.units[0]!;
      u.hp = 100;
      u.act = { kind: 'potion', phase: 'prep', until: 0, target: null };
      for (const enemy of state.units.slice(1)) enemy.holdUntil = 500;
      const events = stepCombat(init, state, [], 1);
      const dose = events.find(e => e.k === 'potion')!;
      if (dose.k !== 'potion') throw Error('potion not used');
      if (legacy) { expect(u.hp).toBe(100 + dose.amount); continue; }
      expect(u.hp).toBe(100);
      expect(dose.overMs).toBe(9000);
      u.holdUntil = 500;
      stepCombat(init, state, [], state.tick + 45);
      expect(u.hp).toBe(100 + Math.floor(dose.amount / 2));
      stepCombat(init, state, [], state.tick + 45);
      expect(u.hp).toBe(100 + dose.amount);
      expect(u.boost).toBeUndefined();
    }
  });
});

import { describe, expect, it } from 'vitest';
import { initCombat, runCombat, stepCombat } from '../src/combat.ts';
import { raid } from './combat.helpers.ts';

describe('floor boss (M5)', () => {
  it('caps basic damage at one HP and waits for a ready Sword Skill to finish the boss', () => {
    const init = raid('f1-boss', 1, { level: 9, seed: 5 });
    const player = init.combatants.find(u => u.side === 'ally')!;
    const boss = init.combatants.find(u => u.requiresSkillFinish)!;
    init.combatants = [player, boss];
    player.pos = { x: 10, y: 10 };
    boss.pos = { x: 11, y: 10 };
    boss.hp = 2;
    boss.evade = 0;
    boss.phases = [];
    player.atk = 999;
    const state = initCombat(init);
    const [a, b] = state.units;
    b!.staggerUntil = 300;
    a!.act = { kind: 'attack', phase: 'prep', until: 1, target: boss.id };
    for (const skill of player.skills) a!.skillReady[skill.id] = 40;
    const early = stepCombat(init, state, [], 40);
    expect(early.filter(e => e.k === 'hit')).toMatchObject([{ dmg: 1, target: boss.id }]);
    expect(b!.hp).toBe(1);
    expect(a!.stats.dmgDealt).toBe(1);
    expect(b!.state).toBe('active');
    const finish = stepCombat(init, state, [], 200);
    const down = finish.find(e => e.k === 'down');
    expect(down).toMatchObject({ u: boss.id, by: player.id, skill: expect.any(String) });
    expect(finish).toContainEqual(expect.objectContaining({ k: 'hit', t: down!.t, u: player.id, target: boss.id, skill: down!.skill }));
    expect(state.outcome).toBe('won');
  });

  it('phases fire once each, in order: reinforcements, then the weapon change with a leap that lands on the target', () => {
    const r = runCombat(raid('f1-boss', 3, { seed: 3, level: 9 }), [], 3000);
    const phases = r.events.filter((e) => e.k === 'phase');
    expect(phases.map((e) => e.k === 'phase' && e.phase)).toEqual(['guards', 'weapon']);
    const guardsAt = phases[0]!.t;
    expect(r.events.filter((e) => e.k === 'summon' && e.t === guardsAt)).toHaveLength(2);
    const boss = r.state.units.find((u) => u.monsterId === 'koboldLord')!;
    expect(boss.abilities.map((a) => a.id)).toEqual(['lordLeap']);
    const leaps = r.events.filter((e) => e.k === 'telegraph' && e.ability === 'lordLeap');
    for (const l of leaps) if (l.k === 'telegraph') expect(l.t).toBeGreaterThan(phases[1]!.t);
    expect(r.state.observations['monster:koboldLord:phase:weapon']).toBe(1);
  });

  it('a single party cannot carry the boss; a three-party raid usually wins', () => {
    let solo = 0;
    let three = 0;
    for (let seed = 1; seed <= 6; seed++) {
      if (runCombat(raid('f1-boss', 1, { seed, level: 9 }), [], 3000).state.outcome === 'won') solo++;
      if (runCombat(raid('f1-boss', 3, { seed, level: 9 }), [], 3000).state.outcome === 'won') three++;
    }
    expect(solo).toBe(0);
    expect(three).toBeGreaterThanOrEqual(5);
  });

  it('a raid-scope command reaches every party after the transition', () => {
    const init = raid('f1-boss', 2, { seed: 1, level: 9 });
    const r = runCombat(init, [{ atTick: 5, seq: 1, issuerAccountId: 'x', scope: { kind: 'raid' }, category: 'formation', directiveId: 'spread' }], 200);
    expect(r.state.tactics.A!.formation).toBe('spread');
    expect(r.state.tactics.B!.formation).toBe('spread');
  });
});

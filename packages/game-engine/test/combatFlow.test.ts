import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatState } from '../src/combat.ts';
import { contactDistance, FLOW_RULES_VERSION, skillReach } from '../src/combatFlow.ts';
import { chainGapMs, impactDelay, shouldYield, skillMotion } from '../src/coordination.ts';
import { dist } from '../src/geometry.ts';
import { around, bossDuel, bossRaid, PARTY6 } from './boss.helpers.ts';
import { BOSS_RULES_VERSION } from '../src/bossCombat.ts';

const F = BALANCE.combat.flow;
const TICK = 100;

function stepper(init: CombatInit) {
  const state: CombatState = initCombat(init);
  const events: CombatEvent[] = [];
  return {
    state, events,
    step() { const evs = stepCombat(init, state, [], state.tick + 1); events.push(...evs); return evs; },
  };
}

const skillHits = (evs: CombatEvent[], ids: string[]) => {
  const seen = new Map<string, { u: string; t: number }>();
  for (const e of evs) if (e.k === 'hit' && (e as { skill?: string }).skill && ids.includes(e.u)) seen.set(`${e.u}@${e.t}`, { u: e.u, t: e.t });
  return [...seen.values()];
};

describe('R1.6b shared coordination primitives', () => {
  it('a technique closes from its authored reach; recoil depends on the weapon', () => {
    const m = skillMotion('oneHandedSword', 1.5, 4.0, true);
    expect(m.lunge).toBeCloseTo(4.0 - 1.5 * F.contact);
    expect(skillMotion('oneHandedSword', 1.5, 4.0, false).lunge).toBe(0);
    expect(skillMotion('dagger', 1, 1, true).recoil).toBeGreaterThan(skillMotion('mace', 1, 1, true).recoil);
  });

  it('chain lands after a seen impact; sync lands with it; a chain never waits without bound', () => {
    const gap = chainGapMs(undefined);
    expect(impactDelay('chain', 0, 300, [{ at: 350 }], gap)).toBe(350 + gap - 300);
    expect(impactDelay('independent', 0, 300, [{ at: 350 }], gap)).toBe(0);
    expect(impactDelay('sync', 0, 300, [{ at: 800 }], gap)).toBe(500);
    expect(impactDelay('sync', 0, 300, [{ at: 400 }], gap)).toBe(0); // already within the sync window
    expect(impactDelay('chain', 0, 100, [{ at: 100 + F.chainMaxWaitMs + 1000 }], gap)).toBe(0); // far enough apart already
    expect(impactDelay('chain', 0, 100, Array.from({ length: 6 }, (_, i) => ({ at: 100 + i * 200 })), gap)).toBeNull();
  });

  it('a tank holds its place; a crowded fighter with nothing ready soon gives its place up', () => {
    expect(shouldYield({ tank: true, crowded: true, nextReadyMs: 5000, hpFrac: 1 })).toBe(false);
    expect(shouldYield({ tank: false, crowded: true, nextReadyMs: 5000, hpFrac: 1 })).toBe(true);
    expect(shouldYield({ tank: false, crowded: true, nextReadyMs: 200, hpFrac: 1 })).toBe(false);
    expect(shouldYield({ tank: false, crowded: false, nextReadyMs: 5000, hpFrac: 1 })).toBe(false);
  });
});

describe('R1.6b combat flow in the spatial engine (combat-1.1)', () => {
  it('a gap-closing Sword Skill starts from its reach and really travels to contact, never further than authored', () => {
    const init = bossDuel({
      rules: FLOW_RULES_VERSION, patterns: ['lordCrusher'], cooldownMs: 60_000, knowledge: 'verified',
      tactics: { swordSkill: 'aggressive', timing: 'independent' },
      allies: [{ id: 's1', at: around(180, 4.2), competency: 2, proficiency: 230 }], // Rage Spike 3.0 m, Sonic Leap 4.0 m
    });
    const sim = stepper(init);
    const s1 = () => sim.state.units.find((u) => u.id === 's1')!;
    const boss = () => sim.state.units.find((u) => u.id === 'e1')!;
    let checked = 0;
    for (let i = 0; i < 400 && checked < 3 && !sim.state.outcome; i++) {
      const before = { ...s1().pos };
      const evs = sim.step();
      const prep = evs.find((e) => e.k === 'prep' && e.u === 's1' && (e as { act?: string }).act === 'skill');
      if (!prep || dist(before, boss().pos) <= s1().reach) continue;
      const start = { ...before };
      const skill = s1().act!.skill!;
      const authored = skillReach(skill)!;
      expect(dist(start, boss().pos)).toBeLessThanOrEqual(authored + 0.01);
      // the body at the last startup tick, before the impact's step back
      let atContact = { ...s1().pos }, bossAt = { ...boss().pos };
      while (s1().act?.phase === 'prep') { atContact = { ...s1().pos }; bossAt = { ...boss().pos }; sim.step(); }
      const travelled = dist(start, atContact);
      expect(travelled).toBeLessThanOrEqual(Math.max(0, authored - s1().reach * F.contact) + 0.05);
      expect(dist(atContact, bossAt)).toBeLessThanOrEqual(s1().reach + 0.05);
      expect(dist(atContact, bossAt)).toBeGreaterThanOrEqual(contactDistance(s1()) - 0.3);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(s1().stats.lunges).toBeGreaterThan(0);
  });

  it('allies decide without the enemy\'s hidden next-attack time', () => {
    const init = bossDuel({
      rules: FLOW_RULES_VERSION, patterns: ['lordCrusher'], cooldownMs: 60_000, knowledge: 'verified', tactics: { offense: 'cautious' },
      allies: [{ id: 's1', at: around(180, 1.6) }, { id: 's2', at: around(200, 1.6) }, { id: 't1', role: 'tank', at: around(160, 1.6) }],
    });
    let compared = 0;
    for (const at of [20, 45, 70, 95]) {
      const a = stepper(init);
      while (a.state.tick < at) a.step();
      const boss = a.state.units.find((u) => u.id === 'e1')!;
      if (boss.act || boss.nextAttack <= a.state.tick + 3) continue;
      const b = { state: structuredClone(a.state) };
      b.state.units.find((u) => u.id === 'e1')!.nextAttack += 40; // only the hidden timer differs
      stepCombat(init, a.state, [], a.state.tick + 1);
      stepCombat(init, b.state, [], b.state.tick + 1);
      const acts = (s: CombatState) => s.units.filter((u) => u.side === 'ally').map((u) => [u.id, u.act?.kind ?? null, u.pos.x.toFixed(4)]);
      expect(acts(b.state)).toEqual(acts(a.state));
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('a chain spreads a party\'s impacts; sync gathers them (same room, matched gear)', () => {
    const together = (timing: string) => {
      let close = 0, total = 0;
      for (const seed of [1, 2, 3, 4]) {
        const init = bossDuel({
          rules: FLOW_RULES_VERSION, seed, patterns: ['lordCrusher'], cooldownMs: 60_000, knowledge: 'verified', maxTicks: 500,
          tactics: { swordSkill: 'aggressive', timing },
          allies: [{ id: 's1', at: around(170, 1.5), competency: 4 }, { id: 's2', at: around(190, 1.5), competency: 4 },
            { id: 's3', at: around(150, 1.5), competency: 4 }],
        });
        const hits = skillHits(runCombat(init, [], init.maxTicks, 1).events, ['s1', 's2', 's3']);
        for (const h of hits) { total++; if (hits.some((o) => o.u !== h.u && Math.abs(o.t - h.t) * TICK <= F.syncWindowMs)) close++; }
      }
      return close / Math.max(1, total);
    };
    const chain = together('chain');
    const sync = together('sync');
    expect(sync).toBeGreaterThan(chain + 0.15);
  });

  it('crowded fighters give their place up and come back; nobody moves faster than a lunge allows', () => {
    const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 3, rules: FLOW_RULES_VERSION });
    const sim = stepper(init);
    const maxLunge = Math.max(...init.combatants.flatMap((c) => (c.skills ?? []).map((s) => (skillReach(s) ?? 0))));
    let prev = new Map(sim.state.units.map((u) => [u.id, { ...u.pos }]));
    let worst = 0;
    while (!sim.state.outcome && sim.state.tick < init.maxTicks) {
      sim.step();
      for (const u of sim.state.units) {
        if (u.side !== 'ally' || u.state === 'down') continue;
        worst = Math.max(worst, dist(prev.get(u.id)!, u.pos));
      }
      prev = new Map(sim.state.units.map((u) => [u.id, { ...u.pos }]));
    }
    const allies = sim.state.units.filter((u) => u.side === 'ally');
    expect(allies.reduce((s, u) => s + (u.stats.yields ?? 0), 0)).toBeGreaterThan(0);
    expect(worst).toBeLessThan(maxLunge); // no teleports: a tick's move is far below a whole lunge
    expect(sim.state.outcome).toBe('won');
  });

  it('is deterministic, and older rules never use the flow', () => {
    const init = bossRaid({ parties: 2, npcs: PARTY6, seed: 5, rules: FLOW_RULES_VERSION });
    const a = runCombat(init, [], 600, 1);
    const b = runCombat(init, [], 600, 1);
    expect(JSON.stringify(b.events)).toBe(JSON.stringify(a.events));
    const old = runCombat(bossRaid({ parties: 2, npcs: PARTY6, seed: 5, rules: BOSS_RULES_VERSION }), [], 600, 1);
    for (const u of old.state.units) {
      expect(u.flow).toBeUndefined();
      expect(u.stats.lunges ?? 0).toBe(0);
    }
  });
});

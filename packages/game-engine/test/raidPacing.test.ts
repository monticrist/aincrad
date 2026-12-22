import { describe, expect, it } from 'vitest';
import { ABILITY_SHAPES, BALANCE, getMonster } from '@aincrad/game-data';
import { FLOOR1_WAVE_ZONES, checkOrder, floor1Template, validateOperation, type OperationPlan } from '@aincrad/shared';
import {
  CALIBRATION_RULES_VERSION, PARTY6, ASSAULT_RULES_VERSION, bossRaid, counterStakes, initCombat, monsterCombatant, noteBlow, stepCombat,
  frontWant, sweepReserving, type FrontSim, type CombatEvent, type CombatInit, type CombatState, type Unit,
} from '../src/index.ts';

const P = BALANCE.combat.calibration.pacing;

function run(init: CombatInit, until = init.maxTicks) {
  const s = initCombat(init);
  const ev: CombatEvent[] = [];
  while (s.tick < until && !s.outcome) ev.push(...stepCombat(init, s, [], Math.min(until, s.tick + 50)));
  return { s, ev };
}

/** The tick at which the boss's health first crosses `frac` (a guard wave is due), then a short while after. */
function untilWave(init: CombatInit, waveId: string): { s: CombatState; ev: CombatEvent[] } {
  const s = initCombat(init);
  const ev: CombatEvent[] = [];
  while (s.tick < init.maxTicks && !s.outcome) {
    // tick by tick: the guards are looked at where they enter, before they have walked
    const step = stepCombat(init, s, [], s.tick + 1);
    ev.push(...step);
    if (step.some((e) => e.k === 'phase' && e.phase === waveId)) break;
  }
  return { s, ev };
}

describe('combat-1.9 raid pacing: raid health and the break window', () => {
  it('lets reserves and support attack on a safe flank while keeping a defensive skill ready', () => {
    const init = bossRaid({ parties: 2, npcs: PARTY6, seed: 7, knowledge: 'verified', rules: CALIBRATION_RULES_VERSION });
    const s = initCombat(init);
    const boss = s.units.find(u => u.monsterId === 'koboldLord')!;
    const allies = s.units.filter(u => u.side === 'ally');
    const [holder, reserve] = allies.filter(u => u.role === 'tank');
    const support = allies.find(u => u.role === 'support')!;
    const sim: FrontSim = { init, s, t: 100, allies: () => allies, solid: () => s.units,
      tac: u => s.tactics[u.partyId!]!, known: () => 'verified', v17: true, v18: true, v19: true };
    holder!.pos = { x: boss.pos.x + 2, y: boss.pos.y };
    reserve!.flow = { ...reserve!.flow, heavyFail: 0.99 };
    boss.attnTarget = holder!.id;
    boss.facing = 0;
    for (const u of [reserve!, support]) {
      u.pos = { x: boss.pos.x - 3, y: boss.pos.y };
      const reserving = sweepReserving(sim, u, boss);
      expect(reserving).toBe(u === reserve);
      expect(frontWant(sim, u, boss, { reserving, hpFrac: 1 }).basic).toBe(true);
      expect(frontWant({ ...sim, v19: false }, u, boss, { reserving, hpFrac: 1 }).basic).toBe(false);
      expect(frontWant(sim, u, boss, { reserving, hpFrac: 0.15 }).attack).toBe(false);
    }
  });

  it('a paced raid boss has the raid health, three guard waves and its weapon change; older rules keep the old boss', () => {
    const m = getMonster('koboldLord')!;
    const old = monsterCombatant(m, 'e1', { x: 0, y: 0 }, ABILITY_SHAPES, { hpScale: 3.2 });
    const paced = monsterCombatant(m, 'e1', { x: 0, y: 0 }, ABILITY_SHAPES, { hpScale: 3.2, raidPacing: true });
    expect(paced.maxHp).toBe(Math.round(m.hp * 3.2 * 0.87 * P.bossHp));
    expect(old.phases!.map((p) => p.id)).toEqual(['guards', 'weapon']);
    expect(paced.phases!.map((p) => [p.id, p.atHp])).toEqual([['guardsFirst', 0.75], ['guards', 0.5], ['guardsLast', 0.25], ['weapon', 0.25]]);
    // every wave comes through the passages; the weapon change is the authored one
    expect(paced.phases!.filter((p) => p.summon).every((p) => p.summon!.gates!.length === 2)).toBe(true);
    expect(paced.phases!.find((p) => p.id === 'weapon')!.abilities!.some((a) => a.id === 'lordLeap')).toBe(true);
    // only a raid under combat-1.9 is paced; a lab scenario or an older raid is not
    expect(bossRaid({ parties: 2, seed: 1, rules: ASSAULT_RULES_VERSION }).combatants.find((c) => c.monsterId === 'koboldLord')!.phases!.length).toBe(2);
    const r19 = bossRaid({ parties: 2, seed: 1, rules: CALIBRATION_RULES_VERSION });
    expect(r19.combatants.find((c) => c.monsterId === 'koboldLord')!.phases!.length).toBe(4);
    expect(r19.maxTicks).toBe(P.maxTicks);
    expect(bossRaid({ parties: 2, seed: 1, rules: CALIBRATION_RULES_VERSION, pacing: false }).combatants.find((c) => c.monsterId === 'koboldLord')!.phases!.length).toBe(2);
  });

  it('the break after a full clash lasts longer under combat-1.9, and Sword Skills inside it deal more', () => {
    expect(P.vulnerabilityMs).toBeGreaterThan(BALANCE.combat.sweep.vulnerability.durationMs);
    expect(P.swordSkillDamageMultiplier).toBeGreaterThan(BALANCE.combat.sweep.vulnerability.swordSkillDamageMultiplier);
    const { s, ev } = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION }), 3000);
    const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
    const opened = ev.filter((e) => e.k === 'vulnerable' && e.u === boss.id && (e as { res?: string }).res === 'open') as { t: number; until: number }[];
    expect(opened.length).toBeGreaterThan(0);
    for (const o of opened) expect((o.until - o.t) * BALANCE.combat.tickMs).toBe(P.vulnerabilityMs);
    // window damage is a real share of what the raid deals (the Switch moment pays)
    const hits = ev.filter((e) => e.k === 'hit' && e.target === boss.id) as Extract<CombatEvent, { k: 'hit' }>[];
    const inWindow = hits.filter((e) => e.vuln).reduce((a, e) => a + e.dmg, 0);
    expect(inWindow / hits.reduce((a, e) => a + e.dmg, 0)).toBeGreaterThan(0.25);
  }, 90_000); // about 7 s alone; the whole suite running beside it can take it past the default 30 s
});

describe('combat-1.9 guard waves through the inner passages', () => {
  it('each quarter of the boss health brings guards in at the passages behind it, alternating the larger share', () => {
    const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 1, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION });
    const { s, ev } = untilWave(init, 'guardsFirst');
    const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
    expect(boss.hp / boss.maxHp).toBeLessThanOrEqual(0.75);
    const ids = ev.filter((e) => e.k === 'summon').map((e) => (e as { unit: string }).unit);
    expect(ids).toHaveLength(3);
    const gates = FLOOR1_WAVE_ZONES.map((z) => ({ x: z.x, y: z.y }));
    for (const id of ids) {
      const g = s.units.find((u) => u.id === id)!;
      // fresh guards stand at (or just inside) a passage, behind the boss from the entrance's side
      expect(g.pos.x).toBeGreaterThan(boss.pos.x);
      expect(Math.min(...gates.map((z) => Math.abs(z.y - g.pos.y)))).toBeLessThan(2.5);
    }
  });
});

describe('standbyAdds: a party waits at a passage for the guard waves', () => {
  const ids = 'ABCD'.split('');

  it('validates: needs a post, takes a between-waves choice, and is a live order', () => {
    const plan = floor1Template(ids, { waves: true });
    expect(plan.parties.B!.map((s) => s.kind)).toEqual(['clearAdds', 'standbyAdds']);
    expect(plan.parties.B![1]).toMatchObject({ between: 'boss' });
    expect(plan.parties.C![0]).toMatchObject({ kind: 'engageBoss' });
    expect(plan.parties.D![0]).toMatchObject({ kind: 'standbyAdds', between: 'boss' });
    const zones = [...FLOOR1_WAVE_ZONES];
    const ctx = { partyIds: ids, zones, field: { w: 40, h: 20 } };
    expect(validateOperation(plan, { ...ctx, zones: [...zones, { id: 'rally', nameKo: '', x: 10, y: 10, radius: 3 }, { id: 'guardLine', nameKo: '', x: 25, y: 10, radius: 3 }] })).toEqual([]);
    expect(checkOrder({ kind: 'standbyAdds' }, 'B', ctx).map((i) => i.code)).toContain('missingDestination');
    expect(checkOrder({ kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateNorth' }, between: 'wait' }, 'B', ctx)).toEqual([]);
  });

  it('waits at its post before the wave, takes on the guards as they come, and returns once they are down', () => {
    const plan: OperationPlan = { parties: {
      A: [{ id: 'a-boss', kind: 'engageBoss' }],
      B: [{ id: 'b-watch', kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateNorth' }, between: 'wait' }],
      C: [{ id: 'c-boss', kind: 'engageBoss' }],
      D: [{ id: 'd-boss', kind: 'engageBoss' }],
    } };
    const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 1, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION, sentinels: true, plan });
    // the opening guards are an ordinary add fight: remove them so the passages are the only source of adds
    init.combatants = init.combatants.filter((c) => c.side !== 'enemy' || c.monsterId === 'koboldLord');
    const gate = FLOOR1_WAVE_ZONES[0]!;
    const { s, ev } = untilWave(init, 'guardsFirst');
    // the post is held by B, or by the party B was traded with to relieve the boss front (rout.ts: the strained
    // party takes over a quiet post); either way someone is on watch at the passage when the wave comes
    const op = s.op!;
    const holder = Object.keys(op.parties).find((p) => op.missions.find((m) => m.id === op.parties[p]!.active)?.kind === 'standbyAdds')!;
    expect(holder).toBeDefined();
    const since = (ev.filter((e) => e.k === 'mission' && (e as { party: string }).party === holder && (e as { kind?: string }).kind === 'standbyAdds').at(-1)?.t) ?? 0;
    const party = s.units.filter((u) => u.partyId === holder && u.state === 'active');
    // before the wave it stood at its post (most of the party within the passage marker)
    const near = party.filter((u) => Math.hypot(u.pos.x - gate.x, u.pos.y - gate.y) <= gate.radius + 2).length;
    expect(near).toBeGreaterThanOrEqual(Math.ceil(party.length / 2));
    // it never struck the boss while waiting there
    const bIds = new Set(s.units.filter((u) => u.partyId === holder).map((u) => u.id));
    const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
    expect(ev.some((e) => e.k === 'hit' && e.t > since + 50 && bIds.has(e.u) && e.target === boss.id)).toBe(false);
    // then the wave: executing on sight, back to its post once the guards are down
    const later: CombatEvent[] = [];
    while (s.tick < init.maxTicks && !s.outcome && !later.some((e) => e.k === 'mission' && (e as { reason?: string }).reason === 'addsCleared')) {
      later.push(...stepCombat(init, s, [], s.tick + 10));
    }
    const all = [...ev, ...later].filter((e) => e.k === 'mission' && (e as { party: string }).party === holder).map((e) => (e as { reason?: string }).reason);
    expect(all).toContain('addsAppeared');
    expect(all).toContain('addsCleared');
  });
});

describe('combat-1.9 survival priorities', () => {
  it('below its safety line a member falls back out of reach instead of leaving, while it can still recover', () => {
    // over a few raids (one raid has too few fall-backs to measure; the boss may hunt one down: bossLeap.ts)
    let fellAll = 0, backAll = 0;
    for (const seed of [3, 4, 5, 6]) {
      const init = bossRaid({ parties: 2, npcs: PARTY6, seed, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION });
      const { ev, s } = run(init, 3600);
      const fell = ev.filter((e) => e.k === 'fallback');
      // most who fell back were not withdrawn afterwards by their policy (an NPC that deserted ran by its own choice: rout.ts)
      const deserted = new Set(ev.filter((e) => e.k === 'desert').map((e) => (e as { u: string }).u));
      const out = new Set(ev.filter((e) => e.k === 'withdraw' && !deserted.has((e as { u: string }).u)).map((e) => (e as { u: string }).u));
      fellAll += fell.length;
      backAll += fell.filter((e) => !out.has((e as { u: string }).u)).length;
      if (fell.length) expect(s.units.some((u) => (u.stats.fallbacks ?? 0) > 0)).toBe(true);
    }
    expect(fellAll).toBeGreaterThan(3);
    expect(backAll / fellAll).toBeGreaterThan(0.5);
  });

  it('the stake of a blow caught mid-technique rises as health runs low (never below 1)', () => {
    const u = { hp: 250, maxHp: 250, flow: {} } as unknown as Unit;
    const full = counterStakes(u);
    u.hp = 100;
    const low = counterStakes(u);
    expect(full).toBeGreaterThanOrEqual(1);
    expect(low).toBeGreaterThan(full);
    // what it has actually taken shapes the stake
    noteBlow(u, 'lordCleave', 30);
    const learned = counterStakes(u);
    expect(learned).toBeLessThanOrEqual(low);
  });
});

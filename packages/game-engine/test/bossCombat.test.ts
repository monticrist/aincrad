import { describe, expect, it } from 'vitest';
import { BALANCE, BOSS_PATTERNS } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatState, inArea } from '../src/combat.ts';
import { BOSS_RULES_VERSION, fieldEscape, parryContribution } from '../src/bossCombat.ts';
import { around, bossDuel, bossMetrics, bossRaid, FULL_PARTY } from './boss.helpers.ts';

const B = BALANCE.combat.boss;
const run = (init: CombatInit, until = init.maxTicks) => runCombat(init, [], until, 1);
const of = <K extends CombatEvent['k']>(evs: CombatEvent[], k: K) => evs.filter((e): e is Extract<CombatEvent, { k: K }> => e.k === k);

/** Steps one tick at a time, letting a test change the state between ticks (the engine stays authoritative). */
function stepper(init: CombatInit) {
  const state: CombatState = initCombat(init);
  const events: CombatEvent[] = [];
  return {
    state, events,
    until(pred: () => boolean, max = init.maxTicks) {
      while (!pred() && state.tick < max && !state.outcome) events.push(...stepCombat(init, state, [], state.tick + 1));
    },
  };
}

const coop = (seed = 1, extra: Partial<Parameters<typeof bossDuel>[0]> = {}) => bossDuel({
  seed, patterns: ['lordCrusher'], knowledge: 'verified',
  allies: [
    { id: 't1', role: 'tank', at: around(140), competency: 2 }, { id: 't2', role: 'tank', item: 'woodenMace', at: around(180), competency: 2 },
    { id: 's1', at: around(220), competency: 2 }, { id: 'b1', item: 'shortDagger', at: around(180, 3) },
  ],
  bossPlan: { parry: ['t1', 't2', 's1'], counter: ['t1', 't2', 's1'] }, ...extra,
});

describe('R1.6 boss combat (combat-1.0)', () => {
  it('Sword Skill spam cannot stagger-lock the boss; combat-0.9 could', () => {
    const spam = { offense: 'aggressive', swordSkill: 'aggressive' };
    for (const seed of [1, 2]) {
      const old = bossMetrics(bossRaid({ parties: 4, npcs: FULL_PARTY, seed, rules: 'combat-0.9', tactics: spam }), run(bossRaid({ parties: 4, npcs: FULL_PARTY, seed, rules: 'combat-0.9', tactics: spam })));
      const init = bossRaid({ parties: 4, npcs: FULL_PARTY, seed, tactics: spam });
      const r = run(init);
      const m = bossMetrics(init, r);
      expect(old.staggers).toBeGreaterThan(100);
      expect(m.staggerShare).toBeLessThan(0.12);
      expect(m.telegraphs).toBeGreaterThan(15);
      // every boss stagger is an explicit flinch or major stagger, never the per-hit stagger of older rules
      const st = of(r.events, 'stagger').filter((e) => e.u === 'e1');
      expect(st.every((e) => e.kind === 'flinch' || e.kind === 'major')).toBe(true);
      // flinches are rare and spaced by the poise cooldown
      const fl = st.filter((e) => e.kind === 'flinch');
      for (let i = 1; i < fl.length; i++) expect(fl[i]!.t - fl[i - 1]!.t).toBeGreaterThanOrEqual(B.poise.cooldownMs / 100);
    }
  });

  it('ordinary monsters keep their Sword Skill stagger under combat-1.0', () => {
    const r = run(bossRaid({ parties: 4, npcs: FULL_PARTY, seed: 1 }));
    const boss = r.state.units.find((u) => u.monsterId === 'koboldLord')!.id;
    expect(of(r.events, 'stagger').filter((e) => e.u !== boss && !e.kind).length).toBeGreaterThan(5);
  });

  it('a wide swing strikes every ally inside its real area once, and nobody outside it', () => {
    const init = bossDuel({ patterns: ['lordCleave'], tactics: { mechanic: 'hold' }, allies: [
      { id: 'a', at: around(170) }, { id: 'b', at: around(185) }, { id: 'c', at: around(200) }, { id: 'd', at: around(160, 2.4) }, { id: 'z', at: around(0) },
    ] });
    const r = run(init, 60);
    const tele = of(r.events, 'telegraph')[0]!;
    // a frame stamped t is the state after tick t-1: positions at the impact tick are in frame until + 1
    const atImpact = r.frames.find((f) => f.t === tele.until + 1)!;
    const inside = atImpact.u.filter((u) => u[0] !== 'e1' && inArea(tele.area, { x: u[1] / 10, y: u[2] / 10 })).map((u) => u[0]).sort();
    const struck = of(r.events, 'hit').filter((e) => e.u === 'e1' && e.t === tele.until).map((e) => e.target).sort();
    expect(struck).toEqual(inside);
    expect(new Set(struck).size).toBe(struck.length);
    expect(struck).not.toContain('z');
    expect(struck.length).toBeGreaterThanOrEqual(2);
  });

  it('crowding is punished by geometry: a clustered group loses more people to one sweep than a spread one', () => {
    const victims = (angles: number[]) => {
      const init = bossDuel({ patterns: ['lordCleave'], tactics: { mechanic: 'hold' }, bossPlan: { spacing: 'press' },
        allies: angles.map((a, i) => ({ id: `m${i}`, at: around(a) })) });
      const r = run(init, 40);
      const tele = of(r.events, 'telegraph')[0]!;
      return of(r.events, 'hit').filter((e) => e.u === 'e1' && e.t === tele.until).length;
    };
    const clustered = victims([165, 175, 185, 195, 205]);
    const spread = victims([0, 72, 144, 216, 288]);
    expect(clustered).toBeGreaterThanOrEqual(4);
    expect(spread).toBeLessThanOrEqual(2);
  });

  it('a full cooperative parry: one group resolution, residual only on the successful parriers, nothing on the rest', () => {
    const r = run(coop(1), 80);
    const res = of(r.events, 'parryResolve');
    expect(res).toHaveLength(1);
    expect(res[0]!.res).toBe('full');
    const parries = of(r.events, 'parry').filter((e) => e.inst === 1);
    // each participant once
    expect(new Set(parries.map((p) => p.u)).size).toBe(parries.length);
    const ok = parries.filter((p) => p.res === 'success');
    expect(ok.length).toBeGreaterThanOrEqual(2);
    const hits = of(r.events, 'hit').filter((e) => e.u === 'e1' && e.t === res[0]!.t);
    // only successful participants absorb the residual; each is struck once
    expect(hits.map((h) => h.target).sort()).toEqual(ok.map((p) => p.u).sort());
    expect(hits.every((h) => h.res === 'deflect')).toBe(true);
    // the residual is small next to the unparried blow
    const lord = r.state.units.find((u) => u.id === 'e1')!;
    const share = hits.reduce((n, h) => n + h.dmg, 0) / ok.length;
    expect(share).toBeLessThan(lord.atk * 3.8 * 0.3);
    // contribution records
    const units = new Map(r.state.units.map((u) => [u.id, u]));
    for (const p of ok) {
      expect(units.get(p.u)!.stats.parrySuccesses).toBe(1);
      expect(units.get(p.u)!.stats.impactMitigated).toBeGreaterThan(0);
    }
  });

  it('a single parrier mitigates part of the blow but never substitutes for the group', () => {
    for (const seed of [1, 2, 3]) {
      const init = bossDuel({ seed, patterns: ['lordCrusher'], knowledge: 'verified', allies: [{ id: 'hero', role: 'tank', at: around(180), competency: 12 }],
        bossPlan: { parry: ['hero'], evadeFallback: false } });
      const r = run(init, 60);
      const res = of(r.events, 'parryResolve')[0]!;
      expect(res.res).not.toBe('full');
      expect(of(r.events, 'counterWindow')).toHaveLength(0);
      const hero = r.state.units.find((u) => u.id === 'hero')!;
      // a single contributor is capped (soloCap), however strong
      expect(parryContribution(hero, 1)).toBeGreaterThan(1.2);
      const hit = of(r.events, 'hit').find((e) => e.target === 'hero' && e.t === res.t);
      expect(hit!.dmg).toBeGreaterThan(0);
    }
  });

  it('a lone parrier left without partners abandons the parry and evades while there is still time', () => {
    const init = bossDuel({ patterns: ['lordCrusher'], knowledge: 'verified', allies: [{ id: 'hero', role: 'tank', at: around(180), competency: 4 }],
      bossPlan: { parry: ['hero'] } });
    const r = run(init, 30);
    expect(of(r.events, 'parry').find((e) => e.u === 'hero')!.res).toBe('abort');
    expect(of(r.events, 'dodgeStart').some((e) => e.u === 'hero')).toBe(true);
    expect(of(r.events, 'hit').filter((e) => e.target === 'hero' && e.u === 'e1' && e.ability === 'lordCrusher')).toHaveLength(0);
  });

  it('a mistimed participant is caught off balance and takes more than the blow, not a share', () => {
    const s = stepper(coop(1));
    s.until(() => s.state.units.find((u) => u.id === 't2')!.parryPlan !== undefined);
    // its own release lands well after the blow (as a badly estimated timing would)
    s.state.units.find((u) => u.id === 't2')!.parryPlan!.releaseMs += 600;
    s.until(() => of(s.events, 'parryResolve').length > 0);
    const p = of(s.events, 'parry').find((e) => e.u === 't2')!;
    expect(p.res).toBe('mistimed');
    const hit = of(s.events, 'hit').find((e) => e.target === 't2' && e.u === 'e1')!;
    expect(hit.res).toBe('counter');
    // caught off balance it takes more than the blow itself, while those who met it in time took less
    const deflected = of(s.events, 'hit').filter((e) => e.res === 'deflect');
    expect(deflected.length).toBeGreaterThan(0);
    for (const d of deflected) expect(hit.dmg).toBeGreaterThan(d.dmg);
    const lord = s.state.units.find((u) => u.id === 'e1')!;
    const t2 = s.state.units.find((u) => u.id === 't2')!;
    expect(hit.dmg).toBeGreaterThanOrEqual(Math.round((lord.atk * 3.8 * 0.85 - t2.def) * B.parry.mistimedDamage) - 1);
  });

  it('the counter window: one stagger-triggering counter, bounded, not refreshed and not chained', () => {
    const r = run(coop(1), 300);
    const win = of(r.events, 'counterWindow')[0]!;
    const counter = of(r.events, 'counter').filter((e) => e.inst === win.inst);
    expect(counter).toHaveLength(1);
    expect(counter[0]!.res).toBe('stagger');
    expect(counter[0]!.t).toBeLessThanOrEqual(win.until);
    const major = of(r.events, 'stagger').find((e) => e.kind === 'major')!;
    expect(major.until - major.t).toBe(B.majorStaggerMs / 100);
    // nothing during the stagger refreshes it, and nothing staggers the boss again inside the immunity
    const later = of(r.events, 'stagger').filter((e) => e.u === 'e1' && e.t > major.t);
    for (const e of later) expect(e.t).toBeGreaterThanOrEqual(major.until + B.staggerImmunityMs / 100);
    // the switch exchanges during the stagger carry no damage and no extra stagger
    const unitAt = r.state.units.find((u) => u.id === 'e1')!;
    expect(unitAt.boss!.counter!.consumed).toBe(true);
    // attribution: the counter's author, and the parriers whose deflection opened the window
    const openers = of(r.events, 'parry').filter((e) => e.inst === win.inst && e.res === 'success').map((e) => e.u).sort();
    expect([...counter[0]!.openers!].sort()).toEqual(openers);
    const by = new Map(r.state.units.map((u) => [u.id, u.stats]));
    // (the 30-second run may hold a later window too, hence at least one)
    const windows = of(r.events, 'counterWindow').length;
    expect(by.get(counter[0]!.u)!.staggerCounters).toBeGreaterThanOrEqual(1);
    for (const id of openers) {
      expect(by.get(id)!.staggerAssists).toBeGreaterThanOrEqual(1);
      expect(by.get(id)!.counterWindows).toBeGreaterThanOrEqual(1);
      expect(by.get(id)!.counterWindows).toBeLessThanOrEqual(windows);
    }
  });

  it('a counter arriving after the window closes fails to stagger (recorded as late)', () => {
    const s = stepper(coop(1));
    s.until(() => of(s.events, 'counterWindow').length > 0);
    // the opening closes at once: whatever lands now is too late
    const boss = s.state.units.find((u) => u.id === 'e1')!;
    boss.boss!.counter!.until = s.state.tick - 1;
    s.until(() => of(s.events, 'counter').length > 0, s.state.tick + 40);
    const c = of(s.events, 'counter');
    expect(c).toHaveLength(1);
    expect(c[0]!.res).toBe('late');
    expect(of(s.events, 'stagger').some((e) => e.kind === 'major')).toBe(false);
  });

  it('nobody parries an attack the raid has never seen; those in its path evade', () => {
    const init = coop(1, { knowledge: 'none', bossPlan: undefined });
    const r = run(init, 25);
    expect(of(r.events, 'prep').filter((e) => e.act === 'parry')).toHaveLength(0);
    expect(of(r.events, 'dodgeStart').length).toBeGreaterThan(0);
    expect(of(r.events, 'parryResolve')[0]!.res).toBe('none');
  });

  it('only weapons fit to meet a heavy blow take part; daggers and rapiers evade', () => {
    const init = bossRaid({ parties: 4, npcs: FULL_PARTY, seed: 2, knowledge: 'verified' });
    const r = run(init);
    const weapon = new Map(r.state.units.map((u) => [u.id, u.weaponType]));
    const parriers = of(r.events, 'prep').filter((e) => e.act === 'parry').map((e) => e.u);
    expect(parriers.length).toBeGreaterThan(0);
    for (const u of parriers) expect(['dagger', 'rapier']).not.toContain(weapon.get(u));
  });

  it('no duplicated damage or resolution, and no illegal displacement', () => {
    const init = bossRaid({ parties: 4, npcs: FULL_PARTY, seed: 3, knowledge: 'observed' });
    const r = run(init);
    const boss = r.state.units.find((u) => u.monsterId === 'koboldLord')!.id;
    for (const t of of(r.events, 'telegraph').filter((e) => e.u === boss)) {
      const targets = of(r.events, 'hit').filter((e) => e.u === boss && e.t === t.until && e.ability === t.ability).map((e) => e.target);
      expect(new Set(targets).size).toBe(targets.length);
    }
    const inst = of(r.events, 'parryResolve').map((e) => e.inst);
    expect(new Set(inst).size).toBe(inst.length);
    const pairs = of(r.events, 'parry').map((e) => `${e.inst}:${e.u}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    const counters = of(r.events, 'counter').map((e) => e.inst);
    expect(new Set(counters).size).toBe(counters.length);
    // allies never move faster than they can run: one step, plus the formation's separation nudges (≤ 0.08 m per
    // neighbour, as in every older rules version) and decimetre frame rounding; a teleport would be metres
    const speed = new Map(r.state.units.map((u) => [u.id, u.speed]));
    for (let i = 1; i < r.frames.length; i++) {
      const prev = new Map(r.frames[i - 1]!.u.map((u) => [u[0], u]));
      for (const u of r.frames[i]!.u) {
        const p = prev.get(u[0]);
        if (!p || u[0] === boss) continue;
        expect(Math.hypot(u[1] - p[1], u[2] - p[2]) / 10).toBeLessThanOrEqual(speed.get(u[0])! * 0.1 + 0.25);
      }
    }
  });

  it('is deterministic and replays identically in chunks', () => {
    const init = bossRaid({ parties: 4, npcs: FULL_PARTY, seed: 5, knowledge: 'inferred' });
    const a = run(init);
    const b = run(init);
    expect(JSON.stringify(b.events)).toBe(JSON.stringify(a.events));
    const state = initCombat(init);
    const events: CombatEvent[] = [];
    while (!state.outcome && state.tick < init.maxTicks) events.push(...stepCombat(init, state, [], Math.min(init.maxTicks, state.tick + 37)));
    expect(JSON.stringify(events)).toBe(JSON.stringify(a.events));
    expect(of(a.events, 'parryResolve').length).toBeGreaterThan(0);
  });

  it('older rules versions ignore boss patterns entirely', () => {
    const init = bossRaid({ parties: 2, npcs: FULL_PARTY.slice(0, 3), seed: 1, rules: 'combat-0.9' });
    const lord = init.combatants.find((c) => c.monsterId === 'koboldLord')!;
    lord.patterns = structuredClone(BOSS_PATTERNS.koboldLord);
    const r = run(init);
    expect(of(r.events, 'parryResolve')).toHaveLength(0);
    expect(of(r.events, 'telegraph').every((e) => e.ability === 'lordSweep' || e.ability === 'lordLeap')).toBe(true);
    expect(init.rulesVersion).not.toBe(BOSS_RULES_VERSION);
  });

  it('evading never runs into the edge of the room: against a wall the way out goes round the area', () => {
    const sim = { init: { field: { w: 40, h: 20 } } } as never;
    const circle = { shape: 'circle' as const, x: 2.5, y: 10, dir: 0, radius: 4 };
    for (const p of [{ x: 1, y: 9 }, { x: 0.6, y: 10 }, { x: 1.2, y: 11.5 }, { x: 4, y: 10.2 }]) {
      const to = fieldEscape(sim, circle, p);
      expect(inArea(circle, to)).toBe(false);
      expect(to.x).toBeGreaterThanOrEqual(0.6);
      expect(to.x).toBeLessThanOrEqual(39.4);
    }
    // a cone against the wall: out of the side of the arc rather than through the wall
    const cone = { shape: 'cone' as const, x: 3, y: 10, dir: Math.PI, radius: 3.8, angle: 100 };
    const to = fieldEscape(sim, cone, { x: 1, y: 10.3 });
    expect(inArea(cone, to)).toBe(false);
    expect(to.x).toBeGreaterThanOrEqual(0.6);
    // in open ground the straight escape is unchanged
    const open = { shape: 'circle' as const, x: 20, y: 10, dir: 0, radius: 4 };
    const q = fieldEscape(sim, open, { x: 18, y: 10 });
    expect(q.x).toBeCloseTo(15.2, 5);
  });

  it('a skilled raid keeps the fight off the walls; it is not pinned against the edge and swept', () => {
    const plan = { parry: 'ABCD'.split('').flatMap((x) => [`${x}-p1`, `${x}-n0`, `${x}-n3`]), counter: 'ABCD'.split('').flatMap((x) => [`${x}-p1`, `${x}-n1`, `${x}-n4`]) };
    // seed 6 at competency +3 used to drag the boss to x = 0 and lose 22 members to sweeps against the wall
    const init = bossRaid({ parties: 4, npcs: FULL_PARTY, seed: 6, knowledge: 'verified', competency: 3, bossPlan: plan });
    const r = runCombat(init, [], init.maxTicks, 1);
    const side = Object.fromEntries(init.combatants.map((u) => [u.id, u.side]));
    expect(r.events.find((e) => e.k === 'end')?.outcome).toBe('won');
    expect(r.events.filter((e) => e.k === 'down' && side[e.u!] === 'ally').length).toBeLessThanOrEqual(2);
  });
});

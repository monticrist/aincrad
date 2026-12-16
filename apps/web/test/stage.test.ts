import { describe, expect, it } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { FLOOR1_ZONES, floor1Template } from '@aincrad/shared';
import { OPERATION_RULES_VERSION, runCombat, type CombatInit } from '@aincrad/game-engine';
import { raid } from '../../../packages/game-engine/test/combat.helpers.ts';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { BOSS_BODY_PX, frameStateAt, MAX_LUNGE_M, MELEE_DRAW_M, sampleStage } from '../src/components/game/stage/sampler.ts';
import { clearanceFor, STROKE, strokeAround } from '../src/components/game/combatMotion.ts';
import { ACTOR_PX_PER_SCALE } from '../src/components/game/stage/projection.ts';
import { fitCamera, lodFor, project, unproject, visible } from '../src/components/game/stage/projection.ts';

const TICK = 100;
const unit = (id: string, side: 'ally' | 'enemy', partyId: string | null = side === 'ally' ? 'A' : null): BattleUnitView => ({
  id, side, kind: side === 'ally' ? 'player' : 'monster', role: side === 'ally' ? 'striker' : null, nameKo: id, partyId,
  maxHp: side === 'ally' ? 100 : null, isMe: false, ...(side === 'ally' ? { weapon: 'oneHandedSword' as const } : { sprite: 'humanoid' as const, boss: false }),
});
const frames = (n: number): BattleFrame[] => Array.from({ length: n }, (_, i) => ({
  t: i * 2, u: [['a1', 100, 100, 100, 'idle', 0], ['e1', 120, 100, 1000, 'idle', 314]],
}));

describe('R1.5 stage projection', () => {
  it('round-trips the ground plane and fits the whole field', () => {
    const vp = { w: 900, h: 520 };
    const cam = fitCamera(vp, { x0: 0, y0: 0, x1: 40, y1: 20 }, 0.8);
    for (const [x, y] of [[0, 0], [40, 20], [13.5, 7.25], [33, 16]] as const) {
      const p = project(cam, vp, x, y);
      const w = unproject(cam, vp, p.x, p.y);
      expect(w.x).toBeCloseTo(x, 6);
      expect(w.y).toBeCloseTo(y, 6);
      expect(p.x).toBeGreaterThanOrEqual(-1);
      expect(p.x).toBeLessThanOrEqual(vp.w + 1);
      expect(p.y).toBeLessThanOrEqual(vp.h + 1);
    }
  });
  it('picks a coarser detail tier when zoomed out or crowded, and culls off-screen figures', () => {
    expect(lodFor(40, 10)).toBe('primary');
    expect(lodFor(15, 10)).toBe('nearby');
    expect(lodFor(7, 10)).toBe('distant');
    expect(lodFor(22, 34)).toBe('nearby');
    expect(visible({ x: 450, y: 300 }, { w: 900, h: 520 }, 20)).toBe(true);
    expect(visible({ x: -200, y: 300 }, { w: 900, h: 520 }, 20)).toBe(false);
    expect(visible({ x: 450, y: 900 }, { w: 900, h: 520 }, 20)).toBe(false);
  });
});

describe('R1.5 compatibility adapter (motion script)', () => {
  const units = [unit('a1', 'ally'), unit('e1', 'enemy')];
  const base: BattleEventView[] = [
    { t: 10, k: 'prep', u: 'a1', target: 'e1', act: 'skill', until: 16, nameKo: '스랜트', skillId: 'slant' },
    { t: 12, k: 'prep', u: 'e1', target: 'a1', act: 'attack' },
    { t: 14, k: 'hit', u: 'e1', target: 'a1', dmg: 5, res: 'counter' },
    { t: 14, k: 'recover', u: 'e1' },
  ];
  it('R1.7: a parry stance is its own action (held blade), never a swing', () => {
    const evs: BattleEventView[] = [
      { t: 10, k: 'prep', u: 'e1', target: 'a1', act: 'ability' },
      { t: 12, k: 'prep', u: 'a1', target: 'e1', act: 'parry', until: 20 },
      { t: 20, k: 'parry', u: 'a1', target: 'e1', res: 'success' },
      { t: 20, k: 'hit', u: 'e1', target: 'a1', dmg: 9, res: 'deflect' },
    ];
    const script = buildMotionScript(units, evs, TICK);
    const acts = script.actions.get('a1') ?? [];
    expect(acts).toHaveLength(1);
    expect(acts[0]!.kind).toBe('parry');
    expect(script.parries).toEqual([{ atMs: 20 * TICK, actorId: 'a1', res: 'success' }]);
  });

  it('keeps engine timing and classifies hits during preparation (continue / delay / cancel)', () => {
    const cont = buildMotionScript(units, [...base, { t: 16, k: 'hit', u: 'a1', target: 'e1', dmg: 20, res: 'hit' }, { t: 16, k: 'recover', u: 'a1', until: 22 }], TICK);
    const a = cont.actions.get('a1')![0]!;
    expect(a).toMatchObject({ kind: 'skill', startMs: 1000, expectedImpactMs: 1600, impactMs: 1600, resolvedStartupMs: 600, committedEndMs: 2200, skillName: '스랜트' });
    expect(a.prepHits).toEqual([{ atMs: 1400, byId: 'e1', res: 'counter', outcome: 'continue' }]);
    const e = cont.actions.get('e1')![0]!;
    expect(e.expectedImpactMs).toBeNull();
    expect(e.impactMs).toBe(1400);

    const delayed = buildMotionScript(units, [...base, { t: 14, k: 'stagger', u: 'a1' }], TICK);
    expect(delayed.actions.get('a1')![0]!.prepHits[0]!.outcome).toBe('delay');

    const cut = buildMotionScript(units, [...base, { t: 14, k: 'cut', u: 'a1', nameKo: '스랜트' }], TICK);
    const c = cut.actions.get('a1')![0]!;
    expect(c.prepHits[0]!.outcome).toBe('cancel');
    expect(c.cancelledAtMs).toBe(1400);
  });

  it('never anticipates an enemy impact: the swing appears only once the hit is reached', () => {
    const script = buildMotionScript(units, base, TICK);
    const before = sampleStage(units, frames(20), script, 13.5).find((x) => x.id === 'e1')!;
    expect(before.pose).toBeNull();
    expect(before.windup).toBeGreaterThan(0);
    const at = sampleStage(units, frames(20), script, 14.2).find((x) => x.id === 'e1')!;
    expect(at.pose).not.toBeNull();
    // the ally's own Sword Skill shows its light and name while preparing
    const ally = sampleStage(units, frames(20), script, 12).find((x) => x.id === 'a1')!;
    expect(ally.charge).toBe(true);
    expect(ally.callout).toBe('스랜트');
  });
});

/** A real Floor 1 raid from the engine, shaped like the observable view (enemy HP as a rounded fraction). */
function floor1Raid(parties: number, seed: number) {
  const base = raid('f1-boss', parties, { seed, level: 9 });
  let k = 0;
  for (const c of base.combatants) {
    if (c.side !== 'enemy') continue;
    k++;
    c.pos = c.monsterId === 'koboldLord' ? { x: 34, y: base.field.h / 2 } : { x: 29, y: 3 + ((k - 2) * 7) % (base.field.h - 4) };
  }
  const ids = Object.keys(base.tactics);
  const init: CombatInit = {
    ...base, rulesVersion: OPERATION_RULES_VERSION,
    operation: { plan: floor1Template(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss', ruinKoboldSentinel: 'add' } },
  };
  const r = runCombat(init, []);
  const max = new Map(r.state.units.map((u) => [u.id, u.maxHp]));
  const enemy = new Set(r.state.units.filter((u) => u.side === 'enemy').map((u) => u.id));
  const units: BattleUnitView[] = r.state.units.map((u) => ({
    id: u.id, side: u.side, kind: u.kind, role: u.role as BattleUnitView['role'], nameKo: u.nameKo, partyId: u.partyId,
    maxHp: u.side === 'ally' ? u.maxHp : null, isMe: false,
    ...(u.side === 'ally' ? { weapon: u.weaponType ?? null } : { sprite: 'humanoid' as const, boss: u.monsterId === 'koboldLord' }),
  }));
  const frames: BattleFrame[] = r.frames.map((f) => ({ t: f.t, u: f.u.map(([id, x, y, hp, ph, fa]) => [id, x, y, enemy.has(id) ? Math.round((hp / max.get(id)!) * 20) * 50 : hp, ph, fa]) }));
  const events = r.events.map((e) => ({ ...e, ...('skill' in e && e.skill ? { skillId: e.skill } : {}), ...(enemy.has((e as { u?: string }).u ?? '') && e.k === 'prep' ? { until: undefined } : {}) })) as unknown as BattleEventView[];
  return { r, units, frames, events };
}

describe('R1.5 stage on a real Floor 1 raid', () => {
  const { r, units, frames, events } = floor1Raid(4, 3);
  const script = buildMotionScript(units, events, TICK);

  it('places every figure exactly at its authoritative position; the lunge is bounded and presentation-only', () => {
    for (let t = 0; t <= r.state.tick; t += 6) {
      const truth = frameStateAt(frames, t);
      for (const a of sampleStage(units, frames, script, t)) {
        const p = truth.get(a.id)!;
        expect(a.x).toBe(p.x);
        expect(a.y).toBe(p.y);
        expect(a.lunge).toBeGreaterThanOrEqual(0);
        expect(a.lunge).toBeLessThanOrEqual(MAX_LUNGE_M);
      }
    }
    // between frames a figure stays on the segment between its two authoritative positions (Switch bursts included)
    for (let t = 1; t <= r.state.tick; t += 6) {
      const lo = frameStateAt(frames, t - 1);
      const hi = frameStateAt(frames, t + 1);
      for (const a of sampleStage(units, frames, script, t)) {
        const p = lo.get(a.id)!, q = hi.get(a.id)!;
        expect(a.x).toBeGreaterThanOrEqual(Math.min(p.x, q.x) - 1e-9);
        expect(a.x).toBeLessThanOrEqual(Math.max(p.x, q.x) + 1e-9);
        expect(a.y).toBeGreaterThanOrEqual(Math.min(p.y, q.y) - 1e-9);
        expect(a.y).toBeLessThanOrEqual(Math.max(p.y, q.y) + 1e-9);
      }
    }
  });

  it('a melee strike reaches its target at the impact tick and never passes through it', () => {
    const at = new Map(frames.map((f) => [f.t, new Map(f.u.map((u) => [u[0], u]))]));
    let melee = 0, reached = 0;
    for (const e of events) {
      if (e.k !== 'hit' || !e.target || units.find((u) => u.id === e.u)?.side !== 'ally') continue;
      const f = at.get(e.t);
      const a = f?.get(e.u!), b = f?.get(e.target);
      if (!a || !b) continue;
      const d = Math.hypot(a[1] - b[1], a[2] - b[2]) / 10;
      if (d > MELEE_DRAW_M) continue;
      const s = sampleStage(units, frames, script, e.t).find((x) => x.id === e.u)!;
      if (!s.pose || s.pose.reach < 0.99) continue;
      melee++;
      const boss = units.find((u) => u.id === e.target)?.boss ? BOSS_BODY_PX : 0;
      const clearance = (clearanceFor(s.weapon) + boss) / ACTOR_PX_PER_SCALE;
      const gap = d - s.lunge;
      // already inside contact distance (the engine stands them at weapon reach): no dash; otherwise stop at contact
      if (d <= clearance) expect(s.lunge).toBe(0);
      else expect(gap).toBeGreaterThanOrEqual(clearance - 1e-6);
      if (gap <= Math.max(d, clearance) && (d <= clearance || gap <= clearance + 0.05 || s.lunge >= MAX_LUNGE_M - 1e-9)) reached++;
    }
    expect(melee).toBeGreaterThan(100);
    expect(reached / melee).toBeGreaterThan(0.95);
  });

  it('a Switch is a strike only when the engine resolved one; a handover marker adds no blow', () => {
    const sw = events.filter((e) => e.k === 'switch');
    expect(sw.length).toBeGreaterThan(20);
    const struck = (id: string, t: number) => (script.actions.get(id) ?? []).filter((x) => x.impactMs === t * TICK && x.strikes.length > 0).length;
    const hits = (id: string, t: number) => events.filter((e) => (e.k === 'hit' || e.k === 'avoid') && e.u === id && e.t === t).length;
    for (const e of sw) {
      expect(script.switches.find((s) => s.atMs === e.t * TICK && s.to === e.partner)!.strike).toBe((e.dmg ?? 0) > 0);
      // the partner's drawn blows at that tick are exactly its engine blows (+1 for a legacy switch-in strike)
      expect(struck(e.partner!, e.t)).toBeLessThanOrEqual(hits(e.partner!, e.t) + ((e.dmg ?? 0) > 0 ? 1 : 0));
    }
    expect(script.timeline.length).toBe([...script.reactions.values()].reduce((n, l) => n + l.length, 0));
  });

  it('uses the hunting stage’s stroke definition', () => {
    const s = strokeAround(1000, 0, true);
    expect(s.start).toBe(1000 - STROKE.skill.lead);
    expect(s.dash).toBe(1000 - STROKE.skill.dash);
    expect(s.end).toBe(1000 + STROKE.skill.hold + STROKE.skill.recover);
  });

  it('strikes land on the engine’s impact ticks and every cut is a cancelled preparation', () => {
    const hits = r.events.filter((e) => e.k === 'hit' && r.state.units.find((u) => u.id === e.u)?.side === 'ally');
    expect(hits.length).toBeGreaterThan(50);
    let peak = 0;
    for (const h of hits.slice(0, 200)) {
      const a = sampleStage(units, frames, script, h.t).find((x) => x.id === (h as { u: string }).u)!;
      if (a.pose && a.pose.reach >= 0.99) peak++;
    }
    expect(peak / Math.min(200, hits.length)).toBeGreaterThan(0.95);
    const cuts = r.events.filter((e) => e.k === 'cut').length;
    const cancelled = [...script.actions.values()].flat().filter((a) => a.cancelledAtMs !== null).length;
    expect(cancelled).toBe(cuts);
  });

  it('is deterministic: the same tick always samples the same frame', () => {
    for (const t of [0, 123.5, 640, r.state.tick]) {
      expect(JSON.stringify(sampleStage(units, frames, buildMotionScript(units, events, TICK), t)))
        .toBe(JSON.stringify(sampleStage(units, frames, script, t)));
    }
  });
});

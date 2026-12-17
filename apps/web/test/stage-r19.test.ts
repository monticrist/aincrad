// combat-1.9 on the raid stage: a boss blow lights and lifts the fighter it hits; a blade meeting a boss blow drives
// into it at the contact. Both come only from the events themselves (nothing predicted).
import { expect, it as test } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { BIND, BIND_AFTER_MS, BOSS_BLOW, BOSS_CAST, THROW_ARC, bindLeap, bossCastLight, throwArc } from '../src/components/game/combatMotion.ts';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { sampleStage } from '../src/components/game/stage/sampler.ts';

const units = ([
  { id: 'a', side: 'ally', kind: 'npc', role: 'striker', nameKo: 'A', partyId: 'A', maxHp: 100, isMe: false, weapon: 'oneHandedSword' },
  { id: 'd', side: 'ally', kind: 'npc', role: 'tank', nameKo: 'D', partyId: 'A', maxHp: 100, isMe: false, weapon: 'oneHandedSword' },
  { id: 'g', side: 'ally', kind: 'npc', role: 'tank', nameKo: 'G', partyId: 'A', maxHp: 100, isMe: false, weapon: 'oneHandedSword' },
  { id: 'm', side: 'enemy', kind: 'monster', role: 'striker', nameKo: 'Kobold', partyId: null, maxHp: null, isMe: false, sprite: 'humanoid' },
  { id: 'L', side: 'enemy', kind: 'monster', role: 'striker', nameKo: 'Lord', partyId: null, maxHp: null, isMe: false, sprite: 'humanoid', boss: true },
]) as unknown as BattleUnitView[];
// d stands 3 m from the boss (room to drive in), g at 2.2 m
const frames = Array.from({ length: 31 }, (_, i) => ({ t: i * 2, u: [
  ['a', 50, 80, 100, 'idle', 0], ['d', 40, 105, 100, 'idle', 0], ['g', 70, 127, 100, 'idle', 0], ['m', 60, 60, 1000, 'idle', 0], ['L', 70, 105, 1000, 'idle', 314],
] })) as unknown as BattleFrame[];
const events: BattleEventView[] = [
  { t: 10, k: 'hit', u: 'L', target: 'a', dmg: 18, res: 'hit' },
  { t: 30, k: 'hit', u: 'm', target: 'a', dmg: 5, res: 'hit' },
  { t: 20, k: 'clash', u: 'd', target: 'L', res: 'full' },
  { t: 40, k: 'clash', u: 'g', target: 'L', res: 'failed' },
  { t: 44, k: 'guardClash', u: 'L', target: 'd', res: 'partial', participants: ['d', 'g'] },
  // the blow the defensive clash met leaves a little damage on d at the same instant: no hop, it held its ground
  { t: 44, k: 'hit', u: 'L', target: 'd', dmg: 4, res: 'deflect' },
];
const script = buildMotionScript(units, events, 100);
const at = (tick: number, id: string, reduced = false) => sampleStage(units, frames, script, tick, { reduced }).find((x) => x.id === id)!;

test('a boss blow lights the fighter it hits and lifts it a little; an ordinary monster\'s does not', () => {
  expect(at(9.9, 'a').glow).toBe(0);
  const mid = at(10 + BOSS_BLOW.hopMs / 200, 'a');
  expect(mid.glow).toBeGreaterThan(0);
  expect(mid.hop).toBeCloseTo(BOSS_BLOW.hopPx, 0);
  expect(at(10 + BOSS_BLOW.glowMs / 100 + 0.1, 'a').glow).toBe(0);
  expect(at(10 + BOSS_BLOW.hopMs / 100 + 0.1, 'a').hop).toBe(0);
  expect(at(31, 'a').glow).toBe(0);
  expect(at(31, 'a').hop).toBe(0);
  // reduced motion keeps the light, drops the hop
  expect(at(10 + BOSS_BLOW.hopMs / 200, 'a', true).glow).toBeGreaterThan(0);
  expect(at(10 + BOSS_BLOW.hopMs / 200, 'a', true).hop).toBe(0);
});

test('a blade meeting the boss\'s blow leaps into it: off the ground before the contact, at the top when they meet, then down', () => {
  // d has no technique of its own in this script: it leaves the ground minLeadMs before the contact
  const off = 20 - BIND.minLeadMs / 100;
  expect(at(off - 0.1, 'd').bind).toBe(0);
  expect(at(off - 0.1, 'd').hop).toBe(0);
  const rising = at(off + BIND.minLeadMs / 200, 'd');
  expect(rising.bind).toBeGreaterThan(0);
  expect(rising.hop).toBeGreaterThan(0);
  expect(rising.hop).toBeLessThan(BIND.apexPx);
  // the weapons meet at the top of the leap, driven fully in
  const met = at(20, 'd');
  expect(met.bind).toBe(1);
  expect(met.hop).toBeCloseTo(BIND.apexPx, 5);
  expect(met.bindFull).toBe(true);
  expect(met.toward).toEqual({ x: 7, y: 10.5 });
  expect(met.lunge).toBeGreaterThanOrEqual(BIND.minM);
  expect(met.lunge).toBeLessThanOrEqual(BIND.maxM);
  expect(met.pose?.reach).toBeGreaterThan(0);
  // hangs while they bind, then lands
  expect(at(20 + BIND.holdMs / 200, 'd').hop).toBeGreaterThan(BIND.apexPx * 0.8);
  expect(at(20 + BIND_AFTER_MS / 100 + 0.1, 'd').bind).toBe(0);
  expect(at(20 + BIND_AFTER_MS / 100 + 0.1, 'd').hop).toBe(0);
  // reduced motion: the bind is still shown, without the leap or the dash
  expect(at(20, 'd', true).lunge).toBe(0);
  expect(at(20, 'd', true).hop).toBe(0);
  expect(at(20, 'd', true).bind).toBe(1);
});

test('the leap starts at the technique\'s execution, within the lead window', () => {
  const ev: BattleEventView[] = [
    // a technique let go 200 ms before the contact (within the window), another 900 ms before (capped at leadMs)
    { t: 18, k: 'prep', u: 'd', target: 'L', act: 'skill', nameKo: '버티컬' } as BattleEventView,
    { t: 20, k: 'clash', u: 'd', target: 'L', res: 'full' },
    { t: 31, k: 'prep', u: 'g', target: 'L', act: 'skill', nameKo: '버티컬' } as BattleEventView,
    { t: 40, k: 'clash', u: 'g', target: 'L', res: 'partial' },
  ];
  const sc = buildMotionScript(units, ev, 100);
  expect(sc.binds.get('d')![0]!.takeoffMs).toBe(1800);
  expect(sc.binds.get('g')![0]!.takeoffMs).toBe(4000 - BIND.leadMs);
  // a partial bind leaps lower
  const g = sampleStage(units, frames, sc, 40, { reduced: false }).find((x) => x.id === 'g')!;
  expect(g.hop).toBeCloseTo(BIND.apexPx * BIND.partial, 5);
});

test('a failed clash never binds; every member of a defensive clash that held does', () => {
  expect(at(40.5, 'g').bind).toBe(0);
  expect(at(44.5, 'g').bind).toBeGreaterThan(0);
  expect(at(44.5, 'g').bindFull).toBe(false);
  // d met the blow (deflect damage at the bind): it is up in its leap, not knocked off its feet (no blow light)
  expect(at(44.5, 'd').bind).toBeGreaterThan(0);
  expect(at(44.5, 'd').glow).toBe(0);
  expect(at(44.5, 'd').hop).toBeCloseTo(BIND.apexPx * BIND.partial * (1 - 0.12 * (50 / BIND.holdMs)), 5);
});

test('the leap curve: out and up to the contact, hanging, eased down', () => {
  expect(bindLeap(99, 100, 300)).toEqual({ drive: 0, rise: 0 });
  expect(bindLeap(200, 100, 300).drive).toBeGreaterThan(0.5);
  expect(bindLeap(200, 100, 300).rise).toBeCloseTo(Math.SQRT1_2, 5);
  expect(bindLeap(300, 100, 300)).toEqual({ drive: 1, rise: 1 });
  expect(bindLeap(300 + BIND.holdMs + BIND.backMs / 2, 100, 300).drive).toBeCloseTo(0.5, 1);
  expect(bindLeap(300 + BIND_AFTER_MS, 100, 300)).toEqual({ drive: 0, rise: 0 });
});

test('a thrown fighter is launched high, tops early and drops hard; the higher the further it is thrown', () => {
  const apex = THROW_ARC.apexAt * 1000;
  expect(throwArc(-1, 1000, 5)).toBe(0);
  expect(throwArc(apex, 1000, 5)).toBeCloseTo(THROW_ARC.pxPerM * 5, 5);
  expect(throwArc(apex, 1000, 20)).toBeCloseTo(THROW_ARC.maxPx, 5);
  expect(throwArc(apex, 1000, 0.5)).toBeCloseTo(THROW_ARC.minPx, 5);
  expect(throwArc(1000, 1000, 5)).toBe(0);
  expect(throwArc(apex, 1000, 5, true)).toBe(0);
  // up quickly, and the fall speeds up towards the ground
  expect(throwArc(apex / 2, 1000, 5)).toBeGreaterThan(THROW_ARC.pxPerM * 5 * 0.7);
  const dropEarly = throwArc(600, 1000, 5) - throwArc(700, 1000, 5), dropLate = throwArc(850, 1000, 5) - throwArc(950, 1000, 5);
  expect(dropLate).toBeGreaterThan(dropEarly);
  // from the knock event itself
  const ev: BattleEventView[] = [{ t: 20, k: 'knock', u: 'a', target: 'L', bound: { x: 5, y: 8, tx: 11, ty: 8, ms: 1000 } }];
  const sc = buildMotionScript(units, ev, 100);
  const top = sampleStage(units, frames, sc, 20 + apex / 100, { reduced: false }).find((x) => x.id === 'a')!;
  expect(top.hop).toBeCloseTo(THROW_ARC.pxPerM * 6, 5);
});

test('crashing down and being trampled show as blows taken', () => {
  const ev: BattleEventView[] = [
    { t: 20, k: 'trample', u: 'L', target: 'a', dmg: 37 },
    { t: 26, k: 'fall', u: 'a', target: 'L', dmg: 22 },
  ];
  const sc = buildMotionScript(units, ev, 100);
  const r = sc.reactions.get('a')!;
  expect(r.map((x) => [x.atMs, x.kind, x.dmg, x.byId])).toEqual([[2000, 'hit', 37, 'L'], [2600, 'hit', 22, null]]);
});

test('a boss technique lights it over its wind-up, gleams at the strike and fades; a broken one goes dark', () => {
  expect(bossCastLight(99, 100, 1500, null)).toEqual({ light: 0, gleam: 0 });
  const early = bossCastLight(300, 100, 1500, null).light, late = bossCastLight(1400, 100, 1500, null).light;
  expect(early).toBeGreaterThan(0);
  expect(late).toBeGreaterThan(early);
  expect(bossCastLight(1500, 100, 1500, null).gleam).toBe(1);
  expect(bossCastLight(1500 + BOSS_CAST.fadeMs, 100, 1500, null)).toEqual({ light: 0, gleam: 0 });
  // a short wind-up (the basic swing) lights less than a long technique
  expect(bossCastLight(599, 100, 600, null).light).toBeLessThan(bossCastLight(1499, 100, 1500, null).light);
  expect(bossCastLight(900, 100, 1500, 800)).toEqual({ light: 0, gleam: 0 });
  // from the telegraph (and a stagger that breaks it)
  const ev: BattleEventView[] = [
    { t: 10, k: 'telegraph', u: 'L', until: 24 } as BattleEventView,
    { t: 30, k: 'telegraph', u: 'L', until: 44 } as BattleEventView,
    { t: 35, k: 'stagger', u: 'L' } as BattleEventView,
  ];
  const sc = buildMotionScript(units, ev, 100);
  const at2 = (tick: number) => sampleStage(units, frames, sc, tick, { reduced: false }).find((x) => x.id === 'L')!;
  expect(at2(20).castLight).toBeGreaterThan(0);
  expect(at2(24.5).castGleam).toBeGreaterThan(0);
  expect(at2(33).castLight).toBeGreaterThan(0);
  expect(at2(36).castLight).toBe(0);
});

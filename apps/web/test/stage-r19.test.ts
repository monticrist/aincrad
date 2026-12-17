// combat-1.9 on the raid stage: a boss blow lights and lifts the fighter it hits; a blade meeting a boss blow drives
// into it at the contact. Both come only from the events themselves (nothing predicted).
import { expect, it as test } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { BIND, BIND_AFTER_MS, BOSS_BLOW, bindLeap } from '../src/components/game/combatMotion.ts';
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

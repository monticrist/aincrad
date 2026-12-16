// combat-1.9 on the raid stage: a boss blow lights and lifts the fighter it hits; a blade meeting a boss blow drives
// into it at the contact. Both come only from the events themselves (nothing predicted).
import { expect, it as test } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { BIND, BOSS_BLOW, bindDrive } from '../src/components/game/combatMotion.ts';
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

test('a blade meeting the boss\'s blow drives into it at the contact, holds while they bind and comes back', () => {
  expect(at(19.9, 'd').bind).toBe(0);
  const hold = at(20 + (BIND.dashMs + BIND.holdMs / 2) / 100, 'd');
  expect(hold.bind).toBe(1);
  expect(hold.bindFull).toBe(true);
  expect(hold.toward).toEqual({ x: 7, y: 10.5 });
  expect(hold.lunge).toBeGreaterThanOrEqual(BIND.minM);
  expect(hold.lunge).toBeLessThanOrEqual(BIND.maxM);
  expect(hold.pose?.reach).toBeGreaterThan(0);
  expect(at(20 + (BIND.dashMs + BIND.holdMs + BIND.backMs) / 100 + 0.1, 'd').bind).toBe(0);
  // reduced motion: the bind is still shown, without the dash
  expect(at(20 + (BIND.dashMs + BIND.holdMs / 2) / 100, 'd', true).lunge).toBe(0);
  expect(at(20 + (BIND.dashMs + BIND.holdMs / 2) / 100, 'd', true).bind).toBe(1);
});

test('a failed clash never binds; every member of a defensive clash that held does', () => {
  expect(at(40.5, 'g').bind).toBe(0);
  expect(at(44.5, 'g').bind).toBeGreaterThan(0);
  expect(at(44.5, 'g').bindFull).toBe(false);
  // d met the blow (deflect damage at the bind): it drives in, no hop
  expect(at(44.5, 'd').bind).toBeGreaterThan(0);
  expect(at(44.5, 'd').hop).toBe(0);
});

test('the drive curve is fast out, held, eased back', () => {
  expect(bindDrive(-1)).toBe(0);
  expect(bindDrive(BIND.dashMs / 2)).toBeGreaterThan(0.5);
  expect(bindDrive(BIND.dashMs + 1)).toBe(1);
  expect(bindDrive(BIND.dashMs + BIND.holdMs + BIND.backMs / 2)).toBeCloseTo(0.5, 1);
  expect(bindDrive(BIND.dashMs + BIND.holdMs + BIND.backMs)).toBe(0);
});

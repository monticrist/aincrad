// combat-1.8: a held Sword Skill preparation on the raid stage (pre-motion, armed, committed, given up).
import { expect, it as test } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { sampleStage } from '../src/components/game/stage/sampler.ts';

const units = ([
  { id: 'a', side: 'ally', kind: 'player', role: 'striker', nameKo: 'A', partyId: 'A', maxHp: 100, isMe: true, weapon: 'rapier' },
  { id: 'b', side: 'ally', kind: 'npc', role: 'striker', nameKo: 'B', partyId: 'A', maxHp: 100, isMe: false, weapon: 'oneHandedSword' },
  { id: 'L', side: 'enemy', kind: 'monster', role: 'striker', nameKo: 'Lord', partyId: null, maxHp: null, isMe: false, sprite: 'humanoid', boss: true },
]) as unknown as BattleUnitView[];
const frames = Array.from({ length: 31 }, (_, i) => ({ t: i * 2, u: [['a', 50, 100, 100, 'idle', 0], ['b', 50, 115, 100, 'idle', 0], ['L', 70, 105, 1000, 'idle', 314]] })) as unknown as BattleFrame[];
const events: BattleEventView[] = [
  // a: prepared at 2 (pre-motion until 5), armed at 5, held, committed at 12, strikes at 15
  { t: 2, k: 'prep', u: 'a', act: 'skill', target: 'L', nameKo: '리니어', until: 5, held: true },
  { t: 5, k: 'arm', u: 'a', target: 'L', nameKo: '리니어' },
  { t: 12, k: 'commit', u: 'a', target: 'L', nameKo: '리니어', until: 15 },
  { t: 15, k: 'hit', u: 'a', target: 'L', dmg: 40, res: 'hit', nameKo: '리니어' },
  // b: prepared, armed, given up before committing
  { t: 3, k: 'prep', u: 'b', act: 'skill', target: 'L', nameKo: '버티컬', until: 6, held: true },
  { t: 6, k: 'arm', u: 'b', target: 'L', nameKo: '버티컬' },
  { t: 20, k: 'release', u: 'b', nameKo: '버티컬', reason: 'lapse' },
];
const script = buildMotionScript(units, events, 100);
const at = (tick: number, id: string) => sampleStage(units, frames, script, tick).find((x) => x.id === id)!;

test('a held preparation has no impact until it commits: the stance forms, then holds without a swing', () => {
  const a = script.actions.get('a')![0]!;
  expect(a.held?.preEndMs).toBe(500);
  expect(a.held?.committedAtMs).toBe(1200);
  expect(at(3, 'a').assault).toBe('pre');
  expect(at(3, 'a').pose).toBe(null);
  expect(at(8, 'a').assault).toBe('armed');
  expect(at(8, 'a').pose).toBe(null);
  expect(at(8, 'a').charge).toBe(true);
});

test('after commitment the technique is drawn as its own motion and strikes', () => {
  expect(at(13, 'a').assault).toBe('committed');
  expect(at(13, 'a').motionKind).toBe('thrust');
  expect(at(15, 'a').pose).not.toBe(null);
});

test('a technique given up breaks off its stance and never strikes', () => {
  expect(at(15, 'b').assault).toBe('armed');
  expect(at(21, 'b').assault).toBe('release');
  expect(at(21, 'b').cancelled).toBe(true);
  expect(at(21, 'b').pose).toBe(null);
  expect(at(30, 'b').assault).toBe(null);
  expect(script.actions.get('b')![0]!.held?.releaseWhy).toBe('lapse');
});

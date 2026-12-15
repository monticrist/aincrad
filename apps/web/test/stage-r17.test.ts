// R1.7: parry stance, parry result, counter window, flinch/major stagger and blows met together on the raid stage.
import { expect, it as test } from 'vitest';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { sampleStage } from '../src/components/game/stage/sampler.ts';

const units = ([
  { id: 'a', side: 'ally', kind: 'player', role: 'tank', nameKo: 'A', partyId: 'A', maxHp: 100, isMe: true, weapon: 'oneHandedSword' },
  { id: 'b', side: 'ally', kind: 'npc', role: 'striker', nameKo: 'B', partyId: 'A', maxHp: 100, isMe: false, weapon: 'mace' },
  { id: 'L', side: 'enemy', kind: 'monster', role: 'striker', nameKo: 'Lord', partyId: null, maxHp: null, isMe: false, sprite: 'humanoid', boss: true },
]) as unknown as BattleUnitView[];
const frames = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 30, 40, 60].map((t) => ({ t, u: [['a', 50, 100, 100, 'idle', 0], ['b', 50, 115, 100, 'idle', 0], ['L', 70, 105, 1000, 'idle', 314]] })) as unknown as BattleFrame[];
const events: BattleEventView[] = [
  { t: 2, k: 'prep', u: 'a', act: 'parry', target: 'L', until: 8 },
  { t: 3, k: 'prep', u: 'L', act: 'ability', target: 'a', nameKo: '강타' },
  { t: 8, k: 'parry', u: 'a', target: 'L', res: 'success' },
  { t: 8, k: 'counterWindow', u: 'L' },
  { t: 10, k: 'stagger', u: 'L', res: 'major' },
  { t: 12, k: 'guardClash', u: 'L', target: 'a', res: 'full', participants: ['a', 'b'], amount: 30 },
  { t: 20, k: 'prep', u: 'L', act: 'attack', target: 'b' },
];
const script = buildMotionScript(units, events, 100);
const at = (tick: number, id: string) => sampleStage(units, frames, script, tick).find((x) => x.id === id)!;

test('a parry stance is held from its start until its result, and never drawn as a swing', () => {
  expect(at(1, 'a').parryStance).toBe(false);
  expect(at(5, 'a').parryStance).toBe(true);
  expect(at(5, 'a').pose).toBe(null);
  expect(at(9, 'a').parryStance).toBe(false);
  expect(script.parries).toEqual([{ atMs: 800, actorId: 'a', res: 'success' }]);
});

test('the boss reels, then stays in its major stagger until it is next seen acting (its length is never sent)', () => {
  expect(at(9, 'L').reel).toBe('reeling');
  expect(at(15, 'L').reel).toBe('major');
  expect(at(25, 'L').reel).toBe(null);
});

test('a flinch is brief', () => {
  const s = buildMotionScript(units, [{ t: 2, k: 'stagger', u: 'L', res: 'flinch' }], 100);
  const f = (tick: number) => sampleStage(units, frames, s, tick).find((x) => x.id === 'L')!.reel;
  expect(f(4)).toBe('flinch');
  expect(f(10)).toBe(null);
});

test('a blow met together records its members against the enemy that struck', () => {
  expect(script.guardClashes).toEqual([{ atMs: 1200, enemyId: 'L', members: ['a', 'b'], res: 'full' }]);
});

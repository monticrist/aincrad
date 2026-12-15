// R1.7: parry stance, parry result, counter window, flinch/major stagger and blows met together on the raid stage.
// Run: node --import tsx --test tests/stage-r17.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMotionScript } from '../apps/web/src/components/game/stage/motionScript.ts';
import { sampleStage } from '../apps/web/src/components/game/stage/sampler.ts';

const units = [
  { id: 'a', side: 'ally', kind: 'player', role: 'tank', nameKo: 'A', partyId: 'A', maxHp: 100, isMe: true, weapon: 'oneHandedSword' },
  { id: 'b', side: 'ally', kind: 'npc', role: 'striker', nameKo: 'B', partyId: 'A', maxHp: 100, isMe: false, weapon: 'mace' },
  { id: 'L', side: 'enemy', kind: 'monster', role: 'striker', nameKo: 'Lord', partyId: null, maxHp: null, isMe: false, sprite: 'humanoid', boss: true },
];
const frames = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 30, 40, 60].map((t) => ({ t, u: [['a', 50, 100, 100, 'idle', 0], ['b', 50, 115, 100, 'idle', 0], ['L', 70, 105, 1000, 'idle', 314]] }));
const events = [
  { t: 2, k: 'prep', u: 'a', act: 'parry', target: 'L', until: 8 },
  { t: 3, k: 'prep', u: 'L', act: 'ability', target: 'a', nameKo: '강타' },
  { t: 8, k: 'parry', u: 'a', target: 'L', res: 'success' },
  { t: 8, k: 'counterWindow', u: 'L' },
  { t: 10, k: 'stagger', u: 'L', res: 'major' },
  { t: 12, k: 'guardClash', u: 'L', target: 'a', res: 'full', participants: ['a', 'b'], amount: 30 },
  { t: 20, k: 'prep', u: 'L', act: 'attack', target: 'b' },
];
const script = buildMotionScript(units, events, 100);
const at = (tick, id) => sampleStage(units, frames, script, tick).find((x) => x.id === id);

test('a parry stance is held from its start until its result, and never drawn as a swing', () => {
  assert.equal(at(1, 'a').parryStance, false);
  assert.equal(at(5, 'a').parryStance, true);
  assert.equal(at(5, 'a').pose, null);
  assert.equal(at(9, 'a').parryStance, false);
  assert.deepEqual(script.parries, [{ atMs: 800, actorId: 'a', res: 'success' }]);
});

test('the boss reels, then stays in its major stagger until it is next seen acting (its length is never sent)', () => {
  assert.equal(at(9, 'L').reel, 'reeling');
  assert.equal(at(15, 'L').reel, 'major');
  assert.equal(at(25, 'L').reel, null);
});

test('a flinch is brief', () => {
  const s = buildMotionScript(units, [{ t: 2, k: 'stagger', u: 'L', res: 'flinch' }], 100);
  const f = (tick) => sampleStage(units, frames, s, tick).find((x) => x.id === 'L').reel;
  assert.equal(f(4), 'flinch');
  assert.equal(f(10), null);
});

test('a blow met together records its members against the enemy that struck', () => {
  assert.deepEqual(script.guardClashes, [{ atMs: 1200, enemyId: 'L', members: ['a', 'b'], res: 'full' }]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleHunterPrepVisual } from '../apps/web/src/components/game/swordSkillPrep.ts';

test('hunting prep visual locks distinct Pre-Motion stances and bright weapon glow', () => {
  const slant = sampleHunterPrepVisual('slant', '슬랜트', 'oneHandedSword', 0.7, 1000);
  const vertical = sampleHunterPrepVisual('vertical', '버티컬', 'oneHandedSword', 0.7, 1000);
  const horizontal = sampleHunterPrepVisual('horizontal', '호리즌탈', 'oneHandedSword', 0.7, 1000);
  const vorpal = sampleHunterPrepVisual('vorpalStrike', '보팔 스트라이크', 'oneHandedSword', 0.7, 1000);

  assert.ok(slant && vertical && horizontal && vorpal);
  assert.equal(slant.stanceKind, 'high_diagonal');
  assert.equal(vertical.stanceKind, 'overhead_twohand');
  assert.equal(horizontal.stanceKind, 'low_hip_coil');
  assert.equal(vorpal.stanceKind, 'inline_thrust');
  assert.equal(vorpal.glowColor, '#ff364d');

  assert.ok(Math.abs(slant.weaponAngle - vertical.weaponAngle) > 0.4);
  assert.ok(Math.abs(vertical.weaponAngle - horizontal.weaponAngle) > 0.8);
  assert.ok(slant.glow >= 0.55);
  assert.ok(vorpal.glow >= 0.55);

  const instant = sampleHunterPrepVisual('slant', undefined, 'oneHandedSword', 0, 0);
  const early = sampleHunterPrepVisual('slant', undefined, 'oneHandedSword', 0.15, 400);
  const late = sampleHunterPrepVisual('slant', undefined, 'oneHandedSword', 0.9, 900);
  assert.ok(instant && early && late);
  // Glow must ignite immediately when the skill starts, then keep rising
  assert.ok(instant.glow >= 0.65, `Expected immediate prep glow, got ${instant.glow}`);
  assert.ok(late.glow > early.glow);

  // Korean skill name fallback (no skillId) still resolves
  const byName = sampleHunterPrepVisual(undefined, '슬랜트', 'oneHandedSword', 0.8, 800);
  assert.ok(byName);
  assert.equal(byName.stanceKind, 'high_diagonal');
});

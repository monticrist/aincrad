import { describe, expect, it } from 'vitest';
import { SWORD_SKILLS } from '@aincrad/game-data/public';
import { DRILL, drillAt, drillOf } from '../src/components/game/trainingMotion.ts';

describe('the practice loop of the training ground', () => {
  it('begins and ends every stroke in guard, for the basic attack and every technique', () => {
    for (const id of [undefined, ...SWORD_SKILLS.map((s) => s.id)]) {
      const d = drillOf(id);
      for (const t of [0, DRILL.readyMs - 1, d.stroke.end, d.ms - 1]) {
        const f = drillAt(d, t);
        expect(f.pose.reach, `${id} at ${t}`).toBe(0);
        expect(f.cycle).toBeUndefined();
        expect(f.charge).toBeNull();
      }
      expect(drillAt(d, d.stroke.at).pose.reach).toBeCloseTo(1);
      // the loop closes without a jump
      expect(drillAt(d, d.ms + 200)).toEqual(drillAt(d, 200));
    }
  });

  it('gathers a Sword Skill before the dash and never a basic attack', () => {
    const basic = drillOf(undefined), slant = drillOf('slant');
    for (let t = 0; t < basic.ms; t += 10) expect(drillAt(basic, t).charge).toBeNull();
    const charges = Array.from({ length: Math.ceil(slant.ms / 10) }, (_, i) => drillAt(slant, i * 10).charge).filter((c) => c !== null);
    expect(charges.length).toBeGreaterThan(20);
    expect([...charges].sort((a, b) => a - b)).toEqual(charges);
    expect(Math.max(...charges)).toBeLessThanOrEqual(1);
  });

  it('strikes as often as the technique does, while the blade is still out', () => {
    for (const s of SWORD_SKILLS) {
      const d = drillOf(s.id);
      expect(d.contacts, s.id).toHaveLength(s.hits);
      expect(d.contacts[0]).toBe(d.stroke.at);
      for (const c of d.contacts) expect(c).toBeLessThanOrEqual(d.stroke.hold);
    }
  });
});

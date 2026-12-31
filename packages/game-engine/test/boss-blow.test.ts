import { describe, expect, it } from 'vitest';
import { BALANCE, BOSS_PATTERNS } from '@aincrad/game-data';
import { bossAttackIds, calibrationRoom, initCombat, plainBlow, stepCombat } from '../src/index.ts';

/** What the raid page says a known attack would take has to be what the fight does take. */
describe('one blow of the boss', () => {
  it('is what a first contact costs somebody who neither guards nor steps aside', () => {
    for (const pattern of ['lordCleave', 'lordOverhead', 'lordSweep']) {
      const dmg: number[] = [], told: number[] = [];
      for (let seed = 1; seed <= 24; seed++) {
        const init = calibrationRoom({ seed, pattern, fighters: [{ id: 'd1', profile: 'defender', mode: 'hold', at: [0, 2.4] }] }), s = initCombat(init);
        stepCombat(init, s, [], init.maxTicks);
        for (const c of (s.contactLog ?? []).filter((x) => x.order === 1 && x.res === 'hit' && x.pattern === pattern)) {
          dmg.push(c.dmg);
          told.push(plainBlow('koboldLord', pattern, c.armor - BALANCE.hunting.baseDef)!);
        }
      }
      expect(dmg.length, pattern).toBeGreaterThan(8);
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(Math.abs(mean(dmg) / mean(told) - 1), pattern).toBeLessThan(0.08);
    }
  });
  it('is known for each of its attacks, lighter through better armour, and for nothing else', () => {
    const ids = bossAttackIds('koboldLord');
    expect(ids).toEqual(expect.arrayContaining(['lordSlash', ...BOSS_PATTERNS.koboldLord!.map((p) => p.id)]));
    for (const id of ids) expect(plainBlow('koboldLord', id, 30)!).toBeLessThan(plainBlow('koboldLord', id, 0)!);
    expect(plainBlow('koboldLord', 'nothing', 0)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import { ATTRIBUTE_KEYS, type Attributes } from '@aincrad/shared';
import {
  emptyInterruptReport, estimateSpreadMs, mergeInterruptReport, noticeChance, perceiveCue, tallyCue, Rng,
} from '../src/index.ts';

const attrs = (over: Partial<Attributes> = {}): Attributes => ({ ...Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute])) as Attributes, ...over });

describe('Phase 14 perception stages', () => {
  it('noticing reads observation and dynamic vision, not reaction or judgment', () => {
    const base = noticeChance(attrs(), undefined, undefined, false);
    expect(noticeChance(attrs({ observation: 14 }), undefined, undefined, false)).toBeGreaterThan(base);
    expect(noticeChance(attrs({ accuracy: 14 }), undefined, undefined, false)).toBeGreaterThan(base);
    expect(noticeChance(attrs({ reaction: 20, judgment: 20 }), undefined, undefined, false)).toBe(base);
    // Observation weighs more than dynamic vision for noticing a preparation.
    expect(noticeChance(attrs({ observation: 14 }), undefined, undefined, false))
      .toBeGreaterThan(noticeChance(attrs({ accuracy: 14 }), undefined, undefined, false));
  });

  it('knowing a move helps to notice it; being shaken hurts; intuition helps only with the unknown', () => {
    const a = attrs();
    expect(noticeChance(a, 'verified', undefined, false)).toBeGreaterThan(noticeChance(a, 'observed', undefined, false));
    expect(noticeChance(a, 'observed', undefined, false)).toBeGreaterThan(noticeChance(a, undefined, undefined, false));
    expect(noticeChance(a, undefined, undefined, true)).toBeLessThan(noticeChance(a, undefined, undefined, false));
    const intuitive = { intuition: { value: 30, encounters: 30 } };
    expect(noticeChance(a, undefined, intuitive, false)).toBeGreaterThan(noticeChance(a, undefined, undefined, false));
    expect(noticeChance(a, 'observed', intuitive, false)).toBe(noticeChance(a, 'observed', undefined, false));
  });

  it('is bounded: never certain, never blind', () => {
    const low = attrs({ observation: 1, accuracy: 1, intuition: 0 } as Partial<Attributes>), high = attrs({ observation: 40, accuracy: 40 });
    expect(noticeChance(attrs({ observation: 0, accuracy: 0 }), undefined, undefined, true)).toBe(BALANCE.statusPipeline.notice.min);
    expect(noticeChance(low, undefined, undefined, true)).toBeLessThan(0.35);
    expect(noticeChance(high, 'verified', undefined, false)).toBe(BALANCE.statusPipeline.notice.max);
  });

  it('timing estimates tighten with anticipation, distance sense and knowledge', () => {
    const base = estimateSpreadMs(attrs(), undefined);
    expect(estimateSpreadMs(attrs({ anticipation: 14 }), undefined)).toBeLessThan(base);
    expect(estimateSpreadMs(attrs({ parrying: 14 }), undefined)).toBeLessThan(base);
    expect(estimateSpreadMs(attrs({ observation: 20, reaction: 20 }), undefined)).toBe(base);
    expect(estimateSpreadMs(attrs(), 'verified')).toBeLessThan(estimateSpreadMs(attrs(), 'observed'));
    expect(estimateSpreadMs(attrs(), 'verified')).toBeGreaterThan(0);
  });

  it('is deterministic and unbiased', () => {
    const a = attrs();
    const r1 = new Rng(7), r2 = new Rng(7);
    const xs = Array.from({ length: 4000 }, () => perceiveCue(r1, a, undefined, undefined, false));
    expect(Array.from({ length: 4000 }, () => perceiveCue(r2, a, undefined, undefined, false))).toEqual(xs);
    const noticed = xs.filter((x) => x.noticed).length / xs.length;
    expect(Math.abs(noticed - noticeChance(a, undefined, undefined, false))).toBeLessThan(0.03);
    const mean = xs.reduce((s, x) => s + x.errorMs, 0) / xs.length;
    expect(Math.abs(mean)).toBeLessThan(estimateSpreadMs(a, undefined) * 0.06);
  });

  it('disabled: always noticed, exact timing (the Phase 13 rule)', () => {
    const enabled = BALANCE.statusPipeline.enabled;
    BALANCE.statusPipeline.enabled = false;
    try {
      const rng = new Rng(3);
      for (let i = 0; i < 50; i++) {
        const c = perceiveCue(rng, attrs({ observation: 1 }), undefined, undefined, true);
        expect(c.noticed).toBe(true);
        expect(Math.abs(c.errorMs)).toBe(0);
      }
    } finally { BALANCE.statusPipeline.enabled = enabled; }
  });

  it('classifies every cue exactly once by its furthest stage', () => {
    const r = emptyInterruptReport();
    for (const st of ['unnoticed', 'noticed', 'recognizing', 'noFit', 'fit', 'broke', 'clash', 'attempted'] as const) tallyCue(r, st);
    expect(r).toMatchObject({ cues: 8, unnoticed: 1, unavailable: 1, late: 1, noFit: 1, declined: 1, broke: 1, clash: 1, landedFirst: 1, attempted: 3 });
    expect(mergeInterruptReport(r, r).cues).toBe(16);
  });
});

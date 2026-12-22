import { describe, expect, it } from 'vitest';
import type { ActivityView } from '@aincrad/shared';
import { fieldLabel, walkMinutes } from '../src/lib/format.ts';

describe('what a character in the field is doing (A44)', () => {
  const out = (over: Partial<ActivityView>) => fieldLabel({ locationNameKo: '호른카 숲', policy: null, walk: null, ...over } as ActivityView);
  const walk = (kind: 'out' | 'home' | 'trip', toKo: string) => ({ walk: { kind, toKo, town: null, bouts: 8 } } as unknown as Partial<ActivityView>);

  it('names the ground while hunting there, and the destination while walking', () => {
    expect(out({})).toMatch(/· 호른카 숲$/);
    expect(out({ policy: { engage: 'scout' } as ActivityView['policy'] })).not.toBe(out({}));
    const labels = [out(walk('out', '호른카 숲')), out(walk('home', '톨바나')), out(walk('trip', '톨바나'))];
    expect(labels[0]).toMatch(/· 호른카 숲$/);
    for (const x of labels.slice(1)) expect(x).toMatch(/· 톨바나$/);
    expect(new Set([...labels, out({})]).size).toBe(4);
  });

  it('gives walks in whole minutes, never none', () => {
    expect([1, 4, 8, 12, 30].map(walkMinutes)).toEqual([1, 1, 2, 3, 8]);
  });
});

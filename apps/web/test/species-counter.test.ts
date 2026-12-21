import { describe, expect, it } from 'vitest';
import { counterWindow, fitCounter, guideStart, placeStep } from '../src/lib/speciesTimetable.ts';
import type { MemberTimelineView } from '@aincrad/shared';

const known = (value: number) => ({ low: value, high: value, confidence: 'verified' as const });
describe('opening skill recommendations', () => {
  it('attracts nearby impacts and keeps manual timing inside or away from the window', () => {
    const guide = { window: counterWindow(known(1500), known(650), 'contact')!, startupMs: 530, toleranceMs: 220 };
    expect(guideStart(560, guide)).toBe(750);
    expect(guideStart(1000, guide)).toBe(1000);
    expect(guideStart(1170, guide)).toBe(1000);
    expect(guideStart(1500, guide)).toBe(1500);
    expect(guideStart(500, { ...guide, startupMs: 0 })).toBe(500);
    expect(guideStart(390, { ...guide, toleranceMs: 900 })).toBe(750);
    expect(guideStart(300, { ...guide, toleranceMs: 900 })).toBe(300);
  });
  it('does not reorder a neighbour to snap, or ignore its recovery', () => {
    const plan = { chain: ['basic', 'slant'], offsetMs: 0 };
    const timeline: MemberTimelineView = {
      openMs: 250, weapon: 'oneHandedSword', style: 'balanced', position: 'pivot', switch: 'mutual', basicMs: 1000,
      steps: [{ id: 'basic', nameKo: '평타', kind: 'basic', ms: 1000, startupMs: 0, postMs: 0 },
        { id: 'slant', nameKo: '슬랜트', kind: 'skill', ms: 2250, startupMs: 530, postMs: 950 }],
    };
    const guide = { window: counterWindow(known(1500), known(650), 'contact')!, startupMs: 530, toleranceMs: 220 };
    expect(placeStep(plan, timeline, 1, 'slant', 2250, 570, guide).index).toBe(0);
    expect(placeStep(plan, timeline, 1, 'slant', 2250, 910, guide).from).toBe(1250);
  });
  it('uses only observed ranges and keeps both boundary ticks out', () => {
    expect(counterWindow(undefined, known(650), 'contact')).toBeNull();
    const goal = counterWindow(known(1500), known(650), 'contact')!;
    expect(goal).toEqual({ first: 1500, last: 1750, estimated: false });
    expect(fitCounter(goal, 1000)).toEqual({ offsetMs: 500, hit: 1500, slack: 250 });
    expect(fitCounter(goal, 2000)).toBeNull();
    expect(fitCounter(counterWindow(known(1250), known(250), 'contact')!, 1000)).toBeNull();
  });
  it('marks uncertain times and treats reaction and ambush as different clocks', () => {
    const tell = { low: 750, high: 1250, confidence: 'observed' as const };
    expect(counterWindow(known(1500), tell, 'contact')?.estimated).toBe(true);
    expect(counterWindow(undefined, tell, 'ambush')?.first).toBe(500);
    expect(counterWindow(undefined, tell, 'cue')?.first).toBe(250);
    expect(fitCounter(counterWindow(undefined, tell, 'cue')!, 1000)).toBeNull();
  });
});

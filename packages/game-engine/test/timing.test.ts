import { describe, expect, it } from 'vitest';
import { planTimetable, stepMs, type PlanHunter } from '../src/index.ts';

const skill = { kind: 'skill' as const, startupMs: 400, postMs: 900 };
const basic = { kind: 'basic' as const, startupMs: 0, postMs: 0 };
const hunter = (p: Partial<PlanHunter>): PlanHunter => ({
  openMs: 0, order: 0, windowMs: 0, switch: 'mutual', intervalMs: 1600, steps: [skill, basic], ...p,
});

describe('party timetable planner (A32)', () => {
  it('shortens post-motion only when the receiving sword skill is already in preparation', () => {
    const planned = (openMs: number) => planTimetable([hunter({}), hunter({ openMs, order: 1 })], 1500, 'efficient');
    const ready = planned(500), late = planned(1000);
    expect(ready.switches[0]?.prepared).toBe(true);
    expect(late.switches[0]?.prepared).toBe(false);
    expect(late.actions[0]!.stiffEnd - ready.actions[0]!.stiffEnd).toBe(250);
  });

  it('times steps like the field: a technique also takes a recovery tail', () => {
    expect(stepMs('wait', 0, 0, 1600)).toBe(500);
    expect(stepMs('basic', 0, 0, 1600)).toBe(1600);
    expect(stepMs('skill', 400, 900, 1600)).toBe(Math.max(1600, 400 + 900 + 800));
  });

  it('a vanguard technique hands over to the pivot whose technique is due', () => {
    const plan = planTimetable([hunter({}), hunter({ openMs: 600, order: 1, windowMs: 400 })], 6000);
    expect(plan.switches.length).toBeGreaterThan(0);
    const first = plan.switches[0]!;
    expect(first).toMatchObject({ from: 0, to: 1 });
    expect(plan.actions.some((a) => a.hunter === 1 && a.switchedIn)).toBe(true);
    expect(plan.actions.some((a) => a.hunter === 0 && a.handedOver)).toBe(true);
  });

  it('no Switch when the partner only receives, or when nobody has a technique next', () => {
    const off = planTimetable([hunter({ switch: 'off' }), hunter({ openMs: 600, order: 1, switch: 'off' })], 6000);
    expect(off.switches).toHaveLength(0);
    const basics = planTimetable([hunter({}), hunter({ openMs: 600, order: 1, steps: [basic] })], 6000);
    expect(basics.switches).toHaveLength(0);
    // with no Switch the caller's post-motion is exposed
    expect(basics.exposedMs).toBeGreaterThan(0);
  });
});

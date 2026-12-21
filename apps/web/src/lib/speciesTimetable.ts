import { TABLE_DELAY_MAX, type LearnedRange, type MemberTimelineView, type SpeciesTimetable } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';

const tickMs = BALANCE.hunting.tickMs;
export const snapDelay = (ms: number) => Math.max(0, Math.min(TABLE_DELAY_MAX, Math.round(ms / tickMs) * tickMs));
const tick = (ms: number) => Math.ceil(ms / tickMs) * tickMs;

export const openingAt = (period: number) => tick(period * BALANCE.hunting.field.openingRatio);

/** Only use the ranges the player has learned. Monsters start after the player
 * acts in a tick. Both the start tick and the clash tick are excluded. */
export function counterWindow(period: LearnedRange | undefined, tell: LearnedRange, origin: 'contact' | 'ambush' | 'cue') {
  if (origin === 'contact' && !period) return null;
  const start = (ms: number) => origin === 'cue' ? 0 : origin === 'ambush' ? tickMs : openingAt(ms);
  const low = start(period?.low ?? 0), high = start(period?.high ?? 0);
  const middle = start(period ? (period.low + period.high) / 2 : 0);
  const reliable = high + tickMs < low + tick(tell.low);
  const first = (reliable ? high : middle) + tickMs;
  const last = (reliable ? low + tick(tell.low) : middle + tick((tell.low + tell.high) / 2)) - tickMs;
  return { first, last, estimated: !reliable || low !== high || tell.low !== tell.high };
}

/** Aim for the first legal impact so execution lag has room to spill right. */
export function fitCounter(window: NonNullable<ReturnType<typeof counterWindow>>, earliestHit: number) {
  const offsetMs = snapDelay(window.first - earliestHit);
  const hit = earliestHit + offsetMs;
  if (hit < window.first || hit > window.last) return null;
  return { offsetMs, hit, slack: window.last - hit };
}

export function layoutTable(plan: SpeciesTimetable, timeline: MemberTimelineView) {
  const open = tick(Math.max(tickMs, timeline.openMs));
  let end = open;
  const steps = timeline.steps.map((step, index) => {
    const gap = index ? plan.gapsMs?.[index - 1] ?? 0 : plan.offsetMs;
    const from = end + gap;
    end = from + tick(step.ms);
    return { ...step, gap, from, hit: from + tick(step.startupMs), end };
  });
  return { open, steps, end };
}

export function setGap(plan: SpeciesTimetable, index: number, ms: number) {
  if (!index) return { ...plan, offsetMs: snapDelay(ms) };
  const gapsMs = plan.chain.slice(1).map((_, i) => i === index - 1 ? snapDelay(ms) : plan.gapsMs?.[i] ?? 0);
  return { ...plan, gapsMs };
}

type ImpactGuide = {
  window: NonNullable<ReturnType<typeof counterWindow>>;
  startupMs: number;
  toleranceMs: number;
};

/** Attract the point of impact, not the left edge of the block. Preserve
 * every timing inside the window and leave distant placements alone. */
export function guideStart(target: number, guide: ImpactGuide) {
  const { window: { first, last }, startupMs, toleranceMs } = guide;
  const impact = target + tick(startupMs);
  const edge = Math.max(first, Math.min(last, impact));
  if (first > last || Math.abs(impact - edge) > Math.min(1.5 * tickMs, toleranceMs)) return target;
  return edge - tick(startupMs);
}

/** Keep the other start times where possible. Crossing another block's centre changes order.
 * Overlaps push later steps to the first legal tick after recovery, never through a cooldown. */
export function placeStep(plan: SpeciesTimetable, timeline: MemberTimelineView,
  source: number, id: string, duration: number, target: number, guide?: ImpactGuide) {
  const raw = placeAt(plan, timeline, source, id, duration, target);
  if (guide) {
    const start = guideStart(target, guide);
    if (start !== target) {
      const candidate = placeAt(plan, timeline, source, id, duration, start);
      // Do not jump across another action or a cooldown just to stick to a line.
      if (candidate.index === raw.index && candidate.from === start) return candidate;
    }
  }
  return raw;
}

function placeAt(plan: SpeciesTimetable, timeline: MemberTimelineView,
  source: number, id: string, duration: number, target: number) {
  const { open, steps } = layoutTable(plan, timeline);
  const items = steps.flatMap((step, index) => index === source ? [] : [{
    id: plan.chain[index]!, from: step.from, duration: step.end - step.from,
  }]);
  const from = Math.max(open, Math.round(target / tickMs) * tickMs);
  const before = items.findIndex(item => from < item.from + item.duration / 2);
  const index = before < 0 ? items.length : before;
  items.splice(index, 0, { id, from, duration: tick(duration) });
  let end = open;
  let placed = open;
  const gaps = items.map((item, i) => {
    const gap = snapDelay(item.from - end);
    if (i === index) placed = end + gap;
    end += gap + item.duration;
    return gap;
  });
  return { index, from: placed, plan: { ...plan, chain: items.map(item => item.id), offsetMs: gaps[0]!, gapsMs: gaps.slice(1) } };
}

import { readBouts, type StageBoutView, type StageView } from '@aincrad/shared';
import { buildMotion, type MotionPlan } from './combatMotion.ts';
/** `k`: playback ms per real ms */
export interface Playing { bout: StageBoutView; start: number; times: number[]; durs: number[]; next: number; end: number; k: number; motion: MotionPlan }
/**
 * Playback speed of fights relative to real time. Uniform (no gap compression), so each side's own rhythm stays
 * true: the monster attacks on its cycle, the character on its timetable, and they overlap.
 */
export const SPEED = 1.35;
const WALK_IN = 420;
const AFTER = 750;

/** Playback time of each event: real time sped up uniformly (only the opening wait is trimmed). */
export function scheduleBout(b: StageBoutView, boutMs: number, start: number): Playing {
  if (b.ev.length === 0) return { bout: b, start, times: [], durs: [], next: 0, end: start + 900, k: 1 / SPEED, motion: buildMotion([], [], 1+(b.party?.length??0), b.slots) };
  const t0 = Math.max(0, b.ev[0]!.t - 300);
  let k = 1 / SPEED;
  // never longer than the bout itself, or the replay would fall further and further behind
  const room = Math.max(2500, boutMs - 1200);
  if ((b.ev.at(-1)!.t - t0) * k > room) k = room / (b.ev.at(-1)!.t - t0);
  const times = b.ev.map((e) => WALK_IN + (e.t - t0) * k);
  // The first basic action can share its encounter timestamp. Open the scene before that beat
  // so the first strike has a visible run-up (only presentation, not event damage timing).
  for(let i=0;i<b.ev.length;i++){
    const e=b.ev[i]!;
    if(e.k==='enc'&&!e.continuing) times[i]=Math.max(i?times[i-1]!:0,times[i]!-180);
  }
  // a wind-up lasts until its blow lands (or is broken off)
  const durs = b.ev.map((e, i) => {
    if (e.k !== 'wind') return 0;
    const j = b.ev.findIndex((x, n) => n > i && (x.k === 'mon' || x.k === 'break' || x.k === 'kill' || x.k === 'flee'));
    return j > 0 ? times[j]! - times[i]! : e.w * k;
  });
  return { bout: b, start, times, durs, next: 0, end: start + times.at(-1)! + AFTER, k, motion: buildMotion(b.ev,times,1+(b.party?.length??0), b.slots) };
}

function lastFight(bouts: StageBoutView[]): number {
  for (let i = bouts.length - 1; i >= 0; i--) if (bouts[i]!.ev.some((event) => event.k === 'enc')) return i;
  return bouts.length - 1;
}

/** At most one active bout and two waiting. Reconnect at a recent encounter snapshot. */
export class PlaybackBuffer {
  private queue: StageBoutView[] = [];
  private cursor = -Infinity;
  get length() { return this.queue.length; }
  shift() { return this.queue.shift(); }
  append(stage: StageView) {
    const fresh = readBouts(stage).filter(b => Date.parse(b.at) > this.cursor);
    if (!fresh.length) return false;
    const gap = this.cursor !== -Infinity && Date.parse(fresh[0]!.at) - this.cursor > stage.boutMs;
    const resync = gap || fresh.length + this.queue.length > 2;
    if (resync || this.cursor === -Infinity) {
      const last = fresh.at(-1)!;
      const fight = fresh[lastFight(fresh)]!;
      this.queue = fight === last ? [last] : [fight, last];
    } else this.queue.push(...fresh);
    this.cursor = Date.parse(fresh.at(-1)!.at);
    return resync;
  }
}

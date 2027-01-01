import { readBouts, type StageBoutView, type StageView } from '@aincrad/shared';
import { buildMotion, type MotionPlan } from './combatMotion.ts';
import { planMoves, type FoeMove } from './foeMotion.ts';
/** `k`: playback ms per real ms */
export interface Playing { bout: StageBoutView; start: number; times: number[]; durs: number[]; next: number; end: number; k: number; motion: MotionPlan;
  /** what the foe in front does, one move after the other (A86) */
  moves: FoeMove[] }
/**
 * Playback speed of fights relative to simulation time.
 * Kept near 1× so Sword Skill Pre-Motion, impact spacing and Switch exchanges stay readable;
 * catch-up is allowed to trail slightly (the UI already discloses delayed playback).
 */
export const SPEED = 0.92;
const WALK_IN = 520;
const AFTER = 900;
/** A rest (A48) needs no run-up: the scene stands at once, whoever finds it comes after a beat, and a quiet round of it gives
 *  way to the next one once it has been seen. */
const REST = { found: 1400, seen: 4000 };

const isRest = (b: StageBoutView) => b.ev.some((e) => e.k === 'camp' || e.k === 'rest');
const isFight = (b: StageBoutView) => b.ev.some((e) => e.k === 'enc');
/** How long the HP of a resting hunter takes to rise in the scene: nearly the whole round, or until somebody comes. */
export const restRise = (b: StageBoutView, boutMs: number) => (isFight(b) ? REST.found : boutMs - 2500);

/** Playback time of each event: near real-time with only the opening wait trimmed. */
export function scheduleBout(b: StageBoutView, boutMs: number, start: number): Playing {
  if (b.ev.length === 0) return { bout: b, start, times: [], durs: [], next: 0, end: start + 900, k: 1 / SPEED, motion: buildMotion([], [], 1+(b.party?.length??0), b.slots), moves: [] };
  const t0 = Math.max(0, b.ev[0]!.t - 300);
  let k = 1 / SPEED;
  // Soft ceiling: prefer readable action over aggressive catch-up compression
  const room = Math.max(5200, boutMs + 800);
  if ((b.ev.at(-1)!.t - t0) * k > room) k = room / (b.ev.at(-1)!.t - t0);
  const rest = isRest(b), met = b.ev.findIndex((e) => e.k === 'enc');
  const times = b.ev.map((e, i) => (rest && (met < 0 || i < met) ? 0 : (rest ? REST.found : 0) + WALK_IN + (e.t - t0) * k));
  // The first basic action can share its encounter timestamp. Open the scene before that beat
  // so the first strike has a visible run-up (only presentation, not event damage timing).
  for(let i=0;i<b.ev.length;i++){
    const e=b.ev[i]!;
    if(e.k==='enc'&&!e.continuing) times[i]=Math.max(i?times[i-1]!:0,times[i]!-180);
  }
  // a wind-up lasts until its blow lands (or is broken off)
  const durs = b.ev.map((e, i) => {
    if (e.k !== 'wind') return 0;
    const j = b.ev.findIndex((x, n) => n > i && (x.k === 'mon' || x.k === 'howl' || x.k === 'gone' || x.k === 'break' || x.k === 'kill' || x.k === 'flee'));
    return j > 0 ? times[j]! - times[i]! : e.w * k;
  });
  return { bout: b, start, times, durs, next: 0, end: start + (rest && met < 0 ? REST.seen : times.at(-1)! + AFTER), k, motion: buildMotion(b.ev,times,1+(b.party?.length??0), b.slots), moves: planMoves(b.ev, times, k) };
}

function lastFight(bouts: StageBoutView[]): number {
  for (let i = bouts.length - 1; i >= 0; i--) if (isFight(bouts[i]!)) return i;
  return bouts.length - 1;
}

/**
 * At most one active bout and two waiting. Reconnect at a recent encounter snapshot, except while the hunter rests: an old
 * fight replayed first would look as if the rest line were being ignored.
 */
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
      this.queue = fight === last || isRest(last) ? [last] : [fight, last];
    } else this.queue.push(...fresh);
    this.cursor = Date.parse(fresh.at(-1)!.at);
    return resync;
  }
}

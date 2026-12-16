import { BALANCE } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';

/**
 * R1.6b shared combat coordination primitives. Engine-independent and pure: the hunting bout timeline and the spatial
 * tick engine both call these through their own adapters. Every input is something the member can perceive (an
 * ally's visible preparation, its own attributes); nothing here reads hidden enemy timings.
 * Senses map onto attributes as elsewhere in the engine: timing sense = combination, reflex = reaction,
 * balance = guarding, distance sense = parrying.
 */

const F = BALANCE.combat.flow;
/** the chain gap shares hunting's Switch relay gap (timing.ts planRelay): one rule for both engines */
const RELAY_GAP_MS = BALANCE.hunting.switch.relayGapMs;
const BASE = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const over = (a: Attributes | undefined, k: keyof Attributes) => (a ? a[k] - BASE : 0);

export type TimingPolicy = 'chain' | 'independent' | 'sync' | 'opportunistic';
export const TIMING_POLICIES: readonly TimingPolicy[] = ['chain', 'independent', 'sync', 'opportunistic'];
export const asTimingPolicy = (v: string | undefined): TimingPolicy => (TIMING_POLICIES as readonly string[]).includes(v ?? '') ? v as TimingPolicy : 'chain';

/** The phases of one Sword Skill as every engine and the presentation understand them. */
export type ActionPhase = 'preparation' | 'approach' | 'contact' | 'followThrough' | 'recovery' | 'reposition';

/** Authoritative movement of one technique: how far the body may close during startup, how far it steps back after. */
export interface SkillMotion {
  /** metres the body may travel toward the target during startup (from the technique's authored reach) */
  lunge: number;
  /** metres stepped back during post-motion */
  recoil: number;
}

/**
 * The movement a technique is authored with. A technique whose reach exceeds the weapon's closes the gap during its
 * startup (Rage Spike, Sonic Leap, Charge); the rest only step in to contact. Recoil depends on the weapon.
 */
export function skillMotion(weaponType: string | undefined, weaponReach: number, skillReach: number | undefined, isSkill: boolean): SkillMotion {
  const lunge = isSkill && skillReach !== undefined ? Math.max(0, skillReach - weaponReach * F.contact) : 0;
  const recoil = isSkill ? (F.recoil[weaponType ?? ''] ?? F.recoil.oneHandedSword ?? 0.6) : F.recoilBasic;
  return { lunge, recoil };
}

/** How tight a chain this member aims for (ms between the previous impact and its own). */
export function chainGapMs(a: Attributes | undefined): number {
  return Math.max(F.chainGapMin, RELAY_GAP_MS + F.chainGapPerTiming * over(a, 'combination'));
}

/** Spread (ms) of this member's reading of an ally's impact time. */
export function impactReadErrMs(a: Attributes | undefined): number {
  return Math.max(F.estimateErrMin, F.estimateErrMs + F.estimateErrPerPoint * (over(a, 'combination') + over(a, 'cooperation')) / 2);
}

/** Chance that this member is watching its allies' preparation when it decides (cooperation, observation). */
export function allyAttention(a: Attributes | undefined): number {
  return clamp(F.attention + F.attentionPerPoint * (over(a, 'cooperation') + over(a, 'observation')) / 2, 0.2, F.attentionMax);
}

/** An impact the member believes is coming (an ally's visible preparation), in ms on the battle clock. */
export interface SeenImpact { at: number }

/**
 * When to start a technique of `startupMs` so its impact fits the timing policy, given the impacts the member has
 * seen coming. Returns the ms to wait (0 = now), or null when fitting would take longer than it is willing to hold a
 * ready technique (then it goes now: a chain is a preference, not a queue).
 *   chain: land at least `gap` after every seen impact it would otherwise collide with.
 *   sync: land within the sync window of the earliest seen impact (start late enough, never wait past it).
 *   independent / opportunistic: no adjustment.
 */
export function impactDelay(policy: TimingPolicy, now: number, startupMs: number, seen: readonly SeenImpact[], gap: number, burst = false): number | null {
  if (!seen.length || policy === 'independent' || policy === 'opportunistic') return 0;
  const mine = now + startupMs;
  if (policy === 'sync' || burst) {
    const first = Math.min(...seen.map((s) => s.at));
    if (mine >= first - F.syncWindowMs) return 0;
    const wait = first - mine;
    return wait <= F.chainMaxWaitMs ? wait : null;
  }
  const sorted = [...seen].sort((a, b) => a.at - b.at);
  let land = mine;
  for (const s of sorted) if (Math.abs(land - s.at) < gap) land = s.at + gap;
  const wait = land - mine;
  return wait <= F.chainMaxWaitMs ? wait : null;
}

/** Whether a member coming out of a technique should give its place up for a while. */
export function shouldYield(o: { tank: boolean; crowded: boolean; nextReadyMs: number; hpFrac: number }): boolean {
  if (o.tank) return false;
  if (o.hpFrac < 0.35) return true;
  return o.crowded && o.nextReadyMs >= F.yieldNextReadyMs;
}

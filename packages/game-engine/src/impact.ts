import { BALANCE } from '@aincrad/game-data';
import type { Attributes } from '@aincrad/shared';

/**
 * R1.6b Phase B: physical impact and poise, shared by every engine (spatial rules combat-1.3; the hunting bout
 * timeline through its adapter). Damage and impact are separate: a blow's impact comes from the weapon, the
 * technique and the body behind it, never from its damage. An enemy's poise absorbs impact; how much depends on its
 * profile and on what it is doing (an authored breakable wind-up gives, a committed charge does not). Breaking poise
 * staggers it once; then it is refractory for a while, and impacts landing together add up with diminishing effect,
 * so many attackers cannot keep an enemy down. Bosses break only into a short flinch: the major stagger belongs to the
 * cooperative parry and counter alone.
 */

/** R1.6b Phase B: impact and poise separate from damage. */
export const IMPACT_RULES_VERSION = 'combat-1.3';

const I = BALANCE.combat.impact;
const BASE = BALANCE.creation.baseAttribute;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface PoiseProfile {
  /** impact the enemy absorbs before it staggers */
  max: number;
  /** poise recovered per second */
  regenPerSec: number;
  /** how long a stagger lasts (ms); a boss's is a flinch */
  staggerMs: number;
  /** after a stagger, no other until this long has passed (ms) */
  refractoryMs: number;
}

export type PoiseClass = 'ordinary' | 'elite' | 'large' | 'boss';

export function poiseProfile(monsterId: string | null, boss: boolean): PoiseProfile & { cls: PoiseClass } {
  const cls: PoiseClass = boss ? 'boss' : (I.enemyClass[monsterId ?? ''] as PoiseClass | undefined) ?? 'ordinary';
  const base = I.profiles[cls]!;
  const own = I.monster[monsterId ?? ''] ?? {};
  return { cls, ...base, ...own };
}

/** Impact a weapon type carries per blow (heavy and long weapons more, light ones less). */
export const weaponImpactOf = (weaponType: string | undefined) => I.weapon[weaponType ?? ''] ?? 1;

/**
 * Impact of one technique relative to a basic swing: authored where the technique is built to rock its target,
 * otherwise from its power spread over its hits (a multi-hit flurry lands many light blows, not one heavy one).
 */
export function skillImpactOf(skill: { id: string; power: number; hits?: number; effect?: { kind: string } } | null | undefined): number {
  if (!skill) return 1;
  const authored = I.skill[skill.id];
  if (authored !== undefined) return authored;
  const kind = skill.effect?.kind;
  const shaped = kind === 'stagger' ? I.shape.stagger : kind === 'crush' ? I.shape.crush : kind === 'opener' ? I.shape.opener : 1;
  return (skill.power / Math.sqrt(Math.max(1, skill.hits ?? 1))) * shaped;
}

/** The body behind a blow: strength drives it, balance (guarding) keeps it from spilling, execution lands it clean. */
export function bodyImpactFactor(a: Attributes | undefined): number {
  if (!a) return 1;
  return clamp(1 + I.perStrength * (a.strength - BASE) + I.perBalance * (a.guarding - BASE) + I.perExecution * (a.skillExecution - BASE),
    I.bodyMin, I.bodyMax);
}

/** What the enemy is doing changes how much of a blow it absorbs (authored vulnerabilities, committed motions). */
export function phaseFactor(o: { phase: 'idle' | 'prep' | 'recover'; breakable?: boolean; committed?: boolean }): number {
  if (o.phase === 'prep') return o.committed ? I.phase.committed : o.breakable === false ? I.phase.unbreakable : I.phase.breakableWindup;
  if (o.phase === 'recover') return I.phase.recover;
  return 1;
}

export interface PoiseState {
  /** impact absorbed so far (decays) */
  gauge: number;
  /** battle time (ms) of the last update */
  at: number;
  /** no new stagger before this time (ms) */
  refractoryUntil: number;
  /** recent impacts (ms): later ones within the crowd window count for less */
  recent: number[];
}

export const freshPoise = (): PoiseState => ({ gauge: 0, at: 0, refractoryUntil: 0, recent: [] });

/**
 * Apply one blow's impact at `now` (ms). Returns how much it counted and whether the enemy staggers now.
 * Impacts landing within `crowdWindowMs` of each other count less each (a pile-up is not a sum of clean blows).
 * The gauge never exceeds the profile's maximum; while refractory or already staggered it fills, but breaks nothing.
 */
export function applyImpact(p: PoiseState, prof: PoiseProfile, now: number, impact: number, canBreak: boolean): { counted: number; breaks: boolean } {
  p.gauge = Math.max(0, p.gauge - (prof.regenPerSec * Math.max(0, now - p.at)) / 1000);
  p.at = now;
  p.recent = p.recent.filter((x) => now - x <= I.crowdWindowMs);
  const counted = impact * Math.pow(I.crowdFalloff, p.recent.length);
  p.recent.push(now);
  p.gauge = Math.min(prof.max, p.gauge + counted);
  const breaks = canBreak && now >= p.refractoryUntil && p.gauge >= prof.max - 1e-9;
  if (breaks) {
    p.gauge = 0;
    p.refractoryUntil = now + prof.staggerMs + prof.refractoryMs;
  }
  return { counted, breaks };
}

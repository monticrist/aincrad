import { statRate } from './opponent.ts';
import { BALANCE, getSkill, type SwordSkillDef } from '@aincrad/game-data';

/** Rolling, decaying count of recent uses per context (e.g. "training:f1-training-ground"). */
export type RecentUse = Record<string, number>;

export interface ProficiencyGainInput {
  current: number;
  base: number;
  /** how demanding the situation is relative to the character (0..~2) */
  challenge: number;
  /** contextual ceiling (e.g. training dummies cannot teach past basics) */
  cap: number;
  recent: RecentUse;
  context: string;
  /** attribute-driven multiplier (≈1) */
  aptitude: number;
}

export interface ProficiencyGainResult {
  proficiency: number;
  gained: number;
  recent: RecentUse;
}

/** Mastery follows the opponent. A weak target teaches beginners but gives
 * progressively less evidence to experts. No floor unlock or summit exception. */
export function gainFieldProficiency(opponentStat: number, input: Omit<ProficiencyGainInput, 'cap'>) {
  const { masteryTargetStat, masteryHalfGap } = BALANCE.practice;
  const cap = BALANCE.proficiency.max;
  const gap = Math.max(0, masteryTargetStat * input.current / cap - opponentStat);
  const relevance = 1 / (1 + (gap / masteryHalfGap) ** 4);
  return gainProficiency({ ...input, base: input.base * BALANCE.hunting.profScale * statRate(opponentStat) * relevance, cap });
}

/** gain = base × challenge × (1 − p/max)^falloff × repetition × aptitude, clamped to cap. */
export function gainProficiency(i: ProficiencyGainInput): ProficiencyGainResult {
  const { max, falloff, repetitionPenalty, repetitionWindow } = BALANCE.proficiency;
  const decay = 1 - 1 / repetitionWindow;
  const recent: RecentUse = {};
  for (const [ctx, n] of Object.entries(i.recent)) {
    const d = n * decay;
    if (d > 0.05) recent[ctx] = d;
  }
  const same = i.recent[i.context] ?? 0;
  const repetition = 1 / (1 + repetitionPenalty * same);
  const headroom = Math.max(i.cap === max ? BALANCE.proficiency.minimumGainFactor : 0, Math.pow(Math.max(0, 1 - i.current / max), falloff));
  const ceiling = Math.min(i.cap, max);
  const raw = i.base * i.challenge * headroom * repetition * i.aptitude;
  const next = i.current >= ceiling ? i.current : Math.min(ceiling, i.current + raw);
  recent[i.context] = (recent[i.context] ?? 0) + 1;
  return { proficiency: next, gained: next - i.current, recent };
}

export function unlockedSwordSkills(skillId: string, proficiency: number): SwordSkillDef[] {
  return (getSkill(skillId)?.swordSkills ?? []).filter((s) => proficiency >= s.unlockAt);
}

export function nextSwordSkill(skillId: string, proficiency: number): SwordSkillDef | null {
  return (getSkill(skillId)?.swordSkills ?? []).find((s) => proficiency < s.unlockAt) ?? null;
}

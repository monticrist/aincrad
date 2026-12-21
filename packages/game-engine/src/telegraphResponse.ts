import type { AbilityPractice } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { abilityBonus } from './abilityPractice.ts';
import type { Confidence } from './knowledge.ts';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const base = BALANCE.creation.baseAttribute;
/** Initial timing targets. These describe decision latency, not Sword Skill animation duration. */
export const TELEGRAPH_RESPONSE_TUNING = {
  recallMs: { unknown: 250, observed: 220, inferred: 140, verified: 85 },
  reactionMs: 125, reactionPerPointMs: 8, reactionMinMs: 35, reactionMaxMs: 320,
  judgmentMs: 145, judgmentPerPointMs: 8, judgmentMinMs: 45, judgmentMaxMs: 350,
} as const;

export function responseLatency(reaction: number, judgment: number, confidence: Confidence | undefined, practice?: AbilityPractice) {
  const v = TELEGRAPH_RESPONSE_TUNING;
  const reactionMs = clamp(v.reactionMs - (reaction - base) * v.reactionPerPointMs, v.reactionMinMs, v.reactionMaxMs);
  const judgmentMs = clamp(v.judgmentMs - (judgment - base) * v.judgmentPerPointMs, v.judgmentMinMs, v.judgmentMaxMs);
  const recallMs = v.recallMs[confidence ?? 'unknown'] * (confidence ? 1 - abilityBonus(practice, 'memory') : 1);
  return { recallMs, judgmentMs, reactionMs, totalMs: recallMs + judgmentMs + reactionMs };
}

export interface ResponseCandidate<T> {
  skill: T;
  /** The server's real startup, including individual technique familiarity and legal style modifiers. */
  startupMs: number;
  canBreakKnownUnbreakable?: boolean;
}

/** Select from already legal candidates. The caller enforces the player's policy and action readiness.
 * Do not use hidden breakability: null means untested. Never assume an attack will hit. */
export function planTelegraphResponse<T>(input: {
  now: number; windupAt: number; deadline: number; tickMs: number;
  reaction: number; judgment: number; confidence?: Confidence; practice?: AbilityPractice;
  knownBreakable: boolean | null; candidates: readonly ResponseCandidate<T>[];
}) {
  const { now, windupAt, deadline, tickMs } = input;
  const latency = responseLatency(input.reaction, input.judgment, input.confidence, input.practice);
  const readyAt = Math.ceil((windupAt + latency.totalMs) / tickMs) * tickMs;
  const startAt = Math.ceil(Math.max(now, readyAt) / tickMs) * tickMs;
  const fit = input.candidates.filter(c => (input.knownBreakable !== false || c.canBreakKnownUnbreakable)
    && c.startupMs > 0 && startAt + Math.ceil(c.startupMs / tickMs) * tickMs < deadline)
    .sort((a, b) => a.startupMs - b.startupMs)[0];
  return { ...latency, readyAt, startAt, skill: fit?.skill, waiting: !!fit && now < readyAt,
    impactAt: fit ? startAt + Math.ceil(fit.startupMs / tickMs) * tickMs : null };
}

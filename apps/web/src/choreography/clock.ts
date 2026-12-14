import { clamp } from './curves.ts';

export type DilationKind = 'skill_activate' | 'hit_stop' | 'switch_offensive' | 'switch_defensive' | 'interruption';

export interface PresentationBeat {
  startMs: number;
  endMs: number;
  /** Time dilation factor applied to playback advance (< 1 = slow motion). */
  timeScale: number;
  /** Local hit-stop applies to specific actor indices only; null = brief global dilation. */
  localActors: number[] | null;
  kind: DilationKind;
}

export interface PresentationClockState {
  simTimeMs: number;
  presentationTimeMs: number;
  currentTimeScale: number;
  hitStopActive: boolean;
  /** Tracks bounded catch-up debt so presentation dilation never creates indefinite backlog. */
  dilationDebtMs: number;
}

export function createPresentationClock(startSimMs = 0): PresentationClockState {
  return {
    simTimeMs: startSimMs,
    presentationTimeMs: startSimMs,
    currentTimeScale: 1,
    hitStopActive: false,
    dilationDebtMs: 0,
  };
}

/**
 * Evaluate the active presentation dilation factor at a given simulation timestamp.
 * Ordinary attacks stay at 1.0x; selective slow-motion applies only to high-value tactical beats.
 */
export function evaluateTimeScaleAt(
  simTimeMs: number,
  beats: PresentationBeat[],
  reducedMotion: boolean,
): { timeScale: number; hitStopActive: boolean; localFrozenActors: Set<number> } {
  const localFrozenActors = new Set<number>();
  if (reducedMotion) return { timeScale: 1, hitStopActive: false, localFrozenActors };

  let timeScale = 1;
  let hitStopActive = false;
  for (const beat of beats) {
    if (simTimeMs < beat.startMs || simTimeMs >= beat.endMs) continue;
    if (beat.kind === 'hit_stop') {
      hitStopActive = true;
      if (beat.localActors) {
        for (const a of beat.localActors) localFrozenActors.add(a);
        // Subtle global emphasis without stalling unrelated combatants completely.
        timeScale = Math.min(timeScale, Math.max(0.45, beat.timeScale));
      } else {
        timeScale = Math.min(timeScale, beat.timeScale);
      }
    } else {
      timeScale = Math.min(timeScale, beat.timeScale);
    }
  }
  return { timeScale, hitStopActive, localFrozenActors };
}

/**
 * Advance presentation clock deterministically by wall-clock delta.
 * - Never alters authoritative simulation event timestamps.
 * - Caps single-step dt (50 ms) and dilation lag debt (260 ms) to prevent unbounded backlog.
 */
export function stepPresentationClock(
  prev: PresentationClockState,
  wallDtMs: number,
  userSpeed: number,
  durationMs: number,
  beats: PresentationBeat[],
  reducedMotion: boolean,
  loop: boolean,
): PresentationClockState {
  const clampedDt = clamp(wallDtMs, 0, 50);
  const { timeScale, hitStopActive } = evaluateTimeScaleAt(prev.simTimeMs, beats, reducedMotion);

  // When dilation debt exceeds 260 ms, gently relax dilation back toward 1.0 to prevent indefinite backlog.
  const effectiveScale = prev.dilationDebtMs > 260 ? Math.max(timeScale, 0.85) : timeScale;
  const simDelta = clampedDt * userSpeed * effectiveScale;
  const unscaledDelta = clampedDt * userSpeed;
  const debtDelta = Math.max(0, unscaledDelta - simDelta);
  const nextDebt = effectiveScale >= 0.98
    ? Math.max(0, prev.dilationDebtMs - clampedDt * 0.6)
    : Math.min(340, prev.dilationDebtMs + debtDelta);

  let nextSim = prev.simTimeMs + simDelta;
  if (nextSim >= durationMs) {
    nextSim = loop ? nextSim % Math.max(1, durationMs) : durationMs;
  }

  return {
    simTimeMs: nextSim,
    presentationTimeMs: prev.presentationTimeMs + clampedDt,
    currentTimeScale: effectiveScale,
    hitStopActive,
    dilationDebtMs: nextSim < prev.simTimeMs ? 0 : nextDebt,
  };
}

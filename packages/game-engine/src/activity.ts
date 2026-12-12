import type { Attributes } from '@aincrad/shared';
import { BALANCE, TRAINING_LOCATION_ID } from '@aincrad/game-data';
import { Rng } from './rng.ts';
import { applyXp } from './xp.ts';
import { gainProficiency, nextSwordSkill, type RecentUse } from './proficiency.ts';

export interface TrainingState {
  level: number;
  xp: number;
  attributes: Attributes;
  skill: { id: string; proficiency: number; recent: RecentUse };
}

export interface SwordSkillUnlock {
  skillId: string;
  swordSkillId: string;
  atProficiency: number;
}

export interface TrainingResult {
  level: number;
  xp: number;
  xpGained: number;
  levelsGained: number[];
  proficiency: number;
  proficiencyGained: number;
  recent: RecentUse;
  unlocks: SwordSkillUnlock[];
  bouts: number;
  rngState: number;
  xpCapped: boolean;
}

/** Skill Execution slightly improves how much a character learns from practice. */
export function trainingAptitude(attrs: Attributes): number {
  return 1 + (attrs.skillExecution - BALANCE.creation.baseAttribute) * 0.015;
}

/**
 * Simulates `bouts` training bouts at the Town of Beginnings training ground (safe zone: no HP loss).
 * Pure and deterministic given (state, bouts, rngState).
 */
export function simulateTraining(state: TrainingState, bouts: number, rngState: number): TrainingResult {
  const rng = new Rng(rngState);
  const t = BALANCE.training;
  let { level, xp } = state;
  let prof = state.skill.proficiency;
  let recent = state.skill.recent;
  let xpGained = 0;
  const levelsGained: number[] = [];
  const unlocks: SwordSkillUnlock[] = [];
  const aptitude = trainingAptitude(state.attributes);
  const context = `training:${TRAINING_LOCATION_ID}`;

  for (let b = 0; b < bouts; b++) {
    if (level < t.xpLevelCap) {
      const gained = Math.round(t.xpPerBout * (0.85 + rng.next() * 0.3));
      const r = applyXp(level, xp, gained);
      // XP beyond the cap level is not granted by training
      xpGained += gained;
      level = r.level;
      xp = r.xp;
      levelsGained.push(...r.levelsGained);
      if (level >= t.xpLevelCap) xp = 0;
    }
    const before = nextSwordSkill(state.skill.id, prof);
    const g = gainProficiency({
      current: prof, base: t.proficiencyBase * (0.8 + rng.next() * 0.4), challenge: t.challenge,
      cap: t.proficiencyCap, recent, context, aptitude,
    });
    prof = g.proficiency;
    recent = g.recent;
    if (before && prof >= before.unlockAt) {
      unlocks.push({ skillId: state.skill.id, swordSkillId: before.id, atProficiency: before.unlockAt });
    }
  }

  return {
    level, xp, xpGained, levelsGained,
    proficiency: prof, proficiencyGained: prof - state.skill.proficiency,
    recent, unlocks, bouts, rngState: rng.state,
    xpCapped: level >= t.xpLevelCap,
  };
}

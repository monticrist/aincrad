import type { Attributes, WeaponType } from '@aincrad/shared';
import { BALANCE, TRAINING_LOCATION_ID, getSkill, playerAttack } from '@aincrad/game-data';
import { learnAttack, type AttackFamiliarity } from './familiarity.ts';
import { awardPractice } from './practice.ts';
import { Rng } from './rng.ts';
import { applyXp } from './xp.ts';
import { grownBy, type Learning } from './ways.ts';
import { gainProficiency, nextSwordSkill, unlockedSwordSkills, type RecentUse } from './proficiency.ts';

export interface TrainingState {
  level: number;
  xp: number;
  attributes: Attributes;
  familiarity: AttackFamiliarity;
  opponentWeapon?: WeaponType;
  swordSkillId?: string;
  /** the way being trained (A67) */
  learning?: Learning;
  skill: { id: string; proficiency: number; recent: RecentUse };
}

export interface SwordSkillUnlock {
  skillId: string;
  swordSkillId: string;
  atProficiency: number;
}

export interface TrainingResult {
  attributes: Attributes;
  familiarity: AttackFamiliarity;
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

/** The legacy skillExecution attribute affects proficiency gain only. */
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
  const context = `training:${TRAINING_LOCATION_ID}`;
  const weapon = getSkill(state.skill.id)?.weapon;
  const swordSkillId = state.swordSkillId;
  if (swordSkillId && !unlockedSwordSkills(state.skill.id, prof).some((ss) => ss.id === swordSkillId)) {
    throw new RangeError('Unavailable Sword Skill');
  }
  const own = weapon && playerAttack(weapon, swordSkillId);
  const incoming = state.opponentWeapon && playerAttack(state.opponentWeapon);
  const attributes = { ...state.attributes };
  let familiarity = structuredClone(state.familiarity);
  const train = (key: 'parrying' | 'reaction') =>
    awardPractice(attributes, familiarity, level, key, Math.min(1, (familiarity.practice?.[key] ?? 0) + 0.002));

  for (let b = 0; b < bouts; b++) {
    // Each bout contains one selected action and, in sparring, one response.
    if (own) {
      train('parrying');
      familiarity = learnAttack(familiarity, { side: 'use', attack: own, swordSkillId }, attributes.observation, 'training');
      if (incoming) {
        train('reaction');
        familiarity = learnAttack(familiarity, { side: 'face', attack: incoming }, attributes.observation, 'training');
      }
    }
    if (level < t.xpLevelCap) {
      const gained = Math.round(t.xpPerBout * (0.85 + rng.next() * 0.3));
      const r = applyXp(level, xp, gained);
      // XP beyond the cap level is not granted by training
      xpGained += gained - (r.level >= t.xpLevelCap ? r.xp : 0);
      level = r.level;
      xp = r.xp;
      levelsGained.push(...r.levelsGained);
      Object.assign(attributes, grownBy(attributes, r.levelsGained, state.learning));
      if (level >= t.xpLevelCap) xp = 0;
    }
    const before = nextSwordSkill(state.skill.id, prof);
    const g = gainProficiency({
      current: prof, base: t.proficiencyBase * (0.8 + rng.next() * 0.4), challenge: t.challenge,
      cap: t.proficiencyCap, recent, context, aptitude: trainingAptitude(attributes),
    });
    prof = g.proficiency;
    recent = g.recent;
    if (before && prof >= before.unlockAt) {
      unlocks.push({ skillId: state.skill.id, swordSkillId: before.id, atProficiency: before.unlockAt });
    }
  }

  return {
    level, xp, xpGained, levelsGained, familiarity, attributes,
    proficiency: prof, proficiencyGained: prof - state.skill.proficiency,
    recent, unlocks, bouts, rngState: rng.state,
    xpCapped: level >= t.xpLevelCap,
  };
}

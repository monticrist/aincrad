import type { WeaponType } from '@aincrad/shared';
import { priorMotionNames, resolveSwordSkillMotion, SWORD_SKILL_CATALOG } from '../../choreography/catalog.ts';
import type { PrepStanceKind } from '../../choreography/types.ts';

/** Client-local Sword Skill Pre-Motion channels injected into hunting field silhouettes. */
export type HunterPrepVisual = {
  skillId: string;
  progress: number;
  glow: number;
  glowColor: string;
  weaponAngle: number;
  lean: number;
  crouch: number;
  stanceKind: PrepStanceKind;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutPow = (t: number, p: number) => 1 - (1 - clamp01(t)) ** p;

export function resolveSkillId(skillId: string | undefined, skillName: string | undefined): string | undefined {
  if (skillId && SWORD_SKILL_CATALOG[skillId]) return skillId;
  if (skillName) {
    const byName = Object.values(SWORD_SKILL_CATALOG).find((s) => s.nameKo === skillName);
    if (byName) return byName.skillId;
    return priorMotionNames.get(skillName) ?? skillId;
  }
  return skillId;
}

/**
 * Sample the locked Pre-Motion trigger stance + Cardinal System weapon glow for hunting playback.
 * Pure presentation: does not invent strikes, cancel outcomes, or alter authoritative timestamps.
 */
export function sampleHunterPrepVisual(
  skillId: string | undefined,
  skillName: string | undefined,
  weapon: WeaponType | null | undefined,
  progress01: number,
  nowMs: number,
): HunterPrepVisual | null {
  const id = resolveSkillId(skillId, skillName);
  if (!id && !weapon) return null;
  const def = resolveSwordSkillMotion(id, weapon ?? 'oneHandedSword');
  const p = clamp01(progress01);
  // Cardinal System locks the trigger stance immediately on skill start — no delayed fade-in
  const enter = Math.max(0.72, easeOutPow(clamp01(p * 5.4), 2.5));
  const commit = p * p * (3 - 2 * p);
  const pulse = 0.04 * Math.sin(nowMs / 46);
  const baseRamp = 0.72 + 0.26 * easeOutPow(p, 1.25);
  const glow = clamp01(baseRamp + pulse);
  const pp = def.prepPose;
  return {
    skillId: def.skillId,
    progress: p,
    glow,
    glowColor: pp.glowColor,
    weaponAngle: pp.weaponAngle,
    lean: (pp.posture.lean ?? 0) * (0.94 + 0.08 * commit) * enter,
    crouch: (pp.posture.crouch ?? 0) * (0.92 + 0.14 * commit) * enter,
    stanceKind: pp.stanceKind,
  };
}

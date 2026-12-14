import type { WeaponType } from '@aincrad/shared';
import type {
  MasteryMotionProfile,
  MasteryPreset,
  MotionAttributes,
  ResolvedMotionModifiers,
  WeaponMotionProfile,
} from './types.ts';
import { clamp } from './curves.ts';

export const DEFAULT_MOTION_ATTRIBUTES: MotionAttributes = {
  strength: 10,
  agility: 10,
  reaction: 10,
  skillExecution: 10,
  combination: 10,
  cooperation: 10,
};

/**
 * Weapon-specific choreography profiles.
 * Every category differs geometrically (stance crouch, foot spacing, weapon anchor, trajectory plane,
 * reach clearance, and recovery inertia) so weapons remain clearly distinguishable with VFX disabled.
 */
export const WEAPON_PROFILES: Record<WeaponType, WeaponMotionProfile> = {
  oneHandedSword: {
    profileId: 'wpn.ohs.v1',
    weapon: 'oneHandedSword',
    nameKo: '한손검',
    readyPosture: {
      lean: 0.08,
      crouch: 1.5,
      twist: -0.15,
      squash: 0,
      headTilt: 0.02,
      shoulderShift: 0.5,
      guardBrace: 0,
      coatLag: 0,
    },
    readyWeapon: { offsetX: 11, offsetY: -24, angle: 0.22 },
    stanceWidth: 1.0,
    clearancePx: 36,
    basicApproachMs: 92,
    basicRetreatMs: 270,
    basicRetreatLift: 17,
    basicHitStopMs: 42,
    basicTrajectory: {
      kind: 'slash_diag',
      startAngle: -0.95,
      contactAngle: 1.18,
      exitAngle: 1.55,
      arcRadius: 34,
      planeTilt: -0.35,
      thrustReach: 4,
    },
    recoveryInertia: 1.0,
    bladeLengthPx: 29,
  },
  rapier: {
    profileId: 'wpn.rapier.v1',
    weapon: 'rapier',
    nameKo: '세검',
    readyPosture: {
      lean: 0.14,
      crouch: 2.8,
      twist: -0.45,
      squash: 0,
      headTilt: -0.02,
      shoulderShift: 2.6,
      guardBrace: 0,
      coatLag: 0,
    },
    readyWeapon: { offsetX: 14, offsetY: -25, angle: 1.15 },
    stanceWidth: 1.24,
    clearancePx: 44,
    basicApproachMs: 78,
    basicRetreatMs: 215,
    basicRetreatLift: 14,
    basicHitStopMs: 32,
    basicTrajectory: {
      kind: 'thrust_linear',
      startAngle: 1.08,
      contactAngle: 1.48,
      exitAngle: 1.38,
      arcRadius: 28,
      planeTilt: 0,
      thrustReach: 18,
    },
    recoveryInertia: 0.72,
    bladeLengthPx: 32,
  },
  dagger: {
    profileId: 'wpn.dagger.v1',
    weapon: 'dagger',
    nameKo: '단검',
    readyPosture: {
      lean: 0.24,
      crouch: 5.5,
      twist: -0.25,
      squash: 0.03,
      headTilt: 0.05,
      shoulderShift: 1.2,
      guardBrace: 0,
      coatLag: 0,
    },
    readyWeapon: { offsetX: 9, offsetY: -19, angle: 0.78 },
    stanceWidth: 1.15,
    clearancePx: 25,
    basicApproachMs: 74,
    basicRetreatMs: 195,
    basicRetreatLift: 11,
    basicHitStopMs: 28,
    basicTrajectory: {
      kind: 'slash_horiz',
      startAngle: -0.45,
      contactAngle: 1.35,
      exitAngle: 1.72,
      arcRadius: 22,
      planeTilt: 0.2,
      thrustReach: 6,
    },
    recoveryInertia: 0.65,
    bladeLengthPx: 17,
  },
  mace: {
    profileId: 'wpn.mace.v1',
    weapon: 'mace',
    nameKo: '한손 둔기',
    readyPosture: {
      lean: -0.02,
      crouch: 2.2,
      twist: -0.32,
      squash: 0.02,
      headTilt: 0,
      shoulderShift: -1.0,
      guardBrace: 0,
      coatLag: 0,
    },
    readyWeapon: { offsetX: 8, offsetY: -27, angle: -0.52 },
    stanceWidth: 1.22,
    clearancePx: 34,
    basicApproachMs: 112,
    basicRetreatMs: 325,
    basicRetreatLift: 9,
    basicHitStopMs: 62,
    basicTrajectory: {
      kind: 'crush_slam',
      startAngle: -1.52,
      contactAngle: 1.32,
      exitAngle: 1.88,
      arcRadius: 36,
      planeTilt: -0.75,
      thrustReach: 2,
    },
    recoveryInertia: 1.48,
    bladeLengthPx: 27,
  },
  spear: {
    profileId: 'wpn.spear.v1',
    weapon: 'spear',
    nameKo: '양손창',
    readyPosture: {
      lean: 0.06,
      crouch: 2.4,
      twist: -0.38,
      squash: 0,
      headTilt: -0.01,
      shoulderShift: -1.5,
      guardBrace: 0,
      coatLag: 0,
    },
    readyWeapon: { offsetX: 7, offsetY: -23, angle: 1.18 },
    stanceWidth: 1.32,
    clearancePx: 54,
    basicApproachMs: 96,
    basicRetreatMs: 255,
    basicRetreatLift: 10,
    basicHitStopMs: 46,
    basicTrajectory: {
      kind: 'thrust_linear',
      startAngle: 1.05,
      contactAngle: 1.46,
      exitAngle: 1.28,
      arcRadius: 42,
      planeTilt: -0.08,
      thrustReach: 22,
    },
    recoveryInertia: 0.92,
    bladeLengthPx: 43,
  },
};

/**
 * Mastery presets (laboratory interface only — never alters authoritative progression or server timestamps).
 * Higher mastery communicates control, compactness, and precision rather than exaggerated speed or acrobatics.
 */
export const MASTERY_PRESETS: Record<MasteryPreset, MasteryMotionProfile> = {
  novice: {
    preset: 'novice',
    nameKo: '입문 (Novice)',
    prepExaggeration: 1.48,
    footworkNoise: 1.0,
    visualRecoveryScale: 1.28,
    trajectoryPrecision: 0.42,
    postureStability: 0.5,
  },
  adept: {
    preset: 'adept',
    nameKo: '숙련 (Adept)',
    prepExaggeration: 1.06,
    footworkNoise: 0.48,
    visualRecoveryScale: 1.0,
    trajectoryPrecision: 0.72,
    postureStability: 0.78,
  },
  veteran: {
    preset: 'veteran',
    nameKo: '정예 (Veteran)',
    prepExaggeration: 0.86,
    footworkNoise: 0.2,
    visualRecoveryScale: 0.84,
    trajectoryPrecision: 0.9,
    postureStability: 0.92,
  },
  master: {
    preset: 'master',
    nameKo: '달인 (Master)',
    prepExaggeration: 0.68,
    footworkNoise: 0.04,
    visualRecoveryScale: 0.7,
    trajectoryPrecision: 1.0,
    postureStability: 1.0,
  },
};

/**
 * Maps independent character attributes + mastery preset into physical motion modifiers.
 * No global speed multiplier: each attribute influences its own biomechanical channel.
 */
export function computeAttributeModifiers(
  attrs: MotionAttributes,
  masteryPreset: MasteryPreset,
): ResolvedMotionModifiers {
  const norm = (v: number) => clamp((v - 10) / 10, -0.9, 1.0); // 1 -> -0.9, 10 -> 0, 20 -> +1.0
  const mastery = MASTERY_PRESETS[masteryPreset];
  const s = norm(attrs.strength);
  const a = norm(attrs.agility);
  const r = norm(attrs.reaction);
  const e = norm(attrs.skillExecution);
  const c = norm(attrs.combination);
  const co = norm(attrs.cooperation);

  return {
    impactPower: clamp(1 + s * 0.28 + (mastery.trajectoryPrecision - 0.7) * 0.12, 0.7, 1.38),
    recoilResistance: clamp(1 + s * 0.35 + (mastery.postureStability - 0.7) * 0.22, 0.65, 1.48),
    dashSharpness: clamp(2.8 + a * 0.95, 1.8, 3.9),
    retreatAgility: clamp(1 + a * 0.28, 0.75, 1.32),
    reactionSpeed: clamp(1 + r * 0.38, 0.65, 1.45),
    prepPrecision: clamp(
      mastery.trajectoryPrecision * 0.65 + (0.7 + e * 0.3) * 0.35,
      0.35,
      1.15,
    ),
    comboContinuity: clamp(1 + c * 0.35 + (mastery.trajectoryPrecision - 0.7) * 0.2, 0.65, 1.45),
    switchSync: clamp(1 + co * 0.38, 0.65, 1.42),
    mastery,
  };
}

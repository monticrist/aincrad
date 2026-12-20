import type { WeaponType } from '@aincrad/shared';

export type Point = { x: number; y: number };

export type MonsterSprite = 'beast' | 'plant' | 'canine' | 'humanoid' | 'insect';

/** All 14 independent motion phases defined by the choreography architecture. */
export type MotionPhase =
  | 'ready'
  | 'anticipation'
  | 'weaponPrep'
  | 'activation'
  | 'acceleration'
  | 'approach'
  | 'strike'
  | 'impact'
  | 'hitStop'
  | 'followThrough'
  | 'recovery'
  | 'retreat'
  | 'landing'
  | 'transition';

export type QualityTier = 'primary' | 'nearby' | 'distant' | 'background';

export type MasteryPreset = 'novice' | 'adept' | 'veteran' | 'master';

export type PrepHitOutcome = 'continue' | 'delay' | 'cancel';

/**
 * Laboratory attribute controls (1..20 scale, default 10).
 * Explicitly presentation-only modifiers: never alter authoritative server combat timestamps.
 */
export interface MotionAttributes {
  strength: number;
  agility: number;
  reaction: number;
  skillExecution: number;
  combination: number;
  cooperation: number;
}

export interface BodyPosture {
  /** Forward (+) / backward (-) torso lean in radians */
  lean: number;
  /** Vertical center-of-gravity drop (0 = upright, + = crouched) in local px */
  crouch: number;
  /** Torso yaw/coil (-1 = coiled back, +1 = rotated through strike) */
  twist: number;
  /** Squash (+) / stretch (-) deformation factor */
  squash: number;
  /** Head tilt in radians */
  headTilt: number;
  /** Shoulder lead offset in local px */
  shoulderShift: number;
  /** Defensive guard brace intensity (0..1) */
  guardBrace: number;
  /** Secondary overlapping lag for coat/hair (-1..1) */
  coatLag: number;
}

export interface FootPlacement {
  /** Lead foot offset relative to ground center (local px) */
  leadX: number;
  leadY: number;
  /** Rear foot offset relative to ground center (local px) */
  rearX: number;
  rearY: number;
  /** Stance width multiplier */
  stanceWidth: number;
  /** Grounded contact cue for anti-sliding inspection */
  planted: 'both' | 'lead' | 'rear' | 'airborne';
}

export interface WeaponState {
  /** Hand/hilt local offset from torso pivot */
  offsetX: number;
  offsetY: number;
  /** Weapon angle in radians (0 = upright forward guard, - = drawn back, + = swung through) */
  angle: number;
  /** Extra linear thrust extension along weapon axis (local px) */
  thrustExt: number;
  /** Sword Skill illumination intensity (0..1) */
  glow: number;
  /** Illumination accent color */
  glowColor: string;
  /** Blade smear/trail opacity (0..1) */
  trailAlpha: number;
  /** Normalized progress along current swing arc (0..1) */
  arcProgress: number;
}

export interface ShadowState {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  alpha: number;
}

export type TrajectoryKind =
  | 'slash_diag'
  | 'slash_vert'
  | 'slash_horiz'
  | 'thrust_linear'
  | 'lunge_leap'
  | 'multi_chain'
  | 'crush_slam'
  | 'sweep_arc';

export interface AttackTrajectorySpec {
  kind: TrajectoryKind;
  startAngle: number;
  contactAngle: number;
  exitAngle: number;
  arcRadius: number;
  planeTilt: number;
  thrustReach: number;
}

export interface SubStrikeDef {
  /** Relative offset from previous strike finishing pose */
  entryAngle: number;
  contactAngle: number;
  exitAngle: number;
  twist: number;
  lean: number;
  thrustExt: number;
  arcSign: 1 | -1;
}

export type PrepStanceKind =
  | 'high_diagonal'
  | 'overhead_twohand'
  | 'low_hip_coil'
  | 'inline_thrust'
  | 'sprinter_crouch'
  | 'en_garde'
  | 'polearm_brace';

export interface SwordSkillMotionDef {
  motionId: string;
  skillId: string;
  nameKo: string;
  nameEn: string;
  weapon: WeaponType;
  supportedHits: number;
  prepPose: {
    stanceKind: PrepStanceKind;
    posture: Partial<BodyPosture>;
    weaponOffsetX: number;
    weaponOffsetY: number;
    weaponAngle: number;
    stanceWidth: number;
    glowColor: string;
    vulnerabilityOpen: number;
  };
  activationPose: {
    lean: number;
    crouch: number;
    twist: number;
    weaponAngle: number;
  };
  trajectory: AttackTrajectorySpec;
  subStrikes?: SubStrikeDef[];
  phases: {
    anticipationMs: number;
    accelerationMs: number;
    approachMs: number;
    strikeMs: number;
    hitStopMs: number;
    followThroughMs: number;
    recoveryMs: number;
    retreatMs: number;
    landingMs: number;
  };
  impactMarkers: {
    hitStopWeight: number;
    recoilWeight: number;
    screenImpulse: number;
  };
  movementProfile: {
    clearancePx: number;
    approachLiftApex: number;
    retreatLiftApex: number;
    lateralCurvePx: number;
    retreatToApproachRatio: number;
  };
  weaponOrientation: {
    entryAngle: number;
    contactAngle: number;
    exitAngle: number;
    tipLeadWeight: number;
  };
  recoveryPose: {
    lean: number;
    crouch: number;
    twist: number;
    weaponAngle: number;
  };
  interruptionBehavior: {
    continueRecoilAngle: number;
    delayStaggerAngle: number;
    cancelCollapseAngle: number;
    cancelDropPx: number;
  };
  transitionBehavior: {
    chainBlendMs: number;
    recoveryBlendMs: number;
  };
  vfxProfile: {
    glowColor: string;
    arcColor: string;
    sparkCount: number;
    burstScale: number;
  };
}

export interface WeaponMotionProfile {
  profileId: string;
  weapon: WeaponType;
  nameKo: string;
  readyPosture: BodyPosture;
  readyWeapon: { offsetX: number; offsetY: number; angle: number };
  stanceWidth: number;
  clearancePx: number;
  basicApproachMs: number;
  basicRetreatMs: number;
  basicRetreatLift: number;
  basicHitStopMs: number;
  basicTrajectory: AttackTrajectorySpec;
  recoveryInertia: number;
  bladeLengthPx: number;
}

export interface MasteryMotionProfile {
  preset: MasteryPreset;
  nameKo: string;
  /** Overshoot/compactness of prep posture (higher = wider/less compact) */
  prepExaggeration: number;
  /** Extra wasted footwork/bobbing */
  footworkNoise: number;
  /** Visual recovery tail multiplier (clamped within authoritative recovery window) */
  visualRecoveryScale: number;
  /** Trajectory crispness / stability (0..1) */
  trajectoryPrecision: number;
  /** Posture steadiness (reduces involuntary wobble & recoil sway) */
  postureStability: number;
}

export interface ResolvedMotionModifiers {
  /** Heavy weapon acceleration & impact crispness */
  impactPower: number;
  /** Resistance to hit recoil displacement */
  recoilResistance: number;
  /** Forward dash acceleration exponent */
  dashSharpness: number;
  /** Backstep retreat crispness & landing recovery */
  retreatAgility: number;
  /** Defensive reaction / guard snap speed */
  reactionSpeed: number;
  /** Sword Skill preparation compactness & stability */
  prepPrecision: number;
  /** Multi-hit & consecutive action transition tightness */
  comboContinuity: number;
  /** Switch crossing synchronization & overlap tightness */
  switchSync: number;
  /** Mastery profile reference */
  mastery: MasteryMotionProfile;
}

export interface ImpactMarker {
  active: boolean;
  x: number;
  y: number;
  intensity: number;
  kind: 'hit' | 'skill' | 'guard' | 'break' | 'cut';
}

export interface ActorVfxState {
  sparks: number;
  flash: number;
  slashArc: boolean;
  arcColor: string;
  glowBurst: number;
  guardRing: boolean;
  switchCall: 'offensive' | 'defensive' | null;
  cancelShatter: number;
}

export interface ActorPoseState {
  actorIndex: number;
  role: 'hunter' | 'enemy';
  name: string;
  weapon: WeaponType | null;
  sprite?: MonsterSprite;
  phase: MotionPhase;
  slotIndex: number;
  rootPos: Point;
  groundPos: Point;
  elevation: number;
  facing: 1 | -1;
  posture: BodyPosture;
  weaponState: WeaponState;
  feet: FootPlacement;
  shadow: ShadowState;
  activeSkillId: string | null;
  activeMotionId: string | null;
  /** Active Sword Skill Pre-Motion trigger stance archetype (guides two-handed/off-hand martial posture). */
  prepStance?: PrepStanceKind | null;
  /** Active attack trajectory geometry (for linear thrust lance vs diagonal/vertical/horizontal slash trail). */
  trajectoryKind?: TrajectoryKind | null;
  prepProgress: number;
  prepOutcome: PrepHitOutcome | null;
  hurtIntensity: number;
  hpFrac: number;
  down: boolean;
  impactMarker: ImpactMarker | null;
  trajectoryPoints: Point[];
  vfx: ActorVfxState;
}

export interface ActorTrackSegment {
  actorIndex: number;
  phase: MotionPhase;
  startMs: number;
  endMs: number;
  label: string;
  skillId?: string;
  outcome?: PrepHitOutcome;
}

export interface ChoreographyFrame {
  timeMs: number;
  presentationTimeMs: number;
  timeScale: number;
  hitStopActive: boolean;
  actors: ActorPoseState[];
  formationSlots: number[];
  activeEventCount: number;
  telegraph: {
    from: Point;
    to: Point;
    progress: number;
    broken: boolean;
    targetActor: number;
    ability: string | null;
  } | null;
  banner: { text: string; color: string; ageMs: number } | null;
  callout: { text: string; color: string; ageMs: number } | null;
  switchOverlay: {
    kind: 'offensive' | 'defensive';
    from: number;
    to: number;
    progress: number;
  } | null;
}

export interface FieldLayoutLike {
  x: number;
  y: number;
  rx: number;
  ry: number;
  scale: number;
  point: (u: number, v: number) => Point;
  hunter: (slot: number) => Point;
  enemy: (slot: number) => Point;
}

export interface RenderOptions {
  vfxEnabled: boolean;
  showDebugOverlay: boolean;
  qualityTier: QualityTier;
  reducedMotion: boolean;
  scene: 'meadow' | 'forest' | 'ruins';
}

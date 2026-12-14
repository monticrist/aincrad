import type { BodyPosture, FootPlacement, Point, WeaponState } from './types.ts';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function smootherstep(t: number): number {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

export function easeInPow(t: number, p = 2.4): number {
  return clamp01(t) ** p;
}

export function easeOutPow(t: number, p = 3): number {
  return 1 - (1 - clamp01(t)) ** p;
}

export function easeInOutPow(t: number, p = 2.2): number {
  const x = clamp01(t);
  return x < 0.5 ? 0.5 * (2 * x) ** p : 1 - 0.5 * (2 * (1 - x)) ** p;
}

/**
 * Explosive forward approach: crisp acceleration off the ground into sharp arrival at contact.
 * Deliberately non-symmetric compared to the slower curved retreat.
 */
export function asymmetricApproach(t: number, sharpness = 2.8): number {
  const x = clamp01(t);
  // Brief acceleration surge then direct linear arrival at 1.0
  const accel = easeInPow(x, Math.max(1.4, sharpness * 0.72));
  const snap = easeOutPow(x, Math.max(1.8, sharpness));
  return clamp01(lerp(accel, snap, x * 0.78));
}

export interface SwitchDashSample {
  /** Normalized displacement 0..1 */
  pos: number;
  /** Normalized speed 0..1 relative to peak cruise velocity */
  speedNorm: number;
  /** Explicit 4-beat kinematic stage: Hold -> Snap Accel -> Cruise -> Sharp Brake */
  stage: 'hold' | 'accel' | 'cruise' | 'brake';
}

/**
 * 4-stage trapezoidal dash kinematics for Switch-in advances:
 *   1. Hold (정지): brief coiled tension at the launch point (v = 0)
 *   2. Snap Accel (급가속): explosive ramp from 0 to peak cruise speed
 *   3. Cruise (유지): constant high-speed forward drive across the crossing zone
 *   4. Brake (정지): decisive foot-plant deceleration to 0 right into impact/guard
 *
 * Strictly C1-continuous (no position or velocity jumps -> zero teleport) while
 * giving crisp anime/martial-arts stopping power and impact punch.
 */
export function switchDashKinematics(
  t: number,
  options: { holdRatio?: number; accelRatio?: number; brakeRatio?: number } = {},
): SwitchDashSample {
  const x = clamp01(t);
  const tHold = clamp(options.holdRatio ?? 0.14, 0, 0.25);
  const dAccel = clamp(options.accelRatio ?? 0.15, 0.06, 0.3);
  const dBrake = clamp(options.brakeRatio ?? 0.16, 0.06, 0.3);
  const dCruise = Math.max(0.05, 1 - tHold - dAccel - dBrake);
  const tAccelEnd = tHold + dAccel;
  const tCruiseEnd = tAccelEnd + dCruise;
  const vMax = 1 / (0.5 * dAccel + dCruise + 0.5 * dBrake);

  if (x <= tHold) {
    return { pos: 0, speedNorm: 0, stage: 'hold' };
  }
  if (x < tAccelEnd) {
    const u = (x - tHold) / dAccel;
    return {
      pos: clamp01(0.5 * vMax * dAccel * u * u),
      speedNorm: u,
      stage: 'accel',
    };
  }
  const pAccelEnd = 0.5 * vMax * dAccel;
  if (x < tCruiseEnd) {
    return {
      pos: clamp01(pAccelEnd + vMax * (x - tAccelEnd)),
      speedNorm: 1,
      stage: 'cruise',
    };
  }
  const pCruiseEnd = pAccelEnd + vMax * dCruise;
  const u = clamp01((x - tCruiseEnd) / Math.max(0.001, 1 - tCruiseEnd));
  return {
    pos: clamp01(pCruiseEnd + vMax * (1 - tCruiseEnd) * (u - 0.5 * u * u)),
    speedNorm: 1 - u,
    stage: 'brake',
  };
}

/** Convenience scalar wrapper for `switchDashKinematics`. */
export function switchSprintProgress(t: number): number {
  return switchDashKinematics(t).pos;
}

/**
 * Knockback-pushoff horizontal retreat curve for outgoing Switch disengagement:
 * decisive push-off from the clash, gliding deceleration, weighty inertia-bracing landing.
 */
export function switchRetreatX(t: number, agility = 1): number {
  const x = clamp01(t);
  const airRatio = clamp(0.82 - (agility - 1) * 0.05, 0.74, 0.86);
  if (x >= airRatio) {
    const settle = (x - airRatio) / Math.max(0.01, 1 - airRatio);
    return lerp(0.94, 1, easeOutPow(settle, 2.0));
  }
  const u = x / airRatio;
  return 0.94 * easeOutPow(u, 1.8);
}

/**
 * Controlled horizontal disengagement curve: pushes off decisively, glides through air, settles on landing.
 */
export function asymmetricRetreatX(t: number, agility = 1): number {
  const x = clamp01(t);
  // Air phase occupies first ~84% of retreat; final ~16% is landing settlement.
  const airRatio = clamp(0.84 - (agility - 1) * 0.05, 0.74, 0.88);
  if (x >= airRatio) {
    const settle = (x - airRatio) / Math.max(0.01, 1 - airRatio);
    return lerp(0.95, 1, easeOutPow(settle, 2.2));
  }
  const u = x / airRatio;
  return 0.95 * easeOutPow(u, 2.1);
}

/**
 * Independent vertical elevation arc during airborne backstep retreat.
 * Reaches apex early (~38% of air phase) to feel like an athletic push-off rather than a floating sine wave.
 */
export function asymmetricRetreatLift(t: number, apexPx: number, agility = 1): number {
  const x = clamp01(t);
  const airRatio = clamp(0.84 - (agility - 1) * 0.05, 0.74, 0.88);
  if (x <= 0 || x >= airRatio) return 0;
  const u = x / airRatio;
  // Skewed parabola: quick push-off, slightly longer gravity drop
  const skewed = u ** 0.78;
  return Math.sin(skewed * Math.PI) * apexPx;
}

/** Cushioned touchdown compression immediately after airborne landing. */
export function landingSquash(t: number, agility = 1): number {
  const x = clamp01(t);
  const airRatio = clamp(0.84 - (agility - 1) * 0.05, 0.74, 0.88);
  if (x < airRatio) return 0;
  const u = (x - airRatio) / Math.max(0.01, 1 - airRatio);
  return Math.sin(u * Math.PI) * (0.14 / clamp(agility, 0.75, 1.35));
}

/** Sharp impact recoil impulse: rises almost immediately (18 ms), settles asymmetrically. */
export function recoilImpulse(ageMs: number, durationMs = 240): number {
  if (ageMs < 0 || ageMs >= durationMs) return 0;
  const rise = 18;
  if (ageMs < rise) return easeOutPow(ageMs / rise, 2);
  const decay = (ageMs - rise) / Math.max(1, durationMs - rise);
  return (1 - clamp01(decay)) ** 2.3;
}

/** Damped stagger oscillation for disrupted preparation (Outcome B). */
export function staggerWave(ageMs: number, durationMs: number): number {
  if (ageMs < 0 || ageMs >= durationMs) return 0;
  const u = clamp01(ageMs / Math.max(1, durationMs));
  const envelope = Math.sin(Math.min(1, u * 4.5) * (Math.PI / 2)) * (1 - u) ** 1.4;
  return envelope * (0.8 + 0.2 * Math.cos(u * Math.PI * 2.5));
}

export function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

export function lerpPosture(a: BodyPosture, b: BodyPosture, t: number): BodyPosture {
  const k = clamp01(t);
  return {
    lean: lerp(a.lean, b.lean, k),
    crouch: lerp(a.crouch, b.crouch, k),
    twist: lerp(a.twist, b.twist, k),
    squash: lerp(a.squash, b.squash, k),
    headTilt: lerp(a.headTilt, b.headTilt, k),
    shoulderShift: lerp(a.shoulderShift, b.shoulderShift, k),
    guardBrace: lerp(a.guardBrace, b.guardBrace, k),
    coatLag: lerp(a.coatLag, b.coatLag, k),
  };
}

export function lerpWeapon(a: WeaponState, b: WeaponState, t: number): WeaponState {
  const k = clamp01(t);
  return {
    offsetX: lerp(a.offsetX, b.offsetX, k),
    offsetY: lerp(a.offsetY, b.offsetY, k),
    angle: lerp(a.angle, b.angle, k),
    thrustExt: lerp(a.thrustExt, b.thrustExt, k),
    glow: lerp(a.glow, b.glow, k),
    glowColor: k < 0.5 ? a.glowColor : b.glowColor,
    trailAlpha: lerp(a.trailAlpha, b.trailAlpha, k),
    arcProgress: lerp(a.arcProgress, b.arcProgress, k),
  };
}

export function lerpFeet(a: FootPlacement, b: FootPlacement, t: number): FootPlacement {
  const k = clamp01(t);
  return {
    leadX: lerp(a.leadX, b.leadX, k),
    leadY: lerp(a.leadY, b.leadY, k),
    rearX: lerp(a.rearX, b.rearX, k),
    rearY: lerp(a.rearY, b.rearY, k),
    stanceWidth: lerp(a.stanceWidth, b.stanceWidth, k),
    planted: k < 0.5 ? a.planted : b.planted,
  };
}

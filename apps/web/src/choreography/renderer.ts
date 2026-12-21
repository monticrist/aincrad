import type { WeaponType } from '@aincrad/shared';
import { drawSpecialBlade, drawWasp, fieldLayout, makeLandscape } from '../components/game/fieldScene.ts';
import { WEAPON_PROFILES } from './profiles.ts';
import type {
  ActorPoseState,
  ChoreographyFrame,
  FieldLayoutLike,
  MonsterSprite,
  Point,
  QualityTier,
  RenderOptions,
} from './types.ts';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const COAT_COLORS = ['#296aab', '#bb5a40', '#3f8d75', '#9259ac', '#c58b38', '#445386'];
const HAIR_COLORS = ['#23354b', '#763e31', '#e1bb72', '#614457', '#374756', '#8c7b76'];

const terrainCache = new Map<'meadow' | 'forest' | 'ruins', ReturnType<typeof makeLandscape>>();

function getTerrain(scene: 'meadow' | 'forest' | 'ruins') {
  let fn = terrainCache.get(scene);
  if (!fn) {
    fn = makeLandscape(scene);
    terrainCache.set(scene, fn);
  }
  return fn;
}

function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath();
  c.fill();
}

function oval(c: Ctx, fill: string, x: number, y: number, w: number, h: number, tilt = 0) {
  c.beginPath();
  c.ellipse(x, y, Math.max(0.5, w), Math.max(0.5, h), tilt, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

function line(c: Ctx, color: string, width: number, ...xy: number[]) {
  c.beginPath();
  c.lineWidth = width;
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.stroke();
}

function hpColor(frac: number): string {
  return frac <= 0.25 ? '#ff5252' : frac <= 0.5 ? '#ff9f43' : '#3ee67c';
}

function drawGroundRing(c: Ctx, p: Point, scale: number, color: string, radius: number, dashed = false) {
  c.save();
  if (dashed) c.setLineDash([4, 3]);
  c.beginPath();
  c.ellipse(p.x, p.y, radius * scale, radius * scale * 0.43, 0, 0, TAU);
  c.fillStyle = `${color}2e`;
  c.fill();
  c.lineWidth = 1.7;
  c.strokeStyle = color;
  c.stroke();
  c.restore();
}

function drawWeaponGeometry(
  c: Ctx,
  weapon: WeaponType | null,
  glow: number,
  glowColor: string,
  vfxEnabled: boolean,
  quality: QualityTier,
  prepProgress: number,
  timeMs: number,
) {
  const wp = weapon ? WEAPON_PROFILES[weapon] : WEAPON_PROFILES.oneHandedSword;
  const len = wp.bladeLengthPx;
  const tipX = len * 0.65;
  const tipY = -len;
  const showGlow = vfxEnabled && glow > 0.04 && (quality === 'primary' || quality === 'nearby');

  // 1. Wide Outer Luminous Bloom Aura (unmistakable SAO Sword Skill recognition light)
  if (showGlow) {
    const pulse = 0.92 + 0.08 * Math.sin(timeMs / 44);
    const g = Math.min(1, glow * pulse);
    c.save();
    c.shadowColor = glowColor;
    c.shadowBlur = (quality === 'primary' ? 16 : 9) * g;
    c.globalAlpha = g * (quality === 'primary' ? 0.62 : 0.42);
    line(c, glowColor, weapon === 'rapier' ? 9.5 : 13.5, 1, -2, tipX * 1.04, tipY * 1.04);
    c.shadowBlur = 0;
    c.globalAlpha = g * 0.88;
    line(c, glowColor, weapon === 'rapier' ? 5.2 : 7.0, 1.5, -2.5, tipX * 1.02, tipY * 1.02);
    c.restore();
  }

  // 2. Weapon shaft / spine (always clearly visible even with VFX disabled)
  if (drawSpecialBlade(c, weapon, tipX, tipY, showGlow ? glowColor : '#edf5ff')) {
    // Continue with the shared pre-motion glow.
  } else if (weapon === 'mace') {
    line(c, '#4c3e35', 3.4, -3, 6, len * 0.56, -len * 0.82);
    poly(c, showGlow ? glowColor : '#d4ddea', 9, -23, 13, -34, 24, -34, 27, -25, 21, -18);
    poly(c, '#6c7c96', 9, -23, 19, -28, 24, -34, 27, -25, 21, -18);
    if (showGlow) {
      c.save();
      c.shadowColor = glowColor;
      c.shadowBlur = 14 * glow;
      c.globalAlpha = glow * 0.8;
      oval(c, glowColor, 18, -28, 10.5, 10.5);
      c.globalAlpha = glow * 0.92;
      oval(c, '#ffffff', 18, -28, 5, 5);
      c.restore();
    }
  } else if (weapon === 'spear') {
    // Long rear polearm haft extending behind the hand for unmistakable silhouette
    line(c, '#5d4939', 3.0, -14, 21, tipX * 0.72, tipY * 0.72);
    poly(
      c,
      showGlow ? '#ffffff' : '#eef6ff',
      tipX * 0.68,
      tipY * 0.68,
      tipX * 0.76 - 3,
      tipY * 0.76 - 2,
      tipX * 1.04,
      tipY * 1.04,
      tipX * 0.76 + 3,
      tipY * 0.76 + 2,
    );
    line(c, '#d5993b', 2.4, tipX * 0.64 - 2, tipY * 0.64 + 1, tipX * 0.72 + 2, tipY * 0.72 - 1);
  } else if (weapon === 'rapier') {
    // Narrow fencing blade + swept cup guard
    line(c, '#36465b', 2.2, -3, 5, tipX, tipY);
    line(c, showGlow ? '#ffffff' : '#f7fcff', 1.8, 2, -3, tipX, tipY);
    c.beginPath();
    c.arc(1.5, -2.5, 4.2, -0.5, 2.2);
    c.strokeStyle = '#d8a657';
    c.lineWidth = 2.0;
    c.stroke();
  } else if (weapon === 'dagger') {
    // Compact broad stealth blade
    line(c, '#2d3a4b', 3.2, -2, 3, tipX, tipY);
    poly(
      c,
      showGlow ? '#ffffff' : '#e8f5ff',
      1,
      -2,
      tipX + 2,
      tipY,
      tipX - 3,
      tipY + 5,
      -1,
      1,
    );
    line(c, '#c99342', 2.2, -3, -3, 4, 2);
  } else {
    // Default: One-Handed Sword (balanced knight blade + bronze crossguard)
    line(c, '#36465b', 3.4, -4, 6, tipX, tipY);
    line(c, showGlow ? '#ffffff' : '#f5fbff', 3.0, 2.5, -3.5, tipX, tipY);
    line(c, '#d5993b', 2.8, -3, -7, 8, -0.5);
  }

  // 3. Incandescent Core, Crossguard System-Lock Flare & Converging Energy Motes during Pre-Motion
  if (showGlow) {
    c.save();
    // White-hot centerline core along the blade
    c.globalAlpha = Math.min(1, glow * 0.96);
    line(c, '#ffffff', weapon === 'rapier' ? 2.0 : 2.8, 2, -3, tipX, tipY);

    // System-Lock 4-point star glint + subtle lock ring at hilt/blade-base when Pre-Motion is armed
    if (prepProgress > 0.05) {
      const glintR = (6 + 5 * Math.sin(timeMs / 55)) * glow;
      const gx = tipX * 0.22;
      const gy = tipY * 0.22;
      c.globalAlpha = glow * 0.92;
      line(c, '#ffffff', 1.8, gx - glintR, gy, gx + glintR, gy);
      line(c, '#ffffff', 1.8, gx, gy - glintR, gx, gy + glintR);
      c.strokeStyle = glowColor;
      c.lineWidth = 1.6;
      c.globalAlpha = glow * 0.72;
      c.beginPath();
      c.arc(gx, gy, (4.5 + 3.5 * (1 - (prepProgress % 0.35) / 0.35)), 0, TAU);
      c.stroke();

      // Primary LOD: crisp converging light motes racing toward the glowing blade tip
      if (quality === 'primary') {
        for (let m = 0; m < 3; m++) {
          const frac = ((timeMs / 260 + m * 0.33) % 1);
          const mx = tipX * (0.15 + 0.85 * frac) + Math.sin(frac * TAU + m * 2.1) * (4 * (1 - frac));
          const my = tipY * (0.15 + 0.85 * frac) + Math.cos(frac * TAU + m * 2.1) * (4 * (1 - frac));
          c.globalAlpha = glow * Math.sin(frac * Math.PI) * 0.9;
          oval(c, m === 0 ? '#ffffff' : glowColor, mx, my, 2.1, 2.1);
        }
      }
    }
    c.restore();
  }
}

function drawArticulatedHunter(
  c: Ctx,
  actor: ActorPoseState,
  scale: number,
  options: RenderOptions,
  timeMs: number,
) {
  const { qualityTier, vfxEnabled } = options;
  const { groundPos, elevation, posture, weaponState, feet, shadow } = actor;
  const coat = COAT_COLORS[actor.actorIndex % COAT_COLORS.length]!;
  const hair = HAIR_COLORS[actor.actorIndex % HAIR_COLORS.length]!;

  // Background LOD: compact schematic marker
  if (qualityTier === 'background') {
    drawGroundRing(c, groundPos, scale, actor.prepProgress > 0 ? '#7befff' : '#d8a657', 13);
    oval(c, coat, groundPos.x, groundPos.y - 16 * scale, 8 * scale, 12 * scale);
    drawLabel(c, groundPos, actor.name, actor.hpFrac, false, actor.prepProgress, scale);
    return;
  }

  // 1. Anchored Ground Ring & Grounded Shadow (never float with elevation!)
  const ringColor = actor.prepOutcome === 'cancel'
    ? '#ff7d47'
    : actor.vfx.guardRing
      ? '#6fe3ff'
      : actor.prepProgress > 0
        ? weaponState.glowColor
        : actor.actorIndex === 0
          ? '#ffcc4b'
          : '#c6efff';
  drawGroundRing(c, groundPos, scale, ringColor, 19, actor.phase === 'recovery');

  c.save();
  c.globalAlpha = shadow.alpha;
  oval(c, '#1c2b35', shadow.x, shadow.y, shadow.radiusX * scale, shadow.radiusY * scale);
  c.restore();

  // 2. Character Articulated Rig in Local Space
  c.save();
  c.translate(groundPos.x, groundPos.y);
  c.scale(actor.facing * scale, scale);

  if (actor.down) {
    c.rotate(-1.25);
    c.scale(0.68, 0.68);
    c.globalAlpha = 0.55;
  }

  const bodyLift = elevation;
  const crouch = posture.crouch;
  c.translate(0, -bodyLift);
  c.scale(1 + posture.squash, 1 - posture.squash);

  // Hip anchor lowers with crouch; feet remain grounded unless airborne
  const hipX = posture.lean * 6;
  const hipY = -18 + crouch * 0.85;
  const leadKneeX = (hipX + feet.leadX) * 0.55 + 3.2;
  const leadKneeY = (hipY + feet.leadY) * 0.52 - 1;
  const rearKneeX = (hipX + feet.rearX) * 0.55 + 1.4;
  const rearKneeY = (hipY + feet.rearY) * 0.52;

  // Rear leg + boot
  line(c, '#1c283d', 5.8, hipX - 2, hipY, rearKneeX, rearKneeY, feet.rearX, feet.rearY);
  line(c, '#3e2d29', 5.0, feet.rearX, feet.rearY - 3, feet.rearX, feet.rearY, feet.rearX + 4, feet.rearY - 1);
  if (qualityTier === 'primary') {
    line(c, '#c2a273', 1.4, feet.rearX - 2, feet.rearY - 4, feet.rearX + 2, feet.rearY - 4);
  }

  // Lead leg + boot
  line(c, '#25344f', 6.0, hipX + 2, hipY, leadKneeX, leadKneeY, feet.leadX, feet.leadY);
  line(c, '#4b3732', 5.2, feet.leadX, feet.leadY - 3, feet.leadX, feet.leadY, feet.leadX + 4.5, feet.leadY - 1);
  if (qualityTier === 'primary') {
    line(c, '#c2a273', 1.4, feet.leadX - 2, feet.leadY - 4, feet.leadX + 2, feet.leadY - 4);
  }

  // Upper body pivot around hip
  c.save();
  c.translate(hipX, hipY);
  c.rotate(posture.lean);

  const twistPx = posture.twist * 4.5;
  const coatTrail = posture.coatLag * 9;

  // Shoulder & sword arm anchor (computed first so two-handed stances can grip the hilt/haft)
  const shoulderX = -5 + posture.shoulderShift + twistPx * 0.35;
  const shoulderY = -12;
  const hiltX = weaponState.offsetX + twistPx * 0.45 + weaponState.thrustExt * Math.sin(weaponState.angle);
  const hiltY = weaponState.offsetY + 18 - weaponState.thrustExt * Math.cos(weaponState.angle) * 0.55;

  // Far/off-hand arm: explicitly expresses each Sword Skill's Pre-Motion trigger stance
  let offShoulderX = 4 + twistPx * 0.2;
  let offShoulderY = -13;
  let offElbowX = 9 + twistPx * 0.35;
  let offElbowY = -7;
  let offHandX = 11 + twistPx * 0.5 + (posture.guardBrace > 0 ? 5 : 0);
  let offHandY = -7 - posture.guardBrace * 6;

  if (actor.prepStance && posture.guardBrace < 0.25) {
    switch (actor.prepStance) {
      case 'overhead_twohand':
        // Both hands lock onto the raised hilt high above the head (Vertical / Vertical Arc / Mace)
        offElbowX = (offShoulderX + hiltX) * 0.5 + 4;
        offElbowY = (offShoulderY + hiltY) * 0.5 - 2;
        offHandX = hiltX + 1.5;
        offHandY = hiltY + 2;
        break;
      case 'high_diagonal':
        // Lead arm sights toward target while sword arm cocks high behind shoulder (Slant)
        offElbowX = 12;
        offElbowY = -10;
        offHandX = 18;
        offHandY = -13;
        break;
      case 'low_hip_coil':
        // Low horizontal draw across hip; off-hand braces forward-low for rotational snap (Horizontal)
        offElbowX = 10;
        offElbowY = -5;
        offHandX = 15;
        offHandY = -3;
        break;
      case 'inline_thrust':
        // Deep horizontal cock behind hip; off-hand aims straight along the kill line (Vorpal Strike)
        offElbowX = 11;
        offElbowY = -9;
        offHandX = 19;
        offHandY = -10;
        break;
      case 'sprinter_crouch':
        // Sprinter launch crouch: off-hand drops low ahead of lead knee (Sonic Leap / Rage Spike)
        offElbowX = 9;
        offElbowY = -3;
        offHandX = 15;
        offHandY = 2;
        break;
      case 'en_garde':
        // Classic fencing en-garde: rear hand lifts gracefully behind for balance (Linear)
        offShoulderX = -4;
        offElbowX = -11;
        offElbowY = -17;
        offHandX = -14;
        offHandY = -24;
        break;
      case 'polearm_brace':
        // Both hands anchored wide along the spear haft (Spear Line Thrust)
        offElbowX = 9;
        offElbowY = -7;
        offHandX = hiltX + 9;
        offHandY = hiltY - 2;
        break;
    }
  }
  if (actor.weapon === 'greatsword' || actor.weapon === 'battleAxe' || actor.weapon === 'scythe' || actor.weapon === 'katana') {
    const grip = actor.weapon === 'scythe' || actor.weapon === 'battleAxe' ? 13 : 8;
    offHandX = hiltX - grip * Math.sin(weaponState.angle + 0.576);
    offHandY = hiltY + grip * Math.cos(weaponState.angle + 0.576);
    offElbowX = (offHandX + offShoulderX) / 2 - 4;
    offElbowY = (offHandY + offShoulderY) / 2 + 6;
  }
  line(c, '#223147', 5.2, offShoulderX, offShoulderY, offElbowX, offElbowY, offHandX, offHandY);

  // Coat tail with secondary overlapping lag
  poly(
    c,
    '#1b2a42',
    -9,
    -15,
    4 + twistPx * 0.3,
    -14,
    0,
    5,
    -16 - coatTrail,
    7,
    -10 - coatTrail * 0.5,
    -4,
  );
  poly(
    c,
    coat,
    -8,
    -15,
    3 + twistPx * 0.3,
    -14,
    -1,
    3,
    -15 - coatTrail,
    5,
    -10 - coatTrail * 0.5,
    -4,
  );
  if (qualityTier === 'primary') {
    line(c, '#f2c578', 1.4, -13 - coatTrail * 0.85, 3, -3, 1);
  }

  // Torso tunic & chest plate
  poly(c, '#192d47', -9 + twistPx * 0.2, -17, 7 + twistPx * 0.4, -18, 9, 3, -9, 5);
  if (qualityTier !== 'distant') {
    poly(c, '#7998af', -7 + twistPx * 0.2, -15, 6 + twistPx * 0.4, -17, 7, -3, 1, 0, -8, -3);
    poly(c, '#eff7fd', -6 + twistPx * 0.2, -15, 7 + twistPx * 0.4, -17, 8, -11, 2, -8, -7, -10);
    line(c, '#854c32', 3, -7, -2, 8, -4);
  }

  // Sword arm reaching to weapon hilt anchor
  const elbowX = (shoulderX + hiltX) * 0.5 - 2;
  const elbowY = (shoulderY + hiltY) * 0.5 + 3.5;

  line(c, '#344052', 5.6, shoulderX, shoulderY, elbowX, elbowY, hiltX, hiltY);
  if (qualityTier !== 'distant') oval(c, '#d7e2ed', shoulderX, shoulderY, 5, 4);

  // Weapon rig
  c.save();
  c.translate(hiltX, hiltY);
  c.rotate(weaponState.angle);
  drawWeaponGeometry(
    c,
    actor.weapon,
    weaponState.glow,
    weaponState.glowColor,
    vfxEnabled,
    qualityTier,
    actor.prepProgress,
    timeMs,
  );
  // System-Assist Activation Burst flare right as locked Pre-Motion snaps into high-speed execution
  if (
    vfxEnabled
    && actor.vfx.glowBurst > 0.1
    && (actor.phase === 'weaponPrep' || actor.phase === 'activation' || actor.phase === 'acceleration')
    && qualityTier !== 'distant'
  ) {
    const b = actor.vfx.glowBurst;
    c.save();
    c.shadowColor = weaponState.glowColor;
    c.shadowBlur = 14 * b;
    c.strokeStyle = weaponState.glowColor;
    c.lineWidth = 2.2;
    c.globalAlpha = b * 0.85;
    c.beginPath();
    c.arc(4, -6, 9 + 12 * b, 0, TAU);
    c.stroke();
    c.globalAlpha = b * 0.95;
    const flare = 12 + 12 * b;
    line(c, '#ffffff', 2.0, 4 - flare, -6, 4 + flare, -6);
    line(c, '#ffffff', 2.0, 4, -6 - flare * 0.7, 4, -6 + flare * 0.7);
    c.restore();
  }
  c.restore();

  // Head & hair
  c.save();
  c.translate(2 + twistPx * 0.2, -23);
  c.rotate(posture.headTilt);
  oval(c, '#edbb94', 0, 0, 9.2, 9.6);
  oval(c, '#322d39', -3, -4, 10.6, 9.6);
  poly(
    c,
    hair,
    -14,
    -6,
    -10,
    -10,
    -12,
    -13,
    -4,
    -12,
    0,
    -16,
    8,
    -11,
    12,
    -5,
    6,
    -6,
    2,
    3,
    0,
    0,
    -3,
    8,
    -8,
    4,
    -12,
    7,
  );
  if (qualityTier === 'primary') {
    line(c, '#ffffff53', 1.5, -10, -8, -4, -10, 3, -9);
    line(c, '#ffc357', 2.8, -11, 6, 0, 7, 5, 5);
  }
  c.restore();

  // Defensive Switch / Guard brace visual shield arc (VFX enabled)
  if (vfxEnabled && (actor.vfx.guardRing || posture.guardBrace > 0.35)) {
    c.save();
    c.strokeStyle = '#7de8ff';
    c.lineWidth = 3;
    c.globalAlpha = 0.72 * Math.max(posture.guardBrace, 0.5);
    c.beginPath();
    c.arc(12, -12, 22, -1.0, 1.0);
    c.stroke();
    c.restore();
  }

  // Hurt tint flash
  if (actor.hurtIntensity > 0.05) {
    c.save();
    c.globalAlpha = actor.hurtIntensity * 0.52;
    oval(c, '#ffb1a4', 0, -10, 15, 25);
    c.restore();
  }

  c.restore(); // upper body
  c.restore(); // local space

  // 3. Optional VFX: Trajectory-Accurate System-Assist Slash/Thrust Trail, Cancel Shatter, Sparks
  if (vfxEnabled && qualityTier !== 'distant') {
    if (actor.vfx.slashArc) {
      c.save();
      const dir = actor.facing;
      const ox = actor.rootPos.x;
      const oy = actor.rootPos.y - 24 * scale;
      const isSkill = Boolean(actor.activeSkillId);
      const traj = actor.trajectoryKind ?? 'slash_diag';
      c.shadowColor = actor.vfx.arcColor;
      c.shadowBlur = isSkill ? 14 : 6;

      if (traj === 'thrust_linear') {
        // Blazing linear piercing lance (Vorpal Strike crimson double-reach, Linear needle, Rage Spike)
        const lanceLen = (actor.activeSkillId === 'vorpalStrike' ? 78 : 54) * scale;
        c.globalAlpha = 0.72;
        poly(
          c,
          actor.vfx.arcColor,
          ox + 6 * dir * scale,
          oy - 8 * scale,
          ox + lanceLen * dir,
          oy,
          ox + 6 * dir * scale,
          oy + 8 * scale,
        );
        c.globalAlpha = 0.96;
        line(c, '#ffffff', isSkill ? 3.2 : 2.0, ox + 4 * dir * scale, oy, ox + lanceLen * dir, oy);
      } else if (traj === 'slash_horiz') {
        // Wide horizontal sweeping crescent
        c.strokeStyle = actor.vfx.arcColor;
        c.lineWidth = isSkill ? 6.5 : 3.0;
        c.globalAlpha = 0.85;
        c.beginPath();
        c.ellipse(ox + 22 * dir * scale, oy + 2 * scale, 40 * scale, 13 * scale, 0, -0.85, 0.95);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = isSkill ? 2.4 : 1.2;
        c.globalAlpha = 0.92;
        c.stroke();
      } else if (traj === 'slash_vert' || traj === 'lunge_leap' || traj === 'crush_slam') {
        // Dramatic overhead-to-ground vertical cleave arc
        c.strokeStyle = actor.vfx.arcColor;
        c.lineWidth = isSkill ? 6.8 : 3.2;
        c.globalAlpha = 0.86;
        c.beginPath();
        c.arc(ox + 20 * dir * scale, oy - 4 * scale, 35 * scale, -1.95, 0.95);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = isSkill ? 2.5 : 1.2;
        c.globalAlpha = 0.92;
        c.stroke();
      } else {
        // Crisp diagonal / multi-chain Sword Skill arc
        c.strokeStyle = actor.vfx.arcColor;
        c.lineWidth = isSkill ? 6.0 : 2.8;
        c.globalAlpha = 0.84;
        c.beginPath();
        c.arc(ox + 26 * dir * scale, oy - 2 * scale, 32 * scale, -2.15, 0.82);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = isSkill ? 2.2 : 1.1;
        c.globalAlpha = 0.9;
        c.stroke();
      }
      c.restore();
    }
    if (actor.vfx.cancelShatter > 0.05) {
      c.save();
      c.globalAlpha = actor.vfx.cancelShatter * 0.9;
      c.strokeStyle = weaponState.glowColor;
      c.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.4;
        const r0 = (1 - actor.vfx.cancelShatter) * 26 * scale + 6 * scale;
        const r1 = r0 + 10 * scale;
        const ox = actor.rootPos.x + 6 * scale;
        const oy = actor.rootPos.y - 28 * scale;
        line(c, weaponState.glowColor, 2, ox + Math.cos(a) * r0, oy + Math.sin(a) * r0, ox + Math.cos(a) * r1, oy + Math.sin(a) * r1);
      }
      c.restore();
    }
    if (actor.vfx.sparks > 0.05 && actor.impactMarker) {
      c.save();
      c.globalAlpha = actor.vfx.sparks;
      const n = qualityTier === 'primary' ? 8 : 4;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + 0.25;
        const len = (10 + (1 - actor.vfx.sparks) * 18) * scale;
        line(
          c,
          actor.impactMarker.kind === 'guard' ? '#8bf0ff' : '#ffd87a',
          2,
          actor.impactMarker.x,
          actor.impactMarker.y,
          actor.impactMarker.x + Math.cos(a) * len,
          actor.impactMarker.y + Math.sin(a) * len,
        );
      }
      c.restore();
    }
  }

  // 4. Nameplate, HP Bar & Preparation Progress Meter
  drawLabel(c, { x: groundPos.x, y: groundPos.y - elevation * scale }, actor.name, actor.hpFrac, false, actor.prepProgress, scale);
}

function drawArticulatedEnemy(
  c: Ctx,
  actor: ActorPoseState,
  scale: number,
  options: RenderOptions,
) {
  const { qualityTier } = options;
  const sprite: MonsterSprite = actor.sprite ?? 'beast';
  const { groundPos, elevation, posture, shadow } = actor;

  if (qualityTier === 'background') {
    drawGroundRing(c, groundPos, scale, '#fe7455', 16);
    oval(c, '#834837', groundPos.x, groundPos.y - 16 * scale, 13 * scale, 10 * scale);
    drawLabel(c, groundPos, actor.name, actor.hpFrac, true, actor.prepProgress, scale);
    return;
  }

  drawGroundRing(c, groundPos, scale, '#fe7455', 25, actor.phase === 'recovery');
  c.save();
  c.globalAlpha = shadow.alpha;
  oval(c, '#212b38', shadow.x, shadow.y, shadow.radiusX * scale, shadow.radiusY * scale);
  c.restore();

  c.save();
  c.translate(groundPos.x, groundPos.y);
  c.scale(scale, scale);
  if (actor.down) c.globalAlpha = 0.25;
  c.translate(0, -elevation + posture.crouch * 0.5);
  c.rotate(posture.lean);
  c.scale(1 + posture.squash, 1 - posture.squash);

  if (sprite === 'insect') {
    drawWasp(c);
  } else if (sprite === 'plant') {
    for (const side of [-1, 1]) {
      oval(c, '#225b47', side * 10, -9, 18, 6, -side * 0.47);
      line(c, '#377f56', 5, 0, -3, side * 3, -25, -4, -36);
    }
    oval(c, '#ad3a50', -5, -42, 17, 19, 0.35);
    oval(c, '#512543', -10, -48, 15, 8, 0.44);
    line(c, '#ffcb83', 3, -23, -50, -10, -42, 0, -42);
    oval(c, '#f1866a', 1, -34, 4, 3);
  } else if (sprite === 'humanoid') {
    line(c, '#333348', 7, -8, 0, -8, -16, 8, -18, 13, 0);
    poly(c, '#663c36', -14, -37, 10, -34, 13, -13, -8, -11);
    poly(c, '#677481', -15, -30, 6, -34, 14, -23, -3, -16, -13, -18);
    line(c, '#635049', 5, -16, -14, -26, -40);
    poly(c, '#c2c4be', -35, -38, -20, -45, -15, -37, -30, -30);
    oval(c, '#a46444', -4, -42, 12, 12);
    poly(c, '#894936', -9, -48, -19, -59, 2, -50, 11, -61, 7, -43);
    oval(c, '#ffd07f', -10, -43, 2, 1.5);
  } else {
    const wolf = sprite === 'canine';
    const coat = wolf ? '#536983' : '#834837';
    const dark = wolf ? '#344358' : '#492e30';
    const lit = wolf ? '#93a6b9' : '#b46b46';
    for (const i of [-1, 1]) {
      for (const side of [-1, 1]) {
        const x = i * 14 + side * 3;
        line(c, dark, 5, x, -17, x, -5, x - 2, -2);
      }
    }
    line(c, dark, wolf ? 6 : 2, 17, -19, 27, -22, 30, wolf ? -30 : -19);
    oval(c, dark, 2, -19, 23, wolf ? 10 : 15);
    oval(c, coat, 4, -23, 22, wolf ? 10 : 14);
    poly(c, lit, -16, -27, -16, -38, -10, -34, -8, -41, 3, -35, 13, -35, 21, -30, 10, -30, -2, -24);
    oval(c, coat, -15, -21, 13, 14, -0.5);
    poly(c, dark, -24, -26, -29, wolf ? -45 : -35, -17, -30, -5, -29, -2, wolf ? -46 : -36, 0, -22, -13, -15, -19, -12, -27, -18);
    poly(c, lit, -22, -28, -14, -29, -7, -23, -19, -21);
    oval(c, wolf ? '#d5d4cc' : '#ab7363', -23, -15, 8, 6);
    oval(c, dark, -27, -16, 4.3, 3);
    line(c, '#ffca76', 2.3, -19, -21, -15, -23);
    if (!wolf) poly(c, '#fff6d1', -19, -10, -11, -15, -12, -21, -16, -16, -23, -14);
  }

  if (actor.hurtIntensity > 0.08) {
    c.save();
    c.globalAlpha = actor.hurtIntensity * 0.6;
    oval(c, '#ffefbf', -1, -22, 26, 18);
    c.restore();
  }
  c.restore();

  drawLabel(c, { x: groundPos.x, y: groundPos.y - elevation * scale }, actor.name, actor.hpFrac, true, actor.prepProgress, scale);
}

function drawLabel(
  c: Ctx,
  at: Point,
  name: string,
  hpFrac: number,
  enemy: boolean,
  prepProgress: number,
  scale: number,
) {
  const y = Math.max(18, at.y - (enemy ? 55 : 66) * scale);
  const w = Math.round(46 * scale);
  c.save();
  c.font = '700 11px Pretendard, sans-serif';
  c.textAlign = 'center';
  c.strokeStyle = '#142635';
  c.lineWidth = 3;
  c.lineJoin = 'round';
  c.strokeText(name, at.x, y - 5);
  c.fillStyle = '#fffdf3';
  c.fillText(name, at.x, y - 5);

  c.fillStyle = '#1d2e40';
  c.fillRect(at.x - w / 2 - 1, y - 1, w + 2, 6);
  c.fillStyle = enemy ? '#ff7770' : hpColor(hpFrac);
  c.fillRect(at.x - w / 2, y, w * Math.max(0, hpFrac), 4);

  if (prepProgress > 0.01) {
    c.fillStyle = '#142635';
    c.fillRect(at.x - w / 2 - 1, y + 6, w + 2, 4);
    c.fillStyle = enemy ? '#ffcd43' : '#7befff';
    c.fillRect(at.x - w / 2, y + 7, w * Math.min(1, prepProgress), 2);
  }
  c.restore();
}

function drawDebugOverlays(c: Ctx, frame: ChoreographyFrame, layout: FieldLayoutLike) {
  const scale = layout.scale;
  c.save();
  // Formation slot markers
  for (let slot = 0; slot < 4; slot++) {
    const pt = layout.hunter(slot);
    c.strokeStyle = '#ffffff44';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(pt.x, pt.y, 4, 0, TAU);
    c.stroke();
    c.fillStyle = '#ffffffaa';
    c.font = '600 9px monospace';
    c.textAlign = 'center';
    c.fillText(`S${slot}`, pt.x, pt.y + 12);
  }

  for (const a of frame.actors) {
    // Trajectory curve
    if (a.trajectoryPoints.length > 1) {
      c.strokeStyle = a.activeSkillId ? '#7befffbb' : '#ffe082aa';
      c.lineWidth = 1.6;
      c.setLineDash([4, 3]);
      c.beginPath();
      a.trajectoryPoints.forEach((pt, idx) => {
        if (idx === 0) c.moveTo(pt.x, pt.y);
        else c.lineTo(pt.x, pt.y);
      });
      c.stroke();
      c.setLineDash([]);
    }

    // Ground vs Elevation line
    if (a.elevation > 0.5) {
      line(c, '#6be585cc', 1.5, a.groundPos.x, a.groundPos.y, a.rootPos.x, a.rootPos.y);
    }

    // Foot plant dots
    if (a.role === 'hunter') {
      const leadPt = { x: a.groundPos.x + a.feet.leadX * scale, y: a.groundPos.y + a.feet.leadY * scale };
      const rearPt = { x: a.groundPos.x + a.feet.rearX * scale, y: a.groundPos.y + a.feet.rearY * scale };
      const footCol = a.feet.planted === 'airborne' ? '#ffb74d' : '#6be585';
      oval(c, footCol, leadPt.x, leadPt.y, 2.5, 2.5);
      oval(c, footCol, rearPt.x, rearPt.y, 2.5, 2.5);
    }

    // Impact marker ring
    if (a.impactMarker?.active) {
      c.strokeStyle = a.impactMarker.kind === 'cut' ? '#ff6b6b' : '#ffd54f';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(a.impactMarker.x, a.impactMarker.y, 12 * scale, 0, TAU);
      c.stroke();
    }

    // Phase badge under feet
    c.fillStyle = '#0e1822cc';
    c.fillRect(a.groundPos.x - 32, a.groundPos.y + 8, 64, 13);
    c.fillStyle = '#e7edf4';
    c.font = '600 9px monospace';
    c.textAlign = 'center';
    c.fillText(a.phase, a.groundPos.x, a.groundPos.y + 17);
  }
  c.restore();
}

/**
 * Render one deterministic ChoreographyFrame using SAO Rising's existing 2.5D landscape & projection.
 */
export function renderChoreographyFrame(
  ctx: Ctx,
  width: number,
  height: number,
  frame: ChoreographyFrame,
  options: RenderOptions,
): FieldLayoutLike {
  const layout = fieldLayout(width, height);
  const scale = layout.scale;

  // 1. Existing SAO Rising 2.5D landscape (reused directly from fieldScene.ts)
  if (options.qualityTier === 'background') {
    ctx.fillStyle = '#182430';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#33485c';
    ctx.beginPath();
    ctx.moveTo(layout.x - layout.rx, layout.y);
    ctx.lineTo(layout.x, layout.y - layout.ry);
    ctx.lineTo(layout.x + layout.rx, layout.y);
    ctx.lineTo(layout.x, layout.y + layout.ry);
    ctx.closePath();
    ctx.stroke();
  } else {
    const terrain = getTerrain(options.scene);
    terrain(ctx, layout, 0, 1);
  }

  // 2. Enemy Telegraph Lane (authoritative wind-up visual)
  if (frame.telegraph && !frame.telegraph.broken) {
    ctx.save();
    ctx.globalAlpha = 0.16 + frame.telegraph.progress * 0.24;
    ctx.strokeStyle = '#ff5722';
    ctx.lineWidth = 30 * scale;
    ctx.beginPath();
    ctx.moveTo(frame.telegraph.from.x, frame.telegraph.from.y);
    ctx.lineTo(frame.telegraph.to.x, frame.telegraph.to.y);
    ctx.stroke();
    ctx.restore();
    drawGroundRing(ctx, frame.telegraph.to, scale, '#ff6d3a', 24);
  }

  // 3. Switch Crossing Vector Cue (when VFX enabled)
  if (options.vfxEnabled && frame.switchOverlay && options.qualityTier !== 'background') {
    const fromA = frame.actors.find((a) => a.actorIndex === frame.switchOverlay!.from);
    const toA = frame.actors.find((a) => a.actorIndex === frame.switchOverlay!.to);
    if (fromA && toA) {
      ctx.save();
      ctx.globalAlpha = Math.sin(frame.switchOverlay.progress * Math.PI) * 0.65;
      ctx.strokeStyle = frame.switchOverlay.kind === 'defensive' ? '#70e1ff' : '#6be585';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(fromA.groundPos.x, fromA.groundPos.y);
      ctx.lineTo(toA.groundPos.x, toA.groundPos.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Depth-sorted actors by ground Y (shadow & ground position own sort order, never elevation)
  const sorted = [...frame.actors].sort((a, b) => a.groundPos.y - b.groundPos.y);
  for (const actor of sorted) {
    if (actor.role === 'enemy') drawArticulatedEnemy(ctx, actor, scale, options);
    else drawArticulatedHunter(ctx, actor, scale, options, frame.timeMs);
  }

  // 5. Optional Debug Inspection Overlay
  if (options.showDebugOverlay) {
    drawDebugOverlays(ctx, frame, layout);
  }

  // 6. Restraint HUD: Active Sword Skill Banner, Callout, Presentation Time-Scale Indicator
  ctx.save();
  if (frame.banner) {
    const k = frame.banner.ageMs / 950;
    ctx.globalAlpha = k > 0.78 ? (1 - k) / 0.22 : 1;
    ctx.font = '800 18px Pretendard, sans-serif';
    ctx.textAlign = 'left';
    ctx.strokeStyle = '#0e1621';
    ctx.lineWidth = 3;
    ctx.strokeText(frame.banner.text, 14, 28);
    ctx.fillStyle = frame.banner.color;
    ctx.fillText(frame.banner.text, 14, 28);
  }
  if (frame.callout) {
    const k = frame.callout.ageMs / 750;
    ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
    ctx.font = '800 19px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0e1621';
    ctx.lineWidth = 3.2;
    ctx.strokeText(frame.callout.text, width / 2, 48);
    ctx.fillStyle = frame.callout.color;
    ctx.fillText(frame.callout.text, width / 2, 48);
  }
  ctx.globalAlpha = 1;
  // Compact presentation telemetry pill
  ctx.fillStyle = '#111d29cc';
  ctx.fillRect(10, height - 28, 178, 20);
  ctx.fillStyle = frame.hitStopActive ? '#ffd54f' : frame.timeScale < 0.95 ? '#7befff' : '#d8e1ea';
  ctx.font = '600 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${Math.round(frame.timeMs)} ms · ${frame.timeScale.toFixed(2)}x${frame.hitStopActive ? ' HIT-STOP' : ''}`,
    16,
    height - 14,
  );
  ctx.restore();

  return layout;
}

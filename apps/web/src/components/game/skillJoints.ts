import { motionParents, SWORD_SKILL_CATALOG } from '../../choreography/catalog.ts';
import { SWORD_SKILLS, skillSpace } from '@aincrad/game-data/public';
import type { attackCycle } from './combatMotion.ts';

// Chest-local grip targets in the same units as weaponStances. The 2D lab's
// screen-space sword angles cannot be applied directly to a rotating skeleton.
function path(side:number, reach:number, height:number, pitch:number, yaw:number,
  extension:number, targetHeight:number, contactPitch:number, exitPitch:number, exitYaw:number) {
  return {side,reach,height,pitch,yaw,extension,targetHeight,contactPitch,exitPitch,exitYaw};
}
const paths:Record<string, ReturnType<typeof path>>={
  slant:              path(-11,-4,  8, -68, -92, 16,  0, -5,  46,  59),
  vertical:           path( -4, 5, 14,-126,  -5, 16, -1, -4,  60,   4),
  horizontal:         path(-12,-5, -9,  -6,-130, 16, -4,  0,   2, 110),
  rageSpike:          path( -7,-7,-10,  -9,   4, 18, -4,  0,  -3,   0),
  sonicLeap:          path( -9,-9, -5, -24,-146, 17,  2, -3,  52,  48),
  verticalArc:        path( -3, 2, 12,-151, -13, 16, -1, -6, -74, -12),
  horizontalSquare:   path(-13,-3,-12,  11,-111, 16, -1,  0,   3,-102),
  vorpalStrike:       path( -9,-9,  3,   1,  -8, 19,  2,  0,   0,   0),
  linear:             path( -5, 6, -5,  -8,   2, 18,  0,  0,   0,   2),
  rapierTwinThrust:   path( -7, 1, -1, -18,   7, 18, -3,  3,  -4,   5),
  rapierRisingPierce: path( -7, 3,-14,   9,  -3, 16,  4,-24, -49,   0),
  rapierStarSplash:   path( -8, 5,  7,  10,   5, 17,  1,  0,  -8,  -4),
  daggerVitalThrust:  path( -6,-4, -8, -16,   7, 17, -4, -7,  -3,   6),
  daggerTwinFang:     path(-11,-7,  2, -44,-129, 14, -3, -8, -52, -70),
  daggerShadowCut:    path( -9,-9,-10,  34,-162, 15, -5,-12, -59,  68),
  maceDownswing:      path( -6, 2, 11,-132,  -8, 15, -3, 11,  58,   8),
  maceShatter:        path(-11,-6,  7,-104, -62, 15, -4, 12,  51,  49),
  maceQuake:          path( -3, 4, 16,-109,   0, 13, -6, 49,  71,   0),
  spearLineThrust:    path( -5,-8, -7,  -5,   1, 10, -3,  0,   0,   0),
  spearSweep:         path(-11, 0,-10,   3,-141,  8, -7,  0,   0, 152),
  spearCharge:        path( -6,-9,-12, -14,   5, 12, -1, -3,  -3,   0),
};
// Use the same authored attack path as the motion catalogue, with individual
// reach, wind-up and lateral travel for each additional technique.
for (const skill of SWORD_SKILLS) {
  const parent = motionParents.get(skill.id);
  if (!parent) continue;
  const base = paths[parent]!;
  const space = skillSpace(skill.id);
  const lateral = space.lateral;
  const wind = Math.min(1.5, skill.startupMs / 1000);
  paths[skill.id] = { ...base, side: base.side - lateral * 3,
    reach: base.reach - wind * 4, height: base.height + (skill.power - 2) * 1.5,
    pitch: base.pitch - wind * 12, yaw: base.yaw - lateral * 14,
    extension: base.extension + (skill.reach - 1.5) * 2 };
}
const rad=Math.PI/180;

export function skillJoints(id:string|undefined, action:ReturnType<typeof attackCycle>|undefined) {
  if (!id) return null;
  const path=paths[id], def=SWORD_SKILL_CATALOG[id];
  if (!path || !def) return null;
  const pose=def.prepPose;
  const follow=action?.follow ?? 0, pull=action?.pull ?? 0, sweep=action?.sweep ?? 0;
  const beat=action?.beat ?? 0;
  const thrust=def.trajectory.kind==='thrust_linear';
  const arc=id==='verticalArc', square=id==='horizontalSquare', fang=id==='daggerTwinFang';
  const rising=id==='rapierRisingPierce', quake=id==='maceQuake';
  // Reverse from each preceding stroke rather than resetting to the initial guard.
  const side=square || fang ? sweep : 0;
  const cross=side + (square || fang ? -follow : follow);
  const star=id==='rapierStarSplash';
  const aimY=star ? Math.sin(beat*2.4)*5 : id==='rapierTwinThrust' ? beat*6 : square ? -Math.sin(beat*1.7)*5 : 0;
  const aimX=star ? Math.cos(beat*2.4)*4 : 0;
  const endPitch=path.contactPitch+(path.exitPitch-path.contactPitch)*follow;
  return {
    start:path, prepPitch:path.pitch*rad, prepYaw:path.yaw*rad,
    bend:pose.posture.crouch ?? 6, lean:(pose.posture.lean ?? 0)*14,
    twist:pose.posture.twist ?? -.75, width:pose.stanceWidth,
    reach:path.extension-(thrust ? 15*pull : 6*pull)-(thrust ? 2 : 5)*follow,
    height:path.targetHeight+aimY-(arc ? 10*sweep : fang ? 6*sweep : 0)
      +follow*(arc || fang || rising ? 9 : thrust || square || quake ? 0 : -7),
    side:-2+aimX+(arc || thrust || quake ? 0 : cross*12),
    pitch:rad*(endPitch-aimY*.95+(arc ? 68*sweep : fang ? 36*sweep : 0)),
    yaw:rad*(path.exitYaw*follow+side*(fang ? 76 : 95)+aimX*1.7),
    rotation:thrust ? .5-.7*pull : .55+cross*.64,
    press:quake ? 13 : def.weapon==='mace' ? 10 : thrust ? 9-3*pull : 7,
    jump:(motionParents.get(id) ?? id)==='sonicLeap' ? 17 : (motionParents.get(id) ?? id)==='rageSpike' ? 5 : 0,
    brace:pose.stanceKind==='overhead_twohand',
  };
}

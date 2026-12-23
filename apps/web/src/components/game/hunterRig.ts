import type { CharacterView } from '@aincrad/shared';
import { readyStance, lengths, stances, type RigWeapon } from './weaponStances.ts';
import { NPC_ADVENTURERS, type SkillMotionKind } from '@aincrad/game-data/public';
import { smooth, type attackCycle, type Pose } from './combatMotion.ts';
import type { HunterPrepVisual } from './swordSkillPrep.ts';
import { skillJoints } from './skillJoints.ts';

export type Armor = 'none' | 'clothTunic' | 'leatherCoat';
export type Cape = 'none' | 'teal' | 'red' | 'ivory';
export type Outfit = { armor: Armor; cape: Cape; stance?: number };
export const capeNames: Record<Cape,string> = { none:'없음', teal:'청록', red:'진홍', ivory:'아이보리' };
export const armorNames: Record<Armor,string> = { none:'기본 셔츠', clothTunic:'천 튜닉', leatherCoat:'레더 코트' };

export function armorLook(id: string | null | undefined): Armor {
  // only two garments are drawn: whatever is worn over the shirt that is not the starter tunic is a coat
  return !id ? 'none' : id === 'clothTunic' ? id : 'leatherCoat';
}
export function capeKey(id: string) { return 'aincrad.cape.' + id; }
export const stanceKey = (id:string,w:RigWeapon) => 'aincrad.stance.'+id+'.'+w;
export function savedStance(id:string,w:RigWeapon) {
  try {
    const index=Number(localStorage.getItem(stanceKey(id,w)));
    return stances[w][index] ? index : 0;
  } catch { return 0; }
}
export function equippedLook(c: Pick<CharacterView, 'id' | 'inventory'>): Outfit {
  const armor = armorLook(c.inventory.find(i => i.equippedSlot === 'armor')?.itemId);
  let cape: Cape = 'none';
  try {
    const saved = localStorage.getItem(capeKey(c.id));
    if (saved === 'teal' || saved === 'red' || saved === 'ivory') cape = saved;
  } catch { /* Local cosmetics are optional. */ }
  const weapon=c.inventory.find(i=>i.equippedSlot==='weapon')?.weapon?.type;
  return { armor, cape, stance:weapon ? savedStance(c.id,weapon) : 0 };
}

// Stable across changes to the party order, including crystal escapes and replay scrubs.
export function lookFor(name: string, me = false) {
  if (me) return 0;
  const plain = name.replace(/^[A-Z]\s*·\s*/, '');
  const known = NPC_ADVENTURERS.findIndex(n => n.nameKo === plain);
  if (known >= 0) return known + 1;
  let hash = 0;
  for (const ch of name) hash = (Math.imul(31, hash) + ch.charCodeAt(0)) >>> 0;
  return 1 + hash % NPC_ADVENTURERS.length;
}

export function defaultOutfit(look: number): Outfit {
  return { armor: armorLook(NPC_ADVENTURERS[look - 1]?.armor ?? 'clothTunic'), cape: 'none' };
}

export type Joint = { x: number; y: number; z: number };
export interface RigInput {
  yaw: number; time: number; look: number; weapon: RigWeapon | null;
  stance?: number; parry?: boolean;
  running?: boolean; hurt?: boolean; resting?: boolean;
  /** 0 on its feet … 1 sitting on the ground, knees drawn up and hands on them */
  sit?: number; motion?: Pose; prep?: HunterPrepVisual | null;
  combat?: boolean; travel?: number; phaseOffset?: number;
  action?: ReturnType<typeof attackCycle>; style?: SkillMotionKind | null;
  finish?: { age: number; target: {x:number;y:number}; mask:boolean };
  reduced?: boolean;
}

// Yaw zero faces the viewer. Local coordinates are lateral, height, forward.
// z is the depth used to order rigid pieces in the oblique Canvas projection.
export function sampleRig(r: RigInput) {
  const { yaw, motion, prep, weapon, finish } = r;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const clock = r.reduced ? 0 : r.time;
  const offset = r.phaseOffset ?? r.look * 1.71;
  const phase = (r.travel === undefined ? clock / 86 : r.travel * Math.PI / .87) + offset;
  const action = r.reduced ? undefined : r.action;
  const skill = skillJoints(action?.skillId ?? prep?.skillId,action);
  const guard = !!r.combat && !r.resting;
  const ready = guard && weapon ? readyStance(weapon,r.stance,r.look,r.parry) : null;
  const run = !r.reduced && r.running && !prep && !action && !r.resting && !finish && !motion?.lift;
  const stride = run ? Math.cos(phase) : 0;
  const style = r.style ?? (weapon==='spear'||weapon==='rapier'?'thrust':weapon==='mace'?'vertical':weapon==='dagger'?'horizontal':'diagonal');
  const thrust = style==='thrust'||style==='lungeThrust';
  const horizontal = style==='horizontal'||style==='rotation';
  const vertical = style==='vertical';
  const leap = style==='lungeSlash'||style==='lungeThrust';
  const cut = action?.cut ?? 0, follow = action?.follow ?? 0;
  const loaded = prep ? smooth(prep.progress*1.65) : 0;
  const weight = Math.max(loaded, action?.weight ?? 0);
  const wind = weight * (1-cut);
  const drive = weight * cut;
  const breathe = r.reduced ? 0 : Math.sin(clock/310+offset);
  const beat = r.reduced ? 0 : Math.sin(clock/193+offset*2);
  const push = motion?.reach ?? 0;
  const lift = (motion?.lift ?? 0) + (skill?.jump ?? (leap ? 6 : 0))*Math.sin(cut*Math.PI)*weight;
  const bob = run ? 3.3*stride*stride-1.8 : guard ? .85*breathe+.36*beat : breathe*.38;
  const bend = (r.resting ? 6 : run ? 3.1 : ready?.bend ?? 0)*(1-weight)
    + wind*(skill?.bend ?? (leap ? 12 : thrust || horizontal ? 9 : 6)) + drive*(skill?.press ?? (thrust ? 9 : 7)) + (r.hurt ? 2 : 0);
  const lean = (run ? 9.6+stride : ready ? ready.lean+breathe*.8 : 0)*(1-weight)
    + (motion?.lean ?? 0)*4*(1-(skill ? wind : 0)) + wind*(skill?.lean ?? (vertical ? -1 : leap ? 9 : thrust ? 5 : 2))
    + drive*(leap ? 9 : 6) - (r.hurt ? 9 : 0) + 3.4*smooth(r.sit ?? 0);
  const squash = motion?.squash ?? 0;
  const sit = smooth(r.sit ?? 0), up = 1-sit;
  function point(x: number, height: number, f: number): Joint {
    const z = f*c - x*s;
    return { x: x*c + f*s, y: -height - lift + .32*z, z };
  }
  const waistY = (28 + bob - bend - squash * 10)*up + (7+breathe*.2)*sit;
  const chestY = waistY + Math.sqrt(Math.max(100,289-(lean*.82)**2)) - squash*8;
  const shift = run ? 1.2*stride : guard ? 1.2*beat - wind*2.6 + drive*2.7 : 0;
  const waist = point(shift*.6, waistY, lean*.18);
  const chest = point(shift, chestY, lean);
  const head = point(shift, chestY + 9.6, lean + .65 + lean*.21);
  const twist = run ? stride*.75 : wind*(skill?.twist ?? -1.05) + drive*(skill?.rotation ?? (.7+follow*.46)) + (guard ? .18*beat*(1-weight) : 0);
  const swing = motion?.swing ?? 0;
  const force = finish ? smooth((finish.age+195)/195) * (1-smooth((finish.age-75)/245)) : Math.max(0,push);
  const legs = [-1,1].map(side => {
    // The contact foot travels backwards by one step while the body advances.
    const t = ((phase/(2*Math.PI)+(side>0?.5:0))%1+1)%1;
    const stance = t < .5;
    const flight = stance ? 0 : Math.sin((t-.5)*2*Math.PI);
    const liftFoot = run ? 1.9*stride*stride + flight*(10-4*Math.cos(2*Math.PI*t)) : lift*(side>0?.37:.13);
    const spread = (run ? 3.6 : (ready?.width ?? 3.6)*(1-weight)+weight*(skill ? 5.4*skill.width : (ready?.width ?? 3.6)+1.4))*up + 4.6*sit;
    const lead = weapon==='oneHandedSword' || weapon==='greatsword' ? side : -side;
    const forward = (run ? 14.8*(stance ? 1-4*t : 2*smooth(2*t-1)-1)
      : lead*((ready?.step ?? 2)+wind*1.3+drive*4) + drive*2.1)*up + (15.5+side*1.2)*sit;
    const hipF = lean*.18+stride*side*1.8;
    const hipY = waistY+side*stride;
    const ankleY = 2+liftFoot;
    // Solve the two leg segments in the sagittal plane, always bending the knee forward.
    const dy=hipY-ankleY, df=forward-hipF, d=Math.hypot(dy,df)||1;
    const arch=Math.sqrt(Math.max(.36,13.15**2-d*d*.25));
    const kneeF=(hipF+forward)*.5 + arch*dy/d;
    const kneeY=(hipY+ankleY)*.5 + arch*df/d;
    return { hip:point(side*2.8+shift*.6,hipY,hipF),
      knee:point(side*(spread*.8+arch*.22)+shift*.45,kneeY,kneeF),
      ankle:point(side*spread,ankleY,forward),
      toe:point(side*(spread+.8),ankleY-1.35-flight*2,forward+3.8-flight*1.6) };
  });
  const arms = [-1,1].map(side => {
    const armed = side < 0;
    const shoulder = point(shift+side*5.5*Math.cos(twist),chestY-1-side*wind*1.5,lean-side*5.5*Math.sin(twist));
    const pole = weapon==='spear';
    let f = armed ? pole ? 3.5 : 6.5 : 2.7;
    let out = side*(pole ? 3.5 : armed ? 7 : 8);
    let y = armed && weapon ? pole ? -12 : -10 : -14;
    if (run) {
      f = pole ? 1-stride*1.8 : 3-side*stride*12;
      y = -7-side*stride*4;
    } else if (ready) {
      f = (armed ? ready.reach : weapon==='rapier' ? -8 : 8) + .8*beat;
      y = (armed ? ready.height : weapon==='curvedSword' ? -10 : -4)+breathe*.7;
      out = armed ? ready.side : weapon==='curvedSword' && r.stance===2 ? 15 : 6.8;
    }
    if (armed && skill) {
      f=f*(1-weight)+wind*skill.start.reach+drive*skill.reach;
      y=y*(1-weight)+wind*skill.start.height+drive*skill.height;
      out=out*(1-weight)+wind*skill.start.side+drive*skill.side;
    } else if (armed) {
      const startY = thrust ? -9 : horizontal || leap ? -10 : vertical ? 14 : 5;
      const startF = vertical ? 5 : thrust ? -5 : -7;
      f += wind*(startF-f)+drive*((pole ? 10 : thrust ? 18 : 16)-f-5*follow);
      y += wind*(startY-y)+drive*(-1-y-(thrust ? 0 : horizontal ? 2 : 10)*follow);
      out += wind*((vertical ? -5 : thrust ? -7 : -12)-out)+drive*(-2-out+(thrust ? 0 : vertical ? 2 : 11)*follow);
      if (!action && !prep && push>0) { f+=force*9; y+=force*7; }
    } else {
      f+=wind*5-drive*20;
      y+=wind*2-drive*3;
    }
    if (sit) { f=f*up+9*sit; y=y*up-8.5*sit; out=out*up+side*5.4*sit; }
    const hand = point(shift+out,chestY+y,lean+f);
    const high = smooth((y+2)/10);
    const elbow = point(shift+side*(8+wind*2.8-drive*2+high*2.4),chestY+y*.45-5.2+drive*4.8+high*2,
      lean+f*.48-side*2*Math.sin(twist)-(1-drive)*(run?6:4.7)+high*11);
    return { shoulder, elbow, hand, armed };
  });
  const grip = arms[0]!.hand;
  // Tip stays attached to the right wrist throughout a rotation, including the hit-stop frame.
  const length = weapon ? lengths[weapon] : 0;
  const restPitch = run ? weapon==='spear' ? -.25 : .32 : ready?.pitch ?? -.71;
  const restAngle = run && weapon!=='spear' ? -2.67 : ready?.yaw ?? (weapon==='spear' ? .14 : -.58);
  const startPitch=thrust ? -.04 : horizontal ? -.2 : vertical ? -2.18 : leap ? -.39 : -.86;
  const startAngle=thrust ? -.08 : vertical ? -.15 : style==='rotation' ? -2.92 : -1.88;
  const pitch=restPitch*(1-weight)+wind*(skill?.prepPitch ?? startPitch)+drive*(skill?.pitch ?? (thrust ? .01 : -.08+(horizontal?.16:1.02)*follow))
    + (!action&&!prep&&!r.parry ? swing*.87 : 0);
  const azimuth=restAngle*(1-weight)+wind*(skill?.prepYaw ?? startAngle)+drive*(skill?.yaw ?? (thrust ? 0 : vertical ? .07 : (horizontal?1.76:1.16)*follow));
  const lateral=Math.sin(azimuth)*Math.cos(pitch);
  const fwd=Math.cos(azimuth)*Math.cos(pitch);
  const depth = fwd*c - lateral*s;
  let dx = fwd*s + lateral*c, dy = Math.sin(pitch) + .32*depth;
  if (finish) {
    const x = finish.target.x-grip.x, y = finish.target.y-grip.y;
    const d = Math.hypot(x,y) || 1;
    dx += (x/d - dx)*force;
    dy += (y/d - dy)*force;
  }
  const d = Math.hypot(dx,dy);
  const blade = { angle: Math.atan2(dy,dx), length: length*Math.min(1.03,Math.max(.3,d)), depth: depth*length,
    roll: (ready?.roll ?? 0)*(1-weight) };
  // Bind the support hand to the projected shaft even when it points into the camera.
  const polearm = weapon==='spear'||weapon==='battleAxe'||weapon==='scythe';
  const brace=skill?.brace ?? (vertical && weapon==='oneHandedSword' && !!(action?.skill||prep));
  const second = polearm || weapon==='katana'||weapon==='greatsword' ? 1 : brace ? weight : 0;
  const gap = polearm ? blade.length * .25 : -4;
  if (second) {
    const support = arms[1]!;
    support.hand.x += second*(grip.x+gap*Math.cos(blade.angle)-support.hand.x);
    support.hand.y += second*(grip.y+gap*Math.sin(blade.angle)-support.hand.y);
    support.hand.z += second*(grip.z+blade.depth*gap/blade.length-support.hand.z);
    const h=support.hand, q=support.shoulder;
    support.elbow.x += second*((q.x+h.x)/2+3*c-support.elbow.x);
    support.elbow.y += second*((q.y+h.y)/2+5-support.elbow.y);
    support.elbow.z += second*((q.z+h.z)/2-3*s-support.elbow.z);
  }
  const flutter = (run ? 11 : 0) + (r.reduced ? 0 : Math.sin(clock/117+offset)*(run ? 2 : .55)) + lift*.38 + Math.max(0,lean)*.65;
  const cape = { neck: point(0,chestY+1,lean-3.1), hem: point(0,(9+flutter*.48)*up+1.2*sit,-7-flutter) };
  return { sit, waist, chest, head, legs, arms, grip, blade, cape, flutter, s, c, lean, second, gap };
}
export type HunterPose = ReturnType<typeof sampleRig>;

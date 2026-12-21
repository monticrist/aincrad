import type { Pose } from './combatMotion.ts';
import type { HunterPrepVisual } from './swordSkillPrep.ts';
import type { StageView, StageEventView, WeaponType } from '@aincrad/shared';

type Ctx = CanvasRenderingContext2D;
type Scene = StageView['scene'];
type Species = Extract<StageEventView, { k: 'enc' }>['sprite'];
type Point = { x: number; y: number };
const tau = 2 * Math.PI;
function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath();
  c.fill();
}
function oval(c: Ctx, fill: string, x: number, y: number, w: number, h: number, tilt = 0) {
  c.beginPath(); c.ellipse(x, y, w, h, tilt, 0, tau); c.fillStyle = fill; c.fill();
}
function line(c: Ctx, color: string, width: number, ...xy: number[]) {
  c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.stroke();
}

export function fieldLayout(width: number, height: number) {
  const rx = Math.min(width * 0.485, height * 0.93);
  const ry = Math.min(height * 0.395, rx * 0.62);
  const x = width / 2, y = height * 0.52;
  const point = (u: number, v: number): Point => ({ x: x + (v + u) * rx / 2, y: y + (v - u) * ry / 2 });
  // Two staggered ranks in local coordinates. Mirror the formation for the opposing pack.
  const slots = [[-0.26, 0], [-0.23, -0.57], [-0.23, 0.57], [-0.72, -0.28], [-0.72, 0.28], [-0.71, -0.83], [-0.71, 0.83]];
  return {
    x, y, rx, ry, point, scale: Math.min(1.32, rx / 231),
    hunter(i: number) { const [u, v] = slots[i] ?? slots[0]!; return point(u!, v!); },
    enemy(i: number) { const [u, v] = slots[i] ?? slots[0]!; return point(-u!, v!); },
  };
}
type Layout = ReturnType<typeof fieldLayout>;

// Bake the floor once. Its horizontal axis becomes the rising diagonal in the projection.
/** Baked 768² ground tile (cached by callers). Shared with the raid stage so both fields are the same ground. */
export function groundTexture(scene: Scene) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 768;
  const c = tile.getContext('2d')!;
  const ruins = scene === 'ruins', grove = scene === 'forest';
  let seed = 739;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  c.fillStyle = ruins ? '#758e89' : grove ? '#66976c' : '#9cc767';
  c.fillRect(0, 0, 768, 768);
  for (let i = 0; i < 3600; i++) {
    const x = rand() * 768, y = rand() * 768, size = 3 + rand() ** 3 * 68;
    const color = rand() < 0.48 ? '#295d6020' : '#f4ffac20';
    for (const xx of [x, x < 384 ? x + 768 : x - 768])
      poly(c, color, xx, y, xx + size, y + 5, xx + size * 0.35, y + size * 0.66);
  }
  // A flagstone track, softened at both verges by moss, little flowers and grass.
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 768, y = 384 + (rand() - 0.5) * 282;
    const a = (1 - Math.abs(y - 384) / 141) * 0.24;
    c.globalAlpha = a;
    oval(c, ruins ? '#9aa5a4' : '#f0cd89', x, y, rand() * 30, rand() * 22);
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 16; i++) for (let j = -3; j <= 3; j++) {
    if (rand() * 4 < Math.abs(j)) continue;
    const x = i * 48 + 3, y = 371 + j * 36 + rand() * 6;
    const w = 41 + rand() * 4, h = 26 + rand() * 7;
    const color = ruins ? ['#a4b0b0','#8a9a99','#9cacaf'] : ['#d4c597','#dacead','#c9bb91'];
    poly(c, '#364d473d', x, y + 3, x + w, y + 3, x + w, y + h + 4, x, y + h + 4);
    poly(c, color[Math.floor(rand() * 3)]!, x, y + 5, x + 5, y, x + w, y + 2, x + w - 2, y + h - 4, x + w - 8, y + h, x, y + h);
    line(c, '#fff9cf85', 2, x, y + 4, x + 6, y + 1, x + w - 6, y + 2);
  }
  for (let i = 0; i < 4900; i++) {
    const x = rand() * 768, y = rand() * 768;
    if (Math.abs(y - 384) < 110 && rand() < 0.94) continue;
    const h = 3 + rand() * 8;
    poly(c, rand() < 0.55 ? '#365e5060' : '#ebff968c', x, y, x - h, y - 3, x + 2, y - 2);
    if (rand() < 0.105) oval(c, rand() < 0.42 ? '#ffcc47' : '#fffcdc', x - 3, y - 3, 2.2, 2.4);
  }
  return tile;
}

export function prop(c: Ctx, scene: Scene, x: number, y: number, size: number, kind: number) {
  c.save(); c.translate(x, y); c.scale(size, size);
  oval(c, '#153d443b', 5, 1, 22, 7);
  if (kind === 0) {
    poly(c, '#547073', -16, 0, -13, -12, 1, -19, 12, -16, 19, -5, 11, 4, -7, 6);
    poly(c, '#8ea5a1', -16, 0, -13, -12, 1, -19, 7, -8, -4, 5);
    poly(c, '#d5d9c3', -13, -12, 1, -19, 12, -16, 7, -8);
  } else if (scene === 'ruins') {
    poly(c, '#48566a', -13, 0, -13, -38, 4, -51, 14, -44, 14, 0, 0, 7);
    poly(c, '#93a7b0', -13, 0, -13, -38, 0, -35, 0, 7);
    poly(c, '#d7ddd9', -13, -38, 4, -51, 14, -44, 0, -35);
    line(c, '#84efff', 2, 6, -32, 6, -15);
  } else {
    line(c, '#594638', 7, 0, -29, 0, 0);
    for (let i = 0; i < 3; i++) {
      const r = 27 - i * 5, b = -13 - i * 14;
      poly(c, i === 2 ? '#458568' : '#285951', -r, b, 0, b - 34, r, b - 2, 6, b + 6);
      poly(c, i === 2 ? '#91bd59' : '#519457', -r, b, 0, b - 34, 6, b + 6);
      poly(c, '#e2f48380', -r, b, 0, b - 34, -3, b - 11);
    }
  }
  c.restore();
}

/** Sky, distant hills and drifting clouds behind any field (shared by the hunting stage and the raid stage). */
export function paintSky(c: Ctx, w: number, h: number, scene: Scene, scroll: number) {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, scene === 'ruins' ? '#50718a' : '#7cbbd8');
  sky.addColorStop(0.52, '#dfefe3'); sky.addColorStop(1, '#89aeba');
  c.fillStyle = sky; c.fillRect(-10, -10, w + 20, h + 20);
  for (let j = 0; j < 3; j++) {
    c.beginPath(); c.moveTo(-10, h);
    for (let i = -2; i <= 24; i++) {
      const xx = i * w / 20;
      c.lineTo(xx, h * (0.34 + j * 0.14 + 0.10 * Math.sin(i * 0.65 + j * 7) + 0.04 * Math.cos(i * 2.1 + j)));
    }
    c.lineTo(w + 10, h + 10); c.lineTo(-10,h+10); c.fillStyle = ['#91baca83','#78a8b08c','#5e91958a'][j]!; c.fill();
  }
  for (let i = 0; i < 15; i++) {
    const cx = ((i * 321 - scroll * 0.021) % (w + 260) + w + 260) % (w + 260) - 130;
    oval(c, '#ffffff40', cx, (i * 79 % 100) / 100 * h, 95, 10 + i % 4 * 3, -0.07);
  }
}

export function makeLandscape(scene: Scene) {
  const texture = groundTexture(scene);
  return (c: Ctx, l: Layout, scroll: number, direction: number) => {
    const { x, y, rx, ry, point } = l;
    const w = x * 2, h = y / 0.52;
    paintSky(c, w, h, scene, scroll);
    const deep = Math.min(23, ry * 0.14);
    poly(c, '#456657', x - rx, y, x, y + ry, x, y + ry + deep, x - rx, y + deep);
    poly(c, '#344853', x, y + ry, x + rx, y, x + rx, y + deep, x, y + ry + deep);
    for (const sign of [-1, 1]) for (let i = 0; i < 14; i++) {
      const a = i/14, b = (i+1)/14;
      const left = x+sign*rx*a, right = x+sign*rx*b, floor = y+ry*(1-a), next = y+ry*(1-b);
      poly(c, i % 3 ? '#ffffff13' : '#102b3b33',left,floor,right,next,right,next+deep*0.95,left,floor+deep);
      line(c, '#95bc68', 4, left, floor+2, right, next+2);
    }
    const offset = ((scroll % 768) + 768) % 768;
    c.save();
    c.transform(rx/768, -ry/768, rx/768, ry/768, x-rx, y);
    c.beginPath(); c.rect(0, 0, 768, 768); c.clip();
    c.drawImage(texture, -offset, 0); c.drawImage(texture, 768-offset-0.3, 0);
    c.restore();
    const sun = c.createLinearGradient(x-rx*0.4,y-ry,x+rx*0.6,y+ry);
    sun.addColorStop(0, '#fff8bb46'); sun.addColorStop(0.5, '#fffada05'); sun.addColorStop(1, '#17395a52');
    c.fillStyle = sun; c.beginPath(); c.moveTo(x-rx,y); c.lineTo(x,y-ry); c.lineTo(x+rx,y); c.lineTo(x,y+ry); c.closePath(); c.fill();
    c.strokeStyle='#f3ffca99'; c.lineWidth=1; c.stroke();
    for (const sign of [-1,1]) for (let i=0; i<8; i++) {
      const u = ((i*96 + sign*43 - offset + 1536)%768)/384-1;
      const p = point(u,sign*(0.84 + 0.055*Math.cos(i*5)));
      const size = Math.min(1,(1-Math.abs(u))*9) * l.scale * (i%2 ? 0.67 : 0.96);
      if (size > 0.01) prop(c, scene,p.x,p.y,size, i%3 === 0 || sign>0 && i%2 || scene==='meadow' && i%4 !== 2 ? 0 : 1);
    }
    const arrow = point(0.77 * direction,0);
    c.save(); c.translate(arrow.x,arrow.y); c.rotate(-Math.atan2(ry,rx) + (direction<0 ? Math.PI : 0));
    for(let j=0;j<2;j++) {
      const dx = j*10;
      line(c,'#59573796',6,dx-6,-7,dx+2,0,dx-6,7);
      line(c,'#fffbca',3,dx-6,-7,dx+2,0,dx-6,7);
    }
    c.restore();
  };
}

const FIELD_LENGTH: Partial<Record<WeaponType, number>> = {
  spear: 41, dagger: 16, greatsword: 39, scythe: 42, battleAxe: 35, curvedSword: 29, katana: 32,
};

/** Both field and close-up rigs use the same hilt-local coordinates. */
export function drawSpecialBlade(c: Ctx, weapon: WeaponType | null, x: number, y: number, edge: string): boolean {
  if (weapon === 'scythe' || weapon === 'battleAxe') {
    line(c, '#674933', 3.5, -9, 14, x, y);
    c.save();
    c.translate(x, y);
    c.rotate(0.576);
    if (weapon === 'scythe') {
      c.fillStyle = edge;
      c.beginPath();
      c.moveTo(-3, 0);
      c.quadraticCurveTo(20, -4, 32, 20);
      c.quadraticCurveTo(17, 6, -3, 7);
      c.fill();
    } else {
      poly(c, edge, -5, 0, 13, -5, 18, 4, 16, 16, 3, 12, -5, 9);
      poly(c, '#708097', -4, 1, 10, -2, 14, 5, 13, 12, -4, 8);
    }
    line(c, '#dea55a', 3, -2, 9, 2, 9);
    c.restore();
  } else if (weapon === 'greatsword') {
    line(c, '#4e3f36', 4, -7, 11, 3, -5);
    poly(c, edge, -1, -6, x-7, y+4, x, y, x-1, y+9, 7, -1);
    line(c, '#8191ab', 2, 4, -6, x-4, y+6);
    line(c, '#d5993b', 3, -5, -9, 11, 1);
  } else if (weapon === 'curvedSword' || weapon === 'katana') {
    const curve = weapon === 'katana' ? 3 : 8;
    line(c, '#433745', 3, -5, 8, 3, -4);
    c.beginPath();
    c.moveTo(2, -4);
    c.quadraticCurveTo(x / 2 + curve, y / 2 + curve, x, y);
    c.quadraticCurveTo(x / 2 + curve * 0.35, y / 2, 0, -6);
    c.fillStyle = edge;
    c.fill();
    line(c, '#d5993b', 2.5, -2, -7, 7, -1);
  } else return false;
  return true;
}

export function drawHunter(c: Ctx, at: Point, scale: number, index: number, weapon: WeaponType | null, now: number,
  running: boolean, direction: number, lunging: number, hurt: boolean, charge: boolean, down: boolean, resting: boolean, motion?: Pose,
  prep?: HunterPrepVisual | null, footprint?: { w: number; h: number }, variant?: 'fruit' | 'flower') {
  const colors = ['#296aab', '#bb5a40', '#3f8d75', '#9259ac', '#c58b38', '#445386'];
  const coat = colors[index % colors.length]!;
  // Lock idle sway while the Cardinal System recognizes a Sword Skill Pre-Motion stance
  const step = prep ? 0 : running ? Math.sin(now / 82 + index * 1.8) : 0;
  const bounce = prep ? 0 : Math.abs(step)*3 + (running ? 0 : Math.sin(now/325 + index) * 0.8);
  const lift=motion?.lift??0, squash=motion?.squash??0;
  const prepLean = prep ? prep.lean : 0;
  const prepCrouch = prep ? prep.crouch * 0.55 : 0;
  const glow = prep?.glow ?? (charge ? 0.85 : 0);
  const glowColor = prep?.glowColor ?? '#86f6ff';
  c.save(); c.translate(at.x,at.y); c.scale(direction * scale,scale);
  // the ground shadow: the sprite's own size, or (combat stage) the body's real footprint in this figure's units
  if (footprint) oval(c, '#263a4559', 0, 1, footprint.w, footprint.h);
  else oval(c, '#263a4559', 2, 1, 18-lift*0.22, 5-lift*0.06);
  if (down) { c.rotate(-1.25); c.scale(0.65,0.65); c.globalAlpha = 0.55; }
  c.translate(0, -bounce - lift + prepCrouch + (resting ? 8 : 0));
  c.scale(1+squash,1-squash);
  const stride = step * 9;
  const stance = prep?.stanceKind;
  // Wider planted feet while locked in a Sword Skill Pre-Motion trigger stance
  const stanceSpread = stance ? 1.45 : 1;
  for (const side of [1,-1]) {
    const foot = side * (4 * stanceSpread + stride + lift*0.26);
    const yy = -1 + Math.min(0,step * side * 5) - lift*(side===1?0.21:0.08);
    line(c, '#222f46', 6, side*4,-18,side*5+stride*side*0.55+3,-10,foot,yy);
    line(c, '#45332f', 5, foot,yy-3,foot,yy,foot+4,yy-1);
    line(c, '#c2a273', 1.5, foot-2,yy-4,foot+2,yy-4);
  }
  const bodyLean = prep
    ? prepLean * 0.42 - (hurt ? 0.13 : 0)
    : (running ? 0.14 : 0) + (motion ? motion.lean * 0.34 : lunging * 0.25) - (hurt ? 0.13 : 0);
  c.rotate(bodyLean);

  // Off-hand arm expresses each Pre-Motion trigger silhouette
  let offArmX = 16, offArmY = -25 + step * 4;
  if (stance === 'overhead_twohand' || stance === 'polearm_brace') {
    offArmX = 8; offArmY = -42;
  } else if (stance === 'high_diagonal' || stance === 'inline_thrust') {
    offArmX = 18; offArmY = -30;
  } else if (stance === 'low_hip_coil' || stance === 'sprinter_crouch') {
    offArmX = 15; offArmY = -18;
  } else if (stance === 'en_garde') {
    offArmX = -10; offArmY = -42;
  }
  line(c, '#243349', 6, 6,-31,12,-23, offArmX, offArmY);

  poly(c, '#192d47', -9,-35,7,-36,10,-15,-9,-13);
  poly(c, '#7998af', -7,-33,6,-35,7,-21,1,-18,-8,-21);
  poly(c, '#eff7fd', -6,-33,7,-35,8,-29,2,-26,-7,-28);
  line(c,'#854c32',3,-7,-20,8,-22);
  poly(c, '#20314b', -9,-33,4,-32,0,-12,-16-step*2,-10,-10,-22);
  poly(c, coat, -8,-33,3,-32,-1,-14,-16-step*2,-12,-10,-22);
  line(c,'#f2c578',1.4,-14-step*2,-14,-3,-16);

  // Sword arm hilt anchor — raised for overhead/high stances, tucked for hip coils
  let hiltX = 10, hiltY = -24 + step * 4;
  if (stance === 'overhead_twohand') { hiltX = 4; hiltY = -44; }
  else if (stance === 'high_diagonal') { hiltX = 2; hiltY = -38; }
  else if (stance === 'low_hip_coil' || stance === 'inline_thrust') { hiltX = 8; hiltY = -18; }
  else if (stance === 'sprinter_crouch') { hiltX = 9; hiltY = -20; }
  else if (stance === 'en_garde' || stance === 'polearm_brace') { hiltX = 12; hiltY = -28; }
  line(c,'#344052',6,-6,-30,(hiltX-6)*0.5-2,(hiltY-30)*0.5+3,hiltX,hiltY);
  oval(c, '#d7e2ed', -6,-30,5,4);

  c.save(); c.translate(hiltX, hiltY);
  let weaponAngle: number;
  if (running) weaponAngle = 1.9;
  else if (prep) weaponAngle = prep.weaponAngle;
  else if (motion && Math.abs(motion.swing) > 0.01) weaponAngle = 0.2 + motion.swing * (weapon === 'spear' || weapon === 'rapier' ? 0.95 : 1.95);
  else if (charge) weaponAngle = -0.85;
  else weaponAngle = 0.2 + lunging * 1.9;
  c.rotate(weaponAngle);
  const length = weapon ? FIELD_LENGTH[weapon] ?? 27 : 27;
  const tipX = length * 0.65, tipY = -length;

  // Multi-layer Cardinal System recognition glow — boosted so party hunting silhouettes still read clearly
  if (glow > 0.04) {
    c.save();
    const bloom = 1 / Math.max(0.55, scale);
    c.shadowColor = glowColor;
    c.shadowBlur = 18 * glow * bloom;
    c.globalAlpha = Math.min(1, glow * 0.7);
    line(c, glowColor, (weapon === 'rapier' ? 10 : 14) * Math.min(1.35, bloom), 1, -3, tipX * 1.04, tipY * 1.04);
    c.shadowBlur = 0;
    c.globalAlpha = Math.min(1, glow * 0.95);
    line(c, glowColor, weapon === 'rapier' ? 5.2 : 7.5, 2, -3, tipX, tipY);
    c.globalAlpha = 1;
    line(c, '#ffffff', weapon === 'rapier' ? 2.2 : 3.2, 2, -3, tipX, tipY);
    // System-Lock star glint near the hilt once stance is engaged
    if ((prep?.progress ?? (charge ? 1 : 0)) > 0.08) {
      const glint = (6 + 5 * Math.sin(now / 55)) * glow;
      c.globalAlpha = glow * 0.95;
      line(c, '#ffffff', 2.0, tipX * 0.2 - glint, tipY * 0.2, tipX * 0.2 + glint, tipY * 0.2);
      line(c, '#ffffff', 2.0, tipX * 0.2, tipY * 0.2 - glint, tipX * 0.2, tipY * 0.2 + glint);
      c.strokeStyle = glowColor;
      c.lineWidth = 1.8;
      c.globalAlpha = glow * 0.75;
      c.beginPath();
      c.arc(tipX * 0.2, tipY * 0.2, 5 + 3 * glow, 0, tau);
      c.stroke();
    }
    c.restore();
  }

  if (drawSpecialBlade(c, weapon, tipX, tipY, glow > 0.08 ? glowColor : '#f5fbff')) {
    // The blade includes its grip.
  } else if (weapon === 'mace') {
    line(c, '#36465b', 3, -4,6, tipX, tipY);
    poly(c, glow > 0.08 ? glowColor : '#d4ddea', 10,-24,14,-34,24,-34,26,-26,21,-20);
    poly(c, '#71819a',10,-24,19,-28,24,-34,26,-26,21,-20);
  } else {
    line(c, '#36465b', 3, -4,6, tipX, tipY);
    line(c, glow > 0.08 ? '#ffffff' : '#f5fbff', weapon==='rapier'?1.6:2.6,3,-4, tipX, tipY);
    line(c,'#d5993b',2.5,-2,-7,8,-1);
  }
  c.restore();
  oval(c,'#edbb94',2,-41,9.6,10);
  oval(c,'#322d39',-1,-45,11,10);
  const hair = ['#23354b','#763e31','#e1bb72','#614457','#374756','#8c7b76'][index%6]!;
  poly(c,hair,-12,-47,-8,-51,-10,-54,-2,-53,2,-57,10,-52,14,-46,8,-47,4,-38,2,-41,-1,-33,-6,-37,-10,-34);
  line(c,'#ffffff53',1.6,-8,-49,-2,-51,5,-50);
  line(c,'#ffc357',3,-9,-35,2,-34,7,-36);
  if (hurt) oval(c,'#ffb1a499',0,-26,14,27);
  c.restore();
}

export function drawWasp(c: Ctx) {
  oval(c, '#ccebf9', -6, -49, 16, 6, 0.8);
  oval(c, '#a0d5e9', 9, -49, 18, 6, -0.7);
  poly(c, '#332632', -28, -32, -13, -37, -12, -28);
  oval(c, '#392e38', 2, -33, 19, 11);
  for (const x of [-7, 3, 12]) oval(c, '#ecaa2f', x, -33, 3, 10, -0.12);
  oval(c, '#332632', -15, -35, 8, 8);
  oval(c, '#ffeb9d', -18, -37, 2, 2);
  line(c, '#463447', 2, -8, -27, -12, -19, -16, -17);
}

export function drawFoe(c: Ctx, at: Point, scale: number, sprite: Species, now: number, flash: boolean, moving: boolean, lift=0, recoil=0,
  footprint?: { w: number; h: number }, variant?: 'fruit' | 'flower') {
  c.save(); c.translate(at.x,at.y); c.scale(scale,scale);
  // the ground shadow: the sprite's own size, or (combat stage) the body's real footprint in this figure's units
  if (footprint) oval(c,'#29334561',0,1,footprint.w,footprint.h);
  else oval(c,'#29334561',0,1,26-lift*0.3,7-lift*0.09);
  const step = moving ? Math.sin(now/58) : 0;
  c.translate(0,-Math.abs(step)*3 + Math.cos(now/245)-lift);
  c.rotate(recoil*0.19);
  c.scale(1+recoil*0.10,1-recoil*0.10);
  if (sprite === 'insect') {
    drawWasp(c);
  } else if (sprite === 'plant') {
    for (const side of [-1,1]) {
      oval(c,'#225b47',side*10,-9,18,6,-side*0.47);
      line(c,'#377f56',5,0,-3,side*3,-25,-4,-36);
    }
    oval(c,'#ad3a50',-5,-42,17,19,0.35);
    oval(c,'#512543',-10,-48,15,8,0.44);
    line(c,'#ffcb83',3,-23,-50,-10,-42,0,-42);
    oval(c,'#f1866a',1,-34,4,3);
    if (variant) {
      line(c,'#477f35',3,3,-54,10,-63);
      if (variant === 'fruit') {
        oval(c,'#811b32',11,-63,9,9);
        oval(c,'#fb4034',11,-65,7,7);
        oval(c,'#fff2aa',8,-68,2,2);
      } else {
        for (let i = 0; i < 5; i++) {
          const a = i * tau / 5;
          oval(c,'#fff4df',10+7*Math.cos(a),-63+7*Math.sin(a),6,4,a);
        }
        oval(c,'#ffc244',10,-63,4,4);
      }
    }
  } else if (sprite === 'humanoid') {
    line(c,'#333348',7,-8,0,-8,-16,8,-18,13,0);
    poly(c,'#663c36',-14,-37,10,-34,13,-13,-8,-11);
    poly(c,'#677481',-15,-30,6,-34,14,-23,-3,-16,-13,-18);
    line(c,'#635049',5,-16,-14,-26,-40);
    poly(c,'#c2c4be',-35,-38,-20,-45,-15,-37,-30,-30);
    oval(c,'#a46444',-4,-42,12,12);
    poly(c,'#894936',-9,-48,-19,-59,2,-50,11,-61,7,-43);
    oval(c,'#ffd07f',-10,-43,2,1.5);
  } else {
    const wolf = sprite==='canine';
    const coat = wolf ? '#536983' : '#834837';
    const dark = wolf ? '#344358' : '#492e30';
    const lit = wolf ? '#93a6b9' : '#b46b46';
    for (const i of [-1,1]) for (const side of [-1,1]) {
      const x = i * 14+side*3;
      line(c,dark,5,x,-17,x+side*step*5,-5,x-2+side*step*6,-2);
    }
    line(c,dark,wolf?6:2,17,-19,27,-22,30,wolf?-30:-19);
    oval(c,dark,2,-19,23,wolf?10:15);
    oval(c,coat,4,-23,22,wolf?10:14);
    poly(c,lit,-16,-27,-16,-38,-10,-34,-8,-41,3,-35,13,-35,21,-30,10,-30,-2,-24);
    oval(c,coat,-15,-21,13,14,-0.5);
    poly(c,dark,-24,-26,-29,wolf?-45:-35,-17,-30,-5,-29,-2,wolf?-46:-36,0,-22,-13,-15,-19,-12,-27,-18);
    poly(c,lit,-22,-28,-14,-29,-7,-23,-19,-21);
    oval(c,wolf?'#d5d4cc':'#ab7363',-23,-15,8,6);
    oval(c,dark,-27,-16,4.3,3);
    line(c,'#ffca76',2.3,-19,-21,-15,-23);
    if(!wolf) poly(c,'#fff6d1',-19,-10,-11,-15,-12,-21,-16,-16,-23,-14);
  }
  if (flash) oval(c,'#ffefbf88',-1,-22,25,18);
  c.restore();
}

/* ---------------------------------------------------------------- shared impact effects (hunting + raid stages) */

/** Short directional smear behind a dashing fighter (belongs to the dash, not the retreat). (dx, dy) = unit vector toward the target. */
export function drawDashTrail(c: Ctx, at: Point, dx: number, dy: number, trail: number, skill: boolean, scale: number) {
  c.save(); c.globalAlpha=trail*0.65; c.strokeStyle=skill?'#b8faff':'#fff9e5'; c.lineWidth=2*scale;
  for(let j=0;j<3;j++){const y=at.y-(12+j*8)*scale;c.beginPath();c.moveTo(at.x-dx*9*scale,y-dy*9*scale);c.lineTo(at.x-dx*(28+j*8)*scale,y-dy*(28+j*8)*scale);c.stroke();}
  c.restore();
}

/** How a Sword Skill moves (game-data `SkillMotionKind`): its trail and the slash it leaves on the target. */
export type SkillMotion = 'thrust' | 'horizontal' | 'vertical' | 'diagonal' | 'rotation' | 'lungeThrust' | 'lungeSlash';

/**
 * The blade's arc across a struck target (ground point `p`), fading over `life` ms. A Sword Skill's own motion shapes
 * it: a thrust leaves a short piercing line, a horizontal cut a flat wide arc, a vertical cut a falling line, a
 * rotation a full ring; a diagonal (and any basic blow) the slanted arc.
 */
export function drawSlashArc(c: Ctx, p: Point, age: number, skill: boolean, scale: number, life = 230, motion: SkillMotion | null = null) {
  if (age < 0 || age >= life) return;
  c.save(); c.globalAlpha=1-age/life;
  c.strokeStyle=skill?'#fff7b0':'#f0ffff'; c.lineWidth=skill?6:3;
  const y=p.y-22*scale, r=33*scale;
  c.beginPath();
  switch (skill ? motion : null) {
    case 'thrust': case 'lungeThrust': c.moveTo(p.x-r*0.9,y+r*0.12); c.lineTo(p.x+r*0.9,y-r*0.12); break;
    case 'horizontal': c.ellipse(p.x,y,r*1.35,r*0.38,0,-2.9,0.25); break;
    case 'vertical': c.moveTo(p.x+r*0.08,y-r*1.05); c.lineTo(p.x-r*0.08,y+r*0.75); break;
    case 'rotation': c.ellipse(p.x,y+r*0.25,r*1.3,r*0.45,0,0,tau); break;
    default: c.arc(p.x,y,r,-2.4,0.7);
  }
  c.stroke();
  c.restore();
}

/**
 * The trail of a committed Sword Skill behind (and around) the fighter, by its motion: a thrust's single narrow
 * line, a lunge's long streaks, a horizontal or rotating cut's flat arc around the body, a vertical or diagonal cut's
 * falling stroke. (dx, dy) = unit screen vector toward the target.
 */
export function drawSkillTrail(c: Ctx, at: Point, dx: number, dy: number, trail: number, motion: SkillMotion, scale: number) {
  c.save(); c.globalAlpha=trail*0.65; c.strokeStyle='#b8faff'; c.lineWidth=2*scale;
  const y0=at.y-20*scale;
  c.beginPath();
  switch (motion) {
    case 'thrust':
      c.lineWidth=1.6*scale; c.moveTo(at.x-dx*8*scale,y0-dy*8*scale); c.lineTo(at.x-dx*40*scale,y0-dy*40*scale); break;
    case 'lungeThrust': case 'lungeSlash':
      for(let j=0;j<3;j++){const y=at.y-(12+j*8)*scale;c.moveTo(at.x-dx*9*scale,y-dy*9*scale);c.lineTo(at.x-dx*(46+j*10)*scale,y-dy*(46+j*10)*scale);}
      break;
    case 'horizontal':
      c.lineWidth=2.4*scale; c.ellipse(at.x+dx*10*scale,y0,34*scale,10*scale,0,Math.PI*0.15,Math.PI*0.95); break;
    case 'rotation':
      c.lineWidth=2.4*scale; c.ellipse(at.x,y0+6*scale,38*scale,12*scale,0,0,tau); break;
    case 'vertical':
      c.moveTo(at.x+dx*14*scale,at.y-46*scale); c.lineTo(at.x+dx*18*scale,at.y-6*scale); break;
    case 'diagonal':
      c.moveTo(at.x+dx*4*scale-12*scale,at.y-44*scale); c.lineTo(at.x+dx*20*scale+10*scale,at.y-8*scale); break;
  }
  c.stroke();
  c.restore();
}

/** A held (armed) Sword Skill: a thin ring of the technique's light at the fighter's feet, steady while it waits. */
export function drawArmedMark(c: Ctx, at: Point, color: string, scale: number, now: number) {
  c.save(); c.globalAlpha=0.55+0.1*Math.sin(now/240); c.strokeStyle=color; c.lineWidth=1.5*scale;
  c.setLineDash([5*scale,4*scale]);
  c.beginPath(); c.ellipse(at.x,at.y+1*scale,15*scale,5*scale,0,0,tau); c.stroke();
  c.restore();
}

/** Game-style outlined text: the outline is the scene's text colour, so coloured fills read on any backdrop. */
export function outlinedText(c: Ctx, text: string, x: number, y: number, fill: string, width: number, ink: { ivory: string; night: string }) {
  c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = fill === ink.ivory ? ink.night : ink.ivory;
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

/** A floating number/call: pops in large, settles, then rises and fades over `life` ms. */
export function drawFloater(c: Ctx, text: string, x: number, y: number, age: number, color: string, size: number, font: string,
  ink: { ivory: string; night: string }, reduced = false, life = 1100) {
  if (age < 0 || age >= life) return;
  const k = age / life;
  const popK = reduced ? 1 : 1 + 0.6 * Math.max(0, 1 - age / 110);
  c.save();
  c.textAlign = 'center';
  c.globalAlpha = 1 - k * k;
  c.font = `700 ${Math.round(size * popK)}px ${font}`;
  outlinedText(c, text, x, y - (reduced ? 0 : (1 - (1 - k) ** 3) * 26), color, size >= 20 ? 3 : 2, ink);
  c.restore();
}

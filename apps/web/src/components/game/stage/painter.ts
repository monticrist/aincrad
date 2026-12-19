import { ko } from '@aincrad/shared';
import type { TelegraphColors } from '../telegraph.ts';
import { drawArmedMark, drawDashTrail, drawFoe, drawHunter, drawSkillTrail, groundTexture, paintSky, prop } from '../fieldScene.ts';
import { BOSS_CAST, DODGE_STEP, HURT_RECOIL, type Pose } from '../combatMotion.ts';
import { actorScale, AXIS_X, AXIS_Y, project, visible, type Camera, type Lod, type Vec, type Viewport } from './projection.ts';
import type { StageActor } from './sampler.ts';
import { DEATH_CAPTURE, type DeathShatter } from './deathShatter.ts';
import { LAST_ATTACK, type LastAttackPlan } from './lastAttack.ts';
import type { RiggedActorLayer } from './illfangStage.ts';

/**
 * Character layer of the animated stage. Every figure is drawn by the shared production renderer of the hunting
 * stage (`fieldScene.drawHunter` / `drawFoe`); this module only places them at their authoritative ground positions
 * through the camera, depth-sorts, culls and picks a level of detail. Tactical markers live in `overlay.ts`.
 */

type Ctx = CanvasRenderingContext2D;
const S = ko.hunting.stage;
type Scene = 'meadow' | 'forest' | 'ruins';

/** Token colours resolved from CSS (HUD only; figure art keeps the shared renderer's own palette). */
export interface StagePalette {
  night: string; plate: string; rule: string; ivory: string; ivory2: string; ivory3: string; steelBright: string;
  bronze: string; bronzeBright: string; caution: string; cautionWash: string; danger: string; raised: string;
  hpHigh: string; hpMid: string; hpLow: string; font: string;
  telegraph: TelegraphColors;
}

export interface PaintStats { drawn: number; culled: number; lod: Lod; ms: number }

const textures = new Map<Scene, HTMLCanvasElement>();
function texture(scene: Scene) {
  let t = textures.get(scene);
  if (!t) { t = groundTexture(scene); textures.set(scene, t); }
  return t;
}

/** The same ground as the hunting field: baked tile, earthen sides, border scenery. */
export function paintGround(g: Ctx, cam: Camera, vp: Viewport, field: { w: number; h: number }, scene: Scene) {
  paintSky(g, vp.w, vp.h, scene, 0);
  const P = (x: number, y: number) => project(cam, vp, x, y);
  const p00 = P(0, 0), p10 = P(field.w, 0), p01 = P(0, field.h), p11 = P(field.w, field.h);
  const deep = Math.min(26, 0.9 * cam.s);
  const quad = (fill: string, a: Vec, b: Vec, c: Vec, d: Vec) => {
    g.fillStyle = fill; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
  };
  // earthen sides facing the viewer
  quad('#456657', p00, p01, { x: p01.x, y: p01.y + deep }, { x: p00.x, y: p00.y + deep });
  quad('#344853', p01, p11, { x: p11.x, y: p11.y + deep }, { x: p01.x, y: p01.y + deep });
  // baked tile: its horizontal axis (the flagstone track) runs along the approach, one tile per 20 m
  const tile = 20;
  const k = cam.s / 768;
  g.save();
  g.transform(AXIS_X.x * k * tile, AXIS_X.y * k * tile, AXIS_Y.x * k * field.h, AXIS_Y.y * k * field.h, p00.x, p00.y);
  g.beginPath(); g.rect(0, 0, 768 * (field.w / tile), 768); g.clip();
  const t = texture(scene);
  for (let i = 0; i * tile < field.w; i++) g.drawImage(t, i * 768 - (i ? 0.3 : 0), 0);
  g.restore();
  const sun = g.createLinearGradient(p00.x, p10.y, p11.x, p01.y);
  sun.addColorStop(0, '#fff8bb46'); sun.addColorStop(0.5, '#fffada05'); sun.addColorStop(1, '#17395a52');
  g.beginPath(); g.moveTo(p00.x, p00.y); g.lineTo(p10.x, p10.y); g.lineTo(p11.x, p11.y); g.lineTo(p01.x, p01.y); g.closePath();
  g.fillStyle = sun; g.fill();
  g.strokeStyle = '#f3ffca99'; g.lineWidth = 1; g.stroke();
  g.strokeStyle = '#95bc68'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(p00.x, p00.y + 1.5); g.lineTo(p01.x, p01.y + 1.5); g.lineTo(p11.x, p11.y + 1.5); g.stroke();
  // scenery along the far edges (behind everything on the field)
  const size = Math.min(1.2, actorScale(cam.s) * 0.95);
  for (let i = 0; i < 9; i++) {
    const p = P(2 + i * 4.5, -0.9 - (i % 2) * 0.5);
    if (visible(p, vp, cam.s, 2)) prop(g, scene, p.x, p.y, size * (i % 2 ? 0.7 : 0.95), i % 3 === 0 ? 1 : 0);
  }
  for (let i = 0; i < 5; i++) {
    const p = P(field.w + 1 + (i % 2) * 0.6, 2 + i * 4);
    if (visible(p, vp, cam.s, 2)) prop(g, scene, p.x, p.y, size * (i % 2 ? 0.75 : 1), i % 2);
  }
}

/** Enemy figure scale relative to an ally: the boss towers over the party around it, as the hunting monster does. */
export const ENEMY_SCALE = { boss: 2.7, other: 1.1 } as const;
/** Height (px at renderer scale 1) above the feet where a figure's HP bar sits. */
export const headHeight = (a: Pick<StageActor, 'side' | 'boss'>) => (a.side === 'enemy' ? (a.boss ? 64 * ENEMY_SCALE.boss : 70) : 66);

const COAT = ['#296aab', '#bb5a40', '#3f8d75', '#9259ac', '#c58b38', '#445386'];
const IDLE: Pose = { reach: 0, lift: 0, swing: 0, lean: 0, squash: 0, trail: 0 };
/** R1.7: blade raised across the body, weight back and low, waiting to meet a heavy blow */
const PARRY_STANCE: Pose = { reach: 0, lift: 0.15, swing: -0.55, lean: -0.22, squash: 0.1, trail: 0 };

/** Screen direction (±1) of a world heading. */
function screenDir(dx: number, dy: number) {
  const sx = dx * AXIS_X.x + dy * AXIS_Y.x;
  return sx >= 0 ? 1 : -1;
}

function heading(a: StageActor): { dx: number; dy: number } {
  if (a.toward && (a.pose || a.windup > 0 || a.charge)) {
    const dx = a.toward.x - a.x, dy = a.toward.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.05) return { dx: dx / d, dy: dy / d };
  }
  return { dx: Math.cos(a.facing), dy: Math.sin(a.facing) };
}

/** Feet position on screen, including the bounded presentation lunge. */
export function feetOf(a: StageActor, cam: Camera, vp: Viewport): Vec {
  const h = heading(a);
  return project(cam, vp, a.x + h.dx * a.lunge, a.y + h.dy * a.lunge);
}

function ring(g: Ctx, p: Vec, s: number, color: string, width: number, r = 0.5) {
  g.beginPath();
  g.ellipse(p.x, p.y + 1, r * s * 0.95, r * s * 0.43, 0, 0, Math.PI * 2);
  g.lineWidth = width; g.strokeStyle = color; g.stroke();
}

function figure(g: Ctx, a: StageActor, at: Vec, k: number, now: number, lod: Lod, cam: Camera, vp: Viewport, see = 1,
  finish?: { age: number; target: Vec; mask: boolean }) {
  const mask = finish?.mask;
  const h = heading(a);
  const dir = screenDir(h.dx, h.dy);
  // reactions move the figure away from whoever caused them (screen direction of the blow)
  const away = a.from ? -screenDir(a.from.x - a.x, a.from.y - a.y) : -dir;
  if (a.side === 'ally') {
    let motion: Pose | undefined = a.pose ?? undefined;
    if (a.parryStance && !a.pose) motion = PARRY_STANCE;
    if (a.cancelled) motion = { ...(motion ?? IDLE), lean: -0.45, squash: 0.08 };
    if (a.exchangeLift > 0) motion = { ...(motion ?? IDLE), lift: Math.max(motion?.lift ?? 0, a.exchangeLift) };
    // combat-1.9: off its feet: a boss's blow that lands, or its leap into a boss's blow
    if (a.hop > 0) motion = { ...(motion ?? IDLE), lift: Math.max(motion?.lift ?? 0, a.hop) };
    // hunting's backstep arc on evasion and its hurt recoil, at this figure's scale
    const shift = {
      x: away * (a.dodge * DODGE_STEP.back + a.recoil * HURT_RECOIL.back) * k,
      y: (a.dodge * DODGE_STEP.down + a.recoil * HURT_RECOIL.down) * k,
    };
    const p = { x: at.x + shift.x, y: at.y + shift.y };
    if (lod === 'distant') return simpleFigure(g, a, p, k, dir);
    if (!mask && a.pose && a.pose.trail > 0 && a.lunge > 0 && a.toward) {
      const from = project(cam, vp, a.x, a.y);
      const to = project(cam, vp, a.toward.x, a.toward.y);
      const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      // combat-1.8: a Sword Skill's trail follows its own motion (thrust, cut, rotation, lunge)
      if (a.skillStroke && a.motionKind) drawSkillTrail(g, p, (to.x - from.x) / d, (to.y - from.y) / d, a.pose.trail, a.motionKind, k);
      else drawDashTrail(g, p, (to.x - from.x) / d, (to.y - from.y) / d, a.pose.trail, a.skillStroke, k);
    }
    if (!mask && a.assault === 'armed' && a.prep) drawArmedMark(g, p, a.prep.glowColor, k, now);
    const foot = mask ? { w: 0, h: 0 } : a.body ? { w: (a.body * 0.95 * cam.s) / k, h: (a.body * 0.43 * cam.s) / k } : undefined;
    const prep = mask && a.prep ? { ...a.prep, glow: 0 } : a.prep;
    drawHunter(g, p, k, a.look, a.weapon, now, a.moving, dir, 0, a.hurt, !mask && a.charge, a.down, false, motion, prep, foot, finish);
    // combat-1.9: the light of a boss's blow on the one it struck (brief, answering the hit)
    if (!mask && a.glow > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.42 * a.glow;
      g.fillStyle = '#ffe9b8';
      g.beginPath(); g.ellipse(p.x, p.y - (32 + a.hop) * k, 19 * k, 30 * k, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    return;
  }
  const scale = k * (a.boss ? ENEMY_SCALE.boss : ENEMY_SCALE.other);
  // a defeated enemy sinks and fades out over ~1.2 s after its observable down event
  const fade = a.down ? Math.max(0, 1 - (a.downAge ?? 0) / 1200) : 1;
  if (fade <= 0) return;
  // hunting knockback: pushed back and up by the shared KNOCK distance, along the recoil curve
  const knock = a.knock * a.recoil * k * (a.boss ? 0.6 : 1);
  const p = { x: at.x + away * knock, y: at.y - knock * 0.45 };
  if (lod === 'distant') return simpleFigure(g, a, p, scale, dir, fade);
  g.save();
  g.globalAlpha = (a.down ? 0.55 * fade : 1) * see;
  // drawFoe faces left; mirror toward the heading
  g.translate(p.x, p.y);
  if (dir > 0) g.scale(-1, 1);
  if (a.down) { g.rotate(-0.9 * (1 - fade * 0.6)); g.translate(0, 6 * (1 - fade) * scale); }
  // R1.7: a flinch jolts back briefly; reeling (counter window) rocks it back; a major stagger leaves it bent low
  if (a.reel && !a.down) {
    const wob = Math.sin(a.reelAge / 90);
    if (a.reel === 'flinch') g.rotate(0.12 * Math.max(0, 1 - a.reelAge / 450));
    else if (a.reel === 'reeling') { g.rotate(0.16 + 0.05 * wob); g.translate(4 * scale, 0); }
    // combat-1.7 posture lost after a full clash: twisted back toward its weapon side, sunk and swaying (not a recovery)
    else if (a.reel === 'broken') { g.rotate(-0.26 + 0.07 * wob); g.translate(-5 * scale, 7 * scale); }
    else { g.rotate(0.3 + 0.03 * wob); g.translate(6 * scale, 8 * scale); }
  }
  // combat-1.9: a raid boss's bound lifts it off the ground (its shadow stays)
  const lift = a.windup * 6 + (a.pose ? a.pose.lift * 0.45 : 0) + a.hop;
  // its shadow is its body on the ground (the engine's radius, projected like the ground rings), so allies standing at
  // contact distance stand at the edge of it, not inside a shadow twice its size
  const foot = a.body ? { w: (a.body * 0.95 * cam.s) / scale, h: (a.body * 0.43 * cam.s) / scale } : undefined;
  if (a.castLight > 0) castAura(g, scale, lift, a.castLight, false);
  drawFoe(g, { x: 0, y: 0 }, scale, a.sprite, now, a.flash, a.moving, lift, a.recoil, foot);
  if (a.castLight > 0) castAura(g, scale, lift, a.castLight, true);
  if (a.castGleam > 0) castGleam(g, scale, lift, a.castGleam);
  g.restore();
}

/**
 * combat-1.9: a boss's technique lights it (local figure space, facing left as drawFoe does): a wide glow behind it, then
 * a hot core over it (`over`), both growing with the light.
 */
function castAura(g: Ctx, s: number, lift: number, light: number, over: boolean) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const cy = -(34 + lift) * s;
  if (!over) {
    const r = (44 + 14 * light) * s;
    const grad = g.createRadialGradient(0, cy, r * 0.2, 0, cy, r);
    grad.addColorStop(0, BOSS_CAST.color);
    grad.addColorStop(1, 'rgba(255,138,61,0)');
    g.globalAlpha = 0.55 * light;
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(0, cy, r * 0.85, r, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.globalAlpha = 0.3 * light * light;
    g.fillStyle = BOSS_CAST.core;
    g.beginPath(); g.ellipse(0, cy, 18 * s, 26 * s, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** The weapon's gleam at the strike: a bright arc swept in front of it, fading. */
function castGleam(g: Ctx, s: number, lift: number, gleam: number) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  const cx = -16 * s, cy = -(38 + lift) * s, r = 46 * s;
  const sweep = 1.25 + 0.5 * (1 - gleam);
  for (const [w, color, alpha] of [[11, BOSS_CAST.color, 0.5], [4, BOSS_CAST.core, 0.95]] as const) {
    g.globalAlpha = alpha * gleam;
    g.strokeStyle = color; g.lineWidth = w * s;
    g.beginPath(); g.arc(cx, cy, r, Math.PI - sweep, Math.PI + sweep * 0.6); g.stroke();
  }
  g.restore();
}

/** The rig supplies its own pose, so only apply the shared spell lighting at its airborne origin. */
export function paintRigCast(g: Ctx, a: StageActor, k: number, over: boolean) {
  if (!a.castLight && !a.castGleam) return;
  g.save();
  if (screenDir(Math.cos(a.facing), Math.sin(a.facing)) > 0) g.scale(-1, 1);
  const scale = k * ENEMY_SCALE.boss;
  if (a.castLight > 0) castAura(g, scale, 0, a.castLight, over);
  g.restore();
}

/** Distant tier: the same palette and silhouette proportions in a few strokes. */
function simpleFigure(g: Ctx, a: StageActor, at: Vec, k: number, dir: number, fade = 1) {
  const s = Math.max(0.18, k);
  g.save();
  if (a.down) g.globalAlpha = 0.35 * fade;
  g.translate(at.x, at.y);
  g.scale(dir * s, s);
  g.fillStyle = '#263a4559';
  g.beginPath(); g.ellipse(0, 1, 18, 5, 0, 0, Math.PI * 2); g.fill();
  // off the ground (a leap into a blow, a boss's bound, a blow's hop): the body rises over its shadow
  if (a.hop > 0 && !a.down) g.translate(0, -a.hop);
  if (a.down) { g.rotate(-1.25); }
  if (a.side === 'ally') {
    g.lineCap = 'round';
    g.strokeStyle = '#222f46'; g.lineWidth = 9; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -18); g.stroke();
    g.strokeStyle = COAT[a.look % COAT.length]!; g.lineWidth = 15; g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -34); g.stroke();
    g.fillStyle = '#edbb94'; g.beginPath(); g.arc(1, -42, 9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = a.charge ? '#86f6ff' : '#f5fbff'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(10, -24); g.lineTo(26, a.pose ? -24 + a.pose.swing * 8 : -42); g.stroke();
  } else {
    // combat-1.9: a boss's technique lights it here too
    if (a.castLight > 0) {
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 * a.castLight; g.fillStyle = BOSS_CAST.color;
      g.beginPath(); g.ellipse(0, -22, 26, 30, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    g.fillStyle = a.sprite === 'humanoid' ? '#663c36' : a.sprite === 'canine' ? '#536983' : a.sprite === 'plant' ? '#225b47' : '#834837';
    g.beginPath(); g.ellipse(0, -20 - a.windup * 4, 16, 20, 0, 0, Math.PI * 2); g.fill();
    if (a.flash) { g.fillStyle = '#ffefbf88'; g.beginPath(); g.ellipse(0, -22, 20, 18, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.restore();
}

function hpBar(g: Ctx, P: StagePalette, x: number, y: number, w: number, frac: number) {
  g.fillStyle = P.night;
  g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
  g.fillStyle = frac <= 0.25 ? P.hpLow : frac <= 0.5 ? P.hpMid : P.hpHigh;
  g.fillRect(x - w / 2, y, w * frac, 3);
}

function pill(g: Ctx, P: StagePalette, text: string, x: number, y: number, color: string, size = 11) {
  g.font = `600 ${size}px ${P.font}`;
  const w = g.measureText(text).width + 8;
  g.globalAlpha = 0.85;
  g.fillStyle = P.night;
  g.fillRect(x - w / 2, y - size, w, size + 5);
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.fillText(text, x, y);
}

/** Draw the actual moving silhouette above crowds, with an amber rim and a silver inner edge. */
export function paintFinisher(g: Ctx, mask: HTMLCanvasElement, a: StageActor, cam: Camera, vp: Viewport,
  P: StagePalette, plan: LastAttackPlan, now: number, strength: number, boss: Vec | undefined) {
  const at = feetOf(a, cam, vp);
  const k = actorScale(cam.s);
  const target = boss ? { x: (boss.x - at.x) / k, y: (boss.y - at.y) / k - 35 } : { x: 0, y: -36 };
  const age = now - plan.hitMs;
  g.save();
  g.globalAlpha = strength;
  const shade = g.createRadialGradient(at.x, at.y - 32*k, 0, at.x, at.y - 32*k, vp.h * .76);
  shade.addColorStop(0, '#08102250');
  shade.addColorStop(1, '#070e1cbe');
  g.fillStyle = shade;
  g.fillRect(0, 0, vp.w, vp.h);

  // The mask follows the identical pose and weapon, excluding trails, glows and the ground shadow.
  if (mask.width !== 512) mask.width = mask.height = 512;
  const ctx = mask.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    ctx.save();
    figure(ctx, a, { x: 256, y: 336 }, 2.5, now, 'primary', cam, vp, 1, { age, target, mask: true });
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(0, 0, 512, 512);
    ctx.restore();
    const ratio = k / 2.5;
    const radius = Math.max(1.6, Math.min(4, k * 1.05));
    const x = at.x - 256 * ratio, y = at.y - 336 * ratio, size = 512 * ratio;
    g.shadowColor = '#ffab23';
    g.shadowBlur = 16;
    g.drawImage(mask, x, y, size, size);
    g.shadowBlur = 0;
    for (let i = 0; i < 12; i++) {
      const theta = i * Math.PI / 6;
      g.drawImage(mask, x + radius * Math.cos(theta), y + radius * Math.sin(theta), size, size);
    }
  }
  g.globalAlpha = 1;
  figure(g, a, at, k, now, 'primary', cam, vp, 1, { age, target, mask: false });
  const fontSize = Math.min(22, Math.max(15, vp.h * .04));
  const width = Math.min(354, vp.w * .94);
  g.translate(vp.w / 2, vp.h * .87);
  g.globalAlpha = strength;
  const ribbon = g.createLinearGradient(-width / 2, 0, width / 2, 0);
  ribbon.addColorStop(0, '#09122500'); ribbon.addColorStop(.21, '#091225e8');
  ribbon.addColorStop(.79, '#091225e8'); ribbon.addColorStop(1, '#09122500');
  g.fillStyle = ribbon;
  g.fillRect(-width/2, -fontSize*1.6, width, fontSize*3.2);
  g.textBaseline = 'middle'; g.textAlign = 'center';
  g.font = `700 ${Math.max(11, fontSize * .66)}px ${P.font}`;
  g.fillStyle = '#ffcf70';
  g.fillText('L A S T   A T T A C K', 0, -fontSize * .68);
  for (const side of [-1, 1]) g.fillRect(side * 74, -fontSize * .68, side * Math.max(0, width * .39 - 74), 1);
  g.font = `700 ${fontSize}px ${P.font}`;
  g.fillStyle = '#fffaf0';
  g.fillText(`${plan.attackerName}  /  ${plan.skillName}`, 0, fontSize * .55, width * .78);
  g.restore();
}

export interface ActorPaint {
  finisherId?: string;
  cam: Camera; vp: Viewport; actors: StageActor[]; now: number; lod: Lod; P: StagePalette;
  highlight: string | null; myPartyId: string | null;
  /** the followed unit: never hidden behind a towering figure */
  focus?: string | null;
  /** Opt-in presentation layer; default is the existing Canvas figures. */
  rigged?: RiggedActorLayer;
  death?: { plan: LastAttackPlan; snapshot: StageActor; renderer: DeathShatter; rigged?: RiggedActorLayer; sourceKey: string };
}

/** Depth-sorted figures (by ground position) and their HUD. Returns draw statistics. */
export function paintActors(g: Ctx, o: ActorPaint): Omit<PaintStats, 'ms' | 'lod'> & { feet: Map<string, Vec> } {
  const k = actorScale(o.cam.s);
  const placed = o.actors.map((a) => ({ a, at: o.rigged?.supports(a) ? project(o.cam, o.vp, a.x, a.y) : feetOf(a, o.cam, o.vp) }))
    .filter(({ a, at }) => visible(at, o.vp, o.cam.s, a.boss ? 2.5 : 1));
  const culled = o.actors.length - placed.length;
  placed.sort((p, q) => p.at.y - q.at.y);
  // ground rings first so no ring is drawn over a nearer figure
  for (const { a, at } of placed) {
    if (a.down) continue;
    const hl = o.highlight === a.id;
    const R = a.body;
    if (a.side === 'ally') {
      const mine = a.partyId !== null && a.partyId === o.myPartyId;
      // rings hug the body (engine radius) so two fighters standing shoulder to shoulder do not look overlapped
      ring(g, at, o.cam.s, hl ? o.P.ivory : mine ? o.P.bronzeBright : o.P.steelBright, hl ? 2.5 : 1.6, R ? R + 0.04 : 0.5);
      if (a.isMe) ring(g, at, o.cam.s, o.P.ivory, 1, R ? R + 0.16 : 0.68);
    } else if (hl) ring(g, at, o.cam.s, o.P.ivory, 2.5, R ? R + 0.2 : a.boss ? 1.3 : 0.6);
    if ((a.guard || a.parryStance) && o.lod !== 'distant') ring(g, at, o.cam.s, a.parryStance ? o.P.bronzeBright : o.P.ivory2, 1.2, R ? R + 0.3 : 0.8);
    // a boss open to a counter: a broken ring under it (its length is not shown)
    if (a.reel === 'reeling' || a.reel === 'major' || a.reel === 'broken') {
      g.save(); g.setLineDash(a.reel === 'broken' ? [3, 3] : [6, 5]); ring(g, at, o.cam.s, o.P.caution, a.reel === 'broken' ? 2.6 : 2, R ? R + 0.35 : a.boss ? 1.45 : 0.7); g.restore();
    }
  }
  // a towering enemy standing in front of the followed or hovered unit is drawn see-through so that unit stays visible
  const watched = placed.filter(({ a }) => a.id === o.focus || a.id === o.highlight);
  const covers = (a: StageActor, at: Vec) => a.side === 'enemy' && a.boss && watched.some((w) => w.a.id !== a.id && w.at.y < at.y
    && Math.abs(w.at.x - at.x) < 30 * ENEMY_SCALE.boss * k && at.y - w.at.y < headHeight(a) * k);
  for (const { a, at } of placed) {
    if (a.id === o.finisherId) continue;
    const opacity = covers(a, at) ? 0.45 : 1;
    const d = o.death;
    if (d && a.id === d.plan.targetId && o.now >= d.plan.hitMs) {
      const frozen = d.snapshot;
      const foot = d.rigged?.supports(frozen) ? project(o.cam, o.vp, frozen.x, frozen.y) : feetOf(frozen, o.cam, o.vp);
      const age = o.now - d.plan.hitMs;
      if (!d.plan.reduced && age < LAST_ATTACK.shatterStartMs) {
        const stagger = { ...frozen, reelAge: age, flash: age < 75 };
        if (!d.rigged?.draw(g, stagger, foot, 1)) figure(g, stagger, foot, k, o.now, 'primary', o.cam, o.vp);
        continue;
      }
      if (d.renderer.draw(g, foot, o.cam.s, age, d.plan.reduced, d.sourceKey, d.plan.seed, ctx => {
        const {foot,scale,size}=DEATH_CAPTURE;
        if (!d.rigged?.draw(ctx, frozen, foot, 1)) figure(ctx, frozen, foot, actorScale(scale), d.plan.hitMs-.001,
          'primary', {cx:frozen.x,cy:frozen.y,s:scale}, {w:size,h:size});
      })) continue;
    }
    if (!o.rigged?.draw(g, a, at, opacity)) figure(g, a, at, k, o.now, o.lod, o.cam, o.vp, opacity);
  }
  o.rigged?.paintTrail(g);
  // HUD after every figure: HP bars, then labels placed by priority so a crowd never stacks unreadable text
  g.save();
  g.textBaseline = 'alphabetic';
  const tops = new Map<string, number>();
  for (const { a, at } of placed) {
    if (a.down || a.id === o.finisherId) continue;
    const hl = o.highlight === a.id;
    const clearance = o.rigged?.supports(a) ? a.hop + 44 * a.castLight : 0;
    const tall = (headHeight(a) + clearance) * k;
    const top = at.y - Math.max(18, tall);
    tops.set(a.id, top);
    const showBar = o.lod !== 'distant' || a.boss || hl || a.isMe;
    if (showBar) hpBar(g, o.P, at.x, top - 6, Math.max(18, (a.boss ? 64 : 30) * Math.min(1.2, k + 0.2)), a.hpFrac);
  }
  type Label = { text: string; x: number; y: number; color: string; size: number; rank: number };
  const labels: Label[] = [];
  // a crowded close view names only the viewer's own party, the followed unit and the boss; everyone else is named
  // on hover/tracking, and Sword Skill callouts of others are capped so the fight itself stays visible
  const standing = placed.filter(({ a }) => !a.down).length;
  const crowded = standing > 12;
  let otherCallouts = 0;
  for (const { a, at } of placed) {
    const top = tops.get(a.id);
    if (top === undefined) continue;
    const hl = o.highlight === a.id;
    const own = a.isMe || (a.partyId !== null && a.partyId === o.myPartyId);
    const rank = hl ? 0 : a.isMe ? 1 : a.boss ? 2 : own ? 3 : 4;
    const named = hl || a.isMe || a.boss || (o.lod === 'primary' && (!crowded || own));
    if (named) labels.push({ text: a.name, x: at.x, y: top - 12, color: hl ? o.P.ivory : o.P.ivory2, size: 11, rank });
    // R1.7: what the viewer can see the boss doing right now, under its feet where damage numbers never float
    if (a.reel && a.boss) labels.push({ text: a.reel === 'reeling' ? S.reeling : a.reel === 'major' ? S.majorStagger : a.reel === 'broken' ? S.postureBroken : S.flinch,
      x: at.x, y: at.y + 24, color: o.P.caution, size: 13, rank: 1 });
    if (a.parryStance && (own || hl) && o.lod === 'primary') labels.push({ text: S.parryHeld, x: at.x, y: top - (named ? 30 : 12), color: o.P.steelBright, size: 11, rank: Math.min(rank, 3) });
    if (!a.callout || o.lod === 'distant') continue;
    if (!hl && !own && (crowded ? ++otherCallouts > 3 : false)) continue;
    labels.push({ text: a.callout, x: at.x, y: top - (named ? 30 : 12), color: o.P.bronzeBright, size: 12, rank: Math.min(rank, 3) });
  }
  labels.sort((p, q) => p.rank - q.rank);
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const l of labels) {
    g.font = `600 ${l.size}px ${o.P.font}`;
    const w = g.measureText(l.text).width + 8;
    const box = { x0: l.x - w / 2, y0: l.y - l.size, x1: l.x + w / 2, y1: l.y + 5 };
    if (l.rank > 1 && taken.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
    taken.push(box);
    pill(g, o.P, l.text, l.x, l.y, l.color, l.size);
  }
  g.restore();
  return { drawn: placed.length, culled, feet: new Map(placed.map(({ a, at }) => [a.id, at])) };
}

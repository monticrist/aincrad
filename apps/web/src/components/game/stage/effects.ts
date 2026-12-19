import { ko } from '@aincrad/shared';
import { BIND_AFTER_MS, FLOAT_MS, SLASH_MS, THROW_ARC } from '../combatMotion.ts';
import { drawFloater, drawSlashArc } from '../fieldScene.ts';
import { skillSpace } from '@aincrad/game-data/public';
import { latestAt, type MotionScript, type ScriptReaction } from './motionScript.ts';
import { actorScale, type Camera, type Lod, type Vec, type Viewport } from './projection.ts';
import { ENEMY_SCALE, headHeight, type StagePalette } from './painter.ts';
import type { StageActor } from './sampler.ts';

/**
 * Impact effects of the animated stage, drawn with the hunting stage's own painters (`fieldScene.drawSlashArc`,
 * `drawFloater`) and lifetimes (`combatMotion.SLASH_MS`, `FLOAT_MS`). Every effect is anchored to an observable event
 * already sent to this viewer (hit/avoid/switch/cut with the damage the combat log shows); nothing is predicted.
 *
 * Density follows the level of detail so a 28-member raid stays readable: the close view shows every number, the
 * middle view only the viewer's party, the highlighted unit, Sword Skills and blows on allies, the overview only Switch
 * calls of the viewer's party and the highlighted unit.
 */

const S = ko.hunting.stage;

export interface EffectPaint {
  cam: Camera; vp: Viewport; actors: StageActor[]; feet: Map<string, Vec>; script: MotionScript; now: number; lod: Lod;
  P: StagePalette; highlight: string | null; myPartyId: string | null; reduced: boolean;
}

/** Index of the first reaction at or after `t` (timeline sorted by atMs). */
function firstAfter(list: ScriptReaction[], t: number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (list[mid]!.atMs < t) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Deterministic small horizontal spread (−2..2) so simultaneous numbers on one target do not stack. */
function lane(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 5) - 2;
}

const MAX_PER_TARGET = 4;

export function paintEffects(g: CanvasRenderingContext2D, o: EffectPaint) {
  const k = actorScale(o.cam.s);
  const byId = new Map(o.actors.map((a) => [a.id, a]));
  const mine = (id: string | null) => {
    const a = id ? byId.get(id) : undefined;
    return Boolean(a && (a.isMe || (a.partyId !== null && a.partyId === o.myPartyId) || a.id === o.highlight));
  };
  const textScale = Math.max(0.75, Math.min(1.15, k + 0.25));
  const ink = { ivory: o.P.ivory, night: o.P.night };
  const head = (a: StageActor) => headHeight(a) * k;

  // One visible channel per fighter. Replay time also drives the countdown while paused or seeking.
  for (const [id,cast] of o.script.crystals) {
    if (o.now < cast.start || o.now >= cast.until || (o.script.downAt.get(id) ?? Infinity) <= o.now) continue;
    const a=byId.get(id), at=o.feet.get(id);
    if (!a || !at || a.down) continue;
    const remaining=cast.until-o.now, progress=1-remaining/(cast.until-cast.start);
    const r=Math.max(9,19*k);
    g.save();
    g.translate(at.x,at.y);
    g.strokeStyle='#96e8ff'; g.fillStyle='rgba(65,186,246,.26)'; g.lineWidth=1.6;
    g.beginPath(); g.ellipse(0,0,r,r*.48,0,0,2*Math.PI); g.fill(); g.stroke();
    g.lineWidth=3; g.strokeStyle='#f4fdff';
    g.beginPath(); g.ellipse(0,0,r,r*.48,0,-Math.PI/2,2*Math.PI*progress-Math.PI/2); g.stroke();
    const y=-head(a)-36;
    g.translate(0,y);
    g.fillStyle='#92e5ff'; g.beginPath();g.moveTo(0,-8);g.lineTo(5,0);g.lineTo(0,8);g.lineTo(-5,0);g.closePath();g.fill();
    if (mine(id) || o.lod !== 'distant') {
      g.font='bold 11px system-ui';g.textAlign='center';g.lineWidth=3;g.strokeStyle='#153249';
      const msg='전이 '+(Math.ceil(remaining/100)/10).toFixed(1)+'초';
      g.strokeText(msg,0,-12);g.fillStyle='#d5f8ff';g.fillText(msg,0,-12);
    }
    g.restore();
  }

  // slash arcs: the blade's arc across a struck target (close and middle views), the newest one per target; on a
  // target many fighters strike at once only Sword Skills and the viewer's own blows draw one
  if (o.lod !== 'distant') {
    const tl = o.script.timeline;
    const arced = new Set<string>();
    const lo = firstAfter(tl, o.now - SLASH_MS);
    let i = lo;
    while (i < tl.length && tl[i]!.atMs <= o.now) i++;
    for (i--; i >= lo; i--) {
      const r = tl[i]!;
      if (r.dmg <= 0 || r.kind === 'guard' || r.kind === 'stagger' || r.kind === 'cut' || arced.has(r.actorId)) continue;
      const tgt = byId.get(r.actorId);
      const at = o.feet.get(r.actorId);
      if (!tgt || !at || tgt.down) continue;
      if (tgt.boss && !r.skill && !mine(r.byId)) continue;
      arced.add(r.actorId);
      const big = tgt.boss ? ENEMY_SCALE.boss * 0.45 : tgt.side === 'enemy' ? 1.05 : 0.95;
      drawSlashArc(g, at, o.now - r.atMs, Boolean(r.skill), k * big, SLASH_MS, r.skillId ? skillSpace(r.skillId).motion : null);
    }
  }

  // floating numbers and calls (hunting colours: Sword Skill bronze, ally blows ivory/steel, blows on allies red)
  const tl = o.script.timeline;
  const floats: { id: string; text: string; x: number; y: number; age: number; color: string; size: number }[] = [];
  for (let i = firstAfter(tl, o.now - FLOAT_MS); i < tl.length && tl[i]!.atMs <= o.now; i++) {
    const r = tl[i]!;
    const tgt = byId.get(r.actorId);
    const at = o.feet.get(r.actorId);
    if (!tgt || !at) continue;
    const onAlly = tgt.side === 'ally';
    const show = o.lod === 'primary' || mine(r.actorId) || mine(r.byId)
      || (o.lod === 'nearby' && (Boolean(r.skill) || (onAlly && r.dmg > 0) || r.kind === 'cut'));
    if (!show) continue;
    let text: string;
    let color: string;
    let size: number;
    switch (r.kind) {
      case 'miss': text = S.miss; color = o.P.ivory3; size = 12; break;
      case 'evade': case 'dodge': case 'parry': text = S[r.kind]; color = o.P.steelBright; size = 13; break;
      case 'guard': text = r.dmg > 0 ? `${S.guard} -${r.dmg}` : S.guard; color = o.P.steelBright; size = 13; break;
      case 'cut': text = S.cut; color = o.P.hpMid; size = 13; break;
      case 'clash': text = S.clash; color = o.P.bronzeBright; size = 14; break;
      case 'stagger': continue;
      default:
        if (r.dmg <= 0) continue;
        text = onAlly ? `-${r.dmg}` : String(r.dmg);
        color = onAlly ? o.P.hpLow : r.skill ? o.P.bronzeBright : mine(r.byId) ? o.P.ivory : o.P.steelBright;
        size = onAlly ? 15 : r.skill ? 18 : 13;
    }
    floats.push({ id: r.actorId, text, x: at.x + lane(r.byId ?? r.actorId) * 18 * textScale, y: at.y - head(tgt) - 20, age: o.now - r.atMs, color, size });
  }
  // newest first per target, at most MAX_PER_TARGET of them
  const seen = new Map<string, number>();
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]!;
    const c = seen.get(f.id) ?? 0;
    if (c >= MAX_PER_TARGET) continue;
    seen.set(f.id, c + 1);
    drawFloater(g, f.text, f.x, f.y, f.age, f.color, Math.round(f.size * textScale), o.P.font, ink, o.reduced, FLOAT_MS);
  }

  // R1.7 parry results and blows met together, anchored to their own events (never predicted)
  for (const pr of o.script.parries) {
    const age = o.now - pr.atMs;
    if (age < 0 || age >= FLOAT_MS) continue;
    if (o.lod !== 'primary' && !mine(pr.actorId)) continue;
    const a = byId.get(pr.actorId);
    const at = o.feet.get(pr.actorId);
    if (!a || !at) continue;
    drawFloater(g, S.parryResult(pr.res), at.x, at.y - head(a) - 38, age, pr.res === 'success' ? o.P.bronzeBright : o.P.ivory3,
      Math.round(13 * textScale), o.P.font, ink, o.reduced, FLOAT_MS);
  }
  for (const gc of o.script.guardClashes) {
    const age = o.now - gc.atMs;
    if (age < 0 || age >= FLOAT_MS) continue;
    const show = o.lod === 'primary' || gc.members.some(mine);
    const e = o.feet.get(gc.enemyId);
    if (!show || !e) continue;
    // the members' blades meet the one blow: a line from each to the enemy, fading
    if (!o.reduced && o.lod !== 'distant' && gc.res !== 'failed') {
      g.save();
      g.globalAlpha = Math.max(0, 1 - age / 600) * 0.8;
      g.strokeStyle = o.P.bronzeBright; g.lineWidth = 2;
      for (const id of gc.members) {
        const m = o.feet.get(id);
        if (!m) continue;
        g.beginPath(); g.moveTo(m.x, m.y - 30 * k); g.lineTo(e.x, e.y - 40 * k); g.stroke();
      }
      g.restore();
    }
    const n = gc.members.length;
    const where = o.feet.get(gc.members[0]!) ?? e;
    drawFloater(g, gc.res === 'failed' ? S.metFailed : S.metTogether(n, gc.res === 'full'), where.x, where.y - 66 * k - 52, age,
      gc.res === 'failed' ? o.P.ivory3 : o.P.bronzeBright, Math.round(14 * textScale), o.P.font, ink, o.reduced, FLOAT_MS);
  }

  // combat-1.9: a thrown fighter crashing down: a ring of dust where it lands (from its throw event)
  if (!o.reduced) {
    for (const a of o.actors) {
      if (a.side !== 'ally') continue;
      const th = latestAt(o.script.throws?.get(a.id), o.now, (x) => x.atMs);
      if (!th || th.m < 2) continue;
      const age = o.now - (th.atMs + th.ms);
      if (age < 0 || age >= THROW_ARC.dustMs) continue;
      if (o.lod === 'distant' && !mine(a.id) && th.m < 5) continue;
      const at = o.feet.get(a.id);
      if (at) paintDust(g, at, age / THROW_ARC.dustMs, Math.min(1, th.m / 8), k);
    }
  }

  // combat-1.9: blades meeting a boss's blow: a spark where the fighter's weapon met it, up in the air at the top of its
  // leap (each from its own result event). In the distant view only the binds that held fully, and the viewer's own
  for (const a of o.actors) {
    if (a.bind <= 0) continue;
    const last = latestAt(o.script.binds.get(a.id), o.now, (x) => x.takeoffMs);
    const foeAt = last ? o.feet.get(last.enemyId) : undefined;
    const at = o.feet.get(a.id);
    if (!last || !foeAt || !at || o.now < last.atMs) continue;
    if (o.lod !== 'primary' && !mine(a.id) && !last.full) continue;
    paintBind(g, { x: at.x, y: at.y - a.hop * k }, foeAt, o.now - last.atMs, a.bindFull, k, o.P, o.reduced);
  }

  // Switch calls between the exchanging pair: always for the viewer's party and the followed unit; for the others
  // only in the close view and only the newest two, since a raid of 28 can exchange several times a second
  let others = 0;
  for (let i = o.script.switches.length - 1; i >= 0; i--) {
    const sw = o.script.switches[i]!;
    const age = o.now - sw.atMs;
    if (age < 0) continue;
    if (age >= FLOAT_MS) break;
    if (!mine(sw.from) && !mine(sw.to) && (o.lod !== 'primary' || ++others > 2)) continue;
    const a = o.feet.get(sw.from);
    const b = o.feet.get(sw.to);
    if (!a || !b) continue;
    drawFloater(g, S.switchCall, (a.x + b.x) / 2, Math.min(a.y, b.y) - 66 * k - 34, age, o.P.bronzeBright, Math.round(15 * textScale), o.P.font, ink, o.reduced, FLOAT_MS);
  }
}

/** A crash-landing's dust: a flat ring spreading on the ground and fading (`q` 0..1 of its life, `size` 0..1). */
function paintDust(g: CanvasRenderingContext2D, at: Vec, q: number, size: number, k: number) {
  const r = (10 + 34 * size) * k * (0.35 + 0.65 * Math.sqrt(q));
  g.save();
  g.globalAlpha = 0.55 * (1 - q);
  g.strokeStyle = '#d8c9a6';
  g.lineWidth = Math.max(1, (4 - 3 * q) * k);
  g.beginPath(); g.ellipse(at.x, at.y + 1, r, r * 0.38, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#cdbd97';
  g.globalAlpha = 0.25 * (1 - q);
  g.beginPath(); g.ellipse(at.x, at.y + 1, r * 0.7, r * 0.26, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** Where a fighter's blade meets a blow: crossed blade glints and a short ring, held while the weapons bind. */
function paintBind(g: CanvasRenderingContext2D, at: Vec, foe: Vec, age: number, full: boolean, k: number, P: StagePalette, reduced: boolean) {
  const life = BIND_AFTER_MS;
  if (age < 0 || age >= life) return;
  const dx = foe.x - at.x, dy = foe.y - at.y;
  const d = Math.hypot(dx, dy) || 1;
  const reach = Math.min(d * 0.55, 30 * k);
  const c = { x: at.x + (dx / d) * reach, y: at.y + (dy / d) * reach - 34 * k };
  const fade = 1 - age / life;
  g.save();
  g.globalAlpha = Math.max(0, fade);
  g.lineCap = 'round';
  const arm = (full ? 15 : 11) * k;
  for (const [w, color] of [[4, P.night], [2, full ? P.bronzeBright : P.ivory]] as const) {
    g.strokeStyle = color; g.lineWidth = w * Math.max(0.6, k);
    g.beginPath(); g.moveTo(c.x - arm, c.y - arm * 0.7); g.lineTo(c.x + arm, c.y + arm * 0.7); g.stroke();
    g.beginPath(); g.moveTo(c.x - arm, c.y + arm * 0.7); g.lineTo(c.x + arm, c.y - arm * 0.7); g.stroke();
  }
  if (!reduced) {
    const r = (6 + 22 * Math.min(1, age / 220)) * k * (full ? 1.15 : 0.9);
    g.strokeStyle = full ? P.bronzeBright : P.ivory2; g.lineWidth = 2;
    g.beginPath(); g.ellipse(c.x, c.y, r, r * 0.7, 0, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}

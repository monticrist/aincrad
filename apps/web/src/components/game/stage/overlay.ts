import { paintTelegraph, type TelegraphSpan, type TelegraphState } from '../telegraph.ts';
import { actorScale, project, type Camera, type Vec, type Viewport } from './projection.ts';
import { ENEMY_SCALE, type StagePalette } from './painter.ts';
import { TELEGRAPH } from '../telegraph.ts';
import type { StageActor } from './sampler.ts';

/**
 * Tactical overlay of the animated stage, drawn on the projected ground and kept apart from the character layer:
 * withdrawal edge, operation zones, party destinations, the picked order point and observable enemy telegraphs.
 * Same inputs and meaning as the tactical map (`TacticalBattlefield`), so both views show the same battle.
 */

type Ctx = CanvasRenderingContext2D;

export interface StageOverlay {
  zones: { id: string; nameKo: string; x: number; y: number; radius: number }[];
  destinations: { partyId: string; label: string; x: number; y: number; mine: boolean }[];
  picked: { x: number; y: number } | null;
}

export interface OverlayPaint {
  cam: Camera; vp: Viewport; field: { w: number; h: number }; P: StagePalette;
  overlay: StageOverlay | null; telegraphs: { span: TelegraphSpan; state: TelegraphState }[]; actors: StageActor[]; tick: number;
}

function path(g: Ctx, pts: Vec[]) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
}

function circle(o: OverlayPaint, x: number, y: number, r: number, from = 0, to = Math.PI * 2, centre = false): Vec[] {
  const n = 28;
  const pts: Vec[] = centre ? [project(o.cam, o.vp, x, y)] : [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    pts.push(project(o.cam, o.vp, x + Math.cos(a) * r, y + Math.sin(a) * r));
  }
  return pts;
}

function label(g: Ctx, P: StagePalette, text: string, p: Vec, color: string) {
  g.font = `600 11px ${P.font}`;
  g.textAlign = 'center';
  const w = g.measureText(text).width + 8;
  g.globalAlpha = 0.85;
  g.fillStyle = P.night;
  g.fillRect(p.x - w / 2, p.y - 11, w, 16);
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.fillText(text, p.x, p.y + 1);
}

/** Ground decals: drawn after the ground and before any figure. */
export function paintOverlayGround(g: Ctx, o: OverlayPaint) {
  const { P } = o;
  g.save();
  // withdrawal edge (west rim)
  path(g, [[0, 0], [0.6, 0], [0.6, o.field.h], [0, o.field.h]].map(([x, y]) => project(o.cam, o.vp, x!, y!)));
  g.globalAlpha = 0.55; g.fillStyle = P.raised; g.fill(); g.globalAlpha = 1;
  if (o.overlay) {
    for (const z of o.overlay.zones) {
      path(g, circle(o, z.x, z.y, z.radius));
      g.setLineDash([4, 5]);
      g.lineWidth = 3.2; g.strokeStyle = P.night; g.globalAlpha = 0.35; g.stroke();
      g.lineWidth = 1.5; g.strokeStyle = P.ivory; g.globalAlpha = 0.9; g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
    }
    for (const d of o.overlay.destinations) {
      const members = o.actors.filter((a) => a.side === 'ally' && a.partyId === d.partyId && !a.down);
      const color = d.mine ? P.bronzeBright : P.steelBright;
      if (members.length) {
        const cx = members.reduce((n, a) => n + a.x, 0) / members.length;
        const cy = members.reduce((n, a) => n + a.y, 0) / members.length;
        const a = project(o.cam, o.vp, cx, cy), b = project(o.cam, o.vp, d.x, d.y);
        g.setLineDash([5, 5]); g.lineWidth = 1.6; g.strokeStyle = color; g.globalAlpha = 0.85;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        g.setLineDash([]); g.globalAlpha = 1;
      }
      const r = 0.55;
      path(g, [[d.x - r, d.y], [d.x, d.y - r], [d.x + r, d.y], [d.x, d.y + r]].map(([x, y]) => project(o.cam, o.vp, x!, y!)));
      g.fillStyle = color; g.fill(); g.lineWidth = 1; g.strokeStyle = P.night; g.stroke();
    }
  }
  // observable enemy telegraphs: shared painter, timed by the battle clock (same rule as the tactical map)
  const onGround = (p: { x: number; y: number }) => project(o.cam, o.vp, p.x, p.y);
  const line = Math.min(1.6, Math.max(0.8, o.cam.s / 36));
  for (const { span, state } of o.telegraphs) paintTelegraph(g, span.area, state, onGround, P.telegraph, line);
  g.restore();
}

/**
 * A towering figure (the boss, ~4.8 m tall on screen) hides the part of a telegraph behind it. Over the screen box of
 * each such figure the boundary and the wave are drawn again, see-through, so the whole warning stays readable; the
 * pale area itself stays under the figures (it is on the ground).
 */
export function paintTelegraphOccluded(g: Ctx, o: OverlayPaint, feet: Map<string, Vec>) {
  if (!o.telegraphs.length) return;
  const k = actorScale(o.cam.s) * ENEMY_SCALE.boss;
  const boxes = o.actors.filter((a) => a.boss && !a.down).flatMap((a) => {
    const f = feet.get(a.id);
    return f ? [{ x: f.x - 38 * k, y: f.y - 66 * k, w: 76 * k, h: 74 * k }] : [];
  });
  if (!boxes.length) return;
  g.save();
  g.beginPath();
  for (const b of boxes) g.rect(b.x, b.y, b.w, b.h);
  g.clip();
  const onGround = (p: { x: number; y: number }) => project(o.cam, o.vp, p.x, p.y);
  const line = Math.min(1.6, Math.max(0.8, o.cam.s / 36));
  for (const { span, state } of o.telegraphs) paintTelegraph(g, span.area, state, onGround, o.P.telegraph, line, { linesOnly: true, alpha: TELEGRAPH.occludedAlpha });
  g.restore();
}

/** Labels and the picked point: drawn above the figures so they stay readable. */
export function paintOverlayTop(g: Ctx, o: OverlayPaint) {
  if (!o.overlay) return;
  const { P } = o;
  g.save();
  // names sit at the far edge of their circle; one that would cover a name already drawn goes to the near edge instead
  const named: { x: number; y: number }[] = [];
  for (const z of o.overlay.zones) {
    const far = project(o.cam, o.vp, z.x, z.y - z.radius);
    const at = named.some((q) => Math.abs(q.x - far.x) < 96 && Math.abs(q.y - far.y) < 18) ? project(o.cam, o.vp, z.x, z.y + z.radius) : far;
    named.push(at);
    label(g, P, z.nameKo, at, P.ivory2);
  }
  for (const d of o.overlay.destinations) {
    const p = project(o.cam, o.vp, d.x, d.y);
    label(g, P, d.label, { x: p.x, y: p.y + 18 }, d.mine ? P.bronzeBright : P.steelBright);
  }
  if (o.overlay.picked) {
    const p = project(o.cam, o.vp, o.overlay.picked.x, o.overlay.picked.y);
    for (const [color, w] of [[P.night, 4], [P.ivory, 2]] as const) {
      g.strokeStyle = color; g.lineWidth = w;
      g.beginPath(); g.moveTo(p.x - 9, p.y); g.lineTo(p.x + 9, p.y); g.moveTo(p.x, p.y - 9); g.lineTo(p.x, p.y + 9); g.stroke();
    }
  }
  g.restore();
}

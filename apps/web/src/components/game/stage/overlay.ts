import type { BattleAreaView, BattleEventView } from '@aincrad/shared';
import { project, type Camera, type Vec, type Viewport } from './projection.ts';
import type { StagePalette } from './painter.ts';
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
  overlay: StageOverlay | null; telegraphs: BattleEventView[]; actors: StageActor[]; tick: number;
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

function areaPath(o: OverlayPaint, a: BattleAreaView, scale = 1): Vec[] {
  if (a.shape === 'circle') return circle(o, a.x, a.y, a.radius * scale);
  if (a.shape === 'cone') {
    const half = ((a.angle ?? 60) * Math.PI) / 360;
    return circle(o, a.x, a.y, a.radius * scale, a.dir - half, a.dir + half, true);
  }
  const w = (a.width ?? 1.5) / 2;
  const len = a.radius * scale;
  const nx = -Math.sin(a.dir) * w, ny = Math.cos(a.dir) * w;
  const ex = a.x + Math.cos(a.dir) * len, ey = a.y + Math.sin(a.dir) * len;
  return [[a.x + nx, a.y + ny], [ex + nx, ey + ny], [ex - nx, ey - ny], [a.x - nx, a.y - ny]].map(([x, y]) => project(o.cam, o.vp, x!, y!));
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
  // observable telegraphs, filling toward the moment of impact (same rule as the tactical map)
  for (const t of o.telegraphs) {
    if (!t.area) continue;
    const progress = Math.min(1, Math.max(0, (o.tick - t.t) / Math.max(1, (t.until ?? t.t + 1) - t.t)));
    path(g, areaPath(o, t.area));
    g.fillStyle = P.cautionWash; g.fill();
    g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = P.caution; g.stroke(); g.setLineDash([]);
    if (t.area.shape !== 'line') {
      path(g, areaPath(o, t.area, progress));
      g.globalAlpha = 0.35; g.fillStyle = P.caution; g.fill(); g.globalAlpha = 1;
    }
  }
  g.restore();
}

/** Labels and the picked point: drawn above the figures so they stay readable. */
export function paintOverlayTop(g: Ctx, o: OverlayPaint) {
  if (!o.overlay) return;
  const { P } = o;
  g.save();
  for (const z of o.overlay.zones) label(g, P, z.nameKo, project(o.cam, o.vp, z.x, z.y - z.radius), P.ivory2);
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

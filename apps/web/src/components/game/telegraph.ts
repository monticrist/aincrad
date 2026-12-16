import type { BattleAreaView, BattleEventView } from '@aincrad/shared';

/**
 * Enemy attack telegraphs: one presentation shared by the animated stage, the tactical map and the labs.
 *
 * Pure and deterministic. Everything is derived from the authoritative battle clock (the fractional playback head in
 * ticks) and the event stream: no wall-clock timers, so pause, scrubbing, frame steps and every playback speed show
 * the same state for the same tick.
 *
 * Visual language (Illfang redesign, Stage 2): a pale-pink area unfolds from the attack origin, a thin red boundary
 * shows the final reach, and a red wave line travels from the origin to that boundary, arriving exactly at the impact
 * tick. The wave is a timing indicator only: a single-impact attack resolves over its whole area at the impact tick,
 * and standing behind the wave is not safe. A short pulse marks the impact, then the decal is gone. A wind-up that
 * ends without resolving (cut, phase change, the caster down or acting again, the battle over) disappears at that
 * event instead of lingering until its predicted impact.
 */

/** Timing and stroke constants (colours are design tokens: `--telegraph-*`). */
export const TELEGRAPH = {
  /** the area unfolds over this long, or over `unfoldMaxShare` of a shorter wind-up */
  unfoldMs: 220,
  unfoldMaxShare: 0.2,
  /** impact pulse and fade after the wave reaches the boundary */
  impactMs: 200,
  areaOpacity: 0.2,
  boundaryOpacity: 0.85,
  waveOpacity: 1,
  /** trailing echoes behind the wave line, as fractions of the full radius (a subtle gradient, not a fill) */
  trail: [0.035, 0.07, 0.11] as readonly number[],
  trailOpacity: [0.4, 0.22, 0.1] as readonly number[],
  /** boundary and wave drawn again over a towering figure that hides part of the area (strength) */
  occludedAlpha: 0.6,
} as const;

export interface TelegraphColors { area: string; boundary: string; wave: string; waveHi: string }

/** Read the telegraph tokens from CSS (shared by every renderer). */
export function telegraphColors(cs: CSSStyleDeclaration): TelegraphColors {
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return { area: v('--telegraph-area'), boundary: v('--telegraph-boundary'), wave: v('--telegraph-wave'), waveHi: v('--telegraph-wave-hi') };
}

/** The authoritative life of one telegraph: shown from `start`, impact at `impact`, gone at `end`. */
export interface TelegraphSpan {
  ev: BattleEventView;
  area: BattleAreaView;
  caster: string;
  start: number;
  /** the tick the attack resolves (the wave reaches the boundary) */
  impact: number;
  /** cancelled: the tick of the event that ended the wind-up; resolved: the impact tick */
  end: number;
  cancelled: boolean;
}

/** Caster events that mean the wind-up is no longer being performed. */
const ENDS_WINDUP = new Set(['cut', 'phase', 'down', 'withdrawn', 'prep', 'telegraph']);
/** Caster events that are the attack resolving (at its impact tick). */
const RESOLVES = new Set(['hit', 'avoid', 'leap', 'guardClash', 'parryResolve', 'recover', 'counterWindow']);

/**
 * Every telegraph in an event stream with the tick it really ended. Events are in the battle's stable order, so a
 * caster event after the telegraph and before its impact tick ended it; at the impact tick itself, only one that
 * comes before the attack resolves does. A stream read in windows may not yet hold the ending event: the span then
 * runs to its impact until the next read brings it.
 */
export function telegraphSpans(events: readonly BattleEventView[]): TelegraphSpan[] {
  const out: TelegraphSpan[] = [];
  const open = new Map<string, { span: TelegraphSpan; resolved: boolean }[]>();
  const close = (s: TelegraphSpan, t: number) => { s.cancelled = true; s.end = t; };
  for (const e of events) {
    if (e.k === 'end') {
      for (const list of open.values()) for (const o of list) if (!o.resolved && e.t < o.span.impact) close(o.span, e.t);
      open.clear();
      continue;
    }
    const u = e.u;
    if (!u) continue;
    const list = open.get(u);
    if (list?.length) {
      for (const o of list) {
        if (o.resolved) continue;
        const s = o.span;
        if (e.t > s.impact) { o.resolved = true; continue; }
        if (e.t === s.impact && RESOLVES.has(e.k)) { o.resolved = true; continue; }
        if (ENDS_WINDUP.has(e.k) && (e.t < s.impact || (e.t === s.impact && e.k !== 'prep' && e.k !== 'telegraph'))) {
          close(s, e.t);
          o.resolved = true;
        }
      }
      open.set(u, list.filter((o) => !o.resolved));
    }
    if (e.k === 'telegraph' && e.area) {
      const impact = e.until ?? e.t + 1;
      const span: TelegraphSpan = { ev: e, area: e.area, caster: u, start: e.t, impact, end: impact, cancelled: false };
      out.push(span);
      open.set(u, [...(open.get(u) ?? []), { span, resolved: false }]);
    }
  }
  return out;
}

/** What a telegraph looks like at one moment: each value 0–1. */
export interface TelegraphState {
  /** how far the area has unfolded from the origin */
  unfold: number;
  /** where the wave line is, from the origin (0) to the boundary (1, the impact) */
  wave: number;
  /** impact pulse, 1 at the impact fading to 0 (0 before the impact) */
  pulse: number;
  /** overall opacity (fades with the pulse) */
  alpha: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (v: number) => 1 - (1 - v) ** 3;

/** The telegraph's state at a (fractional) tick, or null when it is not shown. */
export function telegraphStateAt(s: TelegraphSpan, tick: number, tickMs: number, reduced = false): TelegraphState | null {
  if (tick < s.start) return null;
  if (s.cancelled) { if (tick >= s.end) return null; }
  else if (tick >= s.impact + (reduced ? 0 : TELEGRAPH.impactMs / tickMs)) return null;
  const durMs = Math.max(tickMs, (s.impact - s.start) * tickMs);
  const elapsedMs = (tick - s.start) * tickMs;
  if (tick >= s.impact) {
    const pulse = 1 - clamp01(((tick - s.impact) * tickMs) / TELEGRAPH.impactMs);
    return { unfold: 1, wave: 1, pulse, alpha: pulse };
  }
  const unfoldMs = Math.min(TELEGRAPH.unfoldMs, durMs * TELEGRAPH.unfoldMaxShare);
  const unfold = reduced ? 1 : easeOut(clamp01(elapsedMs / unfoldMs));
  const wave = clamp01((elapsedMs - unfoldMs) / Math.max(1, durMs - unfoldMs));
  return { unfold, wave, pulse: 0, alpha: 1 };
}

/** Telegraphs shown at a tick, with their state. */
export function telegraphsAt(spans: readonly TelegraphSpan[], tick: number, tickMs: number, reduced = false) {
  const out: { span: TelegraphSpan; state: TelegraphState }[] = [];
  for (const span of spans) {
    const state = telegraphStateAt(span, tick, tickMs, reduced);
    if (state) out.push({ span, state });
  }
  return out;
}

/* ------------------------------------------------------------ geometry (world metres) */

export interface P2 { x: number; y: number }

const ARC_STEPS = 32;

/** The attack region's outline in world metres, scaled from its origin by `k` (the unfold). */
export function areaOutline(a: BattleAreaView, k = 1): P2[] {
  if (a.shape === 'circle') {
    const r = a.radius * k;
    return Array.from({ length: ARC_STEPS }, (_, i) => {
      const t = (i / ARC_STEPS) * Math.PI * 2;
      return { x: a.x + Math.cos(t) * r, y: a.y + Math.sin(t) * r };
    });
  }
  if (a.shape === 'cone') {
    const half = ((a.angle ?? 60) * Math.PI) / 360;
    const r = a.radius * k;
    const pts: P2[] = [{ x: a.x, y: a.y }];
    for (let i = 0; i <= ARC_STEPS; i++) {
      const t = a.dir - half + (2 * half * i) / ARC_STEPS;
      pts.push({ x: a.x + Math.cos(t) * r, y: a.y + Math.sin(t) * r });
    }
    return pts;
  }
  const w = (a.width ?? 1.5) / 2;
  const len = a.radius * k;
  const nx = -Math.sin(a.dir) * w, ny = Math.cos(a.dir) * w;
  const ex = a.x + Math.cos(a.dir) * len, ey = a.y + Math.sin(a.dir) * len;
  return [{ x: a.x + nx, y: a.y + ny }, { x: ex + nx, y: ey + ny }, { x: ex - nx, y: ey - ny }, { x: a.x - nx, y: a.y - ny }];
}

/** The wave line at fraction `f` of the way from the origin to the boundary (an open polyline). */
export function waveLine(a: BattleAreaView, f: number): P2[] {
  if (a.shape === 'circle') {
    const r = a.radius * f;
    return Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
      const t = (i / ARC_STEPS) * Math.PI * 2;
      return { x: a.x + Math.cos(t) * r, y: a.y + Math.sin(t) * r };
    });
  }
  if (a.shape === 'cone') {
    const half = ((a.angle ?? 60) * Math.PI) / 360;
    const r = a.radius * f;
    return Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
      const t = a.dir - half + (2 * half * i) / ARC_STEPS;
      return { x: a.x + Math.cos(t) * r, y: a.y + Math.sin(t) * r };
    });
  }
  const w = (a.width ?? 1.5) / 2;
  const d = a.radius * f;
  const cx = a.x + Math.cos(a.dir) * d, cy = a.y + Math.sin(a.dir) * d;
  const nx = -Math.sin(a.dir) * w, ny = Math.cos(a.dir) * w;
  return [{ x: cx + nx, y: cy + ny }, { x: cx - nx, y: cy - ny }];
}

/* ------------------------------------------------------------ canvas painter (any projection) */

type Ctx = CanvasRenderingContext2D;

function trace(g: Ctx, pts: P2[], project: (p: P2) => P2, closed: boolean) {
  g.beginPath();
  pts.forEach((p, i) => { const q = project(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
  if (closed) g.closePath();
}

/**
 * Draw one telegraph on a canvas whose ground plane is given by `project` (world metres → canvas pixels): the oblique
 * stage projection or the top-down tactical scale. Line widths are in canvas pixels.
 */
export function paintTelegraph(g: Ctx, a: BattleAreaView, st: TelegraphState, project: (p: P2) => P2, C: TelegraphColors, line = 1,
  opts: { linesOnly?: boolean; alpha?: number } = {}) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const outline = areaOutline(a, st.unfold);
  trace(g, outline, project, true);
  // linesOnly: the boundary and the wave alone, at a reduced strength (drawn again over a figure that hides the decal)
  const k = opts.alpha ?? 1;
  if (!opts.linesOnly) {
    g.globalAlpha = TELEGRAPH.areaOpacity * st.alpha;
    g.fillStyle = C.area;
    g.fill();
  }
  g.globalAlpha = TELEGRAPH.boundaryOpacity * st.alpha * k;
  g.strokeStyle = C.boundary;
  g.lineWidth = 1.4 * line;
  g.stroke();
  if (st.pulse > 0) {
    // impact: the boundary flashes in the wave colour and fades with the decal
    g.globalAlpha = st.pulse * k;
    g.strokeStyle = C.wave;
    g.lineWidth = (2 + 2.5 * st.pulse) * line;
    g.stroke();
  } else if (st.wave > 0.015) {
    const closed = a.shape === 'circle';
    TELEGRAPH.trail.forEach((d, i) => {
      const f = st.wave - d;
      if (f <= 0.01) return;
      trace(g, waveLine(a, f), project, closed);
      g.globalAlpha = TELEGRAPH.trailOpacity[i]! * st.alpha * k;
      g.strokeStyle = C.wave;
      g.lineWidth = 1.6 * line;
      g.stroke();
    });
    trace(g, waveLine(a, st.wave), project, closed);
    g.globalAlpha = TELEGRAPH.waveOpacity * st.alpha * k;
    g.strokeStyle = C.wave;
    g.lineWidth = 2.6 * line;
    g.stroke();
    g.strokeStyle = C.waveHi;
    g.lineWidth = 0.9 * line;
    g.stroke();
  }
  g.restore();
}

/** SVG path data for an outline or wave line in world metres (the raid lab's top-down debug map). */
export function svgPath(pts: P2[], closed: boolean): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ') + (closed ? ' Z' : '');
}

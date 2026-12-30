import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkle } from 'lucide-react';
import {
  ko, type BattleAreaView, type BattleEventView, type BattleFrame, type BattleFrameUnit, type BattlePhase, type BattleUnitView,
} from '@aincrad/shared';
import { wayName } from '../../lib/ways.ts';
import { HealthBar } from './HealthBar.tsx';
import { paintTelegraph, telegraphColors, telegraphsAt, telegraphSpans } from './telegraph.ts';

const B = ko.battle;

/* ------------------------------------------------------------ shared playback helpers */

export interface UnitState { x: number; y: number; hp: number; ph: BattlePhase; facing: number }

/** Interpolated unit positions at a (fractional) tick, from frames sampled every few ticks. */
export function stateAt(frames: BattleFrame[], tick: number): Map<string, UnitState> {
  const out = new Map<string, UnitState>();
  if (frames.length === 0) return out;
  let i = frames.findIndex((f) => f.t > tick);
  if (i === -1) i = frames.length;
  const a = frames[Math.max(0, i - 1)]!;
  const b = frames[Math.min(frames.length - 1, i)]!;
  const k = b.t === a.t ? 0 : Math.min(1, Math.max(0, (tick - a.t) / (b.t - a.t)));
  const bm = new Map(b.u.map((u) => [u[0], u]));
  for (const ua of a.u) {
    const ub: BattleFrameUnit = bm.get(ua[0]) ?? ua;
    out.set(ua[0], { x: (ua[1] + (ub[1] - ua[1]) * k) / 10, y: (ua[2] + (ub[2] - ua[2]) * k) / 10, hp: ua[3], ph: ua[4], facing: ua[5] / 100 });
  }
  for (const ub of b.u) if (!out.has(ub[0])) out.set(ub[0], { x: ub[1] / 10, y: ub[2] / 10, hp: ub[3], ph: ub[4], facing: ub[5] / 100 });
  return out;
}

/** Telegraph events still in their wind-up at a tick: a wind-up ended early (cut, phase, caster down) is not. */
export function activeTelegraphs(events: BattleEventView[], tick: number) {
  return telegraphSpans(events).filter((s) => s.start <= tick && tick < s.end).map((s) => s.ev);
}

interface Palette { [k: string]: string }
function palette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    night: v('--c-night'), plate: v('--c-plate'), raised: v('--c-plate-raised'), rule: v('--c-rule'), ruleStrong: v('--c-rule-strong'),
    steel: v('--c-steel'), steelBright: v('--c-steel-bright'), ivory: v('--c-ivory'), ivory2: v('--c-ivory-2'), ivory3: v('--c-ivory-3'),
    bronze: v('--c-bronze'), bronzeBright: v('--c-bronze-bright'), caution: v('--c-caution'), cautionWash: v('--c-caution-wash'),
    danger: v('--c-danger'), font: v('--font-ui') || 'sans-serif',
    hpHigh: v('--hp-high'), hpMid: v('--hp-mid'), hpLow: v('--hp-low'),
  };
}

/* ------------------------------------------------------------ battlefield */

/**
 * 2D battlefield. Functional shapes: role glyph inside a party ring, HP arc, facing wedge; telegraphed areas only
 * while observable (from the moment the wind-up starts). Nothing is decided here.
 */
/** Raid Operation markers: authored tactical zones and each party's current destination (from the server view). */
export interface FieldOverlay {
  zones: { id: string; nameKo: string; x: number; y: number; radius: number }[];
  destinations: { partyId: string; label: string; x: number; y: number; mine: boolean }[];
  picked: { x: number; y: number } | null;
}

export function TacticalBattlefield({ field, units, frames, events, tick, tickMs = 100, highlight, onHover, myPartyId, overlay, onPickPoint }: {
  field: { w: number; h: number }; units: BattleUnitView[]; frames: BattleFrame[]; events: BattleEventView[]; tick: number; tickMs?: number;
  highlight: string | null; onHover: (id: string | null) => void; myPartyId: string | null;
  overlay?: FieldOverlay | null; onPickPoint?: ((p: { x: number; y: number }) => void) | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(600);
  const height = Math.round(width * (field.h / field.w));
  const positions = useMemo(() => stateAt(frames, tick), [frames, tick]);
  const spans = useMemo(() => telegraphSpans(events), [events]);
  const reduced = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const telegraphs = useMemo(() => telegraphsAt(spans, tick, tickMs, reduced), [spans, tick, tickMs, reduced]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(280, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = width * dpr;
    cv.height = height * dpr;
    const g = cv.getContext('2d');
    if (!g) return;
    const P = palette(cv);
    const s = width / field.w;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = P.night!;
    g.fillRect(0, 0, width, height);
    // grid every 5 m
    g.strokeStyle = P.rule!;
    g.lineWidth = 1;
    for (let x = 0; x <= field.w; x += 5) { g.beginPath(); g.moveTo(x * s + 0.5, 0); g.lineTo(x * s + 0.5, height); g.stroke(); }
    for (let y = 0; y <= field.h; y += 5) { g.beginPath(); g.moveTo(0, y * s + 0.5); g.lineTo(width, y * s + 0.5); g.stroke(); }
    // withdrawal edge
    g.fillStyle = P.raised!;
    g.fillRect(0, 0, 0.6 * s, height);

    if (overlay) drawOverlay(g, overlay, units, positions, s, P);
    const C = telegraphColors(getComputedStyle(cv));
    for (const { span, state } of telegraphs) paintTelegraph(g, span.area, state, (p) => ({ x: p.x * s, y: p.y * s }), C);

    const r = Math.max(7, 0.55 * s);
    for (const u of units) {
      const p = positions.get(u.id);
      if (!p || p.ph === 'withdrawn') continue;
      const cx = p.x * s;
      const cy = p.y * s;
      const hl = highlight === u.id;
      g.globalAlpha = p.ph === 'down' ? 0.35 : 1;
      // facing wedge
      g.fillStyle = u.side === 'enemy' ? P.ivory3! : P.steel!;
      g.beginPath();
      g.moveTo(cx + Math.cos(p.facing) * (r + 6), cy + Math.sin(p.facing) * (r + 6));
      g.lineTo(cx + Math.cos(p.facing + 0.5) * r, cy + Math.sin(p.facing + 0.5) * r);
      g.lineTo(cx + Math.cos(p.facing - 0.5) * r, cy + Math.sin(p.facing - 0.5) * r);
      g.fill();
      // body
      g.fillStyle = u.side === 'enemy' ? P.raised! : P.plate!;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      // party ring
      g.lineWidth = hl ? 3 : 2;
      g.strokeStyle = hl ? P.ivory! : u.side === 'enemy' ? P.ivory3! : u.partyId === myPartyId ? P.bronze! : P.steelBright!;
      if (p.ph === 'recover') g.setLineDash([3, 3]);
      g.stroke();
      g.setLineDash([]);
      // HP arc: neon green → orange (≤ 50 %) → red (≤ 25 %)
      const frac = u.side === 'enemy' ? p.hp / 1000 : p.hp / (u.maxHp ?? 1);
      g.strokeStyle = frac <= 0.25 ? P.hpLow! : frac <= 0.5 ? P.hpMid! : P.hpHigh!;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(cx, cy, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, frac));
      g.stroke();
      // role glyph
      drawGlyph(g, u, cx, cy, r * 0.5, P);
      // phase marks
      if (p.ph === 'prep') { g.strokeStyle = P.bronzeBright!; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r + 8, 0, Math.PI * 2); g.stroke(); }
      if (p.ph === 'down') {
        g.strokeStyle = P.danger!; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - r * 0.6, cy - r * 0.6); g.lineTo(cx + r * 0.6, cy + r * 0.6); g.moveTo(cx + r * 0.6, cy - r * 0.6); g.lineTo(cx - r * 0.6, cy + r * 0.6); g.stroke();
      }
      g.globalAlpha = 1;
      if (width >= 480 || hl) {
        g.fillStyle = hl ? P.ivory! : P.ivory2!;
        g.font = `11px ${P.font}`;
        g.textAlign = 'center';
        g.fillText(u.nameKo, cx, cy + r + 16);
      }
    }
  }, [width, height, field, units, positions, telegraphs, highlight, tick, myPartyId, overlay]);

  const pick = (ev: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = width / field.w;
    const x = (ev.clientX - rect.left) / s;
    const y = (ev.clientY - rect.top) / s;
    let best: string | null = null;
    let bd = 1.2;
    for (const [id, p] of positions) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd && p.ph !== 'withdrawn') { bd = d; best = id; }
    }
    onHover(best);
  };

  const alive = units.filter((u) => positions.get(u.id)?.ph !== 'down' && positions.get(u.id)?.ph !== 'withdrawn');
  const summary = `${B.field}: ${B.ally} ${alive.filter((u) => u.side === 'ally').length}, ${B.enemy} ${alive.filter((u) => u.side === 'enemy').length}`
    + (overlay ? ` · ${ko.operation.fieldMarkers(overlay.zones.length, overlay.destinations.length)}` : '');
  const click = (ev: React.MouseEvent) => {
    if (!onPickPoint) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = width / field.w;
    const x = Math.round(Math.min(field.w, Math.max(0, (ev.clientX - rect.left) / s)) * 2) / 2;
    const y = Math.round(Math.min(field.h, Math.max(0, (ev.clientY - rect.top) / s)) * 2) / 2;
    onPickPoint({ x, y });
  };
  return (
    <div ref={wrapRef} className="bf-wrap">
      <canvas
        ref={canvasRef} className="bf-canvas" style={{ width, height, cursor: onPickPoint ? 'crosshair' : undefined }} role="img" aria-label={summary}
        onPointerMove={pick} onPointerLeave={() => onHover(null)} onClick={click}
      />
    </div>
  );
}

/** Zones as dashed steel circles, destinations as a lozenge with a line from the party's centre. */
function drawOverlay(g: CanvasRenderingContext2D, o: FieldOverlay, units: BattleUnitView[], positions: Map<string, UnitState>, s: number, P: Palette) {
  g.save();
  g.font = `10px ${P.font}`;
  g.textAlign = 'center';
  for (const z of o.zones) {
    g.strokeStyle = P.rule!;
    g.lineWidth = 1;
    g.setLineDash([2, 4]);
    g.beginPath();
    g.arc(z.x * s, z.y * s, z.radius * s, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = P.ivory3!;
    g.fillText(z.nameKo, z.x * s, (z.y - z.radius) * s - 3);
  }
  for (const d of o.destinations) {
    const members = units.filter((u) => u.side === 'ally' && u.partyId === d.partyId).map((u) => positions.get(u.id))
      .filter((p): p is UnitState => Boolean(p) && p!.ph !== 'down' && p!.ph !== 'withdrawn');
    const color = d.mine ? P.bronzeBright! : P.steelBright!;
    if (members.length) {
      const cx = members.reduce((n, p) => n + p.x, 0) / members.length;
      const cy = members.reduce((n, p) => n + p.y, 0) / members.length;
      g.strokeStyle = color;
      g.globalAlpha = 0.6;
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(cx * s, cy * s);
      g.lineTo(d.x * s, d.y * s);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    const r = 6;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(d.x * s, d.y * s - r);
    g.lineTo(d.x * s + r, d.y * s);
    g.lineTo(d.x * s, d.y * s + r);
    g.lineTo(d.x * s - r, d.y * s);
    g.closePath();
    g.fill();
    g.fillStyle = P.ivory2!;
    g.fillText(d.label, d.x * s, d.y * s + r + 11);
  }
  if (o.picked) {
    g.strokeStyle = P.ivory!;
    g.lineWidth = 1.5;
    const x = o.picked.x * s;
    const y = o.picked.y * s;
    g.beginPath();
    g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7);
    g.stroke();
  }
  g.restore();
}

function drawGlyph(g: CanvasRenderingContext2D, u: BattleUnitView, cx: number, cy: number, r: number, P: Palette) {
  g.strokeStyle = u.side === 'enemy' ? P.ivory2! : P.ivory!;
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 1.6;
  g.beginPath();
  if (u.side === 'enemy') {
    g.moveTo(cx, cy - r); g.lineTo(cx + r, cy + r * 0.8); g.lineTo(cx - r, cy + r * 0.8); g.closePath(); g.stroke();
  } else if (u.role === 'tank') {
    g.moveTo(cx - r, cy - r * 0.8); g.lineTo(cx + r, cy - r * 0.8); g.lineTo(cx + r, cy + r * 0.1); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy + r * 0.1); g.closePath(); g.stroke();
  } else if (u.role === 'support') {
    g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
  } else {
    g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); g.stroke();
  }
  if (u.isMe) { g.beginPath(); g.arc(cx, cy, 2, 0, Math.PI * 2); g.fill(); }
}

/* ------------------------------------------------------------ timeline */

interface Seg { from: number; to: number; kind: 'prep' | 'recover' | 'telegraph' }
interface Mark { at: number; kind: 'exec' | 'switch' | 'tactic' | 'down' | 'cut' }

/** Observable preparation / execution / post-motion tracks for each combatant, plus tactic changes. */
export function CombatTimeline({ units, events, tick, window = 120, highlight, onHover }: {
  units: BattleUnitView[]; events: BattleEventView[]; tick: number; window?: number; highlight: string | null; onHover: (id: string | null) => void;
}) {
  const from = Math.max(0, tick - window);
  const telegraphEnd = useMemo(() => new Map(telegraphSpans(events).map((s) => [s.ev, s.end])), [events]);
  const rows = useMemo(() => {
    const segs = new Map<string, Seg[]>();
    const marks = new Map<string, Mark[]>();
    const open = new Map<string, Seg>();
    const push = <T,>(m: Map<string, T[]>, id: string, v: T) => m.set(id, [...(m.get(id) ?? []), v]);
    for (const e of events) {
      if (e.t > tick) break;
      if (!e.u) {
        if (e.k === 'tactic') push(marks, '__tactics', { at: e.t, kind: 'tactic' });
        continue;
      }
      const prev = open.get(e.u);
      if (prev && (e.k === 'prep' || e.k === 'hit' || e.k === 'avoid' || e.k === 'recover' || e.k === 'down' || e.k === 'cut')) {
        prev.to = Math.min(prev.to, e.t);
        open.delete(e.u);
      }
      if (e.k === 'prep') {
        const s: Seg = { from: e.t, to: e.until ?? tick, kind: 'prep' };
        push(segs, e.u, s);
        if (e.until === undefined) open.set(e.u, s);
      } else if (e.k === 'recover') {
        const s: Seg = { from: e.t, to: e.until ?? tick, kind: 'recover' };
        push(segs, e.u, s);
        if (e.until === undefined) open.set(e.u, s);
      } else if (e.k === 'telegraph') push(segs, e.u, { from: e.t, to: telegraphEnd.get(e) ?? e.until ?? tick, kind: 'telegraph' });
      else if (e.k === 'hit' || e.k === 'avoid') push(marks, e.u, { at: e.t, kind: 'exec' });
      else if (e.k === 'switch') push(marks, e.partner ?? e.u, { at: e.t, kind: 'switch' });
      else if (e.k === 'down') push(marks, e.u, { at: e.t, kind: 'down' });
      else if (e.k === 'cut') {
        // a technique broken off: its startup bar ends here
        const last = segs.get(e.u)?.at(-1);
        if (last && last.kind === 'prep' && last.to > e.t) last.to = e.t;
        push(marks, e.u, { at: e.t, kind: 'cut' });
      }
    }
    return { segs, marks };
  }, [events, tick, telegraphEnd]);
  const pct = (t: number) => `${(Math.max(0, Math.min(window, t - from)) / window) * 100}%`;
  const width = (a: number, b: number) => `${(Math.max(0, Math.min(tick, b) - Math.max(from, a)) / window) * 100}%`;
  const ordered = [...units.filter((u) => u.side === 'ally'), ...units.filter((u) => u.side === 'enemy')];
  return (
    <div className="tl">
      <ul className="tl-legend" aria-hidden="true">
        {(['prep', 'exec', 'recover', 'telegraph', 'switch', 'tactic'] as const).map((k) => (
          <li key={k}><span className="tl-key" data-kind={k} />{B.tracks[k]}</li>
        ))}
      </ul>
      <div className="tl-rows">
        <div className="tl-row tl-row-tactics">
          <span className="tl-name">{B.tracks.tactic}</span>
          <span className="tl-track">
            {(rows.marks.get('__tactics') ?? []).filter((m) => m.at >= from).map((m, i) => <span key={i} className="tl-mark" data-kind="tactic" style={{ left: pct(m.at) }} />)}
          </span>
        </div>
        {ordered.map((u) => (
          <div key={u.id} className="tl-row" data-side={u.side} data-hl={highlight === u.id ? '' : undefined}
            onPointerEnter={() => onHover(u.id)} onPointerLeave={() => onHover(null)}>
            <span className="tl-name">{u.nameKo}</span>
            <span className="tl-track">
              {(rows.segs.get(u.id) ?? []).filter((s) => s.to >= from && s.from <= tick).map((s, i) => (
                <span key={i} className="tl-seg" data-kind={s.kind} style={{ left: pct(s.from), width: width(s.from, s.to) }} />
              ))}
              {(rows.marks.get(u.id) ?? []).filter((m) => m.at >= from).map((m, i) => (
                <span key={`m${i}`} className="tl-mark" data-kind={m.kind} style={{ left: pct(m.at) }} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ log */

type Filter = keyof typeof B.filter;
/** combat-1.9: a fighter thrown at least this far (m) gets its own log line */
const THROWN_LINE_M = 3;
const thrownM = (e: BattleEventView) => (e.bound ? Math.hypot(e.bound.tx - e.bound.x, e.bound.ty - e.bound.y) : 0);
const FILTERS: Record<Filter, (e: BattleEventView) => boolean> = {
  all: () => true,
  hits: (e) => e.k === 'hit' || e.k === 'switch' || e.k === 'telegraph' || e.k === 'trample' || e.k === 'shockwave' || e.k === 'fall' || (e.k === 'knock' && thrownM(e) >= THROWN_LINE_M),
  defense: (e) => e.k === 'avoid' || e.k === 'cut' || e.k === 'guardClash' || e.k === 'clash' || (e.k === 'hit' && (e.res === 'guard' || e.res === 'counter' || e.res === 'clash' || e.res === 'met' || e.res === 'deflect')),
  tactics: (e) => e.k === 'brace' || e.k === 'tactic' || e.k === 'tacticApplied' || e.k === 'mission' || e.k === 'order' || e.k === 'relief' || e.k === 'rout',
  status: (e) => ['down', 'withdraw', 'withdrawn', 'crystal', 'teleport', 'fallback', 'nerve', 'broke', 'desert', 'rout', 'potion', 'heal', 'summon', 'phase', 'end'].includes(e.k) || (e.k === 'bound' && Boolean(e.bound?.crash)),
};

export function eventLine(e: BattleEventView, name: (id?: string) => string): string | null {
  const E = B.ev;
  switch (e.k) {
    case 'hit': {
      const how = e.vuln ? E.vulnHit : e.res === 'clash' ? E.clash : e.res === 'met' ? E.met : e.res === 'deflect' ? E.deflect : e.res === 'counter' ? E.counter : e.res === 'guard' ? E.guard : e.res === 'punish' ? E.punish : '';
      const way = e.way ? E.way(wayName(e.way)) : '';
      return E.hit(name(e.u) + (e.nameKo ? ` ${e.nameKo}` : ''), name(e.target), e.dmg ?? 0, how + way);
    }
    case 'avoid':
      return e.res === 'miss' ? E.miss(name(e.u)) : e.res === 'blocked' ? E.blocked(name(e.u)) : (E[e.res as 'evade' | 'parry' | 'dodge'] ?? E.evade)(name(e.u), name(e.target));
    case 'telegraph': return E.telegraph(name(e.u), e.nameKo ?? '');
    case 'stagger': return E.stagger(name(e.u));
    case 'cut': return E.cut(name(e.u), e.nameKo ?? '');
    case 'guardClash':
      return e.res === 'failed' ? E.guardFailed(name(e.u)) : E.guardClash((e.participants ?? []).map((p) => name(p)).join('·'), name(e.u), e.res === 'full');
    case 'clash': return E.sweepClash(name(e.u), name(e.target), e.res ?? 'failed');
    case 'sweepStop': return E.sweepStop(name(e.u));
    case 'vulnerable': return e.res === 'open' ? E.postureBroken(name(e.u)) : E.postureKept(name(e.u));
    case 'steady': return E.steady(name(e.u));
    case 'attention': return E.attention(name(e.u), name(e.target));
    case 'switch': return E.switch(name(e.u), name(e.partner));
    case 'heal': return E.heal(name(e.u), name(e.target), e.amount ?? 0, e.overMs);
    case 'potion': return E.potion(name(e.u), e.amount ?? 0, e.overMs);
    case 'taunt': return E.taunt(name(e.u));
    case 'down': return E.down(name(e.u));
    case 'withdraw': return E.withdraw(name(e.u));
    case 'crystal': return E.crystal(name(e.u), e.res);
    case 'teleport': return E.teleport(name(e.u));
    case 'fallback': return E.fallback(name(e.u));
    case 'broke': return E.broke(name(e.u), e.res === 'spare');
    case 'desert': return E.desert(name(e.u));
    case 'relief': return E.relief(e.party ?? '', e.res ?? 'request', e.byParty ?? '');
    case 'rout': return E.rout(e.party ?? '');
    // only a landing among fighters is worth a line; an ordinary bound is seen on the stage
    case 'bound': return e.bound?.crash ? E.crash(name(e.u), e.bound.crash) : null;
    case 'trample': return E.trample(name(e.u), name(e.target), e.dmg ?? 0);
    case 'shockwave': return E.shockwave(name(e.u), name(e.target), e.dmg ?? 0);
    case 'fall': return E.fall(name(e.u), e.dmg ?? 0);
    case 'brace': return E.brace(name(e.u), name(e.target));
    // only a real throw is worth a line (a few metres); the small ones are seen on the stage
    case 'knock': return thrownM(e) >= THROWN_LINE_M ? E.thrown(name(e.u), thrownM(e), Boolean(e.bound?.wall)) : null;
    case 'nerve': return E.nerve(name(e.u), name(e.target), e.res ?? 'held');
    case 'withdrawn': return E.withdrawn(name(e.u));
    case 'summon': return E.summon(name(e.u));
    case 'phase': return E.phase(name(e.u), e.nameKo ?? '');
    case 'tactic': return E.tactic(ko.party.category[e.category!], e.directiveKo ?? '', (((e.applyAt ?? e.t) - e.t) / 10).toFixed(1));
    case 'tacticApplied': return E.tacticApplied(ko.party.category[e.category!], e.directiveKo ?? '');
    case 'prep': return e.act === 'skill' && e.nameKo ? E.skill(name(e.u), e.nameKo) : null;
    case 'release': return e.nameKo ? E.release(name(e.u), e.nameKo, E.releaseWhy[e.reason ?? ''] ?? '') : null;
    case 'end': return E.end(B.outcome[(e.outcome ?? 'running') as keyof typeof B.outcome]);
    case 'mission': {
      const O = ko.operation;
      // pending → active transitions are noise in the log; the operation panel shows them
      return O.evMission(name(e.party), O.kinds[e.missionKind ?? ''] ?? '', O.states[e.missionState ?? ''] ?? '', e.reason ? O.reasons[e.reason] ?? '' : '');
    }
    case 'order': return ko.operation.evOrder(name(e.party), ko.operation.kinds[e.missionKind ?? ''] ?? '');
    default: return null;
  }
}

export function CombatEventLog({ units, events, tick, tickMs, highlight, onHover, partyName }: {
  units: BattleUnitView[]; events: BattleEventView[]; tick: number; tickMs: number; highlight: string | null; onHover: (id: string | null) => void;
  partyName?: (id: string) => string | null;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const names = useMemo(() => new Map(units.map((u) => [u.id, u.nameKo])), [units]);
  const name = (id?: string) => (id ? names.get(id) ?? partyName?.(id) ?? id : '');
  const lines = useMemo(() => events.filter((e) => e.t <= tick && FILTERS[filter](e))
    .map((e) => ({ e, text: eventLine(e, name) })).filter((x) => x.text).slice(-80).reverse(), [events, tick, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="clog">
      <div className="clog-filters" role="group" aria-label={B.log}>
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <button key={f} type="button" className="chip-btn" aria-pressed={filter === f} onClick={() => setFilter(f)}>{B.filter[f]}</button>
        ))}
      </div>
      <ol className="clog-list" aria-live="off">
        {lines.map(({ e, text }, i) => (
          <li key={`${e.t}-${i}`} data-hl={highlight && (e.u === highlight || e.target === highlight) ? '' : undefined}
            onPointerEnter={() => onHover(e.u ?? null)} onPointerLeave={() => onHover(null)}>
            <span className="clog-t num">{B.tickAt(((e.t * tickMs) / 1000).toFixed(1))}</span>
            <span className="clog-text" data-k={e.k}>{text}</span>
            {e.discovery && <span className="frag-new"><Sparkle aria-hidden="true" strokeWidth={1.75} />{B.ev.discovery}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------ party status */

export function BattlePartyStatus({ units, frames, tick, highlight, onHover, partyName }: {
  units: BattleUnitView[]; frames: BattleFrame[]; tick: number; highlight: string | null; onHover: (id: string | null) => void;
  /** raid: label each member with their party */
  partyName?: (partyId: string | null) => string | null;
}) {
  const st = useMemo(() => stateAt(frames, tick), [frames, tick]);
  return (
    <ul className="bps">
      {units.filter((u) => u.side === 'ally').map((u) => {
        const p = st.get(u.id);
        return (
          <li key={u.id} data-hl={highlight === u.id ? '' : undefined} onPointerEnter={() => onHover(u.id)} onPointerLeave={() => onHover(null)}>
            <div className="bps-head">
              <strong>{u.nameKo}</strong>
              <span className="faint">{partyName?.(u.partyId) ? `${partyName(u.partyId)} · ` : ''}{u.kind === 'npc' ? ko.party.npc : u.role ? ko.party.roles[u.role] : ''}{u.isMe ? ` · ${ko.party.me}` : ''}</span>
              <span className="bps-phase" data-ph={p?.ph}>{p ? B.phase[p.ph] : ''}</span>
            </div>
            <HealthBar hp={Math.round(p?.hp ?? 0)} maxHp={u.maxHp ?? 1} compact />
          </li>
        );
      })}
    </ul>
  );
}

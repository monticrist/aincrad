import { useMemo } from 'react';
import { ArrowDownUp } from 'lucide-react';
import { ko, type MemberTimelineView } from '@aincrad/shared';
import { positionFor, styleFor } from '@aincrad/game-data/public';
import { planTimetable } from '@aincrad/game-engine/public';
import { planHunter, secs } from '../../lib/kit.ts';
import { StatusLine } from '../ui/StatusLine.tsx';

const K = ko.kit;
/** px per second of fight: the strip scrolls sideways when it is wider than the plate */
const PX_PER_S = 72;

export interface PartyLane {
  key: string;
  name: string;
  me?: boolean;
  /** a candidate shown before hiring */
  preview?: boolean;
  timeline: MemberTimelineView;
}

/**
 * The party's opening on one clock (A32): every member's timeline from contact, run against the others by the field
 * simulation's own rules (shared timetable module) — first moves by position, techniques with startup and post-motion,
 * and the Switches that the rotation and the 0.8 s window allow. No monster is simulated, so no hidden data is used.
 */
export function PartyTimeline({ lanes, spanMs = 8000, bare = false, tempo }: {
  lanes: PartyLane[]; spanMs?: number; tempo?: 'disciplined' | 'efficient';
  /** strip only, no summary (a single adventurer in the hire list) */
  bare?: boolean;
}) {
  const plan = useMemo(() => planTimetable(lanes.map((l) => planHunter(l.timeline)), spanMs, tempo), [lanes, spanMs, tempo]);
  const pct = (ms: number) => `${(Math.max(0, Math.min(spanMs, ms)) / spanMs) * 100}%`;
  const width = `max(100%, ${Math.round((spanMs / 1000) * PX_PER_S)}px)`;
  const order = lanes.map((l, i) => ({ l, i, p: positionFor(l.timeline.position) })).sort((a, b) => a.p.order - b.p.order || a.i - b.i);
  const nextStart = (i: number, start: number) => plan.actions.find((a) => a.hunter === i && a.start > start)?.start ?? spanMs;

  return (
    <div className="ptl">
      <div className="ptl-body">
        <ol className="ptl-labels" aria-hidden="true">
          <li className="ptl-axis-label" />
          {lanes.map((l) => {
            const pos = positionFor(l.timeline.position);
            return (
              <li key={l.key} className="ptl-label" data-me={l.me ? '' : undefined} data-preview={l.preview ? '' : undefined}>
                <strong>{l.me ? `${l.name} · ${K.me}` : l.name}</strong>
                <span>{pos.nameKo} · {styleFor(l.timeline.weapon, l.timeline.style).nameKo}{l.preview ? ` · ${K.preview}` : ''}</span>
              </li>
            );
          })}
        </ol>
        <div className="ptl-tracks" style={{ width }}>
          <div className="ptl-axis num" aria-hidden="true">
            {Array.from({ length: Math.floor(spanMs / 1000) + 1 }, (_, s) => <span key={s} style={{ left: pct(s * 1000) }}>{s}s</span>)}
          </div>
          <ol className="ptl-lanes" aria-label={K.lanesAria(secs(spanMs))}>
            {lanes.map((l, i) => {
              const acts = plan.actions.filter((a) => a.hunter === i);
              const pos = positionFor(l.timeline.position);
              return (
                <li key={l.key} className="ptl-lane" data-preview={l.preview ? '' : undefined} aria-label={K.laneAria(l.name, pos.nameKo, acts.length)}>
                  <span className="ptl-open" style={{ width: pct(l.timeline.openMs) }} aria-hidden="true" />
                  {acts.map((a) => {
                    const st = l.timeline.steps[a.step % l.timeline.steps.length]!;
                    const end = a.kind === 'skill' ? a.stiffEnd : a.kind === 'wait' ? a.stiffEnd : nextStart(i, a.start);
                    return (
                      <span
                        key={`${a.start}-${a.step}`} className="ptl-act" data-kind={a.kind} data-sw={a.switchedIn ? '' : undefined}
                        data-out={a.handedOver ? '' : undefined} style={{ left: pct(a.start), width: pct(end - a.start) }}
                        role="img" aria-label={K.stepAria(a.kind === 'wait' ? ko.doctrine.timeline.wait : st.nameKo, secs(a.start), a.switchedIn)}
                      >
                        {a.kind === 'skill' && <i className="ptl-startup" style={{ width: `${((a.land - a.start) / Math.max(1, end - a.start)) * 100}%` }} />}
                        {a.kind === 'skill' && <b className="ptl-name">{st.nameKo}</b>}
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ol>
          <div className="ptl-switches" aria-hidden="true">
            {plan.switches.map((s) => {
              const lo = Math.min(s.from, s.to);
              const hi = Math.max(s.from, s.to);
              return (
                <span
                  key={`${s.at}-${s.from}`} className="ptl-switch"
                  style={{ left: pct(s.at), top: `calc(var(--ptl-axis) + ${lo} * var(--ptl-row) + var(--ptl-lane) / 2)`, height: `calc(${hi - lo} * var(--ptl-row))` }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {bare ? null : lanes.length > 1 ? (
        <>
          <p className="ptl-sum num">
            <ArrowDownUp aria-hidden="true" strokeWidth={1.75} />
            <span>{K.summary(secs(spanMs), plan.switches.length)}</span>
            <span>선행 준비 연계 기회 {plan.switches.filter(s => s.prepared).length}회</span>
            <span>{K.exposed(secs(plan.exposedMs))}</span>
            <span>{K.allLocked(secs(plan.allLockedMs))}</span>
          </p>
          <p className="faint">{K.order(order.map((o) => `${o.l.name}(${o.p.nameKo})`).join(' → '))}</p>
          {plan.switches.length === 0 && <StatusLine tone="caution">{K.noSwitch}</StatusLine>}
        </>
      ) : <p className="faint">{K.soloNote}</p>}
    </div>
  );
}

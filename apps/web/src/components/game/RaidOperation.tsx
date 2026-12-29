import { useEffect, useMemo, useState } from 'react';
import { Ban, CircleCheck, CircleDashed, Clock, Footprints, OctagonAlert, Pause, Send, Swords } from 'lucide-react';
import {
  MISSION_KINDS, SECTORS, ko, type BattleOperationView, type LiveOrder, type MissionKind, type MissionState, type MissionStep, type MissionView,
  type OperationIssue, type PositionRef, type RaidOperationView, type ZoneDef,
} from '@aincrad/shared';
import { Button } from '../ui/Button.tsx';
import { Split, SplitNow, type Picked } from '../ui/Split.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const O = ko.operation;
const sec = (ticks: number, tickMs: number) => Math.round((ticks * tickMs) / 1000);

/* ------------------------------------------------------------ state chip: icon + text, never colour alone */

const STATE_ICON: Record<MissionState, typeof Clock> = {
  pending: Clock, mobilizing: Footprints, executing: Swords, suspended: Pause, completed: CircleCheck, failed: OctagonAlert, aborted: Ban,
};

export function MissionStateChip({ state }: { state: MissionState }) {
  const Icon = STATE_ICON[state] ?? CircleDashed;
  return (
    <span className="op-state" data-state={state}>
      <Icon aria-hidden="true" strokeWidth={1.75} />
      {O.states[state] ?? state}
    </span>
  );
}

/** Expected vs actual, both shown; "late"/"early" only once something really happened. */
function timing(m: MissionView, tickMs: number) {
  const parts: string[] = [];
  if (m.activatedAt !== null && m.expectedAt !== null) parts.push(O.expected(sec(m.expectedAt - m.activatedAt, tickMs)));
  const actual = m.arrivedAt ?? m.contactAt;
  if (m.activatedAt !== null && actual !== null) {
    parts.push(O.actual(sec(actual - m.activatedAt, tickMs)));
    if (m.expectedAt !== null) {
      const d = sec(actual - m.expectedAt, tickMs);
      if (d >= 1) parts.push(O.late(d));
      else if (d <= -1) parts.push(O.early(-d));
    }
  }
  return parts.join(' · ');
}

function progress(m: MissionView) {
  const parts: string[] = [];
  if (m.arrived !== null && m.required !== null) parts.push(O.arrived(m.arrived, m.required));
  if (m.remaining !== null) parts.push(O.remaining(m.remaining));
  return parts.join(' · ');
}

/* ------------------------------------------------------------ battle: operation status */

export function OperationStatus({ op, tickMs, currentTick, partyName }: {
  op: BattleOperationView; tickMs: number; currentTick: number; partyName: (id: string) => string;
}) {
  return (
    <div className="op-status">
      <ul className="op-parties">
        {op.parties.map((p) => {
          const m = p.current;
          const next = p.missions.filter((x) => x.state === 'pending');
          const last = [...p.missions].reverse().find((x) => x.state !== 'pending');
          return (
            <li key={p.partyId} className="op-party" data-mine={p.isMine ? '' : undefined}>
              <div className="op-party-head">
                <strong>{p.name}</strong>
                {m ? <MissionStateChip state={m.state} /> : last && <MissionStateChip state={last.state} />}
              </div>
              {m ? (
                <div className="op-mission">
                  <span className="op-kind">{O.kinds[m.kind]}{m.destinationKo && <span className="faint"> → {m.destinationKo}</span>}</span>
                  {progress(m) && <span className="num op-progress">{progress(m)}</span>}
                  {timing(m, tickMs) && <span className="faint num">{timing(m, tickMs)}</span>}
                </div>
              ) : (
                <span className="faint">
                  {last && last.state === 'completed' && (last.kind === 'move' || last.kind === 'regroup') ? O.standing : O.none}
                  {last?.reason && <> · {O.reasons[last.reason] ?? last.reason}</>}
                </span>
              )}
              {next.length > 0 && (
                <ol className="op-queue">
                  {next.map((x) => (
                    <li key={x.id}>
                      <span className="faint">{O.next}</span> {O.kinds[x.kind]}{x.destinationKo && <span className="faint"> → {x.destinationKo}</span>}
                      {x.waitingKo && <span className="faint op-wait">{x.waitingKo}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
      <div className="op-orders">
        <span className="op-sub">{O.orders}</span>
        {op.orders.length === 0 ? <span className="faint">{O.noOrders}</span> : (
          <ul className="op-order-list">
            {[...op.orders].reverse().slice(0, 6).map((o) => (
              <li key={o.seq}>
                <span className="op-state" data-state={o.status === 'pending' ? 'mobilizing' : 'executing'}>
                  {o.status === 'pending' ? <Send aria-hidden="true" strokeWidth={1.75} /> : <CircleCheck aria-hidden="true" strokeWidth={1.75} />}
                  {o.status === 'pending' ? `${O.pending} · ${sec(Math.max(0, o.atTick - currentTick), tickMs)}s` : O.applied}
                </span>
                <span>{partyName(o.partyId)}: {o.summaryKo}</span>
                <span className="faint">{o.issuerRole === 'raid' ? O.fromRaid : O.fromParty}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ destination picker (shared by plan editor and orders) */

type DestChoice = string; // 'zone:<id>' | 'boss:<sector>' | 'point'
const destKey = (d: PositionRef | undefined): DestChoice => !d ? '' : d.kind === 'zone' ? `zone:${d.zoneId}` : d.kind === 'relative' && d.ref === 'boss' ? `boss:${d.sector}` : d.kind === 'point' ? 'point' : '';
function destFrom(key: DestChoice, point: { x: number; y: number } | null, distance = 3): PositionRef | undefined {
  if (key.startsWith('zone:')) return { kind: 'zone', zoneId: key.slice(5) };
  if (key.startsWith('boss:')) return { kind: 'relative', ref: 'boss', sector: key.slice(5) as typeof SECTORS[number], distance };
  if (key === 'point' && point) return { kind: 'point', x: point.x, y: point.y };
  return undefined;
}

function DestinationSelect({ id, value, zones, onChange, allowPoint, point }: {
  id: string; value: DestChoice; zones: readonly ZoneDef[]; onChange: (v: DestChoice) => void; allowPoint?: boolean; point?: { x: number; y: number } | null;
}) {
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      <optgroup label={O.zone}>{zones.map((z) => <option key={z.id} value={`zone:${z.id}`}>{z.nameKo}</option>)}</optgroup>
      <optgroup label={O.relative}>{SECTORS.map((s) => <option key={s} value={`boss:${s}`}>{O.relativeBoss(O.sectors[s]!, 3)}</option>)}</optgroup>
      {allowPoint && <option value="point" disabled={!point}>{point ? `${O.picked} · ${O.point(point.x, point.y)}` : O.mapPickHint}</option>}
    </select>
  );
}

const NEEDS_DEST = (k: MissionKind) => k === 'move' || k === 'hold' || k === 'standbyAdds';

function destLabel(d: PositionRef | undefined, zones: readonly ZoneDef[]) {
  if (!d) return '—';
  if (d.kind === 'zone') return zones.find((z) => z.id === d.zoneId)?.nameKo ?? O.zone;
  if (d.kind === 'point') return O.point(d.x, d.y);
  return O.relativeBoss(O.sectors[d.sector] ?? d.sector, d.distance);
}

/* ------------------------------------------------------------ battle: live order form */

let reqSeq = 0;
const newRequestId = () => `o${Date.now().toString(36)}${(++reqSeq).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** `short`: under the pinned battlefield of a narrow screen, where the choices come before what is to be said about them. */
export function OrderForm({ op, picked, busy, onSend, tickMs, short }: {
  op: BattleOperationView; picked: { x: number; y: number } | null; busy: boolean; tickMs: number; short?: boolean;
  onSend: (partyId: string, order: LiveOrder, requestId: string) => void;
}) {
  const allowed = op.parties.filter((p) => p.orderLockKo === null);
  const [partyId, setPartyId] = useState<string>(() => allowed.find((p) => p.isMine)?.partyId ?? allowed[0]?.partyId ?? '');
  const [kind, setKind] = useState<MissionKind>('move');
  const [dest, setDest] = useState<DestChoice>('');
  const [reinforce, setReinforce] = useState('');
  const [between, setBetween] = useState<'wait' | 'boss'>('wait');
  // a point picked on the battlefield becomes the destination
  useEffect(() => { if (picked) setDest('point'); }, [picked]);
  const lock = op.parties.find((p) => p.partyId === partyId)?.orderLockKo ?? (allowed.length === 0 ? op.parties[0]?.orderLockKo ?? O.partyLeaderOnlyOrder : null);
  const effectiveDest = dest === 'point' && !picked ? '' : dest;
  const order: LiveOrder = {
    kind,
    ...(NEEDS_DEST(kind) || (kind !== 'reinforce' && effectiveDest) ? (() => { const d = destFrom(effectiveDest, picked); return d ? { destination: d } : {}; })() : {}),
    ...(kind === 'reinforce' && reinforce ? { reinforce } : {}),
    ...(kind === 'standbyAdds' ? { between } : {}),
  };
  const why = lock
    ?? (NEEDS_DEST(kind) && !order.destination ? O.issues.missingDestination!
      : kind === 'reinforce' && !reinforce ? O.issues.badReference! : null);
  const isRaid = !op.parties.find((p) => p.partyId === partyId)?.isMine;
  return (
    <form className="op-form" onSubmit={(e) => { e.preventDefault(); if (!why) onSend(partyId, order, newRequestId()); }}>
      {!short && <p className="faint">{O.orderLead}</p>}
      <div className="op-form-grid">
        <label htmlFor="op-party">{O.orderTarget}</label>
        <select id="op-party" className="select" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
          {op.parties.map((p) => <option key={p.partyId} value={p.partyId} disabled={p.orderLockKo !== null}>{p.name}</option>)}
        </select>
        <label htmlFor="op-kind">{O.orderKind}</label>
        <select id="op-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as MissionKind)}>
          {MISSION_KINDS.map((k) => <option key={k} value={k}>{O.kinds[k]}</option>)}
        </select>
        {kind === 'reinforce' ? (
          <>
            <label htmlFor="op-reinforce">{O.orderReinforce}</label>
            <select id="op-reinforce" className="select" value={reinforce} onChange={(e) => setReinforce(e.target.value)}>
              <option value="">—</option>
              {op.parties.filter((p) => p.partyId !== partyId).map((p) => <option key={p.partyId} value={p.partyId}>{p.name}</option>)}
            </select>
          </>
        ) : NEEDS_DEST(kind) && (
          <>
            <label htmlFor="op-dest">{O.orderDestination}</label>
            <DestinationSelect id="op-dest" value={effectiveDest} zones={op.zones} onChange={setDest} allowPoint point={picked} />
          </>
        )}
        {kind === 'standbyAdds' && (
          <>
            <label htmlFor="op-between">{O.orderBetween}</label>
            <select id="op-between" className="select" value={between} onChange={(e) => setBetween(e.target.value as 'wait' | 'boss')}>
              <option value="wait">{O.between.wait}</option>
              <option value="boss">{O.between.boss}</option>
            </select>
          </>
        )}
      </div>
      <p className="faint op-help">{O.kindHelp[kind]}</p>
      <div className="op-form-actions">
        <Button kind="secondary" type="submit" busy={busy} disabledReason={why} icon={<Send aria-hidden="true" strokeWidth={1.75} />}>{O.orderSend}</Button>
        {!lock && <span className="faint num">{O.orderDelay(sec(isRaid ? op.orderTicks.raid : op.orderTicks.party, tickMs))}</span>}
      </div>
      {short && <p className="faint op-help">{O.orderLead}</p>}
    </form>
  );
}

/* ------------------------------------------------------------ raid preparation: mission plan editor */

const issueText = (i: OperationIssue) => O.issues[i.code] ?? ko.errors.generic;

/** Missions changed but not saved yet, each with the ones it started from: a plan saved meanwhile takes their place. */
export type MissionDrafts = Record<string, { from: string; steps: MissionStep[] } | undefined>;

export function OperationPlanEditor({ op, parties, isRaidLeader, busy, onSave, onReset, drafts, setDrafts }: {
  drafts: MissionDrafts; setDrafts: (change: (prev: MissionDrafts) => MissionDrafts) => void;
  op: RaidOperationView; parties: { id: string; name: string }[]; isRaidLeader: boolean; busy: string | null;
  onSave: (partyId: string, steps: MissionStep[]) => void; onReset: () => void;
}) {
  const [open, setOpen] = useState<Picked>();
  const allIds = useMemo(() => Object.values(op.plan.parties).flat().map((s) => s.id), [op.plan]);
  const missionLabel = (id: string) => {
    for (const p of parties) {
      const i = (op.plan.parties[p.id] ?? []).findIndex((s) => s.id === id);
      if (i >= 0) return `${p.name} ${i + 1}. ${O.kinds[(op.plan.parties[p.id] ?? [])[i]!.kind]}`;
    }
    return id;
  };
  return (
    <>
      <div className="fold-lead">
        <p className="muted tac-lead">{O.planLead}</p>
        {op.isDefault && <StatusLine tone="info">{O.defaultPlan}</StatusLine>}
        {op.issues.length > 0 && (
          <StatusLine tone="caution" role="alert">
            <ul className="op-issues">{[...new Set(op.issues.map(issueText))].map((t) => <li key={t}>{t}</li>)}</ul>
            {O.issuesFallback}
          </StatusLine>
        )}
        {isRaidLeader && !op.isDefault && (
          <div><Button kind="quiet" size="sm" busy={busy === 'plan-reset'} disabledReason={op.editLockKo[parties[0]?.id ?? ''] === O.planLocked ? O.planLocked : null}
            onClick={onReset}>{O.resetPlan}</Button></div>
        )}
      </div>
      <Split open={open} onOpen={setOpen} items={parties.map((p) => {
        const initial = op.plan.parties[p.id] ?? [], from = JSON.stringify(initial), draft = drafts[p.id];
        const steps = draft?.from === from ? draft.steps : initial, dirty = JSON.stringify(steps) !== from;
        return {
          id: `mission-${p.id}`, title: p.name, set: dirty,
          now: <SplitNow>{dirty && <strong>{ko.party.recruit.dirty}</strong>}<span>{steps.map((s) => O.kinds[s.kind]).join(' → ') || O.none}</span></SplitNow>,
          body: (
            <PartyPlan partyId={p.id} steps={steps} dirty={dirty} setSteps={(change) => setDrafts((prev) => ({ ...prev, [p.id]: { from, steps: change(steps) } }))}
              zones={op.zones} parties={parties} lock={op.editLockKo[p.id] ?? null} busy={busy === `plan-${p.id}`}
              takenIds={allIds} missionLabel={missionLabel} onSave={(s) => onSave(p.id, s)} />
          ),
        };
      })} />
    </>
  );
}

function PartyPlan({ partyId, steps, dirty, setSteps, zones, parties, lock, busy, takenIds, missionLabel, onSave }: {
  partyId: string; steps: MissionStep[]; dirty: boolean; setSteps: (change: (steps: MissionStep[]) => MissionStep[]) => void; zones: readonly ZoneDef[]; parties: { id: string; name: string }[]; lock: string | null; busy: boolean;
  takenIds: string[]; missionLabel: (id: string) => string; onSave: (steps: MissionStep[]) => void;
}) {
  const set = (i: number, patch: Partial<MissionStep>) => setSteps((s) => s.map((x, j) => {
    if (j !== i) return x;
    const next = { ...x, ...patch } as MissionStep;
    for (const k of Object.keys(patch) as (keyof MissionStep)[]) if (patch[k] === undefined) delete next[k];
    return next;
  }));
  const fresh = () => {
    const used = new Set([...takenIds, ...steps.map((s) => s.id)]);
    let n = steps.length + 1;
    const base = partyId.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'p';
    while (used.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  };
  const others = takenIds.filter((id) => !steps.some((s) => s.id === id));
  return (
    <div className="op-plan-party">
      {lock && <p className="faint">{lock}</p>}
      {steps.length === 0 && <span className="faint">{O.none}</span>}
      <ol className="op-steps">
        {steps.map((s, i) => (
          <li key={s.id} className="op-step">
            <div className="op-step-grid">
              <label htmlFor={`${s.id}-kind`}>{O.orderKind}</label>
              <select id={`${s.id}-kind`} className="select" value={s.kind} disabled={Boolean(lock)}
                onChange={(e) => set(i, { kind: e.target.value as MissionKind, destination: undefined, reinforce: undefined, between: undefined })}>
                {MISSION_KINDS.map((k) => <option key={k} value={k}>{O.kinds[k]}</option>)}
              </select>
              {s.kind === 'standbyAdds' && (
                <>
                  <label htmlFor={`${s.id}-between`}>{O.orderBetween}</label>
                  <select id={`${s.id}-between`} className="select" value={s.between ?? 'wait'} disabled={Boolean(lock)}
                    onChange={(e) => set(i, { between: e.target.value as 'wait' | 'boss' })}>
                    <option value="wait">{O.between.wait}</option>
                    <option value="boss">{O.between.boss}</option>
                  </select>
                </>
              )}
              {NEEDS_DEST(s.kind) && (
                <>
                  <label htmlFor={`${s.id}-dest`}>{O.orderDestination}</label>
                  {lock ? <span id={`${s.id}-dest`}>{destLabel(s.destination, zones)}</span>
                    : <DestinationSelect id={`${s.id}-dest`} value={destKey(s.destination)} zones={zones} onChange={(v) => set(i, { destination: destFrom(v, null) })} />}
                </>
              )}
              {s.kind === 'reinforce' && (
                <>
                  <label htmlFor={`${s.id}-re`}>{O.orderReinforce}</label>
                  <select id={`${s.id}-re`} className="select" value={s.reinforce ?? ''} disabled={Boolean(lock)} onChange={(e) => set(i, { reinforce: e.target.value || undefined })}>
                    <option value="">—</option>
                    {parties.filter((p) => p.id !== partyId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </>
              )}
              {(s.kind === 'move' || s.kind === 'hold' || s.kind === 'reinforce') && (
                <>
                  <label htmlFor={`${s.id}-q`}>{O.quorum}</label>
                  <select id={`${s.id}-q`} className="select" value={s.arrival?.quorum ?? 'all'} disabled={Boolean(lock)}
                    onChange={(e) => set(i, { arrival: { quorum: e.target.value as 'all' | 'majority' } })}>
                    <option value="all">{O.quorumAll}</option>
                    <option value="majority">{O.quorumMajority}</option>
                  </select>
                </>
              )}
              <label htmlFor={`${s.id}-start`}>{O.startAfter}</label>
              <select id={`${s.id}-start`} className="select" disabled={Boolean(lock)}
                value={s.start?.find((t) => t.kind === 'missionComplete')?.kind === 'missionComplete' ? (s.start.find((t) => t.kind === 'missionComplete') as { missionId: string }).missionId : ''}
                onChange={(e) => set(i, { start: e.target.value ? [{ kind: 'missionComplete', missionId: e.target.value }] : undefined })}>
                <option value="">{O.startAfterNone}</option>
                {others.map((id) => <option key={id} value={id}>{O.startAfterMission(missionLabel(id))}</option>)}
              </select>
            </div>
            <p className="faint op-help">{O.kindHelp[s.kind]}</p>
            {!lock && (
              <div className="op-step-actions">
                {i > 0 && <Button size="sm" kind="quiet" onClick={() => setSteps((x) => { const y = [...x]; [y[i - 1], y[i]] = [y[i]!, y[i - 1]!]; return y; })}>{O.moveUp}</Button>}
                <Button size="sm" kind="quiet" onClick={() => setSteps((x) => x.filter((_, j) => j !== i))}>{O.removeStep}</Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {!lock && (
        <div className="op-step-actions">
          <Button size="sm" kind="quiet" disabledReason={steps.length >= 6 ? O.issues.tooManySteps : null}
            onClick={() => setSteps((x) => [...x, { id: fresh(), kind: 'engageBoss' }])}>{O.addStep}</Button>
          {dirty && <Button size="sm" kind="secondary" busy={busy} onClick={() => onSave(steps)}>{O.savePlan}</Button>}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { FastForward, Pause, Play, Radio } from 'lucide-react';
import { ko, type BattleEventView, type BattleFrame, type BattleView, type DirectiveCategoryId, type LiveOrder } from '@aincrad/shared';
import { equippedLook } from '../components/game/hunterRig.ts';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { BattlePartyStatus, CombatEventLog, CombatTimeline, TacticalBattlefield, type FieldOverlay } from '../components/game/Battle.tsx';
import { SaidList } from '../components/game/Eve.tsx';
import { OperationStatus, OrderForm } from '../components/game/RaidOperation.tsx';
import { CombatStage } from '../components/game/stage/CombatStage.tsx';
import { TacticalDirectives } from '../components/game/TacticalDirectives.tsx';
import { DirectivePresets } from '../components/game/DirectivePresets.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { tellHeightAs, useWide } from '../lib/view.ts';
import { fmt } from '../lib/format.ts';

const B = ko.battle;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const POLL_MS = 1000;
const PACES = [1, 2, 4] as const;
/** live playback trails the server by this many ticks so interpolation always has a next frame */
const LIVE_LAG = 12;

type Main = 'field' | 'timeline' | 'report';
type Panel = 'operation' | 'party' | 'tactics' | 'log' | 'timeline';
/** px of the window's height that the bars around the battlefield take on a wide screen */
const AROUND_FIELD = 350;
/** share of the window's height for the battlefield where it stays in sight over the commands, on a narrow screen */
const FIELD_SHARE = 0.36;

const tellPin = tellHeightAs('--pin-h');

export function BattlePage() {
  const { id = '' } = useParams();
  const { me, refresh, data } = useGame();
  const [view, setView] = useState<BattleView | null>(null);
  const [frames, setFrames] = useState<BattleFrame[]>([]);
  const [events, setEvents] = useState<BattleEventView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [mode, setMode] = useState<'live' | 'replay'>('live');
  const [playing, setPlaying] = useState(false);
  const [head, setHead] = useState(0);
  /** how fast a fight that is over goes by */
  const [pace, setPace] = useState<typeof PACES[number]>(1);
  const [hl, setHl] = useState<string | null>(null);
  const [busy, setBusy] = useState<DirectiveCategoryId | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [picked, setPicked] = useState<{ x: number; y: number } | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [opMsg, setOpMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [fieldView, setFieldView] = useState<'stage' | 'tactical'>('stage');
  /** what is looked at, and what stands beside it: a fight is watched, so neither is in the address */
  const [main, setMain] = useState<Main | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [watched, setWatched] = useState(false);
  const wide = useWide();
  const commanding = useRef<HTMLDivElement>(null);
  const last = useRef(-1);
  const request = useRef(0);
  const status = useRef<BattleView['status'] | null>(null);

  const load = useCallback(async () => {
    const generation = ++request.current;
    try {
      const since = Math.max(0, last.current);
      const v = await api.battle(id, since);
      if (generation !== request.current) return;
      setOffline(false);
      setFetchedAt(Date.now());
      setFrames((prev) => {
        const seen = new Set(prev.map((f) => f.t));
        return [...prev, ...v.frames.filter((f) => !seen.has(f.t))];
      });
      // events at or after `since` are re-sent: replace them
      setEvents((prev) => [...prev.filter((e) => e.t < since), ...v.events]);
      last.current = v.currentTick;
      const finished = status.current === 'running' && v.status !== 'running';
      status.current = v.status;
      if (v.status === 'running') setWatched(true);
      setView(v);
      if (v.status !== 'running') {
        setMode((m) => (m === 'live' ? 'replay' : m));
        if (finished) void refresh();
      }
    } catch (e) {
      if (generation !== request.current) return;
      const code = e instanceof ApiFailure ? e.code : 'generic';
      if (code === 'network' || code === 'generic') setOffline(true);
      else setError(code);
    }
  }, [id, refresh]);

  useEffect(() => {
    last.current = -1;
    status.current = null;
    setFrames([]);
    setEvents([]);
    void load();
  }, [load]);
  useEffect(() => {
    if (view?.status !== 'running') return;
    let timer = 0;
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState === 'visible') await load();
      if (!stopped) timer = window.setTimeout(poll, POLL_MS);
    };
    timer = window.setTimeout(poll, POLL_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [view?.status, load]);

  // playback head
  useEffect(() => {
    if (!view) return;
    let raf = 0;
    let prev = performance.now();
    const loop = (now: number) => {
      const dt = now - prev;
      prev = now;
      if (mode === 'live') {
        const est = view.currentTick + (Date.now() - fetchedAt) / view.tickMs - LIVE_LAG;
        setHead(Math.max(0, Math.min(view.currentTick, est)));
      } else if (playing) {
        setHead((h) => {
          const n = h + (dt * pace) / view.tickMs;
          if (n >= view.currentTick) { setPlaying(false); return view.currentTick; }
          return n;
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [view, mode, playing, pace, fetchedAt]);

  useEffect(() => {
    if (!view || view.status === 'running' || mode !== 'replay' || head !== 0 || playing) return;
    // who was in it reads how it went; who only looks on came to see it, from the beginning
    if (view.onlooker) setPlaying(true);
    else setHead(view.currentTick);
  }, [view, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    return (
      <Plate title={B.title} headingLevel="h1">
        <EmptyState action={<Link to="/party">{ko.party.title}</Link>}>{error === 'not_found' ? B.notFound : errText(error)}</EmptyState>
      </Plate>
    );
  }
  if (!view) return <Skeleton rows={8} />;

  const running = view.status === 'running';
  const tick = Math.floor(head);
  const command = async (category: DirectiveCategoryId, directiveId: string) => {
    setBusy(category);
    setMsg(null);
    try {
      await api.battleCommand(view.id, category, directiveId);
      setMsg({ tone: 'success', text: ko.party.applied });
      await load();
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
    } finally {
      setBusy(null);
    }
  };
  const readOnly = !running ? B.overReadOnly : !view.isLeader ? B.watchOnly : null;
  const partyName = (pid: string | null) => view.raid?.parties.find((x) => x.id === pid)?.name ?? null;
  // an onlooker is shown the fight as it goes, not what became of each order in the end
  const op = view.onlooker ? null : view.operation ?? null;
  const canOrder = Boolean(op && running && op.parties.some((p) => p.orderLockKo === null));
  const overlay: FieldOverlay | null = op ? {
    zones: op.zones,
    destinations: op.parties.flatMap((p) => (p.current?.destination && p.current.state !== 'completed'
      ? [{ partyId: p.partyId, label: ko.operation.destinationOf(p.name), x: p.current.destination.x, y: p.current.destination.y, mine: p.isMine }] : [])),
    picked: canOrder ? picked : null,
  } : null;
  const sendOrder = async (partyId: string, order: LiveOrder, requestId: string) => {
    setOrdering(true);
    setOpMsg(null);
    try {
      await api.battleOrder(view.id, partyId, order, requestId);
      setOpMsg({ tone: 'success', text: ko.operation.orderSent });
      setPicked(null);
      await load();
    } catch (e) {
      setOpMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
    } finally {
      setOrdering(false);
    }
  };
  const age = Math.max(0, Math.round((Date.now() - fetchedAt) / 1000));

  const mains: Main[] = view.report ? ['report', 'field', 'timeline'] : ['field', 'timeline'];
  // whoever saw the end is not taken away from the field; whoever comes later reads the report
  const at = main ?? (view.report && !watched && !view.onlooker ? 'report' : 'field');
  /** on a narrow screen a running fight stays in sight at the top, and everything else goes by under it */
  const pinned = running && !wide;
  const panels: Panel[] = [...(op ? ['operation'] as const : []), 'party', ...(view.directives.length ? ['tactics'] as const : []), 'log', ...(pinned ? ['timeline'] as const : [])];
  const beside = panel && panels.includes(panel) ? panel : view.onlooker ? 'log' : panels[0]!;
  const openPanel = (id: Panel) => {
    setPanel(id);
    // the field up to the bar, and what was asked for right under it
    if (pinned) commanding.current?.scrollIntoView({ block: 'start' });
  };
  const views = (
    <div className="stg-views" role="group" aria-label={ko.stage.viewLabel}>
      {(['stage', 'tactical'] as const).map((v) => (
        <button key={v} type="button" className="chip-btn" aria-pressed={fieldView === v} title={ko.stage.viewHelp[v]} onClick={() => setFieldView(v)}>
          {ko.stage.views[v]}
        </button>
      ))}
    </div>
  );
  const field = (
    <Plate id="battle-field" className="bt-field" title={B.field} flush bare={pinned} meta={views}>
      {fieldView === 'stage' ? (
        <CombatStage outfit={data?.character ? equippedLook(data.character) : undefined}
          field={view.field} scene={view.scene ?? 'ruins'} units={view.units} frames={frames} events={events} tick={head} tickMs={view.tickMs}
          highlight={hl} onHover={setHl} myPartyId={view.partyId} parties={view.raid?.parties ?? []}
          overlay={overlay} onPickPoint={canOrder ? setPicked : null} around={wide ? AROUND_FIELD : undefined}
          share={pinned ? FIELD_SHARE : undefined} tools={pinned ? views : undefined}
        />
      ) : <>
        {pinned && <div className="stg-bar">{views}</div>}
        <TacticalBattlefield field={view.field} units={view.units} frames={frames} events={events} tick={head} tickMs={view.tickMs} highlight={hl} onHover={setHl} myPartyId={view.partyId}
          overlay={overlay} onPickPoint={canOrder ? setPicked : null} />
      </>}
    </Plate>
  );
  const timeline = (
    <Plate id="battle-timeline" title={B.timeline}>
      <CombatTimeline units={view.units} events={events} tick={tick} highlight={hl} onHover={setHl} />
    </Plate>
  );
  const panelTabs = <ViewTabs name="panel" label={B.title} value={beside} onChange={openPanel} tabs={panels.map((id) => ({ id, label: B.panels[id] }))} />;

  return (
    <Board className={pinned ? 'battle battle-pinned' : 'battle'} head={
        <header id="battle-head" className="page-line bt-head">
          <h1>{view.encounterNameKo}</h1>
          <span className="bt-status" data-status={view.status}>{running && <Radio aria-hidden="true" strokeWidth={1.75} />}{B.outcome[view.status]}</span>
          {view.raid && <span className="bt-raid" title={view.raid.parties.map((x) => x.name).join(' · ')}>{ko.raid.title} 「{view.raid.nameKo}」 · {view.raid.parties.map((x) => x.name).join(' · ')}{view.raid.isRaidLeader ? ` · ${ko.raid.raidLeader}` : ''}</span>}
          <span className="muted num">{view.areaNameKo} · {B.tickAt(((tick * view.tickMs) / 1000).toFixed(1))} / {B.tickAt(((view.maxTicks * view.tickMs) / 1000).toFixed(0))}</span>
          <label className="bt-scrub">
              <span className="sr-only">{B.replay}</span>
              <input type="range" min={0} max={view.currentTick} step={1} value={tick}
                onChange={(e) => { setMode('replay'); setPlaying(false); setHead(Number(e.target.value)); }} />
            </label>
          <div className="bt-controls">
              {mode === 'replay' ? (
                <>
                  <Button size="sm" icon={playing ? <Pause aria-hidden="true" strokeWidth={1.75} /> : <Play aria-hidden="true" strokeWidth={1.75} />}
                    onClick={() => { if (!playing && head >= view.currentTick) setHead(0); setPlaying((p) => !p); }}>
                    {playing ? B.pause : B.play}
                  </Button>
                  <Button size="sm" kind="quiet" aria-label={B.paceIs(pace)} onClick={() => setPace((p) => PACES[(PACES.indexOf(p) + 1) % PACES.length]!)}>{B.pace(pace)}</Button>
                  {running && <Button size="sm" kind="quiet" onClick={() => { setMode('live'); setPlaying(false); }}>{B.toLive}</Button>}
                </>
              ) : (
                <Button size="sm" kind="quiet" onClick={() => { setMode('replay'); setPlaying(false); }}>{B.replay}</Button>
              )}
              {running && me?.devLoginAvailable && (
                <Button size="sm" kind="quiet" icon={<FastForward aria-hidden="true" strokeWidth={1.75} />}
                  onClick={() => void api.devBattleAdvance(view.id, 60).then(load, load)}>개발용: 60초 경과</Button>
              )}
            </div>
          {offline ? <StatusLine tone="caution" role="status">{B.reconnecting} · {B.dataAge(age)}</StatusLine> : null}
        </header>
    } side={<>
      {!pinned && panelTabs}
      <ViewPanel name="panel" view={beside}>
        {beside === 'operation' && op && (
          <Plate id="battle-operation" title={ko.operation.title} bare={pinned}>
            {opMsg && <StatusLine tone={opMsg.tone} role={opMsg.tone === 'danger' ? 'alert' : 'status'}>{opMsg.text}</StatusLine>}
            {canOrder && pinned ? (
              <OrderForm op={op} picked={picked} busy={ordering} tickMs={view.tickMs} onSend={(p, o, r) => void sendOrder(p, o, r)} short />
            ) : canOrder ? (
              <details className="op-order" open>
                <summary>{ko.operation.orderTitle}</summary>
                <OrderForm op={op} picked={picked} busy={ordering} tickMs={view.tickMs} onSend={(p, o, r) => void sendOrder(p, o, r)} />
              </details>
            ) : (
              <p className="dir-readonly">{op.parties[0]?.orderLockKo ?? ko.operation.partyLeaderOnlyOrder}</p>
            )}
            <OperationStatus op={op} tickMs={view.tickMs} currentTick={view.currentTick} partyName={(pid) => partyName(pid) ?? pid} />
          </Plate>
        )}
        {beside === 'party' && (
          <Plate id="battle-party" title={B.party}>
            <BattlePartyStatus units={view.units} frames={frames} tick={head} highlight={hl} onHover={setHl} partyName={view.raid ? partyName : undefined} />
          </Plate>
        )}
        {beside === 'tactics' && <>
          <Plate id="battle-directives" title={ko.party.directives}>
            {msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>}
            {view.raid && <p className="faint">{ko.raid.raidDirectivesLead}</p>}
            <TacticalDirectives directives={view.directives} readOnlyReason={readOnly} lockReasons={view.lockReasons}
              onChange={command} busy={busy} tick={view.currentTick} tickMs={view.tickMs} />
          </Plate>
          {running && view.isLeader && (
            <Plate id="battle-presets" title={ko.preset.title}>
              <DirectivePresets directives={view.directives} lockReasons={view.lockReasons} canSave={false} applyBlocked={null}
                onApply={async (presetId) => { const r = await api.applyPresetInBattle(view.id, presetId); await load(); return r; }} />
            </Plate>
          )}
        </>}
        {beside === 'timeline' && timeline}
        {beside === 'log' && (
          <Plate id="battle-log" title={B.log}>
            <CombatEventLog units={view.units} events={events} tick={tick} tickMs={view.tickMs} highlight={hl} onHover={setHl} partyName={partyName} />
          </Plate>
        )}
      </ViewPanel>
    </>}>
      {pinned ? <>
        <div ref={commanding} className="bt-mark" />
        <div className="bt-pin" ref={tellPin}>{field}{panelTabs}</div>
      </> : <>
        <ViewTabs name="field" label={view.encounterNameKo} value={at} onChange={setMain}
          tabs={mains.map((id) => ({ id, label: B.fields[id], news: id === 'report' && at !== 'report' && main === null ? 1 : 0, newsLabel: B.reportNew }))} />
        <ViewPanel name="field" view={at}>
          {at === 'report' && <BattleReport view={view} />}
          {at === 'field' && field}
          {at === 'timeline' && timeline}
        </ViewPanel>
      </>}
    </Board>
  );
}

function BattleReport({ view }: { view: BattleView }) {
  const r = view.report!;
  const S = B.stats;
  const shares = r.units.some((u) => u.contribution !== undefined);
  // those who did not come back are heard first
  const said = r.units.filter((u) => u.saidKo).sort((a, b) => Number(b.state === 'down') - Number(a.state === 'down'));
  return (
    <Plate id="battle-report" title={B.report} tone={r.outcome === 'lost' ? 'danger' : 'default'}>
      <div className="br">
        {r.mine && (
          r.mine.died ? <StatusLine tone="danger">{B.died}</StatusLine> : (
            <div className="br-mine">
              <span className="tac-label">{B.rewards}</span>
              <span className="num">{B.xp(r.mine.xp)} · {B.col(r.mine.col)}{r.mine.items.map((i) => ` · ${i.nameKo} ×${i.quantity}`).join('')}</span>
            </div>
          )
        )}
        {r.lastAttack && <StatusLine tone={r.lastAttack.mine ? 'success' : 'info'}>{r.lastAttack.mine ? B.lastAttackMine : B.lastAttackBy(r.lastAttack.nameKo)}</StatusLine>}
        {r.causes.length === 0 ? <StatusLine tone="success">{B.noCauses}</StatusLine> : (
          <ul className="br-causes">
            {r.causes.map((c) => <li key={c}><StatusLine tone="caution">{c === 'numbers' && r.headcount ? B.causeNumbers(r.headcount.people, r.headcount.full) : B.causes[c as keyof typeof B.causes]}</StatusLine></li>)}
          </ul>
        )}
        {said.length > 0 && (
          <section className="br" aria-labelledby="br-said">
            <h3 id="br-said" className="tac-label">{ko.raid.eve.kept}</h3>
            <SaidList items={said.map((u) => ({ id: u.id, by: u.nameKo, lost: u.state === 'down', text: u.saidKo! }))} />
          </section>
        )}
        <div className="br-table-wrap">
          <table className="br-table">
            <thead>
              <tr>
                <th scope="col">{ko.party.members}</th>{shares && <th scope="col">{B.contribution}</th>}<th scope="col">{S.dealt}</th><th scope="col">{S.taken}</th><th scope="col">{S.healed}</th>
                <th scope="col">{S.kills}</th><th scope="col">{S.dodges}</th><th scope="col">{S.counter}</th><th scope="col">{S.cut}</th>
              </tr>
            </thead>
            <tbody>
              {r.units.map((u) => (
                <tr key={u.id}>
                  <th scope="row">
                    <span>{u.nameKo}</span> <span className="faint">{u.kind === 'npc' ? ko.party.npc : u.role ? ko.party.roles[u.role] : ''} · {B.unitState[u.state]}</span>
                    {u.notesKo.length > 0 && <span className="br-notes">{u.notesKo.join(' ')}</span>}
                  </th>
                  {shares && <td className="num">{u.contribution !== undefined ? B.contributionOf(u.contribution) : '–'}</td>}
                  <td className="num">{fmt(u.dmgDealt)}</td><td className="num">{fmt(u.dmgTaken)}</td><td className="num">{fmt(u.healed)}</td>
                  <td className="num">{u.kills}</td><td className="num">{u.dodges}</td><td className="num">{u.counterHitsTaken}</td><td className="num">{u.skillsCut}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shares && <p className="faint cl-note">{B.contributionNote}</p>}
      </div>
    </Plate>
  );
}

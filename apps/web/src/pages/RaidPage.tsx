import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Crown, Swords } from 'lucide-react';
import { ko, type DirectiveCategoryId, type RaidResponse } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { TacticalDirectives } from '../components/game/TacticalDirectives.tsx';
import { OperationPlanEditor, type MissionDrafts } from '../components/game/RaidOperation.tsx';
import { FloorPicker, TravelButton } from '../components/game/FloorPicker.tsx';
import { RaidPath } from '../components/game/RaidPath.tsx';
import { KnownBlows } from '../components/game/Blows.tsx';
import { Eve } from '../components/game/Eve.tsx';
import { MeetingScene } from '../components/game/MeetingScene.tsx';
import { TownsAlong } from '../components/game/TownsAlong.tsx';
import { BookedRaid, DepartureLine, RaidBooking, StrengthLine } from '../components/game/RaidBooking.tsx';
import { describe } from '../components/game/ProgressFeed.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { MoreList } from '../components/ui/MoreList.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { appointment, relativeTime } from '../lib/format.ts';
import { useView } from '../lib/view.ts';

const K = ko.raid;
const C = ko.climb;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const VIEWS = ['eve', 'parties', 'time', 'plan', 'tactics'] as const;
const HOME: Record<string, typeof VIEWS[number]> = {
  'raid-eve': 'eve', 'raid-words': 'eve',
  'raid-parties': 'parties', 'raid-towns': 'parties', 'raid-booking': 'time', 'raid-timetable': 'time', 'raid-operation': 'plan', 'raid-directives': 'tactics',
};
type Msg = { tone: 'success' | 'danger'; text: string; key: string } | null;
/** What the booking plate does: its answers are shown in that plate, not at the top of the page. */
const BOOKING = ['book', 'unbook', 'depart'];

/** Parties in field order (the raid leader's first), as the server lays out lanes and the template. */
function orderedParties(raid: NonNullable<RaidResponse['raid']>) {
  const players = raid.parties.filter((p) => !p.company);
  return [...players.filter((p) => p.isRaidLeaderParty), ...players.filter((p) => !p.isRaidLeaderParty).sort((a, b) => (a.id < b.id ? -1 : 1)), ...raid.parties.filter((p) => p.company)];
}

/** What last happened to one's raid, when that was a raid setting out without one, or not at all. */
const RAID_EVENTS = ['raid_joined', 'raid_booked', 'raid_unbooked', 'raid_lapsed', 'raid_left_behind', 'raid_called_off', 'battle_start', 'battle_end'];
const MISSED = ['raid_lapsed', 'raid_left_behind', 'raid_called_off'];

export function RaidPage() {
  const { refresh, now, lastUpdated, data, me } = useGame();
  const navigate = useNavigate();
  const [res, setRes] = useState<RaidResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [name, setName] = useState('');
  const [disbanding, setDisbanding] = useState(false);
  const [missions, setMissions] = useState<MissionDrafts>({});
  const [asked, openView] = useView(VIEWS, (id) => HOME[id], res !== null);
  const serial = useRef(0);

  const load = useCallback(() => {
    const n = ++serial.current;
    // an answer overtaken by one's own change is dropped
    api.raid().then((r) => { if (n === serial.current) { setRes(r); setError(null); } }, (e) => { if (n === serial.current) setError(e instanceof ApiFailure ? e.code : 'generic'); });
  }, []);
  // Parties join and hours are taken while one looks on: follow the dashboard's own pace.
  useEffect(load, [load, lastUpdated]);
  // The raid sets out by itself. Ask again at its hour until the server says how that went.
  const due = Boolean(res?.raid?.startsAt && !res.raid.battleId && now >= Date.parse(res.raid.startsAt));
  useEffect(() => {
    if (!due) return;
    const ask = () => { load(); void refresh(); };
    ask();
    const id = setInterval(ask, 3000);
    return () => clearInterval(id);
  }, [due, load, refresh]);

  const run = async (key: string, fn: () => Promise<RaidResponse>, ok: string) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      serial.current++;
      setRes(r);
      setMsg({ tone: 'success', text: ok, key });
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic'), key });
    } finally {
      setBusy(null);
    }
  };

  if (error && !res) {
    return <Plate title={K.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (!res) return <Skeleton rows={6} />;
  const raid = res.raid;
  const last = data?.character?.recentEvents.find((e) => RAID_EVENTS.includes(e.type));
  const missed = last && MISSED.includes(last.type) && !raid?.startsAt && !raid?.battleId ? last : null;
  // what one says by the fire is heard there: that is answer enough
  const line = msg?.text && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>;
  const booking = msg && BOOKING.includes(msg.key) && raid && res.timetable && raid.status === 'forming' ? line : null;
  const message = ((line && !booking) || missed) && (
    <>
      {!booking && line}
      {missed && <StatusLine tone="caution">{describe(missed, now)} <span className="faint">{relativeTime(missed.createdAt, now)}</span></StatusLine>}
    </>
  );

  if (!raid) {
    const standing = res.hasBoss && !res.floorCleared;
    return (
      <Board className={`raid ${res.createBlockedKo ? '' : 'board-first'}`} sideLabel={K.create} head={
          <Plate id="raid-intro" className="page-top" title={K.title} headingLevel="h1" meta={<FloorPicker />}>
            <p className="muted kn-lead">{K.lead}</p>
            {res.floorCleared ? <StatusLine tone="success">{K.floorCleared} <Link to="/climb">{K.whoCleared}</Link></StatusLine>
              : <StatusLine tone="info">{res.hasBoss ? K.none : K.noBoss}</StatusLine>}
            {!standing && (
              <div className="activity-actions">
                {data && data.world.frontier > res.floor && <TravelButton floor={data.world.frontier} />}
                <Link to="/hunting">{ko.raidPath.goHunting}</Link>
              </div>
            )}
            {message}
          </Plate>
      } side={
        // a floor boss falls once: there is nothing left to form a raid for
        standing && <div className="board-card">
          <Plate id="raid-create" title={K.create}>
            <form className="mk-form" onSubmit={(e) => { e.preventDefault(); void run('create', () => api.createRaid(name.trim()), K.created); }}>
              <label><span>{K.name}</span><input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
              <Button kind="primary" type="submit" busy={busy === 'create'} disabledReason={res.createBlockedKo ?? (name.trim() ? null : K.name)}>{K.create}</Button>
              {res.createBlockedKo === K.needQuest && <Link to="/quests">{ko.quest.title}</Link>}
              {(res.createBlockedKo === K.needParty) && <Link to="/party">{ko.party.title}</Link>}
            </form>
          </Plate>
        </div>
      }>
        <div className="view-panel">
          {/* who is ready for a raid looks for one; for anybody else the way there comes first */}
          {standing && res.createBlockedKo && <RaidPath />}
          {standing && (
            <Plate id="raid-open" title={K.open} flush>
              {res.openRaids.length === 0 ? <EmptyState>{K.noOpen}</EmptyState> : (
                <MoreList items={res.openRaids}>
                  {(o) => (
                    <li key={o.id} className="mk-row">
                      <div className="mk-main">
                        <strong>{o.name}</strong>
                        <span className="faint">{K.raidLeader} {o.leaderName} · {K.partiesCount(o.parties, o.maxParties)}</span>
                        <span className="num">{o.startsAt ? K.booking.at(appointment(Date.parse(o.startsAt), now)) : K.booking.undecided}</span>
                      </div>
                      <div className="mk-side">
                        <Button size="sm" busy={busy === `join-${o.id}`} disabledReason={res.joinBlockedKo ?? (o.parties >= o.maxParties ? ko.errors.raid_full : null)}
                          onClick={() => void run(`join-${o.id}`, () => api.joinRaid(o.id), K.joined)}>{K.join}</Button>
                      </div>
                    </li>
                  )}
                </MoreList>
              )}
              {res.openRaids.length > 0 && <p className="faint item-note">{K.booking.joinNote}</p>}
            </Plate>
          )}
          {standing && !res.createBlockedKo && <RaidPath />}
        </div>
      </Board>
    );
  }

  const battling = raid.status === 'in_battle' ? ko.party.inBattle : null;
  const enc = raid.encounter;
  const depart = async () => {
    setBusy('depart');
    try {
      const r = await api.devRaidDepart();
      void refresh();
      navigate(`/battle/${r.battleId}`);
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic'), key: 'depart' });
    } finally {
      setBusy(null);
    }
  };

  const shown = VIEWS.filter((v) => (v !== 'plan' || raid.operation) && (v !== 'eve' || raid.eve));
  const view = shown.includes(asked) ? asked : shown[0]!;
  return (
    <Board className="raid" sideLabel={K.target} side={<>
      <div className="board-card">
        <Plate id="raid-target" title={K.target}>
          <div className="hloc-head"><strong className="hloc-name">{enc.nameKo}</strong><span className="faint">{ko.party.suggested(enc.level)}</span></div>
          <span className="hloc-facts">
            {enc.enemies.map((x) => <span key={x.nameKo}>{x.nameKo} ×{x.count}</span>)}
            {enc.unknownEnemies > 0 && <span>{ko.party.enemyUnknown(enc.unknownEnemies)}</span>}
          </span>
          <KnownBlows of={raid.blows} />
        </Plate>
        <Plate id="raid-last" title={C.lastAttack}>
          <label className="check">
            <input type="checkbox" checked={raid.seeksLast} disabled={busy === 'seek' || Boolean(battling)}
              onChange={(e) => { const on = e.target.checked; void run('seek', () => api.setLastAttack(on), on ? C.seekOn : C.seekOff); }} />
            <span>{C.seek}</span>
          </label>
          {battling && <span className="faint">{battling}</span>}
          <p className="muted cl-note">{C.seekLead}</p>
          <p className="faint cl-note">{C.seekReward}</p>
        </Plate>
      </div>
      <div className={`board-act ${raid.battleId ? '' : 'board-end'}`}>
        {raid.battleId ? (
          <>
            <StatusLine tone="caution">{ko.party.inBattle}</StatusLine>
            <Link className="btn" data-kind="primary" data-size="md" to={`/battle/${raid.battleId}`}><Swords aria-hidden="true" strokeWidth={1.75} />{ko.party.viewBattle}</Link>
          </>
        ) : (
          <>
            <div className="hunt-target"><span>{enc.nameKo}</span><span className="faint">{ko.party.suggested(enc.level)}</span></div>
            {raid.startsAt ? <DepartureLine at={Date.parse(raid.startsAt)} now={now} notice={res.timetable?.noticeMinutes ?? 0} />
              : <StatusLine tone="info">{raid.isRaidLeader ? K.booking.none : K.booking.noneOther}</StatusLine>}
            <p className="faint">{K.limits}</p>
          </>
        )}
        {raid.isPartyLeader && (
          <Button kind="quiet" busy={busy === 'leave'} disabledReason={battling}
            onClick={() => (raid.isRaidLeader ? setDisbanding(true) : void run('leave', () => api.leaveRaid(), K.left).then(refresh))}>{raid.isRaidLeader ? K.disband : K.leave}</Button>
        )}
        <ConfirmDialog open={disbanding} title={K.disbandTitle} confirmLabel={K.disband} cancelLabel={ko.common.cancel} busy={busy === 'leave'}
          onConfirm={() => void run('leave', () => api.leaveRaid(), K.disbanded).then(() => { setDisbanding(false); void refresh(); })} onCancel={() => setDisbanding(false)}>
          <p>{K.disbandBody}</p>
        </ConfirmDialog>
      </div>
    </>}>
      <ViewTabs label={K.title} value={view} onChange={openView} tabs={shown.map((id) => ({ id, label: K.views[id] }))} />
      {message}
      <ViewPanel view={view}>
        {view === 'eve' && raid.eve && data?.character && (
          <Eve eve={raid.eve} c={data.character} busy={busy === 'say'} onSay={(l) => void run('say', () => api.sayWords(l), '').then(refresh)} />
        )}
        {view === 'parties' && <>
          <Plate id="raid-parties" title={raid.name} headingLevel="h1" meta={<span className="num">{K.partiesCount(raid.parties.length, raid.maxParties)}</span>} flush>
            {data?.character && data.character.floor !== raid.floor && <div className="hunt-lead"><StatusLine tone="info">{K.elsewhere(raid.floor)}</StatusLine></div>}
            {!battling && <MeetingScene parties={orderedParties(raid)} people={raid.strength.people} full={raid.strength.full} />}
            {!battling && <div className="hunt-lead"><StrengthLine s={raid.strength} /></div>}
            <ul className="mk-list raid-parties">
              {raid.parties.filter((p) => !p.company).map((p) => (
                <li key={p.id} className="mk-row">
                  <div className="mk-main">
                    <strong>{p.name}</strong>
                    <span className="pt-tags">
                      {p.isRaidLeaderParty && <span className="chip" data-on=""><Crown className="dir-lock" aria-hidden="true" strokeWidth={1.75} />{K.raidLeader}</span>}
                      {p.isMine && <span className="chip">{ko.party.me}</span>}
                    </span>
                    <span className="faint">{ko.party.leader} {p.leaderName} · {ko.party.membersCount(p.members, 6)}</span>
                  </div>
                  <div className="mk-side">
                    {p.notReadyKo ? <StatusLine tone="caution">{p.notReadyKo}</StatusLine> : <StatusLine tone="info">{K.ready}</StatusLine>}
                  </div>
                </li>
              ))}
            </ul>
          </Plate>
          <TownsAlong raid={raid} busy={busy} locked={battling}
            onAsk={(c, along) => void run(`town-${c.town}`, () => api.askTown(c.town, along), (along ? K.companies.asked : K.companies.stayed)(c.nameKo))} />
        </>}
        {view === 'time' && <>
          {res.timetable && !battling && (
            <Plate id="raid-booking" title={K.booking.title}>
              {booking}
              <RaidBooking raid={raid} table={res.timetable} now={now} busy={busy}
                onBook={(at) => run('book', () => api.bookRaid(at), K.booking.done).then(refresh)}
                onCancel={() => void run('unbook', () => api.unbookRaid(), K.booking.undone).then(refresh)}
                onDevDepart={me?.devLoginAvailable ? () => void depart() : undefined} />
            </Plate>
          )}
          {res.timetable && res.timetable.booked.length > 0 && (
            <Plate id="raid-timetable" title={K.booking.list} flush>
              <MoreList items={res.timetable.booked} keep={(b) => b.raidId === raid.id}>{(b) => <BookedRaid key={b.raidId} b={b} now={now} mineId={raid.id} />}</MoreList>
            </Plate>
          )}
        </>}
        {view === 'plan' && raid.operation && (
            <Plate id="raid-operation" className="split-plate" title={ko.operation.planTitle} flush>
              <OperationPlanEditor op={raid.operation} isRaidLeader={raid.isRaidLeader} busy={busy} drafts={missions} setDrafts={setMissions}
                parties={Object.keys(raid.operation.plan.parties).length ? orderedParties(raid) : raid.parties}
                onSave={(partyId, steps) => void run(`plan-${partyId}`, () => api.setRaidPlan(partyId, steps), ko.operation.planSaved)}
                onReset={() => void run('plan-reset', () => api.setRaidPlan(raid.parties[0]!.id, null), ko.operation.planSaved)} />
            </Plate>
        )}
        {view === 'tactics' && (
          <Plate id="raid-directives" title={K.raidDirectives}>
            <p className="muted tac-lead">{K.raidDirectivesLead}</p>
            <TacticalDirectives directives={raid.directives} readOnlyReason={!raid.isRaidLeader ? K.raidLeaderOnly : battling}
              busy={busy?.startsWith('dir-') ? busy.slice(4) as DirectiveCategoryId : null}
              onChange={(c, id) => void run(`dir-${c}`, () => api.setRaidDirective(c, id), K.applied)} />
            <p className="faint"><Link to="/party">{ko.party.title}</Link> — {ko.party.directivesLead}</p>
          </Plate>
        )}
      </ViewPanel>
    </Board>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Crown, Play, Swords } from 'lucide-react';
import { ko, type ClimbResponse, type FloorLimitsView } from '@aincrad/shared';
import { api, ApiFailure } from '../api/client.ts';
import { useGame } from '../api/GameContext.tsx';
import { TravelButton } from '../components/game/FloorPicker.tsx';
import { BookedRaid } from '../components/game/RaidBooking.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Folds } from '../components/ui/Folds.tsx';
import { MoreButton, useFew } from '../components/ui/MoreList.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const K = ko.climb;
const DAY = 86_400_000;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

/**
 * How far the whole server has climbed: which raid broke through each floor, who is trying the one in front, and what
 * this floor can still give. Nobody is ranked: a floor's boss falls once, to one raid (A39, A40).
 */
export function ClimbPage() {
  const { data } = useGame();
  const [res, setRes] = useState<ClimbResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((floor?: number) => {
    api.climb(floor).then((r) => { setRes(r); setError(null); }, (e) => setError(e instanceof ApiFailure ? e.code : 'generic'));
  }, []);
  useEffect(() => load(), [load]);

  if (!res) {
    return (
      <Plate id="climb" title={K.title} headingLevel="h1">
        {error ? <StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={() => load()}>{ko.common.retry}</Button></StatusLine> : <Skeleton rows={6} />}
      </Plate>
    );
  }
  const f = res.frontier;
  return (
    <Board className="climb" sideLabel={K.growth} side={<div className="board-card"><Growth growth={res.growth} /></div>}>
      <div className="view-panel">
      <Plate id="climb" title={K.title} headingLevel="h1" meta={f.openedAt && !f.cleared ? <span className="num">{K.openFor(Math.floor((Date.now() - Date.parse(f.openedAt)) / DAY))}</span> : undefined}>
        <p className="muted kn-lead">{K.lead}</p>
        <div className="cl-front">
          {res.floors.length > 1 && (
            <div className="cl-floors" role="group" aria-label={K.pick}>
              {res.floors.map((x) => (
                <button key={x.floor} type="button" className="chip-btn" aria-pressed={x.floor === f.floor} onClick={() => load(x.floor)}>
                  {x.cleared ? K.past(x.floor) : K.frontier(x.floor)}
                </button>
              ))}
            </div>
          )}
          {error && <StatusLine tone="danger" role="alert">{errText(error)}</StatusLine>}
          <strong className="hloc-name">{f.cleared ? K.past(f.floor) : K.frontier(f.floor)}</strong>
          <StatusLine tone={f.cleared ? 'success' : 'info'}>
            {f.cleared ? K.bossDown(res.monument.find((m) => m.floor === f.floor)?.record?.raidName || null) : f.hasBoss ? K.bossStands : K.noBoss}
          </StatusLine>
          <div className="activity-actions">
            {data?.character?.floor === f.floor ? <span className="muted">{K.youAreHere}</span> : <TravelButton floor={f.floor} />}
          </div>
        </div>
      </Plate>
      {f.hasBoss && <Attempts res={res} />}
      <Monument res={res} />
      </div>
    </Board>
  );
}

function Growth({ growth: g }: { growth: ClimbResponse['growth'] }) {
  const gear = (l: FloorLimitsView, of: (x: NonNullable<FloorLimitsView['gear']>) => number) => (l.gear ? String(of(l.gear)) : K.gearNone);
  const rows: [string, (l: FloorLimitsView) => string][] = [
    [K.gearAtk, (l) => gear(l, (x) => x.atk)],
    [K.gearDef, (l) => gear(l, (x) => x.def)],
    [K.gearLevel, (l) => gear(l, (x) => x.level)],
    [K.levelCap, (l) => String(l.levelCap)],
    [K.reference, (l) => String(l.reference)],
    [K.attributes, (l) => K.plus(l.attributes)],
    [K.understanding, (l) => K.points20(l.understanding)],
  ];
  return (
    <Plate id="climb-growth" title={K.growth}>
      <p className="muted kn-lead">{K.growthLead}</p>
      <StatusLine tone={g.xpRate === 0 ? 'caution' : 'info'}>
        {g.xpRate === 0 ? K.rateNone(g.level) : g.xpRate === 100 ? K.rateFull(g.level) : K.rate(g.level, g.xpRate)}
      </StatusLine>
      <table className="br-table cl-limits">
        <thead><tr><th scope="col">{K.limit}</th><th scope="col">{K.here(g.here.floor)}</th>{g.next && <th scope="col">{K.next(g.next.floor)}</th>}</tr></thead>
        <tbody>
          {rows.map(([label, of]) => (
            <tr key={label}><th scope="row">{label}</th><td className="num">{of(g.here)}</td>{g.next && <td className="num">{of(g.next)}</td>}</tr>
          ))}
        </tbody>
      </table>
      <p className="faint cl-note">{K.free}</p>
    </Plate>
  );
}

function Attempts({ res }: { res: ClimbResponse }) {
  const { now, data } = useGame();
  // a raid in there now is already the latest attempt
  const f = res.frontier, coming = res.booked.filter((b) => !b.fighting), past = res.attempts;
  // of the first few: those that set out soon, then the latest attempts
  const of = useFew(coming.length + past.length);
  const soon = of.cut ? coming.slice(0, of.few - Math.min(1, past.length)) : coming, latest = of.cut ? past.slice(0, of.few - soon.length) : past;
  return (
    <Plate id="climb-attempts" title={K.attempts} flush={past.length + res.booked.length > 0}>
      {soon.length > 0 && <ul className="mk-list mk-beside">{soon.map((b) => <BookedRaid key={b.raidId} b={b} now={now} label={K.booked} />)}</ul>}
      {past.length === 0 ? <EmptyState>{f.cleared ? K.noRecord : K.noAttempts} {!f.cleared && data?.character?.floor === f.floor && <Link to="/raid">{K.goRaid}</Link>}</EmptyState> : (
        <ul className="mk-list mk-beside">
          {latest.map((a) => (
            <li key={a.startedAt + a.raidName} className="mk-row">
              <div className="mk-main">
                <strong>{a.raidName}</strong>
                <span className="faint">{K.leader} {a.leaderName}{a.durationMs !== null && <> · <span className="num">{K.minutes(a.durationMs)}</span></>}</span>
              </div>
              <div className="mk-side cl-outcome">
                <StatusLine tone={a.status === 'won' ? 'success' : a.status === 'lost' ? 'danger' : a.status === 'running' ? 'info' : 'caution'}>{K.outcome[a.status]}</StatusLine>
                <span className="faint num">
                  {a.bossHpLeft !== null && a.status !== 'won' && K.bossLeft(a.bossHpLeft)}
                  {a.fallen > 0 && <>{a.bossHpLeft !== null && a.status !== 'won' ? ' · ' : ''}{K.dead(a.fallen)}</>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <MoreButton of={of}>{K.moreRaids(coming.length - soon.length, past.length - latest.length)}</MoreButton>
    </Plate>
  );
}

const stoneId = (floor: number) => `stone-${floor}`;

/** A line for every floor behind, the newest first and open: who broke through it and when; the names stand in the open one, so that the page grows by one line a floor. */
function Monument({ res }: { res: ClimbResponse }) {
  const [open, setOpen] = useState<string | null>(() => (res.monument[0] ? stoneId(res.monument[0].floor) : null));
  return (
    <Plate id="climb-monument" title={K.monument} flush>
      <p className="fold-lead muted">{K.monumentLead}</p>
      {res.monument.length === 0 ? <div className="fold-lead"><EmptyState>{K.noMonument}</EmptyState></div> : (
        <Folds label={K.monument} open={open} onOpen={setOpen} items={res.monument.map((m) => ({
          id: stoneId(m.floor), title: K.floor(m.floor),
          now: <>{m.record && `${m.record.raidName} · `}<time className="num" dateTime={m.clearedAt}>{new Date(m.clearedAt).toLocaleDateString('ko-KR')}</time></>,
          body: <Stone r={m.record} />,
        }))} />
      )}
    </Plate>
  );
}

function Stone({ r }: { r: ClimbResponse['monument'][number]['record'] }) {
  if (!r) return <p className="muted cl-note">{K.noRecord}</p>;
  return (
    <div className="cl-stone">
      <span className="num">{K.record(r.attempts, r.parties, K.minutes(r.durationMs))}</span>
      {r.lastAttack && (
        <span className="cl-last">
          <Swords aria-hidden="true" strokeWidth={1.75} /><span className="faint">{K.lastAttack}</span>
          <Name of={r.lastAttack} /> {r.lastAttack.kind === 'npc' && <span className="faint">{K.hired}</span>}
        </span>
      )}
      {r.battleId && <Link className="btn cl-watch" data-kind="secondary" data-size="sm" to={`/battle/${r.battleId}`}><Play aria-hidden="true" strokeWidth={1.75} />{K.watch}</Link>}
      <span className="faint">{r.parties > 1 ? K.leaders : K.wholeParty}</span>
      <ul className="cl-names">
        {r.names.map((n, i) => (
          <li key={i}>
            {n.raidLeader && <Crown role="img" aria-label={K.leader} strokeWidth={1.75} />}
            <Name of={n} /> <span className="cl-of faint">{n.npc ? K.hired : r.parties > 1 ? n.party : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A name on the stone. One whose bearer has died is struck through, and says so. */
function Name({ of }: { of: { name: string; fallen: boolean; isMe: boolean } }) {
  return (
    <>
      <span className={of.fallen ? 'cl-name cl-fallen' : 'cl-name'} data-me={of.isMe || undefined}>{of.name}</span>
      {of.fallen && <span className="faint"> {K.fallen}</span>}{of.isMe && <span className="chip">{ko.party.me}</span>}
    </>
  );
}

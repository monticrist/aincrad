import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Skull, Swords } from 'lucide-react';
import { BALANCE } from '@aincrad/game-data/public';
import { ko, type ClimbResponse, type FloorLimitsView } from '@aincrad/shared';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const K = ko.climb;
const DAY = 86_400_000;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

/** One floor is one race: growth limits here, who has done what on the frontier, and the names of the floors behind. */
export function ClimbPage() {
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
    <div className="pt">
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
          <StatusLine tone={f.cleared ? 'success' : 'info'}>{f.cleared ? K.bossDown : f.hasBoss ? K.bossStands : K.noBoss}</StatusLine>
          {res.me ? <span className="num">{K.mine(res.me.rank, res.racers, res.me.points)}</span> : !f.cleared && <span className="muted">{K.mineNone}</span>}
        </div>
      </Plate>
      <div className="mk-grid">
        <div className="pt">
          <Standings res={res} />
          {f.hasBoss && <Attempts res={res} />}
        </div>
        <div className="pt">
          <Growth growth={res.growth} />
          <Monument res={res} />
        </div>
      </div>
    </div>
  );
}

function Growth({ growth: g }: { growth: ClimbResponse['growth'] }) {
  const rows: [string, (l: FloorLimitsView) => string][] = [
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

function Standings({ res }: { res: ClimbResponse }) {
  const listed = res.me && !res.standings.some((s) => s.isMe) ? [...res.standings, res.me] : res.standings;
  return (
    <Plate id="climb-standings" title={K.standings} meta={<span className="num">{K.racers(res.racers)}</span>}>
      {listed.length === 0 ? <EmptyState>{K.noStandings} <Link to="/hunting">{K.goHunting}</Link></EmptyState> : (
        <div className="br-table-wrap">
          <table className="br-table cl-standings">
            <thead><tr>
              <th scope="col">{K.name}</th><th scope="col">{K.rank}</th><th scope="col">{K.score}</th><th scope="col">{K.discoveries}</th><th scope="col">{K.raid}</th>
            </tr></thead>
            <tbody>
              {listed.map((s) => (
                <tr key={s.rank} data-me={s.isMe || undefined}>
                  <th scope="row">
                    <span className={s.fallen ? 'cl-fallen' : undefined}>{s.name}</span> <span className="faint num">{K.level(s.level)}</span>
                    {s.isMe && <span className="chip">{K.me}</span>}
                    {s.lastAttack && <span className="chip"><Swords className="dir-lock" aria-hidden="true" strokeWidth={1.75} />{K.lastAttack}</span>}
                    {s.fallen && <span className="chip"><Skull className="dir-lock" aria-hidden="true" strokeWidth={1.75} />{K.fallen}</span>}
                  </th>
                  <td className="num">{s.rank}</td><td className="num"><strong>{s.points}</strong></td><td className="num">{s.discoveries}</td><td className="num">{s.raidPoints}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="faint cl-note">{K.scoring(BALANCE.climb.points)}</p>
    </Plate>
  );
}

function Attempts({ res }: { res: ClimbResponse }) {
  return (
    <Plate id="climb-attempts" title={K.attempts} flush={res.attempts.length > 0}>
      {res.attempts.length === 0 ? <EmptyState>{K.noAttempts} <Link to="/raid">{K.goRaid}</Link></EmptyState> : (
        <ul className="mk-list">
          {res.attempts.map((a) => (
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
    </Plate>
  );
}

function Monument({ res }: { res: ClimbResponse }) {
  return (
    <Plate id="climb-monument" title={K.monument}>
      <p className="muted kn-lead">{K.monumentLead}</p>
      {res.monument.length === 0 ? <EmptyState>{K.noMonument}</EmptyState> : (
        <ol className="cl-monument">
          {res.monument.map((m) => (
            <li key={m.floor}>
              <div className="cl-stone-head"><strong className="hloc-name">{K.floor(m.floor)}</strong><time className="faint num" dateTime={m.clearedAt}>{new Date(m.clearedAt).toLocaleDateString('ko-KR')}</time></div>
              {!m.record ? <p className="muted cl-note">{K.noRecord}</p> : (
                <>
                  <span>{m.record.raidName} <span className="faint">{K.leader} {m.record.leaderName} · <span className="num">{K.record(m.record.attempts, K.minutes(m.record.durationMs))}</span></span></span>
                  {m.record.lastAttack && <span>{K.lastAttackBy(m.record.lastAttack.name, m.record.lastAttack.kind === 'npc')}</span>}
                  <ul className="cl-names" aria-label={K.names}>
                    {m.record.names.map((n, i) => (
                      <li key={i} data-me={n.isMe || undefined}>
                        <span className={n.fallen ? 'cl-fallen' : undefined}>{n.name}</span>{n.fallen && <span className="faint"> {K.fallen}</span>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </Plate>
  );
}

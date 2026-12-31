import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Flag, RotateCcw, Swords } from 'lucide-react';
import { ko, type AwayMark, type AwayView, type CharacterView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api, ApiFailure } from '../../api/client.ts';
import { appointment, duration, fmt } from '../../lib/format.ts';
import { closestFight, hooksOf, taleOf, type Beat, type Hook, type Tale } from '../../lib/moment.ts';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/EmptyState.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { equippedLook, type Outfit } from './hunterRig.ts';
import { HuntingStage } from './HuntingStage.tsx';

const W = ko.away;
/** At and under the first it was close; over the other there is little to tell: six who know their ground still come down to half now and then. */
const CLOSE = 0.3, CALM = 0.45;
/** alive is never told as nothing */
const pct = (hp: number) => (hp > 0 ? Math.max(1, Math.round(hp * 100)) : 0);

/** The ways to say what turned it, for the headline. */
function turnOf(b: Beat | null, who: string): string[] {
  if (!b || b.k === 'met' || b.k === 'hurt' || b.k === 'dead' || b.k === 'fell') return [''];
  return 'by' in b ? W.turn[b.k](b.by, who) : W.turn[b.k]();
}
function saysOf(h: Hook, { turn, who }: Tale): string[] {
  switch (h.k) {
    case 'turn': return turnOf(turn, who);
    case 'big': return W.hook.big(h.foe);
    case 'one': return W.hook.one(W.beat.blow(h.foe, h.ability));
    case 'crowd': case 'many': return W.hook[h.k](h.n);
    default: return W.hook[h.k];
  }
}
/**
 * `at`: when the fight was. It decides which of the true things is said, so that the same fight always reads the same. Where nothing
 * came near to a death, the rarest of what was found or done is the news.
 */
function headOf(tale: Tale, at: string, [find]: AwayView['finds']): string {
  const { turn, low, who } = tale, n = Math.floor(Date.parse(at) / 60_000), pick = <T,>(all: readonly T[], k: number) => all[k % all.length]!;
  if (turn?.k === 'dead') return W.died(turn.foe, turn.ability);
  if (turn?.k === 'fell') return W.fell(who);
  if (low > CALM) return find ? W.calmBut(pick(W.find[find.k](find.nameKo), n)) : pick(W.calm, n);
  const hooks = hooksOf(tale);
  return W.head(who, pct(low), hooks.length ? pick(saysOf(pick(hooks, n), tale), Math.floor(n / hooks.length)) : '');
}

function lineOf(b: Beat, who: string): string {
  const B = W.beat;
  switch (b.k) {
    case 'met': return B.met(b.foes.map((f) => B.foe(f.name, f.n)).join(', '), b.amb, b.camp);
    case 'hurt': return B.hurt(who, b.n, B.blow(b.foe, b.ability), b.dmg);
    case 'drank': case 'fell': return B[b.k](who);
    case 'cover': case 'step': case 'aid': return B[b.k](b.by, who);
    case 'broke': return B.broke(b.by);
    case 'won': return B.won(b.by, b.skill, b.foe, b.last);
    default: return B[b.k];
  }
}

/**
 * One fight as it was fought, and beside it what it came down to: who came at them, how low it got, who stepped in. It plays by
 * itself once, and the line it has come to is marked.
 */
function Scene({ view, outfit, now, run, last }: { view: AwayView; outfit?: Outfit; now: number; /** played again from the beginning when it changes */ run: number; last?: boolean }) {
  const bout = useMemo(() => closestFight(view.stage.bouts[0]!), [view]);
  const tale = useMemo(() => taleOf(bout), [bout]);
  const stage = useMemo(() => ({ ...view.stage, bouts: [bout] }), [view, bout]);
  const [at, setAt] = useState(-1);
  useEffect(() => setAt(-1), [run]);
  const beats = tale?.beats ?? [], told = useId();
  const tell = useCallback((t: number) => setAt(beats.findLastIndex((b) => b.t <= t)), [beats]);
  if (!tale) return null;
  // somebody who has fallen has no HP to speak of any more
  const fell = beats.findIndex((b) => b.k === 'fell');
  return (
    <div className="scene">
      <div className="scene-head">
        <p className="muted num">{last ? W.lastFight : tale.low > CALM ? W.least : W.most} · {W.where(appointment(Date.parse(bout.at), now), view.areaKo)}</p>
        <h3 className="title-face">{headOf(tale, bout.at, view.finds)}</h3>
      </div>
      <HuntingStage key={run} glance onTell={tell} outfit={outfit} companions={bout.party ?? []} hp={bout.h0} maxHp={bout.maxHp} stage={stage} areaName={view.areaKo} phase={bout.phase} />
      <div className="scene-told">
        <p className="faint" id={told}>{W.lines(tale.who)}</p>
        <ol className="scene-lines" aria-labelledby={told}>
          {beats.map((b, i) => (
            <li key={i} data-now={i === at ? '' : undefined}>
              {fell >= 0 && i > fell ? <strong aria-hidden="true">{W.noHp}</strong>
                : <strong className="num" data-low={b.hp <= CLOSE ? '' : undefined}>{W.hp(pct(b.hp))}</strong>}
              <span>{lineOf(b, tale.who)}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** What it all came to, in one line of numbers: only those there is something to say of. */
function Sums({ view }: { view: AwayView }) {
  const { sums: s } = view, S = W.sum;
  const all: [string, string][] = [
    // how long it was away stands over it all: how long it hunted only where that is not the same
    ...(view.ending ? [[S.time, duration(s.minutes * 60_000)] as [string, string]] : []),
    [S.kills, fmt(s.kills)], ...(s.chiefs ? [[S.chiefs, S.heads(s.chiefs)] as [string, string]] : []), ...(s.chests ? [[S.chests, S.pieces(s.chests)] as [string, string]] : []), ...(s.sights ? [[S.sights, S.places(s.sights)] as [string, string]] : []), ...(s.wounds ? [[S.wounds, S.times(s.wounds)] as [string, string]] : []), ...(s.xp ? [[S.xp, `+${fmt(s.xp)}`] as [string, string]] : []), [S.col, `+${fmt(s.col)}`], ...(s.shares ? [[S.shares, fmt(s.shares)] as [string, string]] : []),
    ...(s.levels ? [[S.levels, `+${s.levels}`] as [string, string]] : []),
    ...(s.learned ? [[S.learned, S.pieces(s.learned)] as [string, string]] : []),
    ...(s.potions ? [[S.potions, S.pieces(s.potions)] as [string, string]] : []),
  ];
  return <dl className="scene-sums" aria-label={W.sums}>{all.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl>;
}

/** Asks for the absence once; the dashboard only says that there is one. */
function useAway(key: string) {
  const [view, setView] = useState<AwayView | null | undefined>(undefined), [failed, setFailed] = useState(false), [asked, setAsked] = useState(0);
  useEffect(() => {
    let on = true;
    setFailed(false);
    api.away().then((v) => { if (on) setView(v); }, (e: unknown) => { if (on) setFailed(!(e instanceof ApiFailure && e.status === 401)); });
    return () => { on = false; };
  }, [key, asked]);
  return { view, failed, retry: () => setAsked((n) => n + 1) };
}
const Unread = ({ retry }: { retry: () => void }) => (
  <><StatusLine tone="danger" role="alert">{ko.errors.generic}</StatusLine><Button size="sm" onClick={retry}>{ko.common.retry}</Button></>
);

/**
 * The first thing one sees on coming back (A62), in the place of what goes on now: the moment that came nearest to a death, then
 * what the time has come to. It stays until it has been read.
 */
export function AwayScene({ mark, c }: { mark: AwayMark; c: CharacterView }) {
  const { now, mutate } = useGame();
  const { view, failed, retry } = useAway(mark.until);
  const [run, setRun] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const read = async () => {
    setBusy(true);
    const err = await mutate(api.awayRead);
    setBusy(false);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };
  const end = view?.ending;
  return (
    <Plate title={W.title} id="away" className="away" meta={<span className="num">{duration(Date.parse(mark.until) - Date.parse(mark.from))}</span>}>
      {view ? <>
        <Scene view={view} outfit={equippedLook(c)} now={now} run={run} />
        <div className="scene-foot">
          <Sums view={view} />
          <p className="scene-end">
            {end ? <Flag aria-hidden="true" strokeWidth={1.75} /> : <Swords aria-hidden="true" strokeWidth={1.75} />}
            <span>{end ? W.ended(appointment(Date.parse(end.at), now), end.how === 'escaped' ? W.end.escaped(end.townKo) : W.end.withdrawn(end.townKo, end.reason ?? '')) : W.goesOn}</span>
          </p>
        </div>
      </> : failed ? <Unread retry={retry} /> : <Skeleton rows={6} />}
      <div className="activity-actions">
        <Button kind="primary" busy={busy} onClick={() => void read()}>{W.now}</Button>
        {view && <Button icon={<RotateCcw aria-hidden="true" strokeWidth={1.75} />} onClick={() => setRun((n) => n + 1)}>{W.again}</Button>}
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </Plate>
  );
}

/** The last fight of a character that has died, on the page that tells of it. */
export function LastFight({ of }: { of: string }) {
  const { now } = useGame();
  const { view, failed, retry } = useAway(of);
  const [run, setRun] = useState(0);
  if (view === null) return null;
  return (
    <section className="last-fight" aria-label={W.lastFight}>
      {view ? <>
        <Scene view={view} now={now} run={run} last />
        <Button size="sm" icon={<RotateCcw aria-hidden="true" strokeWidth={1.75} />} onClick={() => setRun((n) => n + 1)}>{W.again}</Button>
      </> : failed ? <Unread retry={retry} /> : <Skeleton rows={6} />}
    </section>
  );
}

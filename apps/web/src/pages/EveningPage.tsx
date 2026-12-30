import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ko, type CharacterView, type EveningView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Said } from '../components/game/Eve.tsx';
import { equippedLook } from '../components/game/hunterRig.ts';
import { InnStage } from '../components/game/InnStage.tsx';
import { TaleParts } from '../components/game/Tale.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { duration } from '../lib/format.ts';

const V = ko.evening;
const errText = (e: unknown) => (ko.errors as Record<string, string>)[e instanceof ApiFailure ? e.code : 'generic'] ?? ko.errors.generic;

/**
 * An evening at the inn after a hunt with companions (A73): what they say of the day, and then whoever stays up. It waits until one
 * goes out again, and nothing hangs on it, so every way on is as good as the others.
 */
export function EveningPage() {
  const { data } = useGame();
  const c = data?.character;
  const [v, setV] = useState<EveningView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.evening().then((r) => { setV(r.evening); setError(null); }, (e) => setError(errText(e))), []);
  useEffect(() => { void load(); }, [load, c?.id, c?.town]);
  if (error && !v) {
    return <Plate title={V.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{error} <Button size="sm" kind="quiet" onClick={() => void load()}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (v === undefined || !c) return <Skeleton rows={6} />;
  if (!v) return <Plate title={V.title} headingLevel="h1"><EmptyState>{V.none} <Link to="/hunting">{V.toHunting}</Link></EmptyState></Plate>;
  return <Evening v={v} c={c} onChange={setV} />;
}

function Evening({ v, c, onChange }: { v: EveningView; c: CharacterView; onChange: (v: EveningView | null) => void }) {
  const { refresh } = useGame(), navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const t = v.tale, place = t ? t.titleKo : 'table', was = useRef(place);
  // who stays up is listened to from the beginning, wherever the table was left
  useEffect(() => {
    if (was.current === place) return;
    was.current = place;
    head.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [place]);
  const run = (id: string, what: Parameters<typeof api.eveningDo>[0]) => {
    setBusy(id); setError(null);
    return api.eveningDo(what).then((r) => { onChange(r.evening); return refresh(); }, (e) => { setError(errText(e)); throw e; }).finally(() => setBusy(null));
  };
  const leave = () => { void run('leave', { do: 'leave' }).then(() => navigate('/'), () => undefined); };
  const refused = error && <StatusLine tone="danger" role="alert">{error}</StatusLine>;
  const asks = t && t.answers.length > 0;
  return (
    <Board className="meeting evening" sideLabel={t ? t.who : V.table} side={<>
      <div className="board-card">
        {asks ? (
          <Plate id="evening-say" title={V.say}>
            <div className="meeting-answers">
              {t.answers.map((a) => <Button key={a.id} busy={busy === a.id} disabled={busy !== null} onClick={() => void run(a.id, { do: 'answer', answer: a.id }).catch(() => undefined)}>“{a.textKo}”</Button>)}
              <p className="faint">{V.saying}</p>
              {refused}
              <Button kind="quiet" busy={busy === 'listen'} disabled={busy !== null} onClick={() => void run('listen', { do: 'answer', answer: null }).catch(() => undefined)}>{V.listen}</Button>
            </div>
          </Plate>
        ) : t ? (
          <Plate id="evening-before" title={t.before.length ? V.earlier : V.heard}>
            {t.before.length > 0 && <TaleParts parts={t.before} />}
            <p className="faint">{V.again} <Link to="/party">{V.toParty}</Link></p>
          </Plate>
        ) : (
          <Plate id="evening-table" title={V.table}>
            <p>{v.people.join(', ')}</p>
            {v.early.length > 0 && <p className="muted">{V.early(v.early)}</p>}
            <p className="muted num">{V.day(v.areaKo, duration(v.minutes * 60_000))}</p>
          </Plate>
        )}
      </div>
      {!asks && <div className="board-act">
        {refused}
        {v.stays ? <>
          <p className="evening-stays">{V.stays(v.stays)}</p>
          <Button kind="primary" busy={busy === 'stay'} disabled={busy !== null} onClick={() => void run('stay', { do: 'stay' }).catch(() => undefined)}>{V.stay}</Button>
          <Button kind="quiet" size="sm" busy={busy === 'leave'} disabled={busy !== null} onClick={leave}>{V.leave}</Button>
        </> : v.over ? <Link className="btn" data-kind="primary" to="/">{V.toBed}</Link>
          : <Button kind="primary" busy={busy === 'leave'} disabled={busy !== null} onClick={leave}>{V.toBed}</Button>}
      </div>}
    </>}>
      <div className="view-panel">
        <Plate id="evening" title={V.title} headingLevel="h1" meta={<span>{v.townKo}</span>} flush>
          <InnStage outfit={equippedLook(c)} people={v.people} teller={t?.who ?? null} label={t ? V.two(t.who) : V.scene(v.people.length + 1)} />
          <section className="meeting-talk" aria-live="polite">
            <h2 ref={head} tabIndex={-1}>{t?.titleKo ?? V.supper}</h2>
            {t ? <>
              <p className="story-text">{t.textKo}</p>
              {t.saidKo && <ul className="meeting-said"><Said by={c.name} me>{t.saidKo}</Said></ul>}
              {t.replyKo && <p className="story-text">{t.replyKo}</p>}
            </> : <ul className="meeting-said">{v.talk.map((l) => <Said key={l.who} by={l.who}>{l.textKo}</Said>)}</ul>}
          </section>
        </Plate>
      </div>
    </Board>
  );
}

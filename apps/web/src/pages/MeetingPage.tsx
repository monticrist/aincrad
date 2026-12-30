import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ko, type CharacterView, type MeetingView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Said } from '../components/game/Eve.tsx';
import { equippedLook } from '../components/game/hunterRig.ts';
import { FragmentBadge } from '../components/game/Knowledge.tsx';
import { MeetingStage, type MeetingBeat } from '../components/game/MeetingStage.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { MoreButton, useFew } from '../components/ui/MoreList.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const M = ko.quest.meeting;
const errText = (e: unknown) => (ko.errors as Record<string, string>)[e instanceof ApiFailure ? e.code : 'generic'] ?? ko.errors.generic;

/**
 * The meeting before the first boss (A72): the last step of the floor's main quest, one act at a time. Beside the scene stands
 * what the act is about and nothing else: who has come, what is known, what one may say, and where it leads.
 */
export function MeetingPage() {
  const { data, refresh } = useGame();
  const c = data?.character;
  const [m, setM] = useState<MeetingView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.meeting().then((r) => { setM(r.meeting); setError(null); }, (e) => setError(errText(e))), []);
  useEffect(() => { void load(); }, [load, c?.id, c?.floor]);
  if (error && !m) {
    return <Plate title={M.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{error} <Button size="sm" kind="quiet" onClick={() => void load()}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (m === undefined || !c) return <Skeleton rows={6} />;
  if (!m) return <Plate title={M.title} headingLevel="h1"><EmptyState>{M.notYet} <Link to="/quests">{ko.quest.title}</Link></EmptyState></Plate>;
  return <Meeting m={m} c={c} onDone={() => load().then(refresh)} />;
}

function Meeting({ m, c, onDone }: { m: MeetingView; c: CharacterView; onDone: () => Promise<void> }) {
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [saying, setSaying] = useState(false);
  const [said, setSaid] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const act = m.over ? null : m.acts[at]!, end = at === m.acts.length - 1, r = m.result;
  const go = (to: number) => { setAt(to); setSaid(null); };
  // a new act is read from its beginning, wherever the one before was left
  const place = act?.id ?? 'over', was = useRef(place);
  useEffect(() => {
    if (was.current === place) return;
    was.current = place;
    head.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [place]);
  const finish = (answer?: string) => {
    setBusy(answer ?? 'listen'); setSaying(Boolean(answer)); setSaid(null);
    api.advanceQuest(m.questId, answer).then(
      (q) => { setSaid({ tone: 'success', text: M.reward(q.rewardKo ?? '') }); return onDone(); },
      (e) => { setSaying(false); setSaid({ tone: 'danger', text: errText(e) }); },
    ).finally(() => setBusy(null));
  };

  const asks = !r && end && m.answers.length > 0;
  const back = !r && at > 0 && <Button kind="quiet" size="sm" disabled={busy !== null} onClick={() => go(at - 1)}>{M.before}</Button>;
  const refused = said?.tone === 'danger' && <StatusLine tone="danger" role="alert">{said.text}</StatusLine>;
  const people = m.benches.flatMap((b) => b.people), mates = m.benches.find((b) => b.mine)?.people ?? [];
  const beat: MeetingBeat = r ? 'over' : saying ? 'said' : act!.id === 'known' ? 'known' : act!.id === 'apart' ? 'apart' : 'door';
  return (
    <Board className="meeting" sideLabel={act?.titleKo ?? M.set} side={<>
      <div className="board-card">
        {act?.id === 'known' ? <OnBoard board={m.board} /> : asks ? (
          <Plate id="meeting-say" title={M.say}>
            <div className="meeting-answers">
              {m.answers.map((a) => <Button key={a.id} busy={busy === a.id} disabled={busy !== null || Boolean(m.awayKo)} onClick={() => finish(a.id)}>“{a.textKo}”</Button>)}
              <p className="faint">{M.saying}</p>
              {refused}
              {/* to say nothing is an answer among the others, so it stands with them */}
              <Button kind="quiet" busy={busy === 'listen'} disabled={busy !== null} disabledReason={m.awayKo} onClick={() => finish()}>{M.listen}</Button>
              {back}
            </div>
          </Plate>
        ) : r ? (
          <Plate id="meeting-next" title={M.set}>
            <ul className="meeting-said"><Said by={m.speakers.chair}>{r.closeKo}</Said></ul>
            {!m.opened && <p className="muted">{M.gathering(m.gathering)}</p>}
          </Plate>
        ) : <Benches benches={m.benches} />}
      </div>
      {!asks && <div className="board-act">
        {refused}
        {r ? <Link className="btn" data-kind="primary" to={m.opened ? '/climb' : '/raid'}>{m.opened ? M.toClimb : M.toRaid}</Link>
          : end ? <Button kind="primary" busy={busy === 'listen'} disabled={busy !== null} disabledReason={m.awayKo} onClick={() => finish()}>{M.copy}</Button>
            : <Button kind="primary" onClick={() => go(at + 1)}>{M.on}</Button>}
        {r ? <Link className="btn" data-kind="quiet" data-size="sm" to="/quests">{M.toQuests}</Link> : back}
      </div>}
    </>}>
      <div className="view-panel">
        <Plate id="meeting" title={M.title} headingLevel="h1" meta={act && m.acts.length > 1 && <span className="num">{M.act(at + 1, m.acts.length)}</span>} flush>
          <MeetingStage outfit={equippedLook(c)} mates={mates} others={people.filter((n) => !mates.includes(n))} speakers={m.speakers} beat={beat} lines={m.board.length} label={M.scene(people.length + 1)} />
          <section className="meeting-talk" aria-live="polite">
            <h2 ref={head} tabIndex={-1}>{act?.titleKo ?? r!.titleKo ?? M.set}</h2>
            {said?.tone === 'success' && <StatusLine tone="success" role="status">{said.text}</StatusLine>}
            {r?.saidKo && <ul className="meeting-said"><Said by={c.name} me>{r.saidKo}</Said></ul>}
            <p className="story-text">{act?.sceneKo ?? r!.textKo}</p>
            {act && <ul className="meeting-said">{act.lines.map((l, i) => <Said key={l.textKo} by={l.who} on={act.lines[i - 1]?.who === l.who}>{l.textKo}</Said>)}</ul>}
            {act?.afterKo && <p className="story-text">{act.afterKo}</p>}
          </section>
        </Plate>
      </div>
    </Board>
  );
}

function Benches({ benches }: { benches: MeetingView['benches'] }) {
  return (
    <Plate id="meeting-benches" title={M.benches}>
      <ul className="meeting-benches">
        {benches.filter((b) => b.people.length > 0).map((b) => (
          <li key={b.nameKo ?? 'mine'}><strong>{b.mine ? M.mine : b.nameKo}</strong> <span className="faint num">{M.people(b.people.length)}</span><span className="muted">{b.people.join(', ')}</span></li>
        ))}
      </ul>
      <p className="faint meeting-more">{M.more}</p>
    </Plate>
  );
}

/** What this account knows of the boss's ways, the way it stands on the board. That there may be more is said in words, not by empty lines. */
function OnBoard({ board }: { board: MeetingView['board'] }) {
  const of = useFew(board.length, 5);
  return (
    <Plate id="meeting-board" title={M.board}>
      {board.length === 0 ? <EmptyState>{M.blank}</EmptyState> : <>
        <ul className="meeting-board">
          {(of.cut ? board.slice(0, of.few) : board).map((b) => <li key={b.key}><span className="faint">{b.labelKo}</span><FragmentBadge state={b.state} /><span>{b.valueKo}</span></li>)}
        </ul>
        <MoreButton of={of}>{ko.common.more(board.length - of.few)}</MoreButton>
      </>}
    </Plate>
  );
}

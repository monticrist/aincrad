import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, CircleDashed, CircleDot, Lock } from 'lucide-react';
import { ko, type QuestRequirementView, type QuestView, type QuestsResponse } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const Q = ko.quest;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
type Msg = { tone: 'success' | 'danger'; text: string } | null;

function Requirement({ r }: { r: QuestRequirementView }) {
  return (
    <p className="qs-req" data-met={r.met ? '' : undefined}>
      {r.met ? <Check aria-hidden="true" strokeWidth={1.75} /> : <CircleDashed aria-hidden="true" strokeWidth={1.75} />}
      <span>{Q.requirement}: {r.labelKo}{r.progressKo ? ` (${r.progressKo})` : ''}</span>
      <span className="qs-state">{r.met ? Q.met : Q.unmet}</span>
    </p>
  );
}

export function QuestsPage() {
  const { refresh, data: game } = useGame();
  const floor = game?.character?.floor;
  const [data, setData] = useState<QuestsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(() => {
    api.quests().then((r) => { setData(r); setError(null); }, (e) => setError(e instanceof ApiFailure ? e.code : 'generic'));
  }, []);
  useEffect(load, [load, floor]);

  const run = async (key: string, fn: () => ReturnType<typeof api.advanceQuest>, ok: (r: Awaited<ReturnType<typeof api.advanceQuest>>) => string) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      setData(r.quests);
      setMsg({ tone: 'success', text: ok(r) });
      void refresh();
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) {
    return <Plate title={Q.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (!data) return <Skeleton rows={6} />;

  return (
    <div className="pt">
      <Plate id="quests-intro" title={Q.title} headingLevel="h1" meta={<FloorPicker />}>
        <p className="muted kn-lead">{Q.lead}</p>
        {data.floorCleared && <StatusLine tone="success">{Q.floorCleared}</StatusLine>}
        {msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>}
      </Plate>
      {data.quests.length === 0 && <Plate title={Q.title}><EmptyState>{Q.none}</EmptyState></Plate>}
      {data.quests.map((q) => <QuestPlate key={q.id} q={q} busy={busy} run={run} elsewhere={floor !== undefined && q.floor !== floor ? Q.otherFloor(q.floor) : null} />)}
    </div>
  );
}

function QuestPlate({ q, busy, run, elsewhere }: {
  q: QuestView; busy: string | null;
  /** why it cannot be taken further from here: it is another floor's */
  elsewhere: string | null;
  run: (key: string, fn: () => ReturnType<typeof api.advanceQuest>, ok: (r: Awaited<ReturnType<typeof api.advanceQuest>>) => string) => Promise<void>;
}) {
  const advanceOk = (r: Awaited<ReturnType<typeof api.advanceQuest>>) => (r.completed ? Q.completed : Q.stepDone(r.rewardKo ?? ''));
  return (
    <Plate id={`quest-${q.id}`} title={q.nameKo} meta={<span className="qs-status" data-status={q.status}>{Q.status[q.status]}</span>}>
      <div className="qs">
        <p className="muted">{q.summaryKo}</p>
        {q.unlocksBossRaid && <p className="faint">{Q.bossUnlocked}{q.status === 'done' && <> · <Link to="/raid">{ko.raid.title}</Link></>}</p>}
        {q.status === 'available' && (
          <Button kind="primary" busy={busy === `acc-${q.id}`} onClick={() => void run(`acc-${q.id}`, () => api.acceptQuest(q.id), () => Q.accepted)}>{Q.accept}</Button>
        )}
        {q.status !== 'available' && (
          <ol className="qs-steps">
            {q.steps.map((s) => (
              <li key={s.id} className="qs-step" data-state={s.state}>
                <div className="qs-step-head">
                  {s.state === 'done' ? <Check aria-hidden="true" strokeWidth={1.75} /> : s.state === 'current' ? <CircleDot aria-hidden="true" strokeWidth={1.75} /> : <Lock aria-hidden="true" strokeWidth={1.75} />}
                  <strong>{s.nameKo}</strong>
                  {s.state === 'upcoming' && <span className="faint">{Q.upcoming}</span>}
                  {s.chosenKo && <span className="chip" data-on="">{Q.chosen(s.chosenKo)}</span>}
                </div>
                {s.state !== 'upcoming' && <p className="qs-text">{s.textKo}</p>}
                {s.state === 'current' && s.requirement && (
                  <>
                    <Requirement r={s.requirement} />
                    {s.rewardKo && <p className="faint">{Q.reward}: {s.rewardKo}</p>}
                    <Button kind="primary" busy={busy === `adv-${q.id}`} disabledReason={elsewhere ?? (s.requirement.met ? null : Q.unmet)}
                      onClick={() => void run(`adv-${q.id}`, () => api.advanceQuest(q.id), advanceOk)}>{Q.advance}</Button>
                  </>
                )}
                {s.state === 'current' && s.branches && (
                  <ul className="qs-branches">
                    {s.branches.map((b) => (
                      <li key={b.id} className="qs-branch">
                        <strong>{b.nameKo}</strong>
                        <p className="qs-text">{b.textKo}</p>
                        <Requirement r={b.requirement} />
                        <p className="faint">{Q.reward}: {b.rewardKo}</p>
                        <Button size="sm" busy={busy === `br-${b.id}`} disabledReason={elsewhere ?? (b.requirement.met ? null : Q.unmet)}
                          onClick={() => void run(`br-${b.id}`, () => api.advanceQuest(q.id, b.id), advanceOk)}>{Q.choose}</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Plate>
  );
}

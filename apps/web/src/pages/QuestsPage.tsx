import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Check, CircleDot, Lock } from 'lucide-react';
import { ko, type QuestAdvanceResult, type QuestView, type QuestsResponse } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { ErrandBoard, errandKey } from '../components/game/Errand.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import {
  isStory, leadKey, Requirement, Said, sceneKey, StoryArchive, StoryBoard, StoryLeads, StoryPlate, type QuestActions,
} from '../components/game/Story.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const Q = ko.quest;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const codeOf = (e: unknown) => (e instanceof ApiFailure ? e.code : 'generic');

/**
 * The floor's main quest, which everybody knows, and the stories one has come upon (A46): those under way first, then what
 * one has heard, the errands people keep asking for (A49), what is over, and the notice board. Hunts carry all of it on while
 * nobody looks, so this page is read again whenever something has moved.
 */
export function QuestsPage() {
  const { refresh, data: game } = useGame();
  const { hash } = useLocation();
  const c = game?.character;
  const [data, setData] = useState<QuestsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<QuestActions['said']>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  /** stories that ended on this visit stay where they were */
  const [ended, setEnded] = useState<string[]>([]);
  const [taken, setTaken] = useState<string | null>(null);
  /** what waits comes first when the page opens; from then on a story or an errand keeps its place */
  const [order, setOrder] = useState<string[]>([]);
  const serial = useRef(0);

  const show = useCallback((r: QuestsResponse) => {
    setData(r);
    setError(null);
    const stories = r.quests.filter(isStory);
    const first = stories.filter((q) => q.status === 'active').sort((a, b) => Number(b.story.ready) - Number(a.story.ready)).map((q) => q.id);
    setOrder((o) => [...o, ...[...first, ...r.errands.map((e) => errandKey(e.id))].filter((id) => !o.includes(id))]);
    const newErrands = r.errands.filter((e) => e.isNew).map((e) => leadKey(errandKey(e.id)));
    const news = [...newErrands, ...stories.flatMap((q) => [...(q.story.isNew ? [leadKey(q.id)] : []), ...q.steps.filter((s) => s.isNew).map((s) => sceneKey(q.id, s.id))])];
    if (!news.length) return;
    setFresh((f) => new Set([...f, ...news]));
    // seen is seen, though what is new stays marked as long as the page is open
    const read = stories.filter((q) => q.story.unread > 0).map((q) => api.readQuest(q.id));
    void Promise.all([...read, ...(newErrands.length || stories.some((q) => q.story.isNew) ? [api.seeQuests()] : [])]).then(refresh, () => undefined);
  }, [refresh]);
  const load = useCallback(() => {
    const id = ++serial.current;
    api.quests().then((r) => { if (id === serial.current) show(r); }, (e) => { if (id === serial.current) setError(codeOf(e)); });
  }, [show]);
  const glance = game?.quests;
  const moved = glance && JSON.stringify([c?.floor, c?.town.id, c?.activity?.type, glance.leads, glance.going.map(({ unread: _, share: __, ...m }) => m), glance.newErrands, glance.errands]);
  useEffect(() => { if (moved) load(); }, [load, moved]);
  const loaded = data !== null;
  useEffect(() => { if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); }, [loaded, hash]);

  const act: QuestActions['act'] = (about, key, ask, ok) => {
    serial.current++;
    setBusy(key);
    setSaid(null);
    ask().then((r: QuestsResponse | QuestAdvanceResult) => {
      const done = 'quests' in r && 'completed' in r;
      // the scene that was answered is read
      setFresh((f) => new Set([...f].filter((k) => !k.startsWith(leadKey(about)))));
      if (done && r.completed) setEnded((e) => [...e, about]);
      setTaken(key.startsWith('take-') ? about : null);
      show(done ? r.quests : r);
      if (ok) setSaid({ about, tone: 'success', text: typeof ok === 'string' ? ok : ok(done ? r.rewardKo ?? '' : '') });
      void refresh();
    }, (e) => setSaid({ about, tone: 'danger', text: errText(codeOf(e)) })).finally(() => setBusy(null));
  };

  if (error && !data) {
    return <Plate title={Q.title} headingLevel="h1"><StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine></Plate>;
  }
  if (!data) return <Skeleton rows={6} />;

  const x: QuestActions = { busy, said, act, fresh, taken };
  const stories = data.quests.filter(isStory), main = data.quests.filter((q) => !q.story);
  const going = stories.filter((q) => q.status === 'active' || ended.includes(q.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const errands = [...data.errands].sort((a, b) => order.indexOf(errandKey(a.id)) - order.indexOf(errandKey(b.id)));
  const inTown = data.townKo !== null;
  // one thing to do first, if anything waits
  const first = going.find((q) => q.story.ready && !q.story.awayKo && q.steps.some((s) => s.state === 'current' && s.actionKo))?.id;

  return (
    <div className="pt">
      <Plate id="quests-intro" title={Q.title} headingLevel="h1" meta={<FloorPicker />}>
        <p className="muted kn-lead">{Q.lead}</p>
        {data.floorCleared && <StatusLine tone="success">{Q.floorCleared}</StatusLine>}
        {error && <StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine>}
      </Plate>
      {going.map((q) => <StoryPlate key={q.id} q={q} primary={q.id === first} inTown={inTown} {...x} />)}
      {main.map((q) => <MainQuest key={q.id} q={q} primary={!first} elsewhere={c && q.floor !== c.floor ? Q.otherFloor(q.floor) : null} {...x} />)}
      {data.quests.length === 0 && <Plate title={Q.title}><EmptyState>{Q.none}</EmptyState></Plate>}
      {data.toldHere && <StoryLeads quests={stories.filter((q) => q.status === 'available')} inTown={inTown} started={going.length > 0 || stories.some((q) => q.status === 'done')} {...x} />}
      {(data.askedHere || errands.length > 0) && <ErrandBoard errands={errands} {...x} />}
      <StoryArchive quests={stories.filter((q) => q.status === 'done' && !ended.includes(q.id))} inTown={inTown} {...x} />
      {data.toldHere && <StoryBoard notices={data.notices} inTown={inTown} {...x} />}
    </div>
  );
}

function MainQuest({ q, busy, said, act, primary, elsewhere }: {
  q: QuestView; primary: boolean;
  /** why it cannot be taken further from here: it is another floor's */
  elsewhere: string | null;
} & QuestActions) {
  const kind = primary ? 'primary' : 'secondary';
  return (
    <Plate id={`quest-${q.id}`} title={q.nameKo} meta={<span className="qs-status" data-status={q.status}>{Q.status[q.status]}</span>}>
      <div className="qs">
        <p className="muted">{q.summaryKo}</p>
        {q.unlocksBossRaid && <p className="faint">{Q.bossUnlocked}{q.status === 'done' && <> · <Link to="/raid">{ko.raid.title}</Link></>}</p>}
        <Said about={q.id} said={said} />
        {q.status === 'available' ? (
          <div><Button kind={kind} busy={busy === `acc-${q.id}`} onClick={() => act(q.id, `acc-${q.id}`, () => api.acceptQuest(q.id), Q.accepted)}>{Q.accept}</Button></div>
        ) : (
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
                    <div><Button kind={kind} busy={busy === `adv-${q.id}`} disabledReason={elsewhere ?? (s.requirement.met ? null : Q.needs)}
                      onClick={() => act(q.id, `adv-${q.id}`, () => api.advanceQuest(q.id), s === q.steps.at(-1) ? Q.completed : Q.stepDone(s.rewardKo ?? ''))}>{Q.advance}</Button></div>
                  </>
                )}
                {s.state === 'current' && s.branches && (
                  <ul className="qs-branches">
                    {s.branches.map((b) => (
                      <li key={b.id} className="qs-branch">
                        <strong>{b.nameKo}</strong>
                        <p className="qs-text">{b.textKo}</p>
                        {b.requirement && <Requirement r={b.requirement} />}
                        <p className="faint">{Q.reward}: {b.rewardKo}</p>
                        <Button size="sm" busy={busy === `br-${b.id}`} disabledReason={elsewhere ?? (b.requirement?.met === false ? Q.needs : null)}
                          onClick={() => act(q.id, `br-${b.id}`, () => api.advanceQuest(q.id, b.id), Q.stepDone(b.rewardKo ?? ''))}>{Q.choose}</Button>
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

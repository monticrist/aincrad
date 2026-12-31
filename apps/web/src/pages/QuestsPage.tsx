import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, CircleDot, Lock } from 'lucide-react';
import { ko, type QuestAdvanceResult, type QuestView, type QuestsResponse } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { ErrandBoard, errandKey } from '../components/game/Errand.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import {
  isStory, leadKey, Requirement, Said, sceneKey, StoryArchive, StoryBoard, StoryLeads, storyEntry, type QuestActions,
} from '../components/game/Story.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Board } from '../components/ui/Board.tsx';
import type { Fold } from '../components/ui/Folds.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { Split } from '../components/ui/Split.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { usePick, useView } from '../lib/view.ts';

const Q = ko.quest;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const codeOf = (e: unknown) => (e instanceof ApiFailure ? e.code : 'generic');

const VIEWS = ['going', 'heard', 'errands', 'ended', 'board'] as const;
type View = typeof VIEWS[number];
const HOME: Record<string, View> = { 'quests-errands': 'errands', 'quests-heard': 'heard', 'quests-ended': 'ended', 'quest-board': 'board' };

/**
 * The floor's main quest, which everybody knows, and the stories one has come upon (A46): those under way first, then what
 * one has heard, the errands people keep asking for (A49), what is over, and the notice board, one of them at a time. Hunts carry all of it on while
 * nobody looks, so this page is read again whenever something has moved.
 */
export function QuestsPage() {
  const { refresh, data: game } = useGame();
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
  const over = (id: string) => data?.quests.find((q) => `quest-${q.id}` === id && isStory(q) && q.status === 'done' && !ended.includes(q.id));
  const homeOf = (id: string): View => HOME[id] ?? (id.startsWith('errand-') ? 'errands'
    : over(id) ? 'ended' : data?.quests.some((q) => `quest-${q.id}` === id && isStory(q) && q.status === 'available') ? 'heard' : 'going');
  const [view, openView] = useView(VIEWS, homeOf, data !== null);
  const [pick, setPick] = usePick(data !== null);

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
      // a story taken on goes to those under way, and so does the page
      if (key.startsWith('take-')) { setPick(`quest-${about}`); openView('going'); }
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
  const heard = stories.filter((q) => q.status === 'available'), past = stories.filter((q) => q.status === 'done' && !ended.includes(q.id));
  const shown = VIEWS.filter((v) => v === 'going' || (v === 'errands' ? data.askedHere || errands.length > 0 : v === 'ended' ? past.length > 0 : data.toldHere));
  const at = shown.includes(view) ? view : 'going';
  const news: Partial<Record<View, number>> = {
    going: going.filter((q) => q.status === 'active' && q.story.ready && !q.story.awayKo).length,
    heard: heard.filter((q) => fresh.has(leadKey(q.id))).length,
    errands: errands.filter((e) => e.taken && e.ready && !e.awayKo).length,
  };
  const picking = { open: pick, onOpen: setPick };
  const entries: Fold[] = [...going.map((q) => storyEntry(q, inTown, x)), ...main.map((q) => mainEntry(q, c && q.floor !== c.floor ? Q.otherFloor(q.floor) : null, x))];

  return (
    <Board className="quests" head={
      <header className="page-line">
        <h1>{Q.title}</h1>
        <p className="muted">{Q.lead}</p>
        <FloorPicker />
      </header>
    }>
      <ViewTabs label={Q.title} value={at} onChange={openView} tabs={shown.map((id) => ({ id, label: Q.views[id], news: news[id], newsLabel: Q.waiting(news[id] ?? 0) }))} />
      {data.floorCleared && <StatusLine tone="success">{Q.floorCleared}</StatusLine>}
      {error && <StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine>}
      <ViewPanel view={at}>
        {at === 'going' && (
          <Plate id="quests-going" className="split-plate" title={Q.views.going} flush bare>
            {entries.length === 0 ? <div className="fold-lead"><EmptyState>{Q.none}</EmptyState></div> : <Split items={entries} {...picking} />}
          </Plate>
        )}
        {at === 'heard' && <StoryLeads quests={heard} inTown={inTown} started={going.length > 0 || past.length > 0} {...picking} {...x} />}
        {at === 'errands' && <ErrandBoard errands={errands} {...picking} {...x} />}
        {at === 'ended' && <StoryArchive quests={past} inTown={inTown} {...picking} {...x} />}
        {at === 'board' && <StoryBoard notices={data.notices} inTown={inTown} {...x} />}
      </ViewPanel>
    </Board>
  );
}

/** The floor's main quest in the list of what is going on. `elsewhere`: why it cannot be taken further from here. */
const mainEntry = (q: QuestView, elsewhere: string | null, x: QuestActions): Fold => ({
  id: `quest-${q.id}`, title: q.nameKo,
  now: <span className="qs-status" data-status={q.status}>{Q.status[q.status]}</span>,
  body: <MainQuest q={q} elsewhere={elsewhere} {...x} />,
});

function MainQuest({ q, busy, said, act, elsewhere }: {
  q: QuestView;
  /** why it cannot be taken further from here: it is another floor's */
  elsewhere: string | null;
} & QuestActions) {
  const kind = 'primary', fallen = (useGame().data?.world.frontier ?? 1) > q.floor;
  return (
      <div className="qs">
        <p className="muted">{q.summaryKo}</p>
        {q.unlocksBossRaid && (fallen ? <p className="faint">{Q.bossFallen} <Link to="/climb">{Q.bossFallenLink}</Link></p>
          : <p className="faint">{Q.bossUnlocked}{q.status === 'done' && <> · <Link to="/raid">{ko.raid.title}</Link></>}</p>)}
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
                {s.scene && s.state !== 'upcoming' && (s.state === 'done' || !elsewhere) && (
                  <div><Link className="btn" data-kind={s.state === 'current' ? kind : 'quiet'} data-size={s.state === 'current' ? undefined : 'sm'} to={`/${s.scene}`}>{Q.meeting[s.state === 'current' ? 'attend' : 'again']}</Link></div>
                )}
                {s.state === 'current' && s.requirement && (!s.scene || elsewhere) && (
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
  );
}

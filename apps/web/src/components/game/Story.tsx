import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, ChevronDown, CircleDashed, CircleDot, Crosshair, Flag, Gauge, Hourglass, Info, Swords, UserRound } from 'lucide-react';
import {
  ko, type QuestAdvanceResult, type QuestNoticeView, type QuestRequirementView, type QuestStepView, type QuestStoryView, type QuestView, type QuestsResponse,
} from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { timeLeft } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import type { Fold as Entry } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { Split, SplitNow, type Picked } from '../ui/Split.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { NewMarker } from './Knowledge.tsx';
import { rockHours } from './Rock.tsx';
import { ShareMeter, StoryTurn } from './StoryMarks.tsx';
import { ToldBy } from './TownGrounds.tsx';

const Q = ko.quest, S = Q.story;

export type StoryQuest = QuestView & { story: QuestStoryView };
export const isStory = (q: QuestView): q is StoryQuest => q.story !== undefined;

/** What the page does with a press: `about` is the quest it answers beside, `key` the button that waits, `ok` what it says (with what was received). */
export interface QuestActions {
  busy: string | null;
  said: { about: string; tone: 'success' | 'danger'; text: string } | null;
  act: (about: string, key: string, ask: () => Promise<QuestsResponse | QuestAdvanceResult>, ok?: string | ((rewardKo: string) => string)) => void;
  /** scenes and stories the player sees for the first time on this visit, as sceneKey and leadKey name them */
  fresh: ReadonlySet<string>;
  /** the story taken on last: the page goes to where it begins */
  taken: string | null;
}
export const sceneKey = (questId: string, stepId: string) => `${questId}:${stepId}`;
export const leadKey = (questId: string) => `${questId}:`;

export function Said({ about, said }: { about: string } & Pick<QuestActions, 'said'>) {
  return said?.about === about ? <StatusLine tone={said.tone} role={said.tone === 'danger' ? 'alert' : 'status'}>{said.text}</StatusLine> : null;
}

export function Requirement({ r }: { r: QuestRequirementView }) {
  return (
    <p className="qs-req" data-met={r.met ? '' : undefined}>
      {r.met ? <Check aria-hidden="true" strokeWidth={1.75} /> : <CircleDashed aria-hidden="true" strokeWidth={1.75} />}
      <span>{Q.requirement}: {r.labelKo}{r.progressKo ? ` (${r.progressKo})` : ''}</span>
      <span className="qs-state">{r.met ? Q.met : Q.unmet}</span>
    </p>
  );
}

/** Who asks, how strong one should be, how long there is. */
function Facts({ q }: { q: StoryQuest }) {
  const { giver, level, party, limitHours } = q.story;
  return (
    <p className="story-facts muted">
      {giver && <span><UserRound aria-hidden="true" strokeWidth={1.75} />{giver.nameKo} · {giver.townKo}</span>}
      {level !== null && <span className="num"><Gauge aria-hidden="true" strokeWidth={1.75} />{S.level(level, party)}</span>}
      {limitHours !== null && q.status !== 'done' && <span className="num"><Hourglass aria-hidden="true" strokeWidth={1.75} />{S.limit(limitHours)}</span>}
    </p>
  );
}

/**
 * What the player has learned of a story beyond what this character has lived: folded, for it can tell more than one wants
 * to know. What is one's own can be passed on from here.
 */
function Known({ q, inTown, busy, act }: { q: StoryQuest; inTown: boolean } & QuestActions) {
  const { record, posted, otherEndings, toldBy } = q.story;
  const ahead = q.steps.filter((s) => s.state === 'upcoming');
  const [asking, setAsking] = useState(false);
  if (!record && !ahead.length && !otherEndings.length) return null;
  return (
    <details className="story-known">
      <summary><Info aria-hidden="true" strokeWidth={1.75} />{toldBy ? S.knownTold : S.known(record)}</summary>
      {ahead.length > 0 && <>
        <p className="tac-label">{S.ahead}</p>
        <ol className="story-ahead">
          {ahead.map((s) => <li key={s.id}><strong>{s.nameKo}</strong> <span className="muted">{s.requirement?.labelKo}{s.requirement?.progressKo && ` · ${s.requirement.progressKo}`}</span></li>)}
        </ol>
      </>}
      {otherEndings.length > 0 && <>
        <p className="tac-label">{q.story.ending ? S.endings.other : S.endings.some}</p>
        <ul className="story-ahead">{otherEndings.map((e) => <li key={e.nameKo}>{S.way(e.nameKo, e.rewardKo)}</li>)}</ul>
      </>}
      {record > 0 && <div className="story-share">
        <span className="faint num">{S.record(record, posted)}</span>
        <Button size="sm" disabledReason={posted >= record ? S.publish.all : inTown ? null : S.board.away} onClick={() => setAsking(true)}>{S.publish.do}</Button>
        <Link to="/market#info">{S.sell}</Link>
      </div>}
      <ConfirmDialog
        open={asking} title={S.publish.title} confirmLabel={S.publish.yes} cancelLabel={ko.common.cancel} busy={busy === `post-${q.id}`}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); act(q.id, `post-${q.id}`, () => api.publishQuest(q.id), S.publish.done); }}
      >
        <p>{S.publish.body(q.nameKo, record)}</p>
        <p className="confirm-note">{S.publish.note}</p>
      </ConfirmDialog>
    </details>
  );
}

const Fold = () => <ChevronDown className="story-fold" aria-hidden="true" strokeWidth={1.75} />;

/** A scene that is over: one line, open when it is news. */
function PastScene({ s, fresh }: { s: QuestStepView; fresh: boolean }) {
  const [held, setHeld] = useState<boolean | null>(null);
  const open = held ?? fresh;
  return (
    <li className="qs-step" data-state="done">
      <details open={open} onToggle={(e) => { if (e.currentTarget.open !== open) setHeld(e.currentTarget.open); }}>
        <summary className="qs-step-head">
          <Check aria-hidden="true" strokeWidth={1.75} />
          <strong>{s.nameKo}</strong>
          {fresh && <NewMarker>{S.newScene}</NewMarker>}
          {s.chosenKo && <span className="chip" data-on="">{Q.chosen(s.chosenKo)}</span>}
          <Fold />
        </summary>
        <p className="story-text">{s.textKo}</p>
      </details>
    </li>
  );
}

/** Going after a named monster is the player's to say, and to accept (A47). */
function Quarry({ q, r, busy, act }: { q: StoryQuest; r: QuestRequirementView } & QuestActions) {
  const { seeking, areaKo, monsterKo } = q.story.quarry!;
  const [asking, setAsking] = useState(false);
  const key = `hunt-${q.id}`;
  return <>
    <p className="qs-req"><Crosshair aria-hidden="true" strokeWidth={1.75} /><span>{r.labelKo}</span><span className="qs-state">{r.progressKo}</span></p>
    <p className="qs-text">{seeking ? S.quarry.seeking(areaKo) : S.quarry.idle(monsterKo, areaKo)}</p>
    <div>
      {seeking
        ? <Button busy={busy === key} onClick={() => act(q.id, key, () => api.pursueQuest(q.id, false))}>{S.quarry.stop}</Button>
        : <Button icon={<Swords aria-hidden="true" strokeWidth={1.75} />} disabledReason={q.story.awayKo} onClick={() => setAsking(true)}>{S.quarry.go}</Button>}
    </div>
    <ConfirmDialog
      open={asking} title={S.quarry.title} confirmLabel={S.quarry.yes} cancelLabel={ko.common.cancel} busy={busy === key}
      onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); act(q.id, key, () => api.pursueQuest(q.id, true)); }}
    >
      <p className="confirm-target"><strong>{monsterKo}</strong> <span>{areaKo}</span></p>
      <p>{S.quarry.body(monsterKo)}</p>
      <ul className="confirm-list">{S.quarry.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
    </ConfirmDialog>
  </>;
}

/** What the open scene asks for: a way to choose, something hunts or time fill, or something to go and do. */
function Now({ q, s, ...x }: { q: StoryQuest; s: QuestStepView } & QuestActions) {
  const { awayKo, quarry } = q.story, r = s.requirement;
  if (s.branches) return <>
    <ul className="qs-branches story-ways">
      {s.branches.map((b) => (
        <li key={b.id} className="qs-branch">
          <p className="qs-text">{b.textKo}</p>
          {b.requirement && <Requirement r={b.requirement} />}
          {b.endsKo && <p className="faint">{b.endsKo}</p>}
          <Button busy={x.busy === `way-${q.id}-${b.id}`} disabledReason={awayKo ?? (b.requirement?.met === false ? Q.needs : null)}
            onClick={() => x.act(q.id, `way-${q.id}-${b.id}`, () => api.advanceQuest(q.id, b.id))}>{b.nameKo}</Button>
        </li>
      ))}
    </ul>
    <p className="faint">{S.choice}</p>
  </>;
  if (!r) return null;
  if (quarry) return <Quarry q={q} r={r} {...x} />;
  if (r.strike) return <div className="story-goal">
    <p className="qs-req"><CircleDashed aria-hidden="true" strokeWidth={1.75} /><span>{r.labelKo}</span><strong className="num">{r.progressKo}</strong></p>
    <ShareMeter share={r.share ?? 0} label={r.labelKo} />
    {r.strike.on ? <p>{ko.rock.on} <Link to="/">{ko.rock.watch}</Link></p> : <>
      <p>{ko.rock.pace(...rockHours(r.strike))}</p>
      <p className="faint">{ko.rock.rule}</p>
      <div className="story-do">
        <Button kind="primary" busy={x.busy === `rock-${q.id}`} disabledReason={awayKo}
          onClick={() => x.act(q.id, `rock-${q.id}`, () => api.strikeRock(q.id).then(() => api.quests()))}>{ko.rock.go}</Button>
        {awayKo && <Link to="/hunting">{S.goThere}</Link>}
      </div>
    </>}
  </div>;
  if (r.fills) return <div className="story-goal">
    <p className="qs-req"><CircleDashed aria-hidden="true" strokeWidth={1.75} /><span>{r.labelKo}</span><strong className="num">{r.progressKo}</strong></p>
    {r.share !== undefined && <ShareMeter share={r.share} label={r.labelKo} />}
    <p className="faint">{awayKo ?? S.fills[r.fills]} {r.fills !== 'time' && !awayKo && <Link to="/hunting">{S.goHunting}</Link>}</p>
  </div>;
  const key = `do-${q.id}`;
  return <>
    <Requirement r={r} />
    <div className="story-do">
      <Button kind={r.met ? 'primary' : 'secondary'} busy={x.busy === key} disabledReason={awayKo ?? (r.met ? null : Q.needs)}
        onClick={() => x.act(q.id, key, () => api.advanceQuest(q.id))}>{s.actionKo ?? Q.advance}</Button>
      {awayKo && <Link to="/hunting">{S.goThere}</Link>}
    </div>
  </>;
}

function Ending({ st, children }: { st: QuestStoryView; children: ReactNode }) {
  if (!st.ending) return null;
  return (
    <div className="story-ending">
      {children}
      <p className="story-text">{st.ending.textKo}</p>
      {st.ending.rewardKo && <p className="muted num">{S.got(st.ending.rewardKo)}</p>}
      {st.standsKo && <StatusLine tone="info">{ko.raid.companies.stands(st.standsKo)} <Link to="/raid">{ko.raid.title}</Link></StatusLine>}
      {st.arcKo && <p className="faint">{S.arc(st.arcKo)}</p>}
    </div>
  );
}

interface Picking { open: Picked; onOpen: (id: string | null) => void }
const status = (q: StoryQuest) => (q.story.ready && !q.story.awayKo ? <StoryTurn /> : <span className="qs-status" data-status={q.status}>{Q.status[q.status]}</span>);

/** A story under way in the list of what is going on. */
export const storyEntry = (q: StoryQuest, inTown: boolean, x: QuestActions): Entry => ({
  id: `quest-${q.id}`, title: q.nameKo, set: q.story.ready,
  now: <SplitNow>{q.steps.some((s) => x.fresh.has(sceneKey(q.id, s.id))) && <NewMarker>{S.newScene}</NewMarker>}{status(q)}</SplitNow>,
  body: <StoryBody q={q} inTown={inTown} {...x} />,
});

/** A story under way, or one that has just ended under the player's eyes. */
function StoryBody({ q, inTown, ...x }: { q: StoryQuest; inTown: boolean } & QuestActions) {
  const { now } = useGame();
  const st = q.story;
  const lived = q.steps.filter((s) => s.state !== 'upcoming');
  const current = lived.find((s) => s.state === 'current');
  // what a press opens is where one reads on
  const place = useRef<HTMLHeadingElement>(null), at = current?.id ?? q.status, was = useRef(x.taken === q.id ? null : at);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    if (document.activeElement === document.body) place.current?.focus();
  }, [at]);
  const left = st.deadline === null ? null : Date.parse(st.deadline) - now;
  return (
      <div className="qs">
        <div className="qs-top"><p className="muted">{q.summaryKo}</p>{status(q)}</div>
        <Facts q={q} />
        {left !== null && <StatusLine tone={left < BALANCE.quest.hurryHours * 3_600_000 ? 'caution' : 'info'}>{S.left(timeLeft(left))}</StatusLine>}
        <ol className="qs-steps">
          {lived.map((s) => {
            const fresh = x.fresh.has(sceneKey(q.id, s.id));
            if (s !== current) return <PastScene key={s.id} s={s} fresh={fresh} />;
            return (
              <li key={s.id} className="qs-step" data-state="current" aria-current="step">
                <div className="qs-step-head">
                  <CircleDot aria-hidden="true" strokeWidth={1.75} />
                  <h3 ref={place} tabIndex={-1}>{s.nameKo}</h3>
                  {fresh && <NewMarker>{S.newScene}</NewMarker>}
                </div>
                <p className="story-text">{s.textKo}</p>
                <Now q={q} s={s} {...x} />
              </li>
            );
          })}
        </ol>
        <Ending st={st}><h3 ref={place} tabIndex={-1}><Flag aria-hidden="true" strokeWidth={1.75} />{S.ending(st.ending?.nameKo ?? '')}</h3></Ending>
        <Said about={q.id} said={x.said} />
        <Known q={q} inTown={inTown} {...x} />
      </div>
  );
}

/** Stories heard of and not taken on: how one heard, who asks, and why it cannot begin here if it cannot. */
export function StoryLeads({ quests, inTown, started, open, onOpen, ...x }: { quests: StoryQuest[]; inTown: boolean; started: boolean } & Picking & QuestActions) {
  return (
    <Plate id="quests-heard" className="split-plate" flush title={S.heard} meta={quests.length > 0 && <span className="num">{quests.length}</span>}>
      {quests.length === 0 ? <div className="fold-lead"><EmptyState action={<Link to="/hunting">{S.goHunting}</Link>}>{started ? S.noMore : S.none}</EmptyState></div> : <>
        <p className="fold-lead muted">{S.heardLead}</p>
        <Split open={open} onOpen={onOpen} items={quests.map((q) => ({
          id: `quest-${q.id}`, title: q.nameKo,
          now: (
            <SplitNow>
              {x.fresh.has(leadKey(q.id)) && <NewMarker>{S.newLead}</NewMarker>}
              {q.story.toldBy && <ToldBy name={q.story.toldBy} />}
              {q.story.giver ? q.story.giver.townKo : ''}
            </SplitNow>
          ),
          body: (
            <div className="qs-entry">
              <p className="story-text">{q.story.leadKo}</p>
              <p className="qs-text">{q.summaryKo}</p>
              <Facts q={q} />
              {q.story.toldBy && <p className="faint">{S.toldBy(q.story.toldBy)}</p>}
              <Known q={q} inTown={inTown} {...x} />
              <div className="story-do">
                <Button kind="primary" busy={x.busy === `take-${q.id}`} disabledReason={q.story.awayKo}
                  onClick={() => x.act(q.id, `take-${q.id}`, () => api.acceptQuest(q.id), S.taken)}>{q.story.giver ? S.take : S.follow}</Button>
                {q.story.awayKo && <Link to="/hunting">{S.goThere}</Link>}
              </div>
              <Said about={q.id} said={x.said} />
            </div>
          ),
        }))} />
      </>}
    </Plate>
  );
}

/** Stories that are over, to be read again. */
export function StoryArchive({ quests, inTown, open, onOpen, ...x }: { quests: StoryQuest[]; inTown: boolean } & Picking & QuestActions) {
  if (!quests.length) return null;
  return (
    <Plate id="quests-ended" className="split-plate" flush title={S.ended} meta={<span className="num">{quests.length}</span>}>
      <Split open={open ?? null} onOpen={onOpen} items={quests.map((q) => ({
        id: `quest-${q.id}`, title: q.nameKo, now: S.ending(q.story.ending?.nameKo ?? ''),
        body: (
          <div className="qs-entry">
            <ol className="story-reread">
              {q.steps.map((s) => <li key={s.id}><h3>{s.nameKo}</h3><p className="story-text">{s.textKo}</p>{s.chosenKo && <p className="faint">{Q.chosen(s.chosenKo)}</p>}</li>)}
            </ol>
            <Ending st={q.story}><h3>{S.ending(q.story.ending?.nameKo ?? '')}</h3></Ending>
            <Known q={q} inTown={inTown} {...x} />
            <Said about={q.id} said={x.said} />
          </div>
        ),
      }))} />
    </Plate>
  );
}

/** What players have put their name to. It stays folded: an ending one reads here is one not lived through. */
export function StoryBoard({ notices, inTown, busy, said, act }: { notices: QuestNoticeView[]; inTown: boolean } & QuestActions) {
  const B = S.board;
  return (
    <Plate id="quest-board" title={B.title}>
      <p className="muted">{B.lead}</p>
      {notices.length === 0 ? <EmptyState>{B.empty}</EmptyState> : (
        <details className="story-known">
          <summary><Info aria-hidden="true" strokeWidth={1.75} />{B.open(notices.length)}</summary>
          <ul className="story-leads">
            {notices.map((n) => (
              <li key={n.questId} className="qs-step">
                <div className="qs-step-head"><h3>{n.nameKo}</h3></div>
                <p className="story-facts muted">
                  {n.giver && <span><UserRound aria-hidden="true" strokeWidth={1.75} />{n.giver.nameKo} · {n.giver.townKo}</span>}
                  <span className="num">{B.what(n.steps, n.endings)}</span>
                  {n.fresh > 0 && <span className="num">{B.fresh(n.fresh)}</span>}
                </p>
                <p className="faint">{B.by(n.authors.join(', '))}</p>
                <div>
                  <Button size="sm" busy={busy === `copy-${n.questId}`} disabledReason={n.fresh === 0 ? B.nothing : inTown ? null : B.away}
                    onClick={() => act(`board-${n.questId}`, `copy-${n.questId}`, () => api.copyNotice(n.questId), B.copied)}>{B.copy}</Button>
                </div>
                <Said about={`board-${n.questId}`} said={said} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Plate>
  );
}

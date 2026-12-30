import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CircleDashed, DoorOpen, HandHeart, Skull, Swords, Users } from 'lucide-react';
import { ko, type CharacterView, type OpeningAnswer, type OpeningView, type QuestStepView, type QuestView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { isRisky, potionsLeft } from '../lib/policy.ts';
import { timeLeft } from '../lib/format.ts';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { RiskBadge } from '../components/ui/RiskBadge.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ConfirmHunt, LimitsLine } from '../components/game/Departure.tsx';
import { GateStage } from '../components/game/GateStage.tsx';
import { GrowthPanel } from '../components/game/GrowthPanel.tsx';
import { equippedLook } from '../components/game/hunterRig.ts';
import { HuntingStage } from '../components/game/HuntingStage.tsx';
import { HuntLink, SkipTime } from '../components/game/HuntStatus.tsx';
import { ShareMeter } from '../components/game/StoryMarks.tsx';

const O = ko.opening;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

/** Sends one answer at a time and keeps which one is under way, and what was refused. */
function useAsk() {
  const { mutate } = useGame();
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const ask = async (key: string, fn: Parameters<typeof mutate>[0]) => {
    setBusy(key); setError(null);
    const err = await mutate(fn);
    setBusy(null);
    if (err) setError(errText(err));
  };
  return { busy, error, ask, answer: (a: OpeningAnswer, acknowledgeRisk?: boolean) => ask(a, () => api.answerOpening(a, acknowledgeRisk)) };
}
const Refused = ({ error }: { error: string | null }) => (error ? <StatusLine tone="danger" role="alert">{error}</StatusLine> : null);

/** The two before the gate, as the character looks now. */
function Gate({ c, o, scene, child }: { c: CharacterView; o: OpeningView; scene: keyof typeof O.scene; child?: boolean }) {
  return <GateStage companion={o.nameKo} outfit={equippedLook(c)} child={child} label={O.scene[scene](o.nameKo)} />;
}
/** Where one draws the line before going out, and that it is a policy and no promise. */
const Limits = ({ c }: { c: CharacterView }) => (c.huntingPolicy
  ? <div className="opening-limits"><LimitsLine policy={c.huntingPolicy} potions={potionsLeft(c)} /><p className="faint">{ko.hunting.policyNote}</p></div> : null);
/** The press that takes the two of them out: at once where the ground is held to be safe, and after one more word where not. */
function SetOut({ o, c, icon, label, busy, disabled, go }: {
  o: OpeningView; c: CharacterView; icon: ReactNode; label: string; busy: boolean; disabled?: boolean; go: (acknowledgeRisk: boolean) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  return <>
    <Button kind="primary" icon={icon} busy={busy && !asking} disabled={disabled} onClick={() => (isRisky(o.risk) ? setAsking(true) : void go(false))}>{label}</Button>
    {c.huntingPolicy && <ConfirmHunt open={asking} areaKo={o.areaKo} risk={o.risk} policy={c.huntingPolicy} potions={potionsLeft(c)} busy={busy}
      onCancel={() => setAsking(false)} onConfirm={() => void go(true).then(() => setAsking(false))} />}
  </>;
}
const Fact = ({ icon: Icon, children }: { icon: typeof Swords; children: ReactNode }) => <li><Icon aria-hidden="true" strokeWidth={1.75} /><span>{children}</span></li>;

/**
 * The first thing a new character sees (A61): somebody who asks it along. Nothing else is on the screen, and either answer
 * goes on from here.
 */
export function OpeningMeet({ o, c }: { o: OpeningView; c: CharacterView }) {
  const { busy, error, answer } = useAsk();
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => { head.current?.focus({ preventScroll: true }); }, []);
  return (
    <main className="opening-meet" ref={head} tabIndex={-1}>
      <Gate c={c} o={o} scene="meet" />
      <Plate title={O.gate} headingLevel="h1" meta={<RiskBadge level={o.risk} />}>
        <p className="story-text">{o.saysKo}</p>
        {o.mournsKo && <p className="story-text">{o.mournsKo}</p>}
        <ul className="opening-facts">
          <Fact icon={Swords}>{O.facts.where(o.areaKo)}</Fact>
          <Fact icon={HandHeart}>{O.facts.mate(o.nameKo)}</Fact>
          <Fact icon={Skull}>{O.facts.death}</Fact>
        </ul>
        <Limits c={c} />
        <div className="opening-answers">
          <SetOut o={o} c={c} icon={<DoorOpen aria-hidden="true" strokeWidth={1.75} />} label={O.go} busy={busy === 'together'} disabled={busy !== null} go={(ack) => answer('together', ack)} />
          <Button busy={busy === 'alone'} disabled={busy !== null} onClick={() => void answer('alone')}>{O.alone}</Button>
        </div>
        <Refused error={error} />
        <p className="faint">{O.aloneNote}</p>
      </Plate>
    </main>
  );
}

/** What the open scene asks: a way to choose, something the hunt fills, or whom one has brought back to hand over. */
function Asked({ o, q, s, c }: { o: OpeningView; q: QuestView; s: QuestStepView; c: CharacterView }) {
  const { refresh, now } = useGame();
  const { busy, error, ask } = useAsk();
  const [taking, setTaking] = useState<string | null>(null), [refused, setRefused] = useState<string | null>(null);
  const a = c.activity?.type === 'hunting' ? c.activity : null, r = s.requirement;
  const take = (branch?: string) => {
    setTaking(branch ?? 'do'); setRefused(null);
    api.advanceQuest(q.id, branch).then(refresh, (e: { code?: string }) => setRefused(errText(e.code ?? 'generic'))).finally(() => setTaking(null));
  };
  if (s.branches) return <>
    <ul className="qs-branches story-ways">
      {s.branches.map((b) => (
        <li key={b.id} className="qs-branch">
          <p className="qs-text">{b.textKo}</p>
          <Button busy={taking === b.id} disabled={taking !== null} onClick={() => take(b.id)}>{b.nameKo}</Button>
        </li>
      ))}
    </ul>
    {a && q.story?.giver && <p className="faint">{O.homeward(q.story.giver.townKo)}</p>}
    <Refused error={refused} />
  </>;
  if (!r) return null;
  if (r.fills) return <div className="story-goal">
    <p className="qs-req"><CircleDashed aria-hidden="true" strokeWidth={1.75} /><span>{r.labelKo}</span><strong className="num">{r.progressKo}</strong></p>
    {r.share !== undefined && <ShareMeter share={r.share} label={r.labelKo} />}
    {!a && c.huntingPolicy && <SetOut o={o} c={c} icon={<Swords aria-hidden="true" strokeWidth={1.75} />} label={O.outAgain(o.areaKo)} busy={busy === 'out'}
      go={(ack) => ask('out', () => api.startHunting(o.areaId, c.huntingPolicy!, ack))} />}
    {a && a.areaId !== o.areaId && <StatusLine tone="info">{O.elsewhere(o.areaKo)}</StatusLine>}
    <Refused error={error} />
  </div>;
  return <div className="story-goal">
    {a?.walk && <p className="qs-req num"><CircleDashed aria-hidden="true" strokeWidth={1.75} /><span>{r.labelKo}</span>
      <strong>{O.walking(timeLeft(a.walk.bouts * BALANCE.hunting.boutSeconds * 1000 - (now - Date.parse(a.checkpointAt))))}</strong></p>}
    {(!a || !a.walk) && <Button kind="primary" busy={taking === 'do'} disabledReason={r.met ? null : r.labelKo} onClick={() => take()}>{s.actionKo ?? ko.quest.advance}</Button>}
    <Refused error={refused} />
  </div>;
}

/** The page a character starts on, for as long as somebody walks along: the fight, what is said, and the scene the two are in. */
export function OpeningPage({ o, c }: { o: OpeningView; c: CharacterView }) {
  const { refresh } = useGame();
  const { busy, error, ask, answer } = useAsk();
  const q = o.quest!, over = o.phase === 'farewell', a = c.activity?.type === 'hunting' ? c.activity : null;
  const s = q.steps.find((x) => x.state === 'current');
  const unread = q.story?.unread ?? 0, at = s?.id ?? q.status;
  useEffect(() => { if (unread > 0) void api.readQuest(q.id).then(refresh, () => undefined); }, [unread, q.id, refresh]);
  // what a press or the hunt opens is where one reads on
  const place = useRef<HTMLHeadingElement>(null), was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    was.current = at;
    if (document.activeElement === document.body) place.current?.focus({ preventScroll: true });
  }, [at]);

  const main = <div className="view-panel">
    <Plate title={a?.locationNameKo ?? O.gate} id="opening-scene" className="opening-scene">
      {a?.stage ? <HuntingStage
        glance outfit={equippedLook(c)} key={a.startedAt} companions={a.companions} hp={c.hp} maxHp={c.maxHp} stage={a.stage}
        areaName={a.locationNameKo ?? ''} phase={a.phase ?? 'hunting'} trip={a.walk?.kind === 'trip'}
      /> : <Gate c={c} o={o} scene={over ? 'farewell' : s?.requirement?.fills ? 'idle' : 'home'} child={!over && !s?.requirement?.fills && !s?.branches} />}
      {!over && o.saysKo && <p className="opening-says"><span className="sr-only">{O.says(o.nameKo)} </span>{o.saysKo}</p>}
      {over && q.story?.ending && <>
        <h3 ref={place} tabIndex={-1}>{ko.quest.story.ending(q.story.ending.nameKo)}</h3>
        <p className="story-text">{q.story.ending.textKo}</p>
        {q.story.ending.rewardKo && <p className="muted num">{ko.quest.story.got(q.story.ending.rewardKo)}</p>}
      </>}
      <SkipTime minutes={[1, 5]} />
    </Plate>
    <GrowthPanel c={c} says={o.grownKo} />
  </div>;
  if (over) return (
    <Board className="opening" sideLabel={O.farewell.title} side={<>
      <div className="board-card">
        <Plate title={O.farewell.title} id="opening-farewell">
          <p className="story-text">{o.saysKo}</p>
          <ul className="opening-facts">
            <Fact icon={Swords}>{O.farewell.where(o.areaKo)} {O.farewell.tired}</Fact>
            <Fact icon={Users}>{O.farewell.more} <Link to="/party">{O.farewell.meet}</Link></Fact>
          </ul>
        </Plate>
      </div>
      <div className="board-act">
        <Limits c={c} />
        {c.huntingPolicy && <SetOut o={o} c={c} icon={<Swords aria-hidden="true" strokeWidth={1.75} />} label={O.farewell.again(o.nameKo)} busy={busy === 'again'} disabled={busy !== null}
          go={(ack) => ask('again', () => api.startHunting(o.areaId, c.huntingPolicy!, ack))} />}
        <Button busy={busy === 'rest'} disabled={busy !== null} onClick={() => void answer('rest')}>{O.farewell.rest}</Button>
        <Refused error={error} />
      </div>
    </>}>{main}</Board>
  );
  return (
    <Board className={!s?.requirement?.fills && !a?.walk ? 'opening opening-asks' : 'opening'} sideLabel={q.nameKo} side={
      <div className="board-card">
        <Plate title={q.nameKo} headingLevel="h1" id="opening-story" meta={<Link to={`/quests#quest-${q.id}`}>{ko.nav.quests}</Link>}>
          {s && <div className="qs-step" aria-live="polite">
            <h3 ref={place} tabIndex={-1}>{s.nameKo}</h3>
            <p className="story-text">{s.textKo}</p>
            <Asked o={o} q={q} s={s} c={c} />
          </div>}
          <div className="opening-foot">
            {(s?.requirement?.fills || a?.walk) && <p className="faint">{O.goesOn}</p>}
            {a && <HuntLink />}
            <Button kind="quiet" size="sm" busy={busy === 'alone'} onClick={() => void answer('alone')}>{O.skip}</Button>
          </div>
          <Refused error={error} />
        </Plate>
      </div>
    }>{main}</Board>
  );
}

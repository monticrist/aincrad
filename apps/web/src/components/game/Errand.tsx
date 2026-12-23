import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { MessageCircle, Package, UserRound } from 'lucide-react';
import { ko, type ErrandView } from '@aincrad/shared';
import { api } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Plate } from '../ui/Plate.tsx';
import { ErrandTurn } from './ErrandMarks.tsx';
import { NewMarker } from './Knowledge.tsx';
import { leadKey, Said, type QuestActions } from './Story.tsx';
import { ShareMeter } from './StoryMarks.tsx';
import { ToldBy } from './TownGrounds.tsx';

const E = ko.errand, S = ko.quest.story;

/** what the quest page knows an errand by, among its quests */
export const errandKey = (id: string) => `errand-${id}`;

/** What a lot takes and how much of it there is: of the first one as a bar, of the next ones in figures alone. */
function Filling({ e }: { e: ErrandView }) {
  return (
    <div className="story-goal">
      {e.items.map((w) => (
        <Fragment key={w.itemId}>
          <p className="qs-req">
            <Package aria-hidden="true" strokeWidth={1.75} /><span>{w.nameKo}</span>
            <strong className="num">{e.lots ? E.lots(e.lots) : E.progress(w.have, w.need)}</strong>
            {e.lots > 0 && <span className="qs-state num">{E.next(w.have - e.lots * w.need, w.need)}</span>}
          </p>
          {!e.lots && <ShareMeter share={w.have / w.need} label={w.nameKo} />}
        </Fragment>
      ))}
    </div>
  );
}

function ErrandCard({ e, busy, said, act, fresh }: { e: ErrandView } & QuestActions) {
  const about = errandKey(e.id);
  // what they say is read once: it stays folded, and opens by itself when they have something new to say
  const words = `${e.thanksKo}${e.asksKo}`, before = useRef(words);
  const [held, setHeld] = useState<boolean | null>(null);
  const open = held ?? words !== before.current;
  // the button one pressed may be gone by now: one stays with the card it belonged to
  const place = useRef<HTMLHeadingElement>(null), answered = said?.about === about ? said : null;
  useEffect(() => { if (answered && document.activeElement === document.body) place.current?.focus({ preventScroll: true }); }, [answered]);
  // every card has the same buttons: each says whose it is
  const whose = { 'aria-describedby': `${about}-name` };
  const press = (what: string, ask: Parameters<QuestActions['act']>[2], ok: Parameters<QuestActions['act']>[3]) =>
    ({ ...whose, busy: busy === `${what}:${about}`, onClick: () => act(about, `${what}:${about}`, ask, ok) });
  return (
    <li id={about} className="qs-step" data-state={e.taken ? 'current' : undefined}>
      <div className="qs-step-head">
        <h3 id={`${about}-name`} ref={place} tabIndex={-1}>{e.nameKo}</h3>
        {fresh.has(leadKey(about)) && <NewMarker>{S.newLead}</NewMarker>}
        {e.toldBy && <ToldBy name={e.toldBy} />}
        {e.ready && <ErrandTurn m={e} />}
      </div>
      <p className="story-facts muted"><span><UserRound aria-hidden="true" strokeWidth={1.75} />{e.giver.nameKo} · {e.giver.townKo}</span></p>
      {!e.taken && <p className="story-text">{e.asksKo}</p>}
      <Filling e={e} />
      <p className="qs-text num">{E.paid(e.payKo)}{e.payAllKo && ` · ${E.paidAll(e.payAllKo)}`}</p>
      <p className="qs-text">{e.foundKo.length ? E.found(e.foundKo.join(', ')) : E.unfound}</p>
      {(!e.taken || e.lots > 0) && (
        <div className="story-do">
          {e.taken
            ? <Button disabledReason={e.awayKo} {...press('hand', () => api.handErrand(e.id), E.handed)}>{E.hand}</Button>
            : <Button disabledReason={e.awayKo} {...press('take', () => api.takeErrand(e.id), E.taken)}>{E.take}</Button>}
          {e.awayKo && <Link to="/hunting">{S.goThere}</Link>}
        </div>
      )}
      <Said about={about} said={said} />
      {e.taken && <>
        <div className="errand-foot">
          <Button kind="quiet" size="sm" icon={<MessageCircle aria-hidden="true" strokeWidth={1.75} />} aria-expanded={open} aria-controls={`${about}-words`} {...whose} onClick={() => setHeld(!open)}>{E.words}</Button>
          <Button kind="quiet" size="sm" {...press('leave', () => api.leaveErrand(e.id), E.left)}>{E.leave}</Button>
        </div>
        <div id={`${about}-words`} className="errand-words" hidden={!open}>
          {e.thanksKo && <p className="story-text">{e.thanksKo}</p>}
          <p className="story-text">{e.asksKo}</p>
        </div>
      </>}
    </li>
  );
}

/** Errands one has heard of (A49): those taken on, which hunts fill, and those one could take on. */
export function ErrandBoard({ errands, ...x }: { errands: ErrandView[] } & QuestActions) {
  return (
    <Plate id="quests-errands" title={E.title} meta={errands.length > 0 && <span className="num">{errands.length}</span>}>
      {errands.length === 0 ? <EmptyState action={<Link to="/hunting">{S.goHunting}</Link>}>{E.none}</EmptyState> : <>
        <p className="muted">{E.lead}</p>
        <ul className="story-leads errands">{errands.map((e) => <ErrandCard key={e.id} e={e} {...x} />)}</ul>
      </>}
    </Plate>
  );
}

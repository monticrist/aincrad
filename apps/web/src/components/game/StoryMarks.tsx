import { MapPin, ScrollText } from 'lucide-react';
import { Link } from 'react-router';
import { ko, type QuestGlanceView, type QuestMarkView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { useWide } from '../../lib/view.ts';
import { Plate } from '../ui/Plate.tsx';
import { NewMarker } from './Knowledge.tsx';

const S = ko.quest.story;
/** On a phone the stories stand between other things: as many as this, those that wait for the player first, as the server sends them. */
const GLANCE_NARROW = 2;

/** How much there is to look at on the quest page: stories that wait or have something unread, errands to hand over here and now, and what is newly heard of. */
export const questNews = (g: QuestGlanceView | null | undefined) =>
  (g ? g.going.filter((m) => m.ready || m.unread > 0).length + g.newLeads + g.errands.filter((m) => m.ready).length + g.newErrands : 0);

/** How far something has come that hunts or time fill. The figures stand beside it in words. */
export function ShareMeter({ share, label }: { share: number; label: string }) {
  const pct = Math.round(Math.min(1, share) * 100);
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="meter-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** That a story waits for the player: here, or in the town named. */
export function StoryTurn({ waitsIn }: { waitsIn?: string | null }) {
  const Icon = waitsIn ? MapPin : ScrollText;
  return <span className="story-turn" data-here={waitsIn ? undefined : ''}><Icon aria-hidden="true" strokeWidth={1.75} />{waitsIn ? S.waitsIn(waitsIn) : S.turn}</span>;
}

/** One story that goes on in a hunting ground, as a line of the ground's row. */
export function StoryMark({ m }: { m: QuestMarkView }) {
  return (
    <span className="story-mark">
      <ScrollText aria-hidden="true" strokeWidth={1.75} />
      <span>「{m.nameKo}」 {m.stepKo}{m.progressKo && <span className="num"> · {m.progressKo}</span>}</span>
    </span>
  );
}

/** The character's stories at a glance, for the pages one watches a hunt on. Nothing is shown before the first is heard of. */
export function StoryGlance() {
  const g = useGame().data?.quests, wide = useWide();
  if (!g || (!g.going.length && !g.leads)) return null;
  const shown = wide ? g.going : g.going.slice(0, GLANCE_NARROW), more = g.going.length - shown.length;
  return (
    <Plate id="stories" title={S.title} meta={<Link to="/quests">{S.open}</Link>}>
      {g.going.length > 0 && (
        <ul className="story-glance">
          {shown.map((m) => (
            <li key={m.questId}>
              <div className="story-glance-head">
                <Link to={`/quests#quest-${m.questId}`}>{m.nameKo}</Link>
                {m.unread > 0 && <NewMarker>{S.newScenes(m.unread)}</NewMarker>}
                {m.ready ? <StoryTurn /> : m.waitsIn && <StoryTurn waitsIn={m.waitsIn} />}
              </div>
              <p className="muted">{m.stepKo}{m.progressKo && <span className="num"> · {m.progressKo}</span>}</p>
              {m.share !== null && <ShareMeter share={m.share} label={m.stepKo} />}
            </li>
          ))}
        </ul>
      )}
      {(more > 0 || g.newLeads > 0 || g.leads > 0) && (
        <div className="glance-foot">
          {more > 0 && <p className="story-heard faint">{S.more(more)}</p>}
          {g.newLeads > 0 ? <p className="story-heard"><NewMarker>{S.heardNew(g.newLeads)}</NewMarker></p>
            : g.leads > 0 && <p className="story-heard faint"><ScrollText aria-hidden="true" strokeWidth={1.75} />{S.heardOld(g.leads)}</p>}
        </div>
      )}
    </Plate>
  );
}

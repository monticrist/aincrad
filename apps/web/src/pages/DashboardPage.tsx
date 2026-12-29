import { useEffect, useRef, useState } from 'react';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { ActivityPanel } from '../components/game/ActivityPanel.tsx';
import { AdventurerPortrait } from '../components/game/AdventurerPortrait.tsx';
import { AwayScene } from '../components/game/AwayScene.tsx';
import { XpLine } from '../components/game/CharacterSummary.tsx';
import { ErrandGlance } from '../components/game/ErrandMarks.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { ProgressFeed } from '../components/game/ProgressFeed.tsx';
import { RaidPath } from '../components/game/RaidPath.tsx';
import { StoryGlance } from '../components/game/StoryMarks.tsx';
import { Waiting } from '../components/game/Waiting.tsx';
import { WorldGlance } from '../components/game/WorldNews.tsx';

/** as many of the latest events as tell how it went while one was away */
const LATEST = 6;

/** How did it go while I was away, and what is there to do now? */
export function DashboardPage() {
  const { data, now } = useGame();
  const [allEvents, setAllEvents] = useState(false);
  const c = data?.character, away = data?.away ?? null;
  // once the absence has been read, one goes on where it stood
  const main = useRef<HTMLDivElement>(null), was = useRef(away);
  useEffect(() => {
    if (was.current && !away) main.current?.focus({ preventScroll: true });
    was.current = away;
  }, [away]);
  if (!c || !data) return null;
  const location = c.activity?.locationNameKo ?? (c.activity?.type === 'training' ? ko.activity.trainingAt(c.town.nameKo) : c.town.nameKo);
  const events = c.recentEvents, more = events.length - LATEST;
  return (
    <Board
      className="dash" sideLabel={ko.dashboard.waiting.title}
      head={
        <div className="dash-location">
          <AdventurerPortrait />
          <XpLine c={c} />
          <h1 className="title-face">{location}</h1>
          <FloorPicker />
        </div>
      }
      side={
        <div className="board-card">
          <Waiting c={c} />
          <WorldGlance />
          <StoryGlance />
          <ErrandGlance />
          <Plate title={ko.dashboard.recent} id="recent" flush>
            <ProgressFeed events={allEvents ? events : events.slice(0, LATEST)} now={now} />
            {more > 0 && <Button kind="quiet" size="sm" aria-expanded={allEvents} onClick={() => setAllEvents(!allEvents)}>
              {allEvents ? ko.dashboard.fewerEvents : ko.dashboard.moreEvents(more)}
            </Button>}
          </Plate>
        </div>
      }
    >
      <div className="view-panel" ref={main} tabIndex={-1}>
        {away ? <AwayScene mark={away} c={c} /> : <>
          <Plate title={ko.dashboard.currentActivity} id="activity"><ActivityPanel c={c} /></Plate>
          <RaidPath brief />
        </>}
      </div>
    </Board>
  );
}

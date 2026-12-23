import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ko, type CharacterView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { ActivityPanel } from '../components/game/ActivityPanel.tsx';
import { ErrandGlance } from '../components/game/ErrandMarks.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { CharacterSummary } from '../components/game/CharacterSummary.tsx';
import { LevelUpChoice } from '../components/game/LevelUpChoice.tsx';
import { RaidPath } from '../components/game/RaidPath.tsx';
import { StoryGlance } from '../components/game/StoryMarks.tsx';
import { ProgressFeed } from '../components/game/ProgressFeed.tsx';
import { AttributeTable } from '../components/game/AttributeTable.tsx';

export function GrowthPanel({ c }: { c: CharacterView }) {
  const { mutate } = useGame();
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const choice = c.pendingChoices[0];

  useEffect(() => {
    if (location.hash === '#growth') document.getElementById('growth')?.scrollIntoView({ block: 'start' });
  }, []);

  if (!choice) return null;
  const choose = async (i: number) => {
    setBusy(i);
    const err = await mutate(() => api.chooseGrowth(choice.id, i));
    setBusy(null);
    setMsg(err ? { tone: 'danger', text: (ko.errors as Record<string, string>)[err] ?? ko.errors.generic } : { tone: 'success', text: ko.levelUp.chosen });
  };
  return (
    <Plate
      id="growth"
      title={ko.levelUp.title}
      tone="caution"
      meta={<span className="num">{ko.levelUp.pending(c.pendingChoices.length)}</span>}
    >
      <p className="muted">{ko.levelUp.explain}</p>
      <LevelUpChoice choice={choice} attributes={c.attributes} onChoose={choose} busyIndex={busy} />
      {msg && <StatusLine tone={msg.tone} role="status">{msg.text}</StatusLine>}
    </Plate>
  );
}

export function DashboardPage() {
  const { data, now } = useGame();
  const c = data?.character;
  if (!c || !data) return null;
  const frontierFloor = data.world.floors.find((f) => f.floor === data.world.frontier);
  const location = c.activity?.locationNameKo ?? (c.activity?.type === 'training' ? ko.activity.trainingAt(c.town.nameKo) : c.town.nameKo);
  return (
    <div className="dash">
      <div className="dash-location">
        <h1 className="title-face">{location}</h1>
        <FloorPicker />
      </div>
      <div className="dash-main">
        <GrowthPanel c={c} />
        <Plate title={ko.dashboard.currentActivity}>
          <ActivityPanel c={c} />
        </Plate>
        <StoryGlance />
        <ErrandGlance />
        <RaidPath />
        <Plate title={ko.dashboard.recent} flush>
          <ProgressFeed events={c.recentEvents} now={now} />
        </Plate>
      </div>
      <aside className="dash-side" aria-label="캐릭터와 세계">
        <Plate title={ko.nav.character} meta={<Link to="/character">자세히</Link>}>
          <CharacterSummary c={c} />
        </Plate>
        <Plate title={ko.dashboard.world}>
          <dl className="facts">
            <div><dt>{ko.dashboard.frontier}</dt><dd className="title-face">{ko.character.floorN(data.world.frontier)}</dd></div>
            <div><dt>상태</dt><dd>{frontierFloor ? ko.floorState[frontierFloor.state] : '-'}</dd></div>
            <div><dt>현재 위치</dt><dd>{ko.character.floorN(c.floor)} · {location}</dd></div>
          </dl>
        </Plate>
        <Plate title={ko.dashboard.knowledge}>
          {data.knowledge.fragments === 0 ? (
            <EmptyState>{ko.dashboard.knowledgeEmpty}</EmptyState>
          ) : (
            <p className="num">{ko.dashboard.knowledgeCount(data.knowledge.fragments)}</p>
          )}
          <p className="faint">{ko.dashboard.knowledgeNote}</p>
        </Plate>
      </aside>
    </div>
  );
}

import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { useKnowledge } from '../api/useKnowledge.ts';
import { MapKnowledgeGrid, MapLegend, NewMarker } from '../components/game/Knowledge.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { Split, SplitNow } from '../components/ui/Split.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { WorldNewsPage } from '../components/game/WorldNews.tsx';
import { usePick, useView } from '../lib/view.ts';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

const VIEWS = ['map', 'news'] as const;

/** The floor as one knows it, and what is told of it. */
export function WorldMapPage() {
  const [view, setView] = useView(VIEWS);
  return (
    <Board className="world">
      <ViewTabs label={ko.nav.worldMap} value={view} onChange={setView} tabs={[{ id: 'map', label: ko.world.map }, { id: 'news', label: ko.world.page }]} />
      <ViewPanel view={view}>{view === 'news' ? <WorldNewsPage /> : <Maps />}</ViewPanel>
    </Board>
  );
}

/** What one knows of every ground and what is still dark: the grounds in a list, the map of one beside it. */
function Maps() {
  const { data, error, reload } = useKnowledge();
  const here = useGame().data?.character?.activity?.areaId;
  const [pick, setPick] = usePick(data !== null);
  const floors = (data?.areas.at(-1)?.floor ?? 1) > 1;
  return (
        <Plate id="kn-world" className="split-plate" title={ko.nav.worldMap} headingLevel="h1" flush meta={data ? <span className="num">{k.total(data.summary.total)}</span> : undefined}>
          <p className="fold-lead muted">{k.mapLead}</p>
          {error && (
            <StatusLine tone="danger" role="alert">
              {errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
            </StatusLine>
          )}
          {!data && !error && <Skeleton rows={6} />}
          {data && (
            // until one is chosen the ground one hunts on is open
            <Split open={pick === undefined && here ? `map-${here}` : pick} onOpen={setPick} items={data.areas.map((a) => ({
              id: `map-${a.id}`,
              title: floors ? `${ko.character.floorN(a.floor)} · ${a.nameKo}` : a.nameKo,
              now: <SplitNow><span className="num">{k.explored(a.explored, a.total)}</span>{a.newCount > 0 && <NewMarker />}</SplitNow>,
              body: a.explored === 0 && !a.visited ? <p className="muted">{k.notVisited}</p> : (
                <div className="kn-map-body">
                  <p className="num">{k.explored(a.explored, a.total)}</p>
                  <MapKnowledgeGrid area={a} />
                  <MapLegend />
                  {a.newCount > 0 && <StatusLine tone="caution">{k.newCount(a.newCount)}</StatusLine>}
                  {a.effects.length > 0 && <ul className="kn-effects">{a.effects.map((e) => <li key={e}>{e}</li>)}</ul>}
                </div>
              ),
            }))} />
          )}
        </Plate>
  );
}

import { useState } from 'react';
import { ko } from '@aincrad/shared';
import type { KnowledgeKind } from '../api/GameContext.tsx';
import { useKnowledge } from '../api/useKnowledge.ts';
import { Bestiary } from '../components/game/Bestiary.tsx';
import { FloorMaps } from '../components/game/FloorMaps.tsx';
import { KnownSoFar } from '../components/game/KnownSoFar.tsx';
import { WorksPage } from '../components/game/Works.tsx';
import { WorldNewsPage } from '../components/game/WorldNews.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { useView } from '../lib/view.ts';

const k = ko.knowledge;
const VIEWS = ['map', 'monsters', 'known', 'news', 'works'] as const;
type View = typeof VIEWS[number];
/** Which view an entry stands in: `#town-…`, `#map-…`, `#monster-…`, `#kn-recent`, `#work-…`. */
const HOME: Record<string, View> = { town: 'map', map: 'map', monster: 'monsters', kn: 'known', work: 'works' };
/** What of the news about one's knowledge a view shows: all of it stands in `known`. */
const SHOWS: Record<View, readonly KnowledgeKind[] | undefined> = { map: ['area', 'town'], monsters: ['monster'], known: undefined, news: [], works: [] };

/**
 * The world as far as one knows it: its floors, who lives there, what one has learnt of late, what is told, and what its towns
 * build together. The floor one
 * looks at stays the same from one view to the next.
 */
export function WorldPage() {
  const [view, setView] = useView(VIEWS, (id) => HOME[id.split('-', 1)[0]!]);
  const { data, error, reload } = useKnowledge(SHOWS[view]);
  const [floor, setFloor] = useState<number>();
  const fresh = data?.summary.newCount ?? 0;
  return (
    <Board className="world">
      <ViewTabs label={ko.nav.world} value={view} onChange={setView} tabs={VIEWS.map((id) => ({
        id, label: k.views[id], ...(id === 'known' && fresh > 0 && { news: fresh, newsLabel: k.newCount(fresh) }),
      }))} />
      <ViewPanel view={view}>
        {view === 'news' ? <WorldNewsPage />
          : view === 'works' ? <WorksPage />
          // what stands there already stays: the status bar says that the connection is gone
          : error && !data ? (
            <Plate title={ko.nav.world} headingLevel="h1">
              <StatusLine tone="danger" role="alert">
                {(ko.errors as Record<string, string>)[error] ?? ko.errors.generic} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
              </StatusLine>
            </Plate>
          )
          : !data ? <Skeleton rows={6} />
          : view === 'map' ? <FloorMaps data={data} seen={floor} onFloor={setFloor} reload={reload} />
          : view === 'monsters' ? <Bestiary data={data} seen={floor} onFloor={setFloor} />
          : <KnownSoFar data={data} seen={floor} onFloor={setFloor} />}
      </ViewPanel>
    </Board>
  );
}

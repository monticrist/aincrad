import { ko } from '@aincrad/shared';
import { useKnowledge } from '../api/useKnowledge.ts';
import { MapKnowledgeGrid, MapLegend } from '../components/game/Knowledge.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

export function WorldMapPage() {
  const { data, error, reload } = useKnowledge();
  return (
    <div className="kn-page">
      <Plate id="kn-world" title={ko.nav.worldMap} headingLevel="h1" meta={data ? <span className="num">{k.total(data.summary.total)}</span> : undefined}>
        <p className="muted kn-lead">{k.mapLead}</p>
        {error && (
          <StatusLine tone="danger" role="alert">
            {errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
          </StatusLine>
        )}
        <MapLegend />
      </Plate>
      {!data && !error && <Skeleton rows={6} />}
      {data && (
        <div className="kn-maps">
          {data.areas.map((a) => (
            <Plate
              key={a.id}
              id={`map-${a.id}`}
              title={data.areas.at(-1)!.floor > 1 ? `${ko.character.floorN(a.floor)} · ${a.nameKo}` : a.nameKo}
              meta={<span className="num">{k.explored(a.explored, a.total)}</span>}
            >
              <div className="kn-map-body">
                {a.explored === 0 && !a.visited ? (
                  <p className="muted">{k.notVisited}</p>
                ) : (
                  <>
                    <MapKnowledgeGrid area={a} />
                    <div className="kn-map-notes">
                      {a.newCount > 0 && <StatusLine tone="caution">{k.newCount(a.newCount)}</StatusLine>}
                      {a.effects.length > 0 && (
                        <ul className="kn-effects">
                          {a.effects.map((e) => <li key={e}>{e}</li>)}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </div>
            </Plate>
          ))}
        </div>
      )}
    </div>
  );
}

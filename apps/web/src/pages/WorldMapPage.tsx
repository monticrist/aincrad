import { useEffect, useState } from 'react';
import { House } from 'lucide-react';
import { ko, type MapGroundView, type MapTownView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { useKnowledge } from '../api/useKnowledge.ts';
import { FloorChart } from '../components/game/FloorChart.tsx';
import { MapKnowledgeGrid, MapLegend, NewMarker } from '../components/game/Knowledge.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import type { Fold } from '../components/ui/Folds.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { Split, SplitNow } from '../components/ui/Split.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { WorldNewsPage } from '../components/game/WorldNews.tsx';
import { walkMinutes } from '../lib/format.ts';
import { usePick, useView, useWide } from '../lib/view.ts';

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

const SHOWN = ['area', 'town'] as const;

/** What one knows of a floor: its towns with the grounds around each in a list, and beside it the floor with the open town, or the map of the open ground. */
function Maps() {
  const { data, error, reload } = useKnowledge(SHOWN);
  const c = useGame().data?.character;
  const [pick, setPick] = usePick(data !== null);
  const [floorSeen, setFloor] = useState<number>();
  const towns = data?.towns ?? [], areas = data?.areas ?? [];
  const at = c?.activity?.areaId ?? c?.town.id;
  /** until one is chosen, where one is: the ground one hunts on, or the floor around the town one stands in */
  const open = pick === undefined ? (c?.activity?.areaId ? `map-${at}` : `town-${at}`) : pick;
  const floors = [...new Set(towns.map((t) => t.floor))];
  const of = open === null ? undefined : (towns.find((t) => `town-${t.id}` === open) ?? areas.find((a) => `map-${a.id}` === open))?.floor;
  const floor = of ?? floorSeen ?? c?.floor ?? floors[0];
  const there = towns.filter((t) => t.floor === floor), grounds = areas.filter((a) => a.floor === floor);
  const wide = useWide();
  /** the entry chosen on the chart: the list beside it comes along */
  const [led, lead] = useState<string>();
  useEffect(() => { if (led) document.getElementById(led)?.scrollIntoView({ block: wide ? 'nearest' : 'start' }); }, [led, wide]);
  const show = (id: string | null) => { setFloor(floor); setPick(id); lead(undefined); };
  const go = (id: string) => { show(id); lead(id); };

  const town = (t: MapTownView): Fold => {
    const near = grounds.some((g) => g.towns.some((x) => x.id === t.id));
    return {
      id: `town-${t.id}`,
      title: <span className="kn-town"><House aria-hidden="true" strokeWidth={1.75} />{t.nameKo}</span>,
      now: <SplitNow>{t.id === c?.town.id && !c?.activity?.areaId && <span>{k.chart.here}</span>}<span>{t.safeZone ? k.chart.safe : k.chart.unsafe}</span>{t.isNew && <NewMarker />}</SplitNow>,
      body: (
        <div className="kn-map-body">
          <p>{t.noteKo}</p>
          <FloorChart name={k.chart.name(ko.character.floorN(t.floor))} towns={there} grounds={grounds} open={t.id} here={at} onOpen={go} />
          {!near && <p className="muted">{k.chart.none}</p>}
          <p className="faint kn-note">{k.chart.legend}</p>
        </div>
      ),
    };
  };
  const ground = (a: MapGroundView): Fold => ({
    id: `map-${a.id}`, title: a.nameKo, sub: true,
    now: <SplitNow>{a.id === c?.activity?.areaId && <span>{k.chart.here}</span>}<span className="num">{k.explored(a.explored, a.total)}</span>{a.newCount > 0 && <NewMarker />}</SplitNow>,
    body: (
      <div className="kn-map-body kn-ground">
        {a.explored === 0 && !a.visited ? <p className="muted">{k.notVisited}</p> : <div className="kn-map-body">
          <p className="num">{k.explored(a.explored, a.total)}</p>
          <MapKnowledgeGrid area={a} />
          <MapLegend />
        </div>}
        <div className="kn-map-body">
        {a.newCount > 0 && <StatusLine tone="caution">{k.newCount(a.newCount)}</StatusLine>}
        {a.effects.length > 0 && <ul className="kn-effects">{a.effects.map((e) => <li key={e}>{e}</li>)}</ul>}
        <div className="kn-ways">
          <h3 className="attr-group-title">{k.chart.towns}</h3>
          <ul>{a.towns.map((t) => (
            <li key={t.id}><button type="button" className="chip-btn" aria-label={k.chart.open(t.nameKo)} onClick={() => go(`town-${t.id}`)}>
              <House aria-hidden="true" strokeWidth={1.75} />{t.nameKo}<span className="num faint">{k.chart.walk(walkMinutes(t.bouts))}</span>
            </button></li>
          ))}</ul>
        </div>
        </div>
      </div>
    ),
  });

  return (
    <Plate id="kn-world" className="split-plate" title={ko.nav.worldMap} headingLevel="h1" flush meta={data ? <span className="num">{k.total(data.summary.total)}</span> : undefined}>
      <p className="fold-lead muted">{k.mapLead}</p>
      {error && (
        <StatusLine tone="danger" role="alert">
          {errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
        </StatusLine>
      )}
      {!data && !error && <Skeleton rows={6} />}
      {floors.length > 1 && (
        <div className="kn-floors" role="group" aria-label={k.chart.floors}>
          {floors.map((f) => (
            <button key={f} type="button" className="chip-btn" aria-pressed={f === floor} onClick={() => show(`town-${f === c?.floor ? c.town.id : towns.find((t) => t.floor === f)!.id}`)}>{ko.character.floorN(f)}</button>
          ))}
        </div>
      )}
      {data && (
        // each town with the grounds that lie nearest to it, as the hunting page lists them
        <Split open={open} onOpen={show} label={k.chart.name(ko.character.floorN(floor ?? 1))} items={there.flatMap((t) => [
          town(t), ...grounds.filter((a) => (a.towns[0]?.id ?? there[0]?.id) === t.id).map(ground),
        ])} />
      )}
    </Plate>
  );
}

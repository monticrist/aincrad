import { useEffect, useState } from 'react';
import { House, PawPrint } from 'lucide-react';
import { ko, type KnowledgeResponse, type MapGroundView, type MapTownView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { walkMinutes } from '../../lib/format.ts';
import { useFollow, usePick, useWide } from '../../lib/view.ts';
import type { Fold } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { Split, SplitNow } from '../ui/Split.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { Chests } from './Chests.tsx';
import { Sights } from './Sights.tsx';
import { FloorChart } from './FloorChart.tsx';
import { FloorChips } from './FloorChips.tsx';
import { MapKnowledgeGrid, MapLegend, NewMarker } from './Knowledge.tsx';

const k = ko.knowledge;

/**
 * What one knows of a floor: its towns with the grounds around each in a list, and beside it the floor with the open town, or
 * the map of the open ground. `seen`: the floor last looked at on this page.
 */
export function FloorMaps({ data, seen, onFloor, reload }: { data: KnowledgeResponse; seen: number | undefined; onFloor: (floor: number) => void; reload: () => void }) {
  const { towns, areas, monsters } = data;
  const c = useGame().data?.character;
  const [pick, setPick] = usePick();
  const follow = useFollow();
  const at = c?.activity?.areaId ?? c?.town.id;
  const floors = [...new Set(towns.map((t) => t.floor))];
  const floorOf = (entry: string | null) => (towns.find((t) => `town-${t.id}` === entry) ?? areas.find((a) => `map-${a.id}` === entry))?.floor;
  /** where one begins on a floor: where one is, or its first town */
  const start = (f: number | undefined) => (f === undefined || f === c?.floor ? (c?.activity?.areaId ? `map-${at}` : `town-${at}`) : `town-${towns.find((t) => t.floor === f)!.id}`);
  const last = seen !== undefined && floors.includes(seen) ? seen : undefined;
  const open = pick === undefined ? start(last) : pick;
  const floor = floorOf(open) ?? last ?? c?.floor ?? floors[0];
  const there = towns.filter((t) => t.floor === floor), grounds = areas.filter((a) => a.floor === floor);
  const wide = useWide();
  /** the entry chosen on the chart: the list beside it comes along */
  const [led, lead] = useState<string>();
  useEffect(() => { if (led) document.getElementById(led)?.scrollIntoView({ block: wide ? 'nearest' : 'start' }); }, [led, wide]);
  const show = (id: string | null) => {
    const f = floorOf(id) ?? floor;
    if (f !== undefined) onFloor(f);
    setPick(id);
    lead(undefined);
  };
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
  const ground = (a: MapGroundView): Fold => {
    const met = monsters.filter((m) => m.places.some((p) => p.id === a.id));
    return {
      id: `map-${a.id}`, title: a.nameKo, sub: true,
      now: <SplitNow>{a.id === c?.activity?.areaId && <span>{k.chart.here}</span>}<span className="num">{k.exploredShort(a.explored, a.total)}</span>{a.newCount > 0 && <NewMarker />}</SplitNow>,
      body: (
        <div className="kn-map-body kn-ground">
          {a.explored === 0 && !a.visited ? <p className="muted">{k.notVisited}</p> : <div className="kn-map-body">
            {/* on a narrow page the line it opened from is right above, and says how much is explored and whether there is news */}
            {wide && <p className="num">{k.explored(a.explored, a.total)}</p>}
            <MapKnowledgeGrid area={a} chests={a.chests} sights={a.sights} />
            <MapLegend chests={a.chests.length > 0} sights={a.sights.length > 0} />
          </div>}
          <div className="kn-map-body">
            {wide && a.newCount > 0 && <StatusLine tone="caution">{k.newCount(a.newCount)}</StatusLine>}
            {a.effects.length > 0 && <ul className="kn-effects">{a.effects.map((e) => <li key={e}>{e}</li>)}</ul>}
            <Chests ground={a} onDecided={reload} />
            {met.length > 0 && (
              <div className="kn-ways">
                <h3 className="attr-group-title">{k.metHere}</h3>
                <ul>{met.map((m) => (
                  <li key={m.id}><button type="button" className="chip-btn" aria-label={k.openMonster(m.nameKo)} onClick={() => { onFloor(a.floor); follow(`map-${a.id}`, `monster-${m.id}`); }}>
                    <PawPrint aria-hidden="true" strokeWidth={1.75} />{m.nameKo}<span className="num faint">{k.share(m.known, m.slots.length)}</span>
                  </button></li>
                ))}</ul>
              </div>
            )}
            <div className="kn-ways">
              <h3 className="attr-group-title">{k.chart.towns}</h3>
              <ul>{a.towns.map((t) => (
                <li key={t.id}><button type="button" className="chip-btn" aria-label={k.chart.open(t.nameKo)} onClick={() => go(`town-${t.id}`)}>
                  <House aria-hidden="true" strokeWidth={1.75} />{t.nameKo}<span className="num faint">{k.chart.walk(walkMinutes(t.bouts))}</span>
                </button></li>
              ))}</ul>
            </div>
          </div>
          <Sights sights={a.sights} scene={a.scene} />
        </div>
      ),
    };
  };

  return (
    <Plate id="kn-world" className="split-plate" title={ko.nav.worldMap} headingLevel="h1" flush>
      <p className="fold-lead muted">{k.mapLead}</p>
      <FloorChips floors={floors} value={floor} onPick={(f) => show(f === c?.floor ? `town-${c.town.id}` : start(f))} />
      {/* each town with the grounds that lie nearest to it, as the hunting page lists them */}
      <Split open={open} onOpen={show} label={k.chart.name(ko.character.floorN(floor ?? 1))} items={there.flatMap((t) => [
        town(t), ...grounds.filter((a) => (a.towns[0]?.id ?? there[0]?.id) === t.id).map(ground),
      ])} />
    </Plate>
  );
}

import type { CSSProperties } from 'react';
import { House, MapPin, Sparkle, Footprints } from 'lucide-react';
import { BALANCE } from '@aincrad/game-data/public';
import { ko, type ChartPoint, type MapGroundView, type MapTownView } from '@aincrad/shared';
import { walkMinutes } from '../../lib/format.ts';

const C = ko.knowledge.chart;
type Place = { id: string; nameKo: string; at: ChartPoint };

/**
 * One floor as the player knows it: its towns and grounds where they lie, and the ways between them. The roads of the open
 * town to the grounds one hunts on straight out of its gate stand out and say how long they take. What is not known was not sent, so it is not hinted at either.
 */
export function FloorChart({ name, towns, grounds, open, here, onOpen }: {
  name: string; towns: MapTownView[]; grounds: MapGroundView[]; open: string;
  /** the ground one is on, or the town one stands in */
  here: string | undefined; onOpen: (entry: string) => void;
}) {
  const places = new Map<string, Place>([...towns, ...grounds].map((p) => [p.id, p]));
  const way = (from: Place, id: string | undefined, kind: 'road' | 'trail' | 'open') => {
    const to = id === undefined ? undefined : places.get(id);
    return to ? <line key={`${kind}-${from.id}-${to.id}`} x1={from.at.x} y1={from.at.y} x2={to.at.x} y2={to.at.y} data-way={kind} /> : null;
  };
  const walks = new Map(grounds.flatMap((g) => g.towns.filter((t) => t.id === open && t.bouts <= BALANCE.hunting.travel.nearBouts).map((t) => [g.id, t.bouts] as const)));
  const spot = (p: Place) => ({ left: `${p.at.x}%`, top: `${p.at.y}%` });
  const marks = (p: Place, fresh: boolean) => <>
    {p.id === here && <span className="chart-here"><MapPin aria-hidden="true" strokeWidth={1.75} />{C.here}</span>}
    {fresh && <Sparkle className="chart-new" role="img" aria-label={ko.knowledge.isNew} strokeWidth={1.75} />}
  </>;
  return (
    <div className="chart" role="group" aria-label={name}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {/* the land one knows, out of what is still dark */}
        {[...places.values()].map((p) => <ellipse key={p.id} cx={p.at.x} cy={p.at.y + 2} rx={16} ry={13} />)}
        {grounds.map((g) => way(g, g.towns[0]?.id, 'road'))}
        {grounds.map((g) => way(g, g.from, 'trail'))}
        {grounds.filter((g) => walks.has(g.id)).map((g) => way(g, open, 'open'))}
      </svg>
      {grounds.map((g) => (
        <button key={g.id} type="button" className="chart-place" style={spot(g)} data-near={walks.has(g.id) ? '' : undefined} onClick={() => onOpen(`map-${g.id}`)}>
          <span className="chart-ground" aria-hidden="true" style={{ '--share': `${(100 * g.explored) / g.total}%` } as CSSProperties} />
          <span className="chart-name">{g.nameKo}</span>
          {walks.has(g.id) && <span className="chart-walk num"><Footprints aria-hidden="true" strokeWidth={1.75} />{C.walk(walkMinutes(walks.get(g.id)!))}</span>}
          {marks(g, g.newCount > 0)}
        </button>
      ))}
      {towns.map((t) => (
        <button key={t.id} type="button" className="chart-place" data-kind="town" style={spot(t)} aria-pressed={t.id === open} onClick={() => onOpen(`town-${t.id}`)}>
          <span className="chart-town"><House aria-hidden="true" strokeWidth={1.75} /></span>
          <span className="chart-name">{t.nameKo}</span>
          {marks(t, t.isNew)}
        </button>
      ))}
    </div>
  );
}

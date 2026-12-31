import type { ReactNode } from 'react';
import { CircleDashed, Diamond, Eye, Package, Signpost, Sparkle, Square } from 'lucide-react';
import { ko, type AreaMapView, type ChestView, type FactSlotView, type MapCellView, type MonsterKnowledgeView, type SightView, type SlotState } from '@aincrad/shared';
import { ChestIcon } from './Chests.tsx';
import { SightIcon } from './Sights.tsx';

const k = ko.knowledge;
const STATE_ICON = { unknown: Square, observed: Eye, inferred: CircleDashed, verified: Diamond } as const;

/** Fragment state: icon + text, never color alone. */
export function FragmentBadge({ state }: { state: SlotState }) {
  const Icon = STATE_ICON[state];
  return (
    <span className="frag-badge" data-state={state}>
      <Icon aria-hidden="true" strokeWidth={1.75} />
      {k.state[state]}
    </span>
  );
}

export function NewMarker({ children = k.isNew }: { children?: ReactNode }) {
  return (
    <span className="frag-new">
      <Sparkle aria-hidden="true" strokeWidth={1.75} />
      {children}
    </span>
  );
}

/** One fact slot. An unknown slot shows only its server-given label; it has no value, no hint, no attributes. `value`: what stands in place of the server's words, once there are any. */
export function FactSlot({ slot, changed, selected, value }: { slot: FactSlotView; changed?: boolean; selected?: boolean; value?: ReactNode }) {
  return (
    <li className="fact" data-state={slot.state} data-changed={changed ? '' : undefined}>
      <span className="fact-label">{slot.labelKo}{selected && <strong className="monster-match">{ko.hunting.rules.selected}</strong>}</span>
      <FragmentBadge state={slot.state} />
      {slot.state === 'unknown' ? (
        <span className="fact-value faint">—</span>
      ) : (
        <span className="fact-value">
          {value ?? slot.valueKo}
          <span className="faint num fact-obs">{k.observations(slot.observations)}</span>
          {slot.isNew && <NewMarker />}
        </span>
      )}
      {slot.effectKo && <span className="fact-extra fact-effect">{slot.effectKo}</span>}
    </li>
  );
}

/** Encyclopedia grid of fact slots for one sighted monster. `habitat`: its grounds as something to press. */
export function MonsterKnowledgeGrid({ monster, changed, habitat }: { monster: MonsterKnowledgeView; changed?: Set<string>; habitat?: ReactNode }) {
  return (
    <ul className="fact-grid" aria-label={`${monster.nameKo} ${k.known(monster.known, monster.slots.length)}`}>
      {monster.slots.map((s) => <FactSlot key={s.key} slot={s} changed={changed?.has(s.key)} value={s.key === 'habitat' ? habitat : undefined} />)}
    </ul>
  );
}

const cellLabel = (c: MapCellView) =>
  c.state === 'unknown' ? `${c.x + 1},${c.y + 1} ${k.state.unknown}` : `${c.x + 1},${c.y + 1} ${k.terrain[c.terrain]} · ${k.state[c.state]}`;

/** Fog-of-war grid. Unknown cells are rendered from coordinates only. */
export function MapKnowledgeGrid({ area, changed, chests = [], sights = [] }: { area: AreaMapView; changed?: Set<string>; chests?: ChestView[]; sights?: SightView[] }) {
  const on = (c: MapCellView) => chests.find((o) => o.x === c.x && o.y === c.y);
  return (
    <div className="map-wrap">
      <div className="map-grid" role="img" aria-label={`${area.nameKo} — ${k.explored(area.explored, area.total)}`} style={{ '--cols': area.width } as React.CSSProperties}>
        {area.cells.map((c) => { const chest = on(c), sight = sights.find((o) => o.x === c.x && o.y === c.y), stands = chest ?? sight; return (
          <span
            key={`${c.x}.${c.y}`}
            className="map-cell"
            data-state={c.state}
            data-terrain={c.state === 'unknown' ? undefined : c.terrain}
            data-changed={changed?.has(`${c.x}.${c.y}`) ? '' : undefined}
            title={cellLabel(c) + (stands ? ` · ${stands.nameKo}` : '')}
          >
            {c.state !== 'unknown' && c.isNew && <span className="map-new" aria-hidden="true" />}
            {chest && <span className="map-chest" data-state={chest.state}><ChestIcon c={chest} /></span>}
            {sight && <span className="map-sight"><SightIcon /></span>}
          </span>
        ); })}
      </div>
    </div>
  );
}

const LEGEND = ['entrance', 'path', 'grass', 'thicket', 'rock', 'water', 'den', 'camp'] as const;

export function MapLegend({ chests, sights }: { chests?: boolean; sights?: boolean }) {
  return (
    <ul className="map-legend">
      {LEGEND.map((t) => (
        <li key={t}><span className="map-cell" data-state="observed" data-terrain={t} aria-hidden="true" />{k.terrain[t]}</li>
      ))}
      {chests && <li><Package className="map-legend-chest" aria-hidden="true" strokeWidth={1.75} />{k.chest.onCell}</li>}
      {sights && <li><Signpost className="map-legend-chest" aria-hidden="true" strokeWidth={1.75} />{k.sight.onCell}</li>}
      <li><span className="map-cell" data-state="unknown" aria-hidden="true" />{k.state.unknown}</li>
    </ul>
  );
}

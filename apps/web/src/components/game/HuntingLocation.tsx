import { useState } from 'react';
import { ChevronDown, Footprints, Gem, Eye, EyeOff, Fish, Tent, Undo2 } from 'lucide-react';
import { ko, type HuntingAreaView } from '@aincrad/shared';
import { walkMinutes } from '../../lib/format.ts';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { BeastMark, GroundBeast, GroundStays } from './Beast.tsx';
import { ErrandMarks } from './ErrandMarks.tsx';
import { StoryMark } from './StoryMarks.tsx';
import { ToldBy } from './TownGrounds.tsx';
import { GroundIncident, GroundNow, GroundTrouble } from './WorldNews.tsx';

const W = ko.hunting.walk;

/**
 * One hunting area as a selectable row: what one chooses by (risk, the walk, what lives there). Everything else is in the
 * `GroundDetail` of the chosen one: beside the list where there is room (`aside`), or else within the row. Shows only public
 * reputation and what this account or its party has observed; unknown monsters are never named or counted.
 */
export function HuntingLocation({ area, selected, onSelect, name, aside = false }: {
  area: HuntingAreaView; selected: boolean; onSelect: () => void; name: string; aside?: boolean;
}) {
  return (
    <li className="hloc" id={`ground-${area.id}`} data-selected={selected ? '' : undefined}>
      <label className="hloc-label">
        <input type="radio" name={name} value={area.id} checked={selected} onChange={onSelect} className="hloc-radio" aria-labelledby={`hloc-${area.id}`} aria-describedby={`hloc-${area.id}-risk`} />
        <span className="hloc-head">
          <strong className="hloc-name" id={`hloc-${area.id}`}>{area.nameKo}</strong>
          <span id={`hloc-${area.id}-risk`}><RiskBadge level={area.risk} /></span>
        </span>
        <span className="hloc-facts muted">
          <span className="num"><Footprints aria-hidden="true" strokeWidth={1.75} />{area.approachBouts ? W.far(walkMinutes(area.approachBouts)) : W.atOnce}</span>
          <GroundNow at={area.now} />
          {!area.visited && <span><EyeOff aria-hidden="true" strokeWidth={1.75} />{ko.hunting.notVisited}</span>}
          {area.toldBy && <ToldBy name={area.toldBy} />}
          {(aside || !selected) && area.knownMonsters.length > 0 && <span>{area.knownMonsters.map((m) => m.nameKo).join(' · ')}</span>}
        </span>
        <GroundTrouble at={area.now} />
        <BeastMark areaId={area.id} />
        {area.stories?.map((m) => <StoryMark key={m.questId} m={m} />)}
        <ErrandMarks marks={area.errands} on="ground" />
      </label>
      {selected && !aside && <GroundDetail area={area} folds />}
    </li>
  );
}

/**
 * What is known of the chosen ground: its repute, what a hunt there is worth, how one gets home, rests, and what lives there.
 * `folds`: within its row, where all of it stands in one column, a creature is a line that says how to meet it, and what its moves
 * are opens at a touch, one creature at a time.
 */
export function GroundDetail({ area, folds = false }: { area: HuntingAreaView; folds?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="ground">
      <p className="muted">{area.publicNoteKo}</p>
      <GroundStays at={area.stays} />
      <GroundIncident areaId={area.id} />
      <GroundBeast areaId={area.id} />
      <p>{ko.hunting.fieldScale(area.referenceLevel)} · {ko.hunting.growthRate(area.growthRate, area.xpRate)}</p>
      {area.trailHint && <p>{area.trailHint}</p>}
      <p className="hloc-facts muted">
        {area.visited && <span><Eye aria-hidden="true" strokeWidth={1.75} />{ko.hunting.visited}</span>}
        <span className="num"><Undo2 aria-hidden="true" strokeWidth={1.75} />{W.home(area.towns.map((t) => W.town(t.nameKo, walkMinutes(t.bouts))).join(', '))}</span>
        <span><Gem aria-hidden="true" strokeWidth={1.75} />{area.crystalAllowed ? ko.hunting.crystalOk : ko.hunting.crystalBlocked}</span>
        <span><Tent aria-hidden="true" strokeWidth={1.75} />{ko.hunting.rest.raids[area.rest.raids]}{area.rest.camp && ` · ${ko.hunting.rest.spots.camp}`}</span>
        {area.rest.water && <span><Fish aria-hidden="true" strokeWidth={1.75} />{ko.hunting.rest.spots.water}</span>}
      </p>
      <p className="hloc-known-title">{ko.hunting.knownMonsters}</p>
      {area.knownMonsters.length === 0 ? (
        <p className="faint">{ko.hunting.noKnownMonsters}</p>
      ) : (
        <ul className="hloc-monsters">
          {area.knownMonsters.map((m) => {
            // somebody one has only seen has nothing to open
            const more = !!m.roleHint || !!m.practiceHint || m.abilities.some((ab) => ab.factKo), on = !folds || !more || open === m.id;
            const lead = m.roleHint ?? (m.abilities.map((ab) => ab.nameKo).join(' · ') || (m.practiceHint && ko.hunting.trains(m.practiceHint)));
            const head = <span className="hloc-mhead"><span className="hloc-mname">{m.nameKo}</span>{m.toldBy && <ToldBy name={m.toldBy} />}</span>;
            return (
              <li key={m.id}>
                {folds && more ? (
                  <button type="button" className="hloc-mopen" aria-expanded={on} onClick={() => setOpen(on ? null : m.id)}>
                    {head}
                    {!on && <span className="hloc-mlead faint">{lead}</span>}
                    <ChevronDown aria-hidden="true" strokeWidth={1.75} />
                  </button>
                ) : head}
                {on && m.roleHint && <p className="faint">{m.roleHint}</p>}
                {on && m.practiceHint && <p className="faint hloc-trains">{ko.hunting.trains(m.practiceHint)}</p>}
                {on && m.abilities.length > 0 && (
                  <ul className="hloc-abilities">
                    {m.abilities.map((ab) => <li key={ab.id}><strong>{ab.nameKo}</strong>{ab.factKo && ` — ${ab.factKo}`}</li>)}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

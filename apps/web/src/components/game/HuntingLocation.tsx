import { Footprints, Gem, Eye, EyeOff, Fish, Tent, Undo2 } from 'lucide-react';
import { ko, type HuntingAreaView } from '@aincrad/shared';
import { walkMinutes } from '../../lib/format.ts';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { ErrandMarks } from './ErrandMarks.tsx';
import { StoryMark } from './StoryMarks.tsx';
import { ToldBy } from './TownGrounds.tsx';

const W = ko.hunting.walk;

/**
 * One hunting area as a selectable row: what one chooses by (risk, the walk, what lives there), and everything else once it
 * is chosen, so that a floor full of grounds still fits one look. Shows only public reputation and what this account or its
 * party has observed; unknown monsters are never named or counted.
 */
export function HuntingLocation({ area, selected, onSelect, name }: { area: HuntingAreaView; selected: boolean; onSelect: () => void; name: string }) {
  return (
    <li className="hloc" data-selected={selected ? '' : undefined}>
      <label className="hloc-label">
        <input type="radio" name={name} value={area.id} checked={selected} onChange={onSelect} className="hloc-radio" aria-labelledby={`hloc-${area.id}`} aria-describedby={`hloc-${area.id}-risk`} />
        <span className="hloc-head">
          <strong className="hloc-name" id={`hloc-${area.id}`}>{area.nameKo}</strong>
          <span id={`hloc-${area.id}-risk`}><RiskBadge level={area.risk} /></span>
        </span>
        {selected && <>
          <span className="hloc-note muted">{area.publicNoteKo}</span>
          <span className="hloc-note">{ko.hunting.fieldScale(area.referenceLevel)} · {ko.hunting.growthRate(area.growthRate, area.xpRate)}</span>
          {area.trailHint && <span className="hloc-note">{area.trailHint}</span>}
        </>}
        <span className="hloc-facts muted">
          <span className="num"><Footprints aria-hidden="true" strokeWidth={1.75} />{area.approachBouts ? W.far(walkMinutes(area.approachBouts)) : W.atOnce}</span>
          {selected && <span className="num"><Undo2 aria-hidden="true" strokeWidth={1.75} />{W.home(area.towns.map((t) => W.town(t.nameKo, walkMinutes(t.bouts))).join(', '))}</span>}
          <span>{area.visited ? <Eye aria-hidden="true" strokeWidth={1.75} /> : <EyeOff aria-hidden="true" strokeWidth={1.75} />}{area.visited ? ko.hunting.visited : ko.hunting.notVisited}</span>
          {selected && <span><Gem aria-hidden="true" strokeWidth={1.75} />{area.crystalAllowed ? ko.hunting.crystalOk : ko.hunting.crystalBlocked}</span>}
          {selected && <span><Tent aria-hidden="true" strokeWidth={1.75} />{ko.hunting.rest.raids[area.rest.raids]}{area.rest.camp && ` · ${ko.hunting.rest.spots.camp}`}</span>}
          {selected && area.rest.water && <span><Fish aria-hidden="true" strokeWidth={1.75} />{ko.hunting.rest.spots.water}</span>}
          {area.toldBy && <ToldBy name={area.toldBy} />}
        </span>
        {area.stories?.map((m) => <StoryMark key={m.questId} m={m} />)}
        <ErrandMarks marks={area.errands} on="ground" />
        {!selected && area.knownMonsters.length > 0 && <span className="hloc-note">{area.knownMonsters.map((m) => m.nameKo).join(' · ')}</span>}
      </label>
      {selected && <div className="hloc-known">
        <p className="hloc-known-title">{ko.hunting.knownMonsters}</p>
        {area.knownMonsters.length === 0 ? (
          <p className="faint hloc-unknown">{ko.hunting.noKnownMonsters}</p>
        ) : (
          <ul className="hloc-monsters">
            {area.knownMonsters.map((m) => (
              <li key={m.id}>
                <span className="hloc-mhead"><span className="hloc-mname">{m.nameKo}</span>{m.toldBy && <ToldBy name={m.toldBy} />}</span>
                {m.roleHint && <p className="faint">{m.roleHint}</p>}
                {m.practiceHint && <p className="faint">훈련 효과 · {m.practiceHint}</p>}
                {m.abilities.length > 0 && (
                  <ul className="hloc-abilities">
                    {m.abilities.map((ab) => <li key={ab.id}><strong>{ab.nameKo}</strong> — {ab.factKo}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>}
    </li>
  );
}

import { Footprints, Gem, Eye, EyeOff } from 'lucide-react';
import { ko, type HuntingAreaView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { RiskBadge } from '../ui/RiskBadge.tsx';

/**
 * One hunting area as a selectable row. Shows only public reputation and what this account has observed;
 * unknown monsters are never named or counted.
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
        <span className="hloc-note muted">{area.publicNoteKo}</span>
        <span className="hloc-note">{ko.hunting.fieldScale(area.referenceLevel)} · {ko.hunting.growthRate(area.growthRate, area.xpRate)}</span>
        {area.trailHint && <span className="hloc-note">{area.trailHint}</span>}
        <span className="hloc-facts faint">
          <span>{area.visited ? <Eye aria-hidden="true" strokeWidth={1.75} /> : <EyeOff aria-hidden="true" strokeWidth={1.75} />}{area.visited ? ko.hunting.visited : ko.hunting.notVisited}</span>
          <span><Footprints aria-hidden="true" strokeWidth={1.75} />{ko.hunting.returnTrip(Math.max(1, Math.round((area.returnBouts * BALANCE.hunting.boutSeconds) / 60)))}</span>
          <span><Gem aria-hidden="true" strokeWidth={1.75} />{area.crystalAllowed ? ko.hunting.crystalOk : ko.hunting.crystalBlocked}</span>
        </span>
      </label>
      <div className="hloc-known">
        <p className="hloc-known-title">{ko.hunting.knownMonsters}</p>
        {area.knownMonsters.length === 0 ? (
          <p className="faint hloc-unknown">{ko.hunting.noKnownMonsters}</p>
        ) : (
          <ul className="hloc-monsters">
            {area.knownMonsters.map((m) => (
              <li key={m.id}>
                <span className="hloc-mname">{m.nameKo}</span>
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
      </div>
    </li>
  );
}

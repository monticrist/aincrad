import { useState, type ReactNode } from 'react';
import { ChevronDown, Flag, Footprints, MapPin, PackageCheck, PawPrint, ScrollText, ShieldOff, Users } from 'lucide-react';
import { ko, type TownPlaceView } from '@aincrad/shared';
import { walkMinutes } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { ErrandMarks } from './ErrandMarks.tsx';
import { TownNow } from './WorldNews.tsx';

const K = ko.hunting.towns;

/** Information a companion brought (A44): good for acting on, not yet one's own. */
export function ToldBy({ name }: { name: string }) {
  return <span className="told-by"><Users aria-hidden="true" strokeWidth={1.75} />{K.toldBy(name)}</span>;
}

/**
 * One known town and, as its children, the hunting grounds nearest to it. The town one stands in only says so; the others
 * say how far the walk is and what it crosses, and offer it. `folds`: where there is little room its name is a button, with
 * the grounds and all but the shortest of what there is to say behind it; `open` says how it starts out. `trouble`, `beast` (its name): on one of its grounds.
 */
export function TownGrounds({ town, children, count, folds, open, trouble, beast, onTravel, busy, blocked, error }: {
  town: TownPlaceView; children: ReactNode; count: number; folds: boolean; open: boolean; trouble: boolean; beast?: string; onTravel: () => void; busy: boolean; blocked: string | null; error: string | null;
}) {
  const id = `town-${town.id}`;
  const [asked, setAsked] = useState<boolean | null>(null);
  const shown = !folds || (asked ?? open);
  return (
    <li className="htown" aria-current={town.here ? 'location' : undefined}>
      <div className="htown-head">
        <div className="htown-main">
          <h2 className="htown-name" id={id}>{folds ? (
            <button type="button" className="htown-fold" aria-expanded={shown} aria-controls={`${id}-grounds`} aria-label={K.groundsOf(town.nameKo, count)} onClick={() => setAsked(!shown)}>
              {town.nameKo}<ChevronDown aria-hidden="true" strokeWidth={1.75} />
            </button>
          ) : town.nameKo}</h2>
          {town.here && <p className="hloc-note muted">{town.noteKo}</p>}
          <p className="hloc-facts muted">
            {town.here
              ? <span><MapPin aria-hidden="true" strokeWidth={1.75} />{K.here}</span>
              : <span className="num"><Footprints aria-hidden="true" strokeWidth={1.75} />{K.away(walkMinutes(town.bouts))}</span>}
            <TownNow at={town.now} brief={!shown} />
            {!town.safeZone && <span><ShieldOff aria-hidden="true" strokeWidth={1.75} />{K.unsafe}</span>}
            {town.toldBy && <ToldBy name={town.toldBy} />}
            {!shown && <>
              {trouble && <span className="story-mark"><Flag aria-hidden="true" strokeWidth={1.75} />{K.troubleNear}</span>}
              {beast && <span className="story-mark"><PawPrint aria-hidden="true" strokeWidth={1.75} />{beast}</span>}
              {town.stories && <span className="story-mark"><ScrollText aria-hidden="true" strokeWidth={1.75} />{K.storiesHere(town.stories.length)}</span>}
              {!!town.errands?.length && <span className="story-mark"><PackageCheck aria-hidden="true" strokeWidth={1.75} />{K.errandsHere(town.errands.length)}</span>}
            </>}
          </p>
          {shown && town.stories && <p className="story-mark"><ScrollText aria-hidden="true" strokeWidth={1.75} /><span>{ko.quest.story.here} · {town.stories.map((s) => `「${s}」`).join(' ')}</span></p>}
          {shown && <ErrandMarks marks={town.errands} on="town" />}
          {shown && town.traces && <ul className="story-traces">{town.traces.map((line) => <li key={line}>{line}</li>)}</ul>}
        </div>
        {town.via && (
          <div className="htown-go">
            {shown && <span className="htown-via"><span className="muted">{K.via(town.via.nameKo)}</span> <RiskBadge level={town.via.risk} /></span>}
            <Button size="sm" aria-label={K.goTo(town.nameKo)} busy={busy} disabledReason={blocked} onClick={onTravel}>{K.go}</Button>
          </div>
        )}
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      </div>
      <ul className="hloc-list" id={`${id}-grounds`} aria-labelledby={id} hidden={!shown}>{children}</ul>
    </li>
  );
}

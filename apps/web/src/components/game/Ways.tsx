import { useId, useState } from 'react';
import { Swords } from 'lucide-react';
import { ko, type CharacterView, type PendingChoiceView, type WayId, type WayMomentsView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { nextWayLevel } from '@aincrad/game-engine/public';
import { fmt } from '../../lib/format.ts';
import { wayLines, wayName, wayTrains } from '../../lib/ways.ts';
import { Button } from '../ui/Button.tsx';

const W = ko.ways;

/** A way of fighting in two lines: what it gives, and what it takes for that. */
function WayLines({ id }: { id: WayId }) {
  const { gives, takes } = wayLines(id);
  return <>
    <span className="way-gives">{gives}</span>
    <span className="way-takes"><strong>{W.instead}</strong> {takes}</span>
  </>;
}

/** One of three ways of fighting, for life (A67): first looked at side by side, then taken with the one button below. */
export function WayChoice({ level, now, way, onChoose, busy }: { level: number; /** the character's */ now: number; way: NonNullable<PendingChoiceView['way']>; onChoose: (index: number) => void; busy: boolean }) {
  const name = useId();
  const [picked, pick] = useState<number | null>(null);
  return (
    <div className="ways">
      <fieldset className="way-options" disabled={busy}>
        <legend><span className="title-face">{ko.levelUp.forLevel(level)}</span> · {W.legend}</legend>
        {way.offer.map((id, i) => (
          <label key={id} className="way-option" data-picked={picked === i ? '' : undefined}>
            <input type="radio" name={name} value={id} checked={picked === i} onChange={() => pick(i)} />
            <span className="way-name">{wayName(id)}</span>
            <WayLines id={id} />
            <span className="way-trains num">{W.grows(wayTrains(id), way.due * BALANCE.ways.perLevel, now < way.until ? way.until : null)}</span>
          </label>
        ))}
      </fieldset>
      <div className="way-take">
        <p>{W.forGood}</p>
        <Button kind="primary" busy={busy} disabledReason={picked === null ? W.none : null} onClick={() => picked !== null && onChoose(picked)}>
          {picked === null ? W.choose : W.take(wayName(way.offer[picked]!))}
        </Button>
      </div>
    </div>
  );
}

/** The ways of fighting somebody has made its own, and when the next one comes. */
export function WayList({ c }: { c: CharacterView }) {
  const waiting = c.pendingChoices.find((p) => p.way), next = waiting?.level ?? nextWayLevel(c.level);
  return (
    <section className="attr-group" id="ways">
      <h3 className="attr-group-title">{W.title}</h3>
      {c.ways.length > 0 && <ul className="way-list">
        {c.ways.map(({ id, level }, i) => (
          <li key={id}>
            <span className="way-name">{wayName(id)}</span><span className="faint num">{W.learnt(level)}</span>
            <WayLines id={id} />
            {i === c.ways.length - 1 && c.level < level + BALANCE.ways.every - 1 && <span className="way-trains num">{W.grows(wayTrains(id), 0, level + BALANCE.ways.every - 1)}</span>}
          </li>
        ))}
      </ul>}
      {next !== null && <p className="field-hint">{c.ways.length ? W.next(next) : W.nothingYet(next)}</p>}
    </section>
  );
}

/** What the ways of fighting did on a hunt: how often each had its moment, and what that came to. */
export function WayTally({ ways }: { ways: readonly WayMomentsView[] }) {
  if (!ways.length) return null;
  return (
    <ul className="way-tally num" aria-label={W.title}>
      {ways.map(({ id, n, dmg }) => (
        <li key={id}><Swords aria-hidden="true" strokeWidth={1.75} /><strong>{W.times(wayName(id), fmt(n))}</strong>{dmg > 0 && <span className="faint">{W[id === 'stand' ? 'kept' : 'dealt'](fmt(dmg))}</span>}</li>
      ))}
    </ul>
  );
}

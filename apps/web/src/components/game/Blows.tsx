import { ko, type RaidView } from '@aincrad/shared';
import { StatusLine } from '../ui/StatusLine.tsx';

const B = ko.raid.blows;
/** the heaviest few say what there is to say */
const FEW = 3;
type Blows = RaidView['blows'];

/** That one's own line for turning back is lower than what a single known blow takes: said before one goes, and nothing is changed for it. */
export function BlowWarning({ of }: { of: Blows }) {
  const over = of.known.filter((b) => b.over).slice(0, FEW).map((b) => b.nameKo);
  return over.length ? <StatusLine tone="caution">{B.over(over, of.retreatAt)}</StatusLine> : null;
}

/** What the boss's attacks would take from this character, as far as its account knows them; nothing of those it does not. */
export function KnownBlows({ of }: { of: Blows }) {
  return (
    <section className="blows" aria-labelledby="raid-blows">
      <h3 id="raid-blows">{B.title}</h3>
      {of.known.length === 0 ? <p className="faint">{B.none}</p> : <>
        <dl className="facts">
          {of.known.slice(0, FEW).map((b) => <div key={b.nameKo}><dt>{b.nameKo}</dt><dd className="num">{b.share === null ? B.band[b.band] : B.share(b.share)}</dd></div>)}
        </dl>
        <BlowWarning of={of} />
        <p className="faint">{B.note}</p>
      </>}
    </section>
  );
}

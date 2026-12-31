import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { KEPT_DAYS, ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { Plate } from '../components/ui/Plate.tsx';

const P = ko.privacy;

/** What is kept of whoever plays, for how long, and whom to write to (A83). Open to everybody: Google leads here from its own page. */
export function PrivacyPage() {
  const { me } = useGame();
  return (
    <main className="privacy">
      <Plate title={P.title} id="privacy" headingLevel="h1" meta={P.since}>
        <p>{P.lead}</p>
        <div className="privacy-parts">
          {P.parts(KEPT_DAYS).map((part) => (
            <section key={part.title}>
              <h2>{part.title}</h2>
              <ul>{part.lines.map((line) => <li key={line}>{line}</li>)}</ul>
            </section>
          ))}
        </div>
        <div className="privacy-foot">
          <p>{me && <>{P.contact}: {me.contact ? <a href={`mailto:${me.contact}`}>{me.contact}</a> : P.noContact}</>}</p>
          <Link className="btn" data-kind="secondary" data-size="md" to="/"><ArrowLeft aria-hidden="true" strokeWidth={1.75} />{P.back}</Link>
        </div>
      </Plate>
    </main>
  );
}

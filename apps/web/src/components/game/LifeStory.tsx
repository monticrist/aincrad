import { ko, type LifeView } from '@aincrad/shared';

const L = ko.death.life;
/** Stories told one by one; what was before them is told in a line. */
const TOLD = 3;

/** What a character did in its time and what stayed behind of it (A66), read once, before the player goes on with another. */
export function LifeStory({ of: l, name }: { of: LifeView; name: string }) {
  const before = l.stories.length - TOLD;
  return (
    <section className="life" aria-labelledby="life-title">
      <h2 id="life-title">{L.title}</h2>
      {l.stories.length + l.helped.length > 0 && (
        <ul className="life-stories">
          {l.stories.slice(-TOLD).reverse().map((s) => (
            <li key={s.nameKo}><b className="title-face">{s.nameKo}</b><span className="faint">{s.endingKo}</span><p>{s.traceKo}</p></li>
          ))}
          {l.stories.length < TOLD && l.helped.slice(0, TOLD - l.stories.length).map((line) => <li key={line}><p>{line}</p></li>)}
        </ul>
      )}
      <ul className="life-lines">
        {before > 0 && <li>{L.more(before)}</li>}
        {l.bosses.map((b) => <li key={b.floor}>{b.opened ? L.opened(b.floor) : L.boss(b.floor, b.times)}</li>)}
        {l.heard.length > 0 && <li>{L.heard(l.heard)}</li>}
        {l.troubles.length > 0 && <li>{L.troubles(l.troubles)}</li>}
        {l.beasts.length > 0 && <li>{L.beasts(l.beasts)}</li>}
        {l.towns.length > 0 && <li>{L.towns(l.towns)}</li>}
        {l.unfinished.length > 0 && <li>{L.unfinished(l.unfinished)}</li>}
      </ul>
      <p className="life-plaque title-face">{L.engraved(name, l.engravedBy)}</p>
    </section>
  );
}

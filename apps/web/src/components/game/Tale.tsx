import { ko, type TalePartView, type TaleView } from '@aincrad/shared';
import { Said } from './Eve.tsx';

/** What a companion has told, part by part, each folded under its title (A73). */
export function TaleParts({ parts, end }: { parts: TalePartView[]; /** what was said at the end of the last one */ end?: Pick<TaleView, 'saidKo' | 'replyKo'> }) {
  return (
    <ul className="tale-parts">{parts.map((p, i) => (
      <li key={p.titleKo}>
        <details>
          <summary>{p.titleKo}</summary>
          <p className="story-text">{p.textKo}</p>
          {end && i === parts.length - 1 && <>
            {end.saidKo && <ul className="meeting-said"><Said by={ko.quest.meeting.me} me>{end.saidKo}</Said></ul>}
            {end.replyKo && <p className="story-text">{end.replyKo}</p>}
          </>}
        </details>
      </li>
    ))}</ul>
  );
}

/** On a companion's card: what they have told of themselves, and, when they are dead, what is left of it. */
export function TaleHeard({ t }: { t: TaleView }) {
  return (
    <section className="tale" aria-label={ko.evening.heard}>
      <strong>{ko.evening.heard}</strong>
      <TaleParts parts={t.parts} end={t} />
      {t.leftKo && <p className="story-text">{t.leftKo}</p>}
    </section>
  );
}

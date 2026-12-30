import { Link } from 'react-router';
import { Check } from 'lucide-react';
import { ko, type RaidCompanyView, type RaidView } from '@aincrad/shared';
import { Button } from '../ui/Button.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const T = ko.raid.companies;

/**
 * The towns that go along to the boss's door (A64). A town whose story somebody in the raid has seen through to its end sends
 * six of its people, and somebody out of that story says a word; the raid leader asks them along. Their names are all there
 * is to know of them.
 */
export function TownsAlong({ raid, busy, locked, onAsk }: {
  raid: RaidView; busy: string | null; locked: string | null; onAsk: (town: RaidCompanyView, along: boolean) => void;
}) {
  const full = raid.parties.length >= raid.maxParties, coming = raid.companies.filter((c) => c.coming).length;
  return (
    <Plate id="raid-towns" title={T.title} meta={raid.companies.length > 0 && <span className="num">{T.count(coming, raid.companies.length)}</span>} flush>
      {raid.companies.length === 0 && <div className="hunt-lead"><StatusLine tone="info">{T.none}</StatusLine></div>}
      <ul className="mk-list towns-along">
        {raid.companies.map((c) => (
          <li key={c.town} className="towns-row" data-on={c.coming ? '' : undefined}>
            <div className="towns-head">
              <strong>{T.name(c.nameKo)}</strong>
              {c.coming && <span className="chip" data-on=""><Check className="dir-lock" aria-hidden="true" strokeWidth={1.75} />{T.coming}</span>}
              <Button size="sm" kind={c.coming ? 'quiet' : undefined} busy={busy === `town-${c.town}`}
                disabledReason={!raid.isRaidLeader ? T.leaderOnly : locked ?? (!c.coming && full ? T.full : null)} onClick={() => onAsk(c, !c.coming)}>{c.coming ? T.home : T.ask}</Button>
            </div>
            <blockquote><cite>{c.word.who}</cite> “{c.word.textKo}”</blockquote>
            <p className="faint">{c.people.map((p) => <span key={p.nameKo}>{p.trade ? `${p.trade} ${p.nameKo}` : p.nameKo}</span>)}</p>
          </li>
        ))}
      </ul>
      <div className="item-note">
        <p>{T.lead} {raid.companies.length > 0 && T.yields}</p>
        {raid.aloof.length > 0 && <p>{T.aloof(raid.aloof.join(', '))} <Link to="/quests">{T.stories}</Link></p>}
      </div>
    </Plate>
  );
}

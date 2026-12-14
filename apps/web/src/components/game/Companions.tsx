import { Link } from 'react-router';
import { Users } from 'lucide-react';
import { BALANCE } from '@aincrad/game-data/public';
import { ko, type CompanionView } from '@aincrad/shared';

const P = ko.hunting.party;

/**
 * Who hunts alongside (A30): role, NPC or player, and HP as it stands in this character's fights. Another player's
 * real HP is settled in their own hunt, which the note says.
 */
export function Companions({ companions }: { companions: CompanionView[] }) {
  if (companions.length === 0) {
    return (
      <div className="companions">
        <p className="muted">{P.none}</p>
        <p className="faint">{ko.doctrine.noParty} <Link to="/party">{P.open}</Link></p>
      </div>
    );
  }
  const n = companions.length + 1;
  return (
    <div className="companions">
      <ul className="companion-list">
        {companions.map((c) => {
          const pct = c.maxHp > 0 ? Math.round((c.hp / c.maxHp) * 100) : 0;
          return (
            <li key={`${c.kind}:${c.name}`} className="companion" data-down={c.hp <= 0 ? '' : undefined}>
              <Users aria-hidden="true" strokeWidth={1.75} />
              <span className="companion-name">{c.name}</span>
              <span className="companion-tags">{c.kind === 'npc' ? P.kind.npc : `${ko.party.roles[c.role]} · ${P.kind.player}`}</span>
              <span className="companion-hp num" aria-label={`HP ${c.hp}/${c.maxHp}`}>
                {c.hp <= 0 ? P.down : `HP ${pct}%`}
                <span className="companion-bar" aria-hidden="true" data-tone={pct <= 25 ? 'danger' : pct <= 50 ? 'caution' : undefined}><span style={{ width: `${pct}%` }} /></span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="faint">{P.share(n, Math.round(BALANCE.hunting.party.bonusPerMember * 100))}</p>
      {companions.some((c) => c.kind === 'player') && <p className="faint">{P.standIn}</p>}
    </div>
  );
}

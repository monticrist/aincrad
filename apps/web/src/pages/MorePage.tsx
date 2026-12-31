import { LogOut, UserCog } from 'lucide-react';
import { NavLink, useOutletContext } from 'react-router';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { NAV_GROUPS } from '../components/AppShell.tsx';
import { questNews } from '../components/game/StoryMarks.tsx';
import { Plate } from '../components/ui/Plate.tsx';

export function MorePage() {
  const { logout } = useOutletContext<{ logout: () => Promise<void> }>();
  const news = questNews(useGame().data?.quests);
  return (
    <div className="page-grid">
      {NAV_GROUPS.map((g) => (
        <Plate key={g.id} title={g.label} flush>
          <ul className="more-list">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} end={it.to === '/'} className="more-link">
                  <it.icon aria-hidden="true" strokeWidth={1.75} />
                  <span>{it.label}</span>
                  {it.to === '/quests' && news > 0 && <span className="rail-badge num" aria-label={ko.quest.story.news(news)}>{news}</span>}
                  {it.milestone && <span className="rail-lock">{ko.locked.milestone(it.milestone)}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </Plate>
      ))}
      <NavLink to="/account" className="more-link"><UserCog aria-hidden="true" strokeWidth={1.75} /><span>{ko.account.title}</span></NavLink>
      <button className="more-link more-logout" type="button" onClick={logout}>
        <LogOut aria-hidden="true" /> {ko.nav.logout}
      </button>
    </div>
  );
}

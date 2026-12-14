import { LogOut } from 'lucide-react';
import { NavLink, useOutletContext } from 'react-router';
import { ko } from '@aincrad/shared';
import { NAV_GROUPS } from '../components/AppShell.tsx';
import { Plate } from '../components/ui/Plate.tsx';

export function MorePage() {
  const { logout } = useOutletContext<{ logout: () => Promise<void> }>();
  return (
    <div className="page-grid">
      {NAV_GROUPS.map((g) => (
        <Plate key={g.label} title={g.label} flush>
          <ul className="more-list">
            {g.items.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} end={it.to === '/'} className="more-link">
                  <it.icon aria-hidden="true" strokeWidth={1.75} />
                  <span>{it.label}</span>
                  {it.milestone && <span className="rail-lock">{ko.locked.milestone(it.milestone)}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </Plate>
      ))}
      <button className="more-link more-logout" type="button" onClick={logout}>
        <LogOut aria-hidden="true" /> {ko.nav.logout}
      </button>
    </div>
  );
}

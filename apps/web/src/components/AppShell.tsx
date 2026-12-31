import { Component, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Button } from './ui/Button.tsx';
import { StatusLine } from './ui/StatusLine.tsx';
import { Skeleton } from './ui/EmptyState.tsx';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import {
  Backpack, Castle, Compass, Gauge, LogOut, Map as MapIcon, Mountain, ScrollText, Shield, Sparkles,
  Store, Swords, User, UserCog, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { ActivityBar } from './game/ActivityBar.tsx';
import { questNews } from './game/StoryMarks.tsx';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  milestone?: number;
}

/**
 * Where everything is, in five groups: what goes on, the hunt, and then oneself, the world and the others. The rail on a wide
 * screen and the tabs of a phone are the same five, so that nothing is ever looked for in a drawer.
 */
export const NAV_GROUPS: { id: string; label: string; icon: LucideIcon; items: NavItem[] }[] = [
  { id: 'now', label: ko.nav.dashboard, icon: Gauge, items: [{ to: '/', label: ko.nav.dashboard, icon: Gauge }] },
  { id: 'hunt', label: ko.nav.hunting, icon: Swords, items: [{ to: '/hunting', label: ko.nav.hunting, icon: Swords }] },
  {
    id: 'growth', label: ko.nav.groups.growth, icon: User,
    items: [
      { to: '/character', label: ko.nav.character, icon: User },
      { to: '/skills', label: ko.nav.skills, icon: Sparkles },
      { to: '/equipment', label: ko.nav.equipment, icon: Shield },
      { to: '/inventory', label: ko.nav.inventory, icon: Backpack },
    ],
  },
  {
    id: 'world', label: ko.nav.groups.world, icon: MapIcon,
    items: [
      { to: '/quests', label: ko.nav.quests, icon: ScrollText },
      { to: '/climb', label: ko.nav.climb, icon: Mountain },
      { to: '/world', label: ko.nav.world, icon: MapIcon },
    ],
  },
  {
    id: 'social', label: ko.nav.groups.social, icon: Users,
    items: [
      { to: '/party', label: ko.nav.party, icon: Users },
      { to: '/raid', label: ko.nav.raid, icon: Castle },
      { to: '/market', label: ko.nav.market, icon: Store },
    ],
  },
];

/** The group a page belongs to; a battle is part of its raid. */
const groupOf = (pathname: string) =>
  NAV_GROUPS.find((g) => g.items.some((it) => it.to === pathname)) ?? (pathname.startsWith('/battle/') ? NAV_GROUPS.at(-1) : undefined);

/** Keep the HUD and navigation usable when a route chunk is unavailable. */
class PageBoundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="route-loading">
        <StatusLine tone="danger" role="alert">{ko.errors.pageLoad}</StatusLine>
        <Button onClick={() => window.location.reload()}>{ko.common.retry}</Button>
      </div>
    );
  }
}

export function AppShell() {
  const { pathname, search, hash } = useLocation();
  const tactical = pathname === '/raid' || pathname.startsWith('/battle/');
  const { data, refreshMe } = useGame();
  const pending = data?.character?.pendingChoices.length ?? 0;
  const letters = data?.partyLetters ?? 0;
  const news = questNews(data?.quests);
  /** what waits on a page, for the mark beside its name */
  const waits: Record<string, { n: number; label: string }> = {
    '/character': { n: pending, label: ko.levelUp.pending(pending) },
    '/party': { n: letters, label: ko.party.people.letters(letters) },
    '/quests': { n: news, label: ko.quest.story.news(news) },
  };
  const group = groupOf(pathname);
  // a group's tab leads back to the page of it one was on last, as one left it; a page alone in its group begins anew
  const here = group && group.items.length > 1 ? pathname + search + hash : pathname;
  const last = useRef<Record<string, string>>({});
  useEffect(() => { if (group?.items.some((it) => it.to === pathname)) last.current[group.id] = here; }, [group, pathname, here]);
  const logout = async () => {
    await api.logout().catch(() => undefined);
    await refreshMe();
  };
  return (
    <div className="shell">
      <a className="skip-link" href="#main">본문으로 건너뛰기</a>
      <nav className="rail" aria-label="주 메뉴">
        <div className="rail-brand">
          <Compass aria-hidden="true" strokeWidth={1.5} />
          <span className="title-face">AINCRAD</span>
        </div>
        {NAV_GROUPS.map((g) => (
          <div key={g.id} className="rail-group" data-single={g.items.length === 1 ? '' : undefined}>
            {g.items.length > 1 && <p className="rail-group-label">{g.label}</p>}
            <ul>
              {g.items.map((it) => (
                <li key={it.to}>
                  <NavLink to={it.to} end={it.to === '/'} className="rail-link" data-locked={it.milestone ? '' : undefined} title={it.milestone ? `${it.label} (M${it.milestone})` : it.label}>
                    <it.icon aria-hidden="true" strokeWidth={1.75} />
                    <span>{it.label}</span>
                    {!!waits[it.to]?.n && <span className="rail-badge num" aria-label={waits[it.to]!.label}>{waits[it.to]!.n}</span>}
                    {it.milestone && <span className="rail-lock">M{it.milestone}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="rail-foot">
          <button type="button" className="rail-link rail-logout" onClick={logout} title={ko.nav.logout}>
            <LogOut aria-hidden="true" strokeWidth={1.75} />
            <span>{ko.nav.logout}</span>
          </button>
          <NavLink to="/account" className="rail-link rail-account" aria-label={ko.account.title} title={ko.account.title}><UserCog aria-hidden="true" strokeWidth={1.75} /></NavLink>
        </div>
      </nav>
      <div className="main-col">
        <ActivityBar />
        {/* the rail names every page; without its names the pages of a group stand above the one that is open */}
        {group && group.items.length > 1 && (
          <nav className="strip" aria-label={ko.nav.pagesOf(group.label)}>
            {group.items.map((it) => (
              <NavLink key={it.to} to={it.to} className="strip-link" aria-label={it.label}>
                {it.label}
                {!!waits[it.to]?.n && <span className="tab-badge num" aria-hidden="true">{waits[it.to]!.n}</span>}
              </NavLink>
            ))}
          </nav>
        )}
        <main id="main" className="content" data-tactical={tactical || undefined} tabIndex={-1}>
          <PageBoundary key={pathname}>
            <Suspense fallback={<div className="route-loading"><Skeleton rows={5} /></div>}>
              <Outlet context={{ logout }} />
            </Suspense>
          </PageBoundary>
        </main>
      </div>
      <nav className="tabbar" aria-label="하단 메뉴">
        {NAV_GROUPS.map((g) => {
          const on = g === group;
          const n = g.items.reduce((sum, it) => sum + (waits[it.to]?.n ?? 0), 0);
          return (
            <Link
              key={g.id} to={on ? here : last.current[g.id] ?? g.items[0]!.to} className={on ? 'tab active' : 'tab'}
              aria-current={on ? (g.items.length > 1 ? 'true' : 'page') : undefined}
            >
              <g.icon aria-hidden="true" strokeWidth={1.75} />
              <span>{g.label}</span>
              {n > 0 && <span className="tab-badge num" aria-label={g.items.flatMap((it) => (waits[it.to]?.n ? [waits[it.to]!.label] : [])).join(', ')}>{n}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

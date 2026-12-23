import { Component, Suspense, type ReactNode } from 'react';
import { Button } from './ui/Button.tsx';
import { StatusLine } from './ui/StatusLine.tsx';
import { Skeleton } from './ui/EmptyState.tsx';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  Backpack, BookOpen, Castle, Compass, Gauge, Library, LogOut, Map as MapIcon, Menu, Mountain, ScrollText, Shield, Sparkles,
  Store, Swords, User, Users,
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

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: ko.nav.groups.growth,
    items: [
      { to: '/', label: ko.nav.dashboard, icon: Gauge },
      { to: '/character', label: ko.nav.character, icon: User },
      { to: '/hunting', label: ko.nav.hunting, icon: Swords },
      { to: '/skills', label: ko.nav.skills, icon: Sparkles },
      { to: '/equipment', label: ko.nav.equipment, icon: Shield },
      { to: '/inventory', label: ko.nav.inventory, icon: Backpack },
    ],
  },
  {
    label: ko.nav.groups.world,
    items: [
      { to: '/climb', label: ko.nav.climb, icon: Mountain },
      { to: '/world', label: ko.nav.worldMap, icon: MapIcon },
      { to: '/quests', label: ko.nav.quests, icon: ScrollText },
      { to: '/bestiary', label: ko.nav.bestiary, icon: BookOpen },
      { to: '/knowledge', label: ko.nav.knowledge, icon: Library },
    ],
  },
  {
    label: ko.nav.groups.social,
    items: [
      { to: '/market', label: ko.nav.market, icon: Store },
      { to: '/party', label: ko.nav.party, icon: Users },
      { to: '/raid', label: ko.nav.raid, icon: Castle },
    ],
  },
];

const MOBILE_TABS: NavItem[] = [
  { to: '/', label: ko.nav.dashboard, icon: Gauge },
  { to: '/hunting', label: ko.nav.hunting, icon: Swords },
  { to: '/skills', label: ko.nav.skills, icon: Sparkles },
  { to: '/knowledge', label: '지식', icon: Library },
  { to: '/more', label: ko.nav.more, icon: Menu },
];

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
  const { pathname } = useLocation();
  const tactical = pathname === '/raid' || pathname.startsWith('/battle/');
  const { data, refreshMe } = useGame();
  const pending = data?.character?.pendingChoices.length ?? 0;
  const news = questNews(data?.quests);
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
          <div key={g.label} className="rail-group">
            <p className="rail-group-label">{g.label}</p>
            <ul>
              {g.items.map((it) => (
                <li key={it.to}>
                  <NavLink to={it.to} end={it.to === '/'} className="rail-link" data-locked={it.milestone ? '' : undefined} title={it.milestone ? `${it.label} (M${it.milestone})` : it.label}>
                    <it.icon aria-hidden="true" strokeWidth={1.75} />
                    <span>{it.label}</span>
                    {it.to === '/' && pending > 0 && <span className="rail-badge num" aria-label={ko.levelUp.pending(pending)}>{pending}</span>}
                    {it.to === '/quests' && news > 0 && <span className="rail-badge num" aria-label={ko.quest.story.news(news)}>{news}</span>}
                    {it.milestone && <span className="rail-lock">M{it.milestone}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <button type="button" className="rail-link rail-logout" onClick={logout} title={ko.nav.logout}>
          <LogOut aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.nav.logout}</span>
        </button>
      </nav>
      <div className="main-col">
        <ActivityBar />
        <main id="main" className="content" data-tactical={tactical || undefined} tabIndex={-1}>
          <PageBoundary key={pathname}>
            <Suspense fallback={<div className="route-loading"><Skeleton rows={5} /></div>}>
              <Outlet context={{ logout }} />
            </Suspense>
          </PageBoundary>
        </main>
      </div>
      <nav className="tabbar" aria-label="하단 메뉴">
        {MOBILE_TABS.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.to === '/'} className="tab">
            <it.icon aria-hidden="true" strokeWidth={1.75} />
            <span>{it.label}</span>
            {it.to === '/' && pending > 0 && <span className="tab-badge num">{pending}</span>}
            {it.to === '/more' && news > 0 && <span className="tab-badge num" aria-label={ko.quest.story.news(news)}>{news}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

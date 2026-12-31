import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { ko } from '@aincrad/shared';
import { GameProvider, useGame } from './api/GameContext.tsx';
import { AppShell } from './components/AppShell.tsx';
import { LockedFeature } from './components/ui/LockedFeature.tsx';
import { Skeleton } from './components/ui/EmptyState.tsx';
import { StatusLine } from './components/ui/StatusLine.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { CreateCharacterPage } from './pages/CreateCharacterPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { CharacterPage } from './pages/CharacterPage.tsx';
import { SkillsPage } from './pages/SkillsPage.tsx';
import { AccountPage } from './pages/AccountPage.tsx';
import { MorePage } from './pages/MorePage.tsx';
import { OpeningMeet, OpeningPage } from './pages/OpeningPage.tsx';
import { DeathPage } from './pages/DeathPage.tsx';
import { PrivacyPage } from './pages/PrivacyPage.tsx';
import { forgetInvite } from './lib/invite.ts';

const HuntingPage = lazy(() => import('./pages/HuntingPage.tsx').then((m) => ({ default: m.HuntingPage })));
const EquipmentPage = lazy(() => import('./pages/EquipmentPage.tsx').then((m) => ({ default: m.EquipmentPage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage.tsx').then((m) => ({ default: m.InventoryPage })));
const ClimbPage = lazy(() => import('./pages/ClimbPage.tsx').then((m) => ({ default: m.ClimbPage })));
const WorldPage = lazy(() => import('./pages/WorldPage.tsx').then((m) => ({ default: m.WorldPage })));
const MarketPage = lazy(() => import('./pages/MarketPage.tsx').then((m) => ({ default: m.MarketPage })));
const PartyPage = lazy(() => import('./pages/PartyPage.tsx').then((m) => ({ default: m.PartyPage })));
const BattlePage = lazy(() => import('./pages/BattlePage.tsx').then((m) => ({ default: m.BattlePage })));
const QuestsPage = lazy(() => import('./pages/QuestsPage.tsx').then((m) => ({ default: m.QuestsPage })));
const MeetingPage = lazy(() => import('./pages/MeetingPage.tsx').then((m) => ({ default: m.MeetingPage })));
const EveningPage = lazy(() => import('./pages/EveningPage.tsx').then((m) => ({ default: m.EveningPage })));
const ReportPage = lazy(() => import('./pages/ReportPage.tsx').then((m) => ({ default: m.ReportPage })));
const RaidPage = lazy(() => import('./pages/RaidPage.tsx').then((m) => ({ default: m.RaidPage })));

const LOCKED: { path: string; title: string; milestone: number; description: string }[] = [];

function ScrollReset({ stage }: { stage: string }) {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash, stage]);
  return null;
}

/** After this long, whoever waits for the first answer is told what takes so long. */
const LONG_WAIT_MS = 4000;

function Boot({ rows, slow }: { rows: number; slow: string }) {
  const { connection } = useGame();
  const [long, setLong] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLong(true), LONG_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="boot">
      <Skeleton rows={rows} />
      {connection === 'reconnecting' ? <StatusLine tone="caution" role="status">{ko.status.offline}</StatusLine>
        : long && <StatusLine role="status">{slow}</StatusLine>}
    </div>
  );
}

/** Where one starts: with whoever walks along with a new character, and from then on with how things stand. */
function FirstPage() {
  const { data } = useGame();
  return data?.opening && data.character ? <OpeningPage o={data.opening} c={data.character} /> : <DashboardPage />;
}

/** The bestiary and the archive had pages of their own once: an old link to one of them, or to an entry there, still finds it. */
function NowInWorld({ view }: { view: string }) {
  const { hash } = useLocation();
  return <Navigate replace to={{ pathname: '/world', search: hash ? '' : `?view=${view}`, hash }} />;
}

function Gate() {
  const { me, data } = useGame();
  const { pathname } = useLocation();
  const stage = !me?.account ? 'login' : !data?.character ? 'create' : 'game', living = !!data?.character;
  // whoever plays already needs nobody to call them
  useEffect(() => { if (living) forgetInvite(); }, [living]);
  // for everybody, whether they have an account or not
  if (pathname === '/privacy') return <><ScrollReset stage="privacy" /><PrivacyPage /></>;
  if (!me) return <Boot rows={3} slow={ko.status.waking} />;
  if (!me.account) return <LoginPage />;
  if (!data) return <Boot rows={4} slow={ko.status.catchingUp} />;
  // the report of the raid it died in is the one thing the dead can still look at
  if (!data.character && data.death?.raid && pathname === `/battle/${data.death.raid.battleId}`) {
    return (
      <div className="main-col after-death">
        <ScrollReset stage="death" />
        <nav><Link to="/">{ko.death.raid.back}</Link></nav>
        <main className="content" data-tactical=""><Routes><Route path="battle/:id" element={<BattlePage />} /></Routes></main>
      </div>
    );
  }
  if (!data.character && data.death) return <><ScrollReset stage="death" /><DeathPage death={data.death} /></>;
  if (!data.character) return <CreateCharacterPage />;
  // somebody stands before a new character: until that is answered, nothing else is asked of it here
  if (data.opening?.phase === 'meet' && pathname === '/') return <><ScrollReset stage="meet" /><OpeningMeet o={data.opening} c={data.character} /></>;
  return (
    <>
    <ScrollReset stage={stage} />
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<FirstPage />} />
        <Route path="character" element={<CharacterPage />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="report" element={<ReportPage />} />
        <Route path="i/:code" element={<Navigate replace to="/" />} />
        <Route path="hunting" element={<HuntingPage />} />
        <Route path="equipment" element={<EquipmentPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="climb" element={<ClimbPage />} />
        <Route path="world" element={<WorldPage />} />
        <Route path="bestiary" element={<NowInWorld view="monsters" />} />
        <Route path="knowledge" element={<NowInWorld view="known" />} />
        <Route path="market" element={<MarketPage />} />
        <Route path="party" element={<PartyPage />} />
        <Route path="battle/:id" element={<BattlePage />} />
        <Route path="quests" element={<QuestsPage />} />
        <Route path="meeting" element={<MeetingPage />} />
        <Route path="evening" element={<EveningPage />} />
        <Route path="raid" element={<RaidPage />} />
        {LOCKED.map((l) => (
          <Route key={l.path} path={l.path} element={<LockedFeature title={l.title} milestone={l.milestone} description={l.description} />} />
        ))}
        <Route path="*" element={<LockedFeature title="찾을 수 없음" milestone={1} description="존재하지 않는 화면입니다. 왼쪽 메뉴에서 이동하세요." />} />
      </Route>
    </Routes>
    </>
  );
}

const Lab = import.meta.env.DEV ? lazy(() => import('./lab/CombatLab.tsx')) : null;
const RaidLab = import.meta.env.DEV ? lazy(() => import('./lab/RaidLab.tsx')) : null;
const RigLab = import.meta.env.DEV ? lazy(() => import('./lab/RigLab.tsx')) : null;
const ChoreoLab = import.meta.env.DEV ? lazy(() => import('./lab/choreography/ChoreographyLab.tsx')) : null;

export function App() {
  if (RigLab && window.location.pathname === '/rig-lab') {
    return <Suspense fallback={<Skeleton rows={4} />}><RigLab /></Suspense>;
  }
  if (RaidLab && window.location.pathname === '/raid-lab') {
    return <Suspense fallback={<Skeleton rows={4} />}><RaidLab /></Suspense>;
  }
  if (Lab && window.location.pathname === '/combat-lab') {
    return <Suspense fallback={<Skeleton rows={4} />}><Lab /></Suspense>;
  }
  if (ChoreoLab && window.location.pathname === '/choreography-lab') {
    return <Suspense fallback={<Skeleton rows={4} />}><ChoreoLab /></Suspense>;
  }
  return (
    <BrowserRouter>
      <GameProvider>
        <Gate />
      </GameProvider>
    </BrowserRouter>
  );
}

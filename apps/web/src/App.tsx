import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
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
import { MorePage } from './pages/MorePage.tsx';

const LOCKED: { path: string; title: string; milestone: number; description: string }[] = [
  { path: 'hunting', title: ko.nav.hunting, milestone: 2, description: '제1층 필드 사냥, 몬스터, HP 임계값과 긴급 후퇴 정책, 실제 위험 시뮬레이션이 열립니다.' },
  { path: 'equipment', title: ko.nav.equipment, milestone: 2, description: '무기와 방어구 장착, 내구도, 스킬과 연결된 장비 효과가 열립니다.' },
  { path: 'inventory', title: ko.nav.inventory, milestone: 2, description: '회복 아이템, 크리스털, 전리품 보관이 열립니다.' },
  { path: 'world', title: ko.nav.worldMap, milestone: 3, description: '조각 단위로 기록되는 안개 지도와 지도 지식 합치기가 열립니다.' },
  { path: 'quests', title: ko.nav.quests, milestone: 5, description: '분기형 층 퀘스트와 일상 퀘스트가 열립니다.' },
  { path: 'bestiary', title: ko.nav.bestiary, milestone: 3, description: '관찰·추정·확인 단계로 기록되는 몬스터 지식 조각이 열립니다.' },
  { path: 'knowledge', title: ko.nav.knowledge, milestone: 3, description: '사망해도 계정에 남는 지도·몬스터·전술 지식 보관소가 열립니다.' },
  { path: 'market', title: ko.nav.market, milestone: 3, description: '아이템과 정보 거래, 구매 전 새로 얻는 지식 조각 수 비교가 열립니다.' },
  { path: 'party', title: ko.nav.party, milestone: 4, description: '파티 구성, NPC 모험가, 파티 단위 전술 지시가 열립니다.' },
  { path: 'raid', title: ko.nav.raid, milestone: 5, description: '레이드 리더·파티 리더 지휘 체계와 전술 전장, 전투 타임라인이 열립니다.' },
];

function ScrollReset({ stage }: { stage: string }) {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash, stage]);
  return null;
}

function Gate() {
  const { me, data, connection } = useGame();
  const stage = !me?.account ? 'login' : !data?.character ? 'create' : 'game';
  if (!me) {
    return (
      <div className="boot">
        {connection === 'reconnecting' ? <StatusLine tone="caution" role="status">{ko.status.offline}</StatusLine> : <Skeleton rows={3} />}
      </div>
    );
  }
  if (!me.account) return <LoginPage />;
  if (!data) return <div className="boot"><Skeleton rows={4} /></div>;
  if (!data.character) return <CreateCharacterPage />;
  return (
    <>
    <ScrollReset stage={stage} />
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="character" element={<CharacterPage />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="more" element={<MorePage />} />
        {LOCKED.map((l) => (
          <Route key={l.path} path={l.path} element={<LockedFeature title={l.title} milestone={l.milestone} description={l.description} />} />
        ))}
        <Route path="*" element={<LockedFeature title="찾을 수 없음" milestone={1} description="존재하지 않는 화면입니다. 왼쪽 메뉴에서 이동하세요." />} />
      </Route>
    </Routes>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <GameProvider>
        <Gate />
      </GameProvider>
    </BrowserRouter>
  );
}

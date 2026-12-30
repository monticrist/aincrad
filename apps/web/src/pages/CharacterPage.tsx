import { ko } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data/public';
import { ATTRIBUTE_EFFECTS } from '@aincrad/game-engine/public';
import { useGame } from '../api/GameContext.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { AbilityCatalogTable, FeatureList } from '../components/game/AbilityCatalogTable.tsx';
import { CharacterSummary } from '../components/game/CharacterSummary.tsx';
import { FamiliarityTable } from '../components/game/FamiliarityTable.tsx';
import { GrowthPanel } from '../components/game/GrowthPanel.tsx';
import { MasteryTables } from '../components/game/MasteryTables.tsx';
import { WayList } from '../components/game/Ways.tsx';
import { useView } from '../lib/view.ts';

const V = ko.character.views;
const VIEWS = ['abilities', 'nature', 'understanding', 'mastery'] as const;
const GROWING = ['growth', ...VIEWS] as const;
type View = typeof GROWING[number];
const HOME: Record<string, View> = { growth: 'growth', ways: 'nature', familiarity: 'understanding', 'weapon-training': 'mastery', 'sword-mastery': 'mastery' };

/** How strong one is and what to train: the character beside one view at a time. Growth that waits to be chosen comes first. */
export function CharacterPage() {
  const { data } = useGame();
  const c = data?.character;
  const pending = c?.pendingChoices.length ?? 0;
  const views: readonly View[] = pending ? GROWING : VIEWS;
  const [view, open] = useView<View>(views, (id) => views.find((v) => v === HOME[id]), !!c);
  if (!c) return null;
  const implemented = Object.entries(ATTRIBUTE_EFFECTS).filter(([k]) => k !== 'positioning').flatMap(([k, effects]) =>
    effects.filter((e) => e.status === 'implemented').map((e) => ({ k, e })));
  return (
    <Board className={`character ${view === 'growth' ? 'character-growing' : ''}`} sideLabel={ko.nav.character} side={
      <div className="board-card">
        <Plate title={ko.nav.character} className="profile" headingLevel="h1"><CharacterSummary c={c} /></Plate>
      </div>
    }>
      <ViewTabs label={ko.nav.character} value={view} onChange={open} tabs={views.map((id) => ({
        id, label: V[id], ...(id === 'growth' ? { news: pending, newsLabel: ko.levelUp.pending(pending) } : {}),
      }))} />
      <ViewPanel view={view}>
        {view === 'growth' && <GrowthPanel c={c} />}
        {view === 'abilities' && <Plate id="abilities" title={ko.character.attributes} bare><AbilityCatalogTable c={c} /></Plate>}
        {view === 'nature' && (
          <Plate id="nature" title={V.nature} bare>
            <WayList c={c} />
            <FeatureList c={c} />
            <div className="attr-practice-note">
              <p><strong>{ko.character.practice}</strong> · {ko.character.practiceNote}</p>
              {c.practice.budget && <p>일반 훈련 {c.practice.budget.used}/{c.practice.budget.cap}점 (레벨마다 한도 +1)</p>}
              <p>반사신경·동체시력 등 감각과 판단 능력은 일반 훈련 한도와 별도로 각각 훈련할 수 있습니다. 찌르기 등 공격 유형의 사용과 대응은 각각 20점까지 익힐 수 있습니다. 같은 종류의 적도 높은 층에서는 능력치가 높아 더 많이 배울 수 있습니다. 순발력이 높은 적은 반사신경, 기동성이 높은 적은 동체시력 훈련에 유리합니다.</p>
              <p>{ko.character.practiceLimit(c.practice.floor, c.practice.limits.attributes, c.practice.limits.proficiency, c.practice.limits.familiarity, c.practice.limits.xpSlowdown)} {c.practice.limits.levelCap != null && `이 층의 경험치 상한은 Lv.${c.practice.limits.levelCap}입니다.`}</p>
            </div>
            <details className="attr-effects">
              <summary>현재 능력치가 시뮬레이션에 쓰이는 곳</summary>
              <p>{ko.character.practiceExample}</p>
              <ul>
                {implemented.map(({ k, e }) => (
                  <li key={k + e.consumer}><strong>{ko.attributes[k as keyof typeof ko.attributes] as string}</strong> — {e.description}</li>
                ))}
              </ul>
            </details>
          </Plate>
        )}
        {view === 'understanding' && <FamiliarityTable stats={c.familiarity}
          weapon={getSkill(c.activity?.skillId ?? '')?.weapon ?? c.inventory.find((i) => i.equippedSlot === 'weapon')?.weapon?.type ?? c.startingWeapon} />}
        {view === 'mastery' && <MasteryTables c={c} />}
      </ViewPanel>
    </Board>
  );
}

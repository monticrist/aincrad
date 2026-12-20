import { ko } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data/public';
import { ATTRIBUTE_EFFECTS } from '@aincrad/game-engine/public';
import { useGame } from '../api/GameContext.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { AbilityCatalogTable } from '../components/game/AbilityCatalogTable.tsx';
import { CharacterSummary } from '../components/game/CharacterSummary.tsx';
import { FamiliarityTable } from '../components/game/FamiliarityTable.tsx';
import { MasteryTables } from '../components/game/MasteryTables.tsx';
import { GrowthPanel } from './DashboardPage.tsx';

export function CharacterPage() {
  const { data } = useGame();
  const c = data?.character;
  if (!c) return null;
  const implemented = Object.entries(ATTRIBUTE_EFFECTS).filter(([k]) => k !== 'positioning').flatMap(([k, effects]) =>
    effects.filter((e) => e.status === 'implemented').map((e) => ({ k, e })));
  return (
    <div className="page-grid">
      <h1 className="sr-only">{ko.nav.character}</h1>
      <Plate title={ko.nav.character} className="profile">
        <CharacterSummary c={c} />
      </Plate>
      <GrowthPanel c={c} />
      <Plate title={ko.character.attributes} meta={<span>30개 개인 능력</span>}>
        <AbilityCatalogTable c={c} />
        <div className="attr-practice-note">
          <strong>{ko.character.practice}</strong> · {ko.character.practiceNote}
          {c.practice.budget && <div>이 층의 레벨 상한 Lv.{c.practice.limits.levelCap} · 실전·훈련 성장 {c.practice.budget.used}/{c.practice.budget.cap}점 (레벨마다 한도 +1)</div>}
          <div>{ko.character.practiceLimit(c.practice.floor, c.practice.limits.attributes, c.practice.limits.proficiency, c.practice.limits.familiarity, c.practice.limits.xpSlowdown)} {c.practice.limits.levelCap != null && `이 층의 경험치 상한은 Lv.${c.practice.limits.levelCap}입니다.`}</div>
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
      <FamiliarityTable stats={c.familiarity}
        weapon={getSkill(c.activity?.skillId ?? '')?.weapon ?? c.inventory.find((i) => i.equippedSlot === 'weapon')?.weapon?.type ?? c.startingWeapon} />
      <MasteryTables c={c} />
    </div>
  );
}

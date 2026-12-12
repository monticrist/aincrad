import { ko } from '@aincrad/shared';
import { ATTRIBUTE_EFFECTS } from '@aincrad/game-engine';
import { useGame } from '../api/GameContext.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { AttributeTable } from '../components/game/AttributeTable.tsx';
import { CharacterSummary } from '../components/game/CharacterSummary.tsx';
import { GrowthPanel } from './DashboardPage.tsx';

export function CharacterPage() {
  const { data } = useGame();
  const c = data?.character;
  if (!c) return null;
  const implemented = Object.entries(ATTRIBUTE_EFFECTS).flatMap(([k, effects]) =>
    effects.filter((e) => e.status === 'implemented').map((e) => ({ k, e })));
  return (
    <div className="page-grid">
      <h1 className="sr-only">{ko.nav.character}</h1>
      <Plate title={c.name} className="page-narrow">
        <CharacterSummary c={c} />
      </Plate>
      <GrowthPanel c={c} />
      <Plate title={ko.character.attributes} meta={<span>{ko.attributes.bands.join(' · ')}</span>}>
        <AttributeTable attributes={c.attributes} />
        <details className="attr-effects">
          <summary>현재 능력치가 시뮬레이션에 쓰이는 곳</summary>
          <ul>
            {implemented.map(({ k, e }) => (
              <li key={k + e.consumer}><strong>{ko.attributes[k as keyof typeof ko.attributes] as string}</strong> — {e.description}</li>
            ))}
          </ul>
          <p className="faint">나머지 능력치는 사냥(개발 단계 2)과 전투 엔진(단계 4)에서 사용됩니다.</p>
        </details>
      </Plate>
    </div>
  );
}

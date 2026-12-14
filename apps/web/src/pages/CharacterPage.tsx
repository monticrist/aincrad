import { ko } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data/public';
import { ATTRIBUTE_EFFECTS } from '@aincrad/game-engine/public';
import { useGame } from '../api/GameContext.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { AttributeTable } from '../components/game/AttributeTable.tsx';
import { CharacterSummary } from '../components/game/CharacterSummary.tsx';
import { FamiliarityTable } from '../components/game/FamiliarityTable.tsx';
import { MasteryTables } from '../components/game/MasteryTables.tsx';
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
      <Plate title={ko.nav.character} className="profile">
        <CharacterSummary c={c} />
      </Plate>
      <GrowthPanel c={c} />
      <Plate title={ko.character.attributes} meta={<span>{ko.attributes.bands.join(' · ')}</span>}>
        <AttributeTable attributes={c.attributes} practice={c.practice.points} />
        <div className="attr-practice-note">
          <strong>{ko.character.practice}</strong> · {ko.character.practiceNote}
          <div>{ko.character.practiceLimit(c.practice.floor, c.practice.limits.attributes, c.practice.limits.proficiency, c.practice.limits.familiarity, c.practice.limits.xpSlowdown)}</div>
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

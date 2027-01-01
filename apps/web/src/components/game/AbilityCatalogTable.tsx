import { ABILITY_MAX, FEATURES, STATUS_GROUPS, STATUS_DEFINITIONS, ko, spatialRating, type CharacterView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { strainPercent } from '@aincrad/game-engine/public';
import { StatusLine } from '../ui/StatusLine.tsx';
import './ability-catalog.css';

const personal = new Set<string>(BALANCE.practice.personalAttributes);
const cognitive = new Set<string>(BALANCE.practice.personalAbilities);

/** What does nothing in the game yet is not shown: a row that promises something is a row to be disappointed by. */
const GROUPS = STATUS_GROUPS.map((g) => ({ ...g, ids: g.ids.filter((id) => STATUS_DEFINITIONS[id].source.kind !== 'planned') })).filter((g) => g.ids.length > 0);

/** Only broad capacities are status rows. Actions, equipment and specific skills are separate. */
export function AbilityCatalogTable({ c }: { c: CharacterView }) {
  const stress = c.stress ?? 0, weaker = strainPercent(stress);
  return (
    <div className="ability-catalog">
      {weaker > 0 && <StatusLine>{ko.stress.weakerNow(Math.round(stress), weaker)}</StatusLine>}
      <div className="ability-catalog-grid">
        {GROUPS.map(group => (
          <section key={group.id} className="attr-group">
            <h3 className="attr-group-title">{group.name}</h3>
            {group.ids.map(id => {
              const a = STATUS_DEFINITIONS[id], source = a.source;
              const stat = source.kind === 'mastery' ? c.abilityPractice?.[source.key] : undefined;
              const value = source.kind === 'attribute' ? String(id === 'spatialAwareness' ? spatialRating(c.attributes) : c.attributes[source.key])
                : (stat?.value ?? 0).toFixed(2) + ' / ' + ABILITY_MAX;
              return <details key={id} className="ability-row">
                <summary><span>{a.name}</span><span className="num">{value}</span></summary>
                <p>{a.description}</p>
                {source.kind === 'attribute' && <p>{personal.has(source.key) ? '개인 훈련' : '일반 훈련'} 누적 +{(c.practice.points[source.key] ?? 0).toFixed(2)}
                  {personal.has(source.key) && ` / +${BALANCE.practice.personalLimit} · 층수 제한 없음`}</p>}
                {source.kind === 'mastery' && <p>기록된 실전 기회 {stat?.encounters ?? 0}회{cognitive.has(source.key) && ' · 층수 제한 없음'}</p>}
              </details>;
            })}
          </section>
        ))}
      </div>
      <p className="field-hint">개인 능력 {GROUPS.reduce((n, g) => n + g.ids.length, 0)}종 · 장비 성능과 스킬 숙련도는 별도 관리 · 이름을 누르면 하는 일과 훈련 누적이 보입니다.</p>
    </div>
  );
}

/** What the character is like by nature: preferences, not capacities. */
export function FeatureList({ c }: { c: CharacterView }) {
  return (
      <section className="attr-group">
        <h3 className="attr-group-title">고유 특성 · Features</h3>
        {(c.features ?? []).map(id => {
          const f = FEATURES[id];
          return f && <details key={id} className="ability-row"><summary><span>{f.name}</span>{c.acquiredFeatures?.includes(id)&&<span className="chip">후천적</span>}</summary>
            <p>{f.description}</p><p>성장 관심: {Object.keys(f.development).map(k => STATUS_DEFINITIONS[k as keyof typeof STATUS_DEFINITIONS].name).join(' · ')}</p>
          </details>;
        })}
        {!c.features?.length && <p className="field-hint">등록된 특성 없음</p>}
        <p className="field-hint">특성은 행동 선호이며 명시된 사냥 지시 및 안전 기준을 변경하지 않습니다. 일부 성향은 이후 시스템에서 활용됩니다.</p>
      </section>
  );
}

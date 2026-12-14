import { ABILITY_CATALOG, ABILITY_MAX, ACTIVE_ABILITY_IDS, type CharacterView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import './ability-catalog.css';

/** Display underlying scales honestly, not a synthetic combat power average. */
export function AbilityCatalogTable({ c }: { c: CharacterView }) {
  return (
    <div className="ability-catalog">
      <p className="field-hint">기존 능력 20종 · 보조 스킬 2종 · 신규 실전 숙련 {ACTIVE_ABILITY_IDS.length}종 · 확장 예정 {ABILITY_CATALOG.flatMap(g => g.abilities).filter(a => a.kind === 'planned').length}종</p>
      <div className="ability-catalog-grid">
        {ABILITY_CATALOG.map(group => (
          <section key={group.id} className="attr-group">
            <h3 className="attr-group-title">{group.name}</h3>
            {group.abilities.map(a => {
              const stat = a.kind === 'active' ? c.abilityPractice?.[a.id] : undefined;
              const skill = a.kind === 'utility' ? c.skills.find(s => s.skillId === a.id) : undefined;
              const value = a.kind === 'attribute' ? String(c.attributes[a.id]) :
                a.kind === 'utility' ? skill ? skill.proficiency.toFixed(1) + ' / ' + BALANCE.proficiency.max : '미습득' :
                a.kind === 'active' ? (stat?.value ?? 0).toFixed(2) + ' / ' + ABILITY_MAX : '예정';
              const progress = a.kind === 'attribute' ? c.practice.points[a.id] : undefined;
              return (
                <details key={a.id} className="ability-row" data-planned={a.kind === 'planned' || undefined}>
                  <summary><span>{a.name}</span><span className="num">{value}</span></summary>
                  <p>{a.description}</p>
                  {a.kind === 'attribute' && progress !== undefined && <p>실전 누적 +{progress.toFixed(2)}</p>}
                  {a.kind === 'active' && <p>{a.practice} · 기록된 실전 기회 {stat?.encounters ?? 0}회</p>}
                  {a.kind === 'utility' && <p>{skill?.slot != null ? '장착 중' : '미장착'} · 기존 보조 스킬 규칙 적용</p>}
                  {a.kind === 'planned' && <p>아직 성장하거나 판정에 영향을 주지 않습니다.</p>}
                </details>
              );
            })}
          </section>
        ))}
      </div>
      <p className="field-hint">서로 다른 성장 척도를 유지합니다. 예정 항목은 현재 능력치나 전투력에 포함되지 않습니다.</p>
    </div>
  );
}

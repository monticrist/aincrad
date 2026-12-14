import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Check, ScanEye, Shield, Swords } from 'lucide-react';
import { ko, type FamiliarityView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { fmt } from '../../lib/format.ts';
import { Plate } from '../ui/Plate.tsx';

const groups = [
  { axis: 'use', Icon: Swords }, { axis: 'face', Icon: Shield }, { axis: 'pattern', Icon: ScanEye },
] as const;
const t = ko.familiarity;
const limits = BALANCE.familiarity;

/** Keep the selection by category and ID so a polling update refreshes its visible effects. */
export function FamiliarityTable({ stats, weapon }: { stats: FamiliarityView; weapon: string }) {
  const { hash } = useLocation();
  const [selection, setSelection] = useState<{ axis: typeof groups[number]['axis']; id: string }>({ axis: 'use', id: weapon });
  const { axis } = selection;
  const selected = stats[axis].find((s) => s.id === selection.id) ?? stats[axis][0];
  useEffect(() => {
    if (hash === '#familiarity') document.getElementById('familiarity')?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <Plate id="familiarity" title={t.title} meta={t.range(limits.min, limits.max)}>
      {stats.regen && <div className="regen-mastery num">
        <div>
          <strong>체력 재생</strong>
          <span>숙련 {stats.regen.value.toFixed(2)} / {limits.max} · 피격 {fmt(stats.regen.seen)}회</span>
        </div>
        <div><span>공격 대상에서 벗어나면</span><strong>{(stats.regen.free * 100).toFixed(2)}%/초</strong></div>
        <div><span>교대 직후 4초</span><strong>{(stats.regen.relieved * 100).toFixed(2)}%/초</strong></div>
        <p>실제로 피해를 받을 때마다 숙련이 오릅니다. 회피와 처치 피로는 제외하며 포션 회복량은 그대로입니다.</p>
      </div>}
      <div className="familiarity-grid">
        {groups.map(({ axis: group, Icon }) => (
          <div key={group} className="familiarity-group">
            <h3 className="attr-group-title">
              <Icon aria-hidden="true" strokeWidth={1.75} />
              {t.groups[group]} <span>{t.effects[group]}</span>
            </h3>
            <div className="familiarity-list">
              {stats[group].map((s) => {
                const active = group === axis && s.id === selected?.id;
                return (
                  <button type="button" key={s.id} className="familiarity-row"
                    aria-pressed={active} aria-controls="familiarity-effect"
                    onClick={() => setSelection({ axis: group, id: s.id })}>
                    <span className="sr-only">{t.groups[group]} </span>
                    {s.nameKo}
                    {active && <Check aria-hidden="true" strokeWidth={1.75} />}
                    <strong className="num" data-practised={s.seen > 0 || undefined}>{s.rating}</strong>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div id="familiarity-effect" className="familiarity-effect num" role="status" aria-atomic="true">
        {selected && <>
          <strong>{t.groups[axis]} · {selected.nameKo}</strong>
          <span>{t.count(t.actions[axis], fmt(selected.seen))}</span>
          {selected.sources && <span>평타 {fmt(selected.sources.basic)} · 소드 스킬 {fmt(selected.sources.technique)} · 상대 {fmt(selected.sources.faced)}</span>}
          <span className="familiarity-bonus">
            {axis !== 'face' && <span>{t.bonus(t.effects.use, selected.hitBonus)}</span>}
            {axis !== 'use' && <span>{t.bonus(t.effects.face, selected.evadeBonus)}</span>}
          </span>
        </>}
      </div>
      <details className="attr-effects familiarity-notes">
        <summary>{t.growth}</summary>
        <p>{t.learn}</p>
        <p>{t.skill}</p>
        <p>{t.rules}</p>
        <p>{t.cap(limits.trainingCap)}</p>
      </details>
    </Plate>
  );
}

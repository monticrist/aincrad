import { useId } from 'react';
import { ko, type HuntingPolicy } from '@aincrad/shared';
import { StatusLine } from '../ui/StatusLine.tsx';
import { HealthBar } from './HealthBar.tsx';
import { Why } from './CombatDoctrine.tsx';

type PctKey = 'potionAt' | 'disengageAt' | 'retreatAt';
const MAX = 90;

function Threshold({ k, value, onChange, disabled }: { k: PctKey | 'crystalAt'; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="policy-row" data-disabled={disabled ? '' : undefined}>
      <div className="policy-row-head">
        <label htmlFor={id}>{ko.hunting[k]}</label>
        <output htmlFor={id} className="num policy-value">HP {value}% 이하</output>
      </div>
      <input
        id={id} type="range" className="range" min={0} max={MAX} step={5} value={value} disabled={disabled}
        aria-valuetext={`HP ${value}%`}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/**
 * Player-configured survival policy. The server enforces it with reaction delays and real failure chances,
 * so the copy never promises safety.
 */
export function HuntingSafetyPolicy({
  policy, onChange, hp, maxHp, potions, crystals, disabled, showBar = true,
}: {
  policy: HuntingPolicy; onChange: (p: HuntingPolicy) => void; hp: number; maxHp: number;
  potions: number; crystals: number; disabled?: boolean;
  /** off when the live HP bar with the running thresholds is already on screen */
  showBar?: boolean;
}) {
  const set = (k: PctKey, v: number) => {
    const next = { ...policy, [k]: v };
    // retreat ≤ disengage always holds; moving one pushes the other.
    if (k === 'retreatAt' && v > next.disengageAt) next.disengageAt = v;
    if (k === 'disengageAt' && v < next.retreatAt) next.retreatAt = v;
    onChange(next);
  };
  const crystalOn = policy.crystalAt !== null;
  return (
    <div className="policy">
      {showBar && (
        <HealthBar
          hp={hp} maxHp={maxHp}
          thresholds={{ potion: potions > 0 ? policy.potionAt : undefined, disengage: policy.disengageAt, retreat: policy.retreatAt }}
        />
      )}
      <StatusLine tone="caution">{ko.hunting.policyNote}</StatusLine>
      <fieldset className="policy-fields" disabled={disabled}>
        <legend className="sr-only">{ko.hunting.policy}</legend>
        <Threshold k="potionAt" value={policy.potionAt} onChange={(v) => set('potionAt', v)} />
        {potions === 0 && <StatusLine tone="caution">{ko.hunting.noPotions}</StatusLine>}
        <Threshold k="disengageAt" value={policy.disengageAt} onChange={(v) => set('disengageAt', v)} />
        <Threshold k="retreatAt" value={policy.retreatAt} onChange={(v) => set('retreatAt', v)} />
        <div className="policy-row">
          <label className="check">
            <input
              type="checkbox" checked={crystalOn}
              onChange={(e) => onChange({ ...policy, crystalAt: e.target.checked ? Math.min(15, policy.retreatAt) : null })}
            />
            {ko.hunting.crystalEnable}
          </label>
          {crystalOn && <Threshold k="crystalAt" value={policy.crystalAt ?? 0} onChange={(v) => onChange({ ...policy, crystalAt: v })} />}
          {crystalOn && crystals === 0 && <StatusLine tone="caution">{ko.hunting.noCrystal}</StatusLine>}
        </div>
      </fieldset>
      <Why label={ko.hunting.thresholdsWhy}>
        <ul className="tac-explain-list">
          <li>{ko.hunting.potionAtHint}</li>
          <li>{ko.hunting.disengageAtHint}</li>
          <li>{ko.hunting.retreatAtHint}</li>
          <li>{ko.hunting.crystalAtHint}</li>
        </ul>
      </Why>
    </div>
  );
}

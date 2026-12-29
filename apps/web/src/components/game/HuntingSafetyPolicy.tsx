import { useId } from 'react';
import { ko, type HuntingPolicy } from '@aincrad/shared';
import { repairLine } from '@aincrad/game-engine/public';
import { hpMarks } from '../../lib/policy.ts';
import { StatusLine } from '../ui/StatusLine.tsx';
import { HealthBar } from './HealthBar.tsx';
import { Why } from './CombatDoctrine.tsx';

type PctKey = 'potionAt' | 'disengageAt' | 'retreatAt';
const MAX = 90;

/** One HP line as a slider: its name, what it stands at, and the handle. */
export function Threshold({ label, value, text = ko.hunting.rest.at(value), onChange, disabled }: {
  label: string; value: number; text?: string; onChange: (v: number) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="policy-row" data-disabled={disabled ? '' : undefined}>
      <div className="policy-row-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="num policy-value">{text}</output>
      </div>
      <input
        id={id} type="range" className="range" min={0} max={MAX} step={5} value={value} disabled={disabled}
        aria-valuetext={text}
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
  const R = ko.hunting.repair, repairAt = repairLine(policy);
  const crystalOn = policy.crystalAt !== null, home = policy.recoverIn ?? 'field';
  return (
    <div className="policy">
      {showBar && (
        <HealthBar hp={hp} maxHp={maxHp} thresholds={hpMarks(policy, potions)} />
      )}
      <StatusLine tone="caution">{ko.hunting.policyNote}</StatusLine>
      <fieldset className="policy-fields" disabled={disabled}>
        <legend className="sr-only">{ko.hunting.policy}</legend>
        <Threshold label={ko.hunting.potionAt} value={policy.potionAt} onChange={(v) => set('potionAt', v)} />
        {potions === 0 && <StatusLine tone="caution">{ko.hunting.noPotions(policy.potionAt)}</StatusLine>}
        <Threshold label={ko.hunting.disengageAt[home]} value={policy.disengageAt} onChange={(v) => set('disengageAt', v)} />
        <Threshold label={ko.hunting.retreatAt} value={policy.retreatAt} onChange={(v) => set('retreatAt', v)} />
        <div className="policy-row">
          <label className="check">
            <input
              type="checkbox" checked={crystalOn}
              onChange={(e) => onChange({ ...policy, crystalAt: e.target.checked ? Math.min(15, policy.retreatAt) : null })}
            />
            {ko.hunting.crystalEnable}
          </label>
          {crystalOn && <Threshold label={ko.hunting.crystalAt} value={policy.crystalAt ?? 0} onChange={(v) => onChange({ ...policy, crystalAt: v })} />}
          {crystalOn && crystals === 0 && <StatusLine tone="caution">{ko.hunting.noCrystal}</StatusLine>}
        </div>
        <div className="policy-row">
          <Threshold label={R.at} value={repairAt} text={R.line(repairAt)} onChange={(v) => onChange({ ...policy, repairAt: v })} />
          {repairAt === 0 && <StatusLine tone="caution">{R.off}</StatusLine>}
          <label className="check">
            <input type="checkbox" checked={policy.spareWeapons !== false} onChange={(e) => onChange({ ...policy, spareWeapons: e.target.checked })} />
            {R.spare}
          </label>
        </div>
      </fieldset>
      <Why label={ko.hunting.thresholdsWhy}>
        <ul className="tac-explain-list">
          <li>{ko.hunting.potionAtHint}</li>
          <li>{ko.hunting.disengageAtHint[home]}</li>
          <li>{ko.hunting.retreatAtHint}</li>
          <li>{ko.hunting.crystalAtHint}</li>
          <li>{R.atHint}</li>
          <li>{R.spareHint}</li>
          <li>{R.bareHint}</li>
        </ul>
      </Why>
    </div>
  );
}

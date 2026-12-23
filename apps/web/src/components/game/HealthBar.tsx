import { ko } from '@aincrad/shared';
import { fmt } from '../../lib/format.ts';

export interface HpThresholds {
  /** rest before the next fight at or below this % */
  rest?: number;
  /** use recovery item below this % */
  potion?: number;
  /** stop engaging new enemies below this % */
  disengage?: number;
  /** attempt retreat below this % */
  retreat?: number;
}

const MARK_LABEL = { rest: '휴식', potion: '포션', disengage: '귀환', retreat: '도주' } as const;

/**
 * HP fill by remaining fraction: neon green, orange at 50 % or less, red at 25 % or less (user direction). The tone
 * is also stated by the number and the threshold marks, never by colour alone. Damage leaves a light chip that
 * drains a beat later.
 */
export function HealthBar({ hp, maxHp, thresholds, compact }: { hp: number; maxHp: number; thresholds?: HpThresholds; compact?: boolean }) {
  const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
  const tone = pct <= 25 ? 'danger' : pct <= 50 ? 'caution' : 'ok';
  const marks = thresholds
    ? (Object.entries(thresholds) as [keyof HpThresholds, number | undefined][]).filter(([, v]) => v !== undefined)
    : [];
  return (
    <div className="hp" data-tone={tone} data-compact={compact ? '' : undefined}>
      {!compact && (
        <div className="hp-label">
          <span>{ko.character.hp}</span>
          <span className="num"><strong>{fmt(hp)}</strong> / {fmt(maxHp)}</span>
        </div>
      )}
      <div
        className="hp-track"
        role="meter"
        aria-label={ko.character.hp}
        aria-valuemin={0}
        aria-valuemax={maxHp}
        aria-valuenow={hp}
        aria-valuetext={`${hp} / ${maxHp}`}
      >
        <div className="hp-chip" style={{ width: `${pct}%` }} />
        <div className="hp-fill" style={{ width: `${pct}%` }} />
        {marks.map(([k, v]) => (
          <span key={k} className="hp-mark" style={{ left: `${v}%` }} title={`${MARK_LABEL[k]} ${v}%`} />
        ))}
      </div>
      {compact && <span className="hp-compact-num num">{fmt(hp)}/{fmt(maxHp)}</span>}
    </div>
  );
}

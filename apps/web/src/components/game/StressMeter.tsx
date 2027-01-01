import { Frown, Meh, Smile, TriangleAlert } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { strainPercent } from '@aincrad/game-engine/public';

const ICONS = { calm: Smile, tense: Meh, worn: Frown, limit: TriangleAlert } as const;
const PSY = BALANCE.psyche, S = ko.stress;

/** A number of stress in a word. The steps are where the hunt itself changes: the usual line for a camp break, and the limit. */
export function stressBand(value: number): keyof typeof ICONS {
  return value >= PSY.limit ? 'limit' : value >= PSY.camp.defaultAt ? 'worn' : value >= PSY.camp.defaultAt / 2 ? 'tense' : 'calm';
}

/**
 * Stress as icon, word, number and bar (A48). `breakAt` marks where the policy goes to camp; the other mark is the limit at
 * which the hunt ends. Beside it, what it costs right now: everything the character can do, by so many percent (A88).
 * Compact: the line in the status bar, without a bar of its own.
 */
export function StressMeter({ value, breakAt = null, compact }: { value: number; breakAt?: number | null; compact?: boolean }) {
  const n = Math.round(value), band = stressBand(value), Icon = ICONS[band], weaker = strainPercent(value);
  const cost = weaker > 0 && <span className="stress-cost num"><span className="stress-word">{S.weaker} </span>{S.weakerBy(weaker)}</span>;
  const meter = { role: 'meter', 'aria-label': S.title, 'aria-valuemin': 0, 'aria-valuemax': PSY.max, 'aria-valuenow': n, 'aria-valuetext': S.aria(n, S.bands[band]) + (weaker > 0 ? `, ${S.weaker} ${S.weakerBy(weaker)}` : '') } as const;
  if (compact) return (
    <span className="stress" data-compact="" data-band={band} {...meter}>
      <Icon aria-hidden="true" strokeWidth={1.75} /><span className="stress-name">{S.title} </span><span className="num">{n}</span><span className="stress-band">{S.bands[band]}</span>{cost}
    </span>
  );
  const marks = [...(breakAt === null ? [] : [{ at: breakAt, text: S.mark.camp(breakAt) }]), { at: PSY.limit, text: S.mark.limit(PSY.limit) }];
  return (
    <div className="stress" data-band={band}>
      <div className="hp-label">
        <span>{S.title}{cost}</span>
        <span className="stress-now"><Icon aria-hidden="true" strokeWidth={1.75} />{S.bands[band]}<span className="num"><strong>{n}</strong> / {PSY.max}</span></span>
      </div>
      <div className="stress-track" {...meter}>
        <div className="stress-fill" style={{ width: `${Math.min(100, (value / PSY.max) * 100)}%` }} />
        {marks.map((m) => <span key={m.at} className="hp-mark" style={{ left: `${m.at}%` }} title={m.text} />)}
      </div>
    </div>
  );
}

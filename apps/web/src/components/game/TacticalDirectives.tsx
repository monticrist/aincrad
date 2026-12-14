import { useId, type CSSProperties } from 'react';
import { Lock, Timer } from 'lucide-react';
import { ko, type DirectiveCategoryId, type DirectiveCategoryView } from '@aincrad/shared';

const P = ko.party;

/**
 * Directive editor: one active directive per category; changing one never resets the others. Locked options show
 * the knowledge they need (generic for anything not yet discovered). A change is never shown as instant: pending
 * changes display "전환 중 · 예상 N초". Non-commanders see the same panel read-only with the reason.
 */
export function TacticalDirectives({ directives, readOnlyReason, lockReasons, onChange, busy, tick, tickMs }: {
  directives: DirectiveCategoryView[];
  readOnlyReason: string | null;
  /** per-category reasons (e.g. raid-owned categories) */
  lockReasons?: Partial<Record<DirectiveCategoryId, string>>;
  onChange?: (category: DirectiveCategoryId, id: string) => void;
  busy?: DirectiveCategoryId | null;
  /** live battle: current tick, to show remaining transition time */
  tick?: number;
  tickMs?: number;
}) {
  return (
    <div className="dir-panel">
      {readOnlyReason && <p className="dir-readonly"><Lock aria-hidden="true" strokeWidth={1.75} />{readOnlyReason}</p>}
      {directives.map((d) => (
        <DirectiveRow key={d.category} d={d} reason={readOnlyReason ? null : lockReasons?.[d.category] ?? null}
          disabled={Boolean(readOnlyReason || lockReasons?.[d.category]) || busy === d.category} onChange={onChange} tick={tick} tickMs={tickMs} />
      ))}
    </div>
  );
}

function DirectiveRow({ d, disabled, reason, onChange, tick, tickMs }: {
  d: DirectiveCategoryView; disabled: boolean; reason: string | null; onChange?: (category: DirectiveCategoryId, id: string) => void; tick?: number; tickMs?: number;
}) {
  const id = useId();
  const shown = d.pending?.directiveId ?? d.active;
  const current = d.options.find((o) => o.id === shown);
  const locked = d.options.filter((o) => o.locked);
  const left = d.pending && tick !== undefined && tickMs ? Math.max(0, ((d.pending.applyAt - tick) * tickMs) / 1000) : null;
  return (
    <div className="dir-row" role="radiogroup" aria-labelledby={`${id}-l`} aria-disabled={disabled || undefined}>
      <div className="tac-label" id={`${id}-l`}>
        <span>{d.labelKo}</span>
        {d.pending && (
          <span className="dir-pending" role="status">
            <Timer aria-hidden="true" strokeWidth={1.75} />
            {P.pending(left === null ? '…' : left.toFixed(1))}
          </span>
        )}
      </div>
      <div className="dir-body">
        <div className="segmented tac-opts" style={{ '--n': d.options.length } as CSSProperties}>
          {d.options.map((o) => (
            <label key={o.id} className="segmented-opt" data-on={shown === o.id ? '' : undefined} data-locked={o.locked ? '' : undefined}>
              <input
                type="radio" name={id} value={o.id} checked={shown === o.id} disabled={disabled || o.locked}
                onChange={() => onChange?.(d.category, o.id)}
              />
              {o.locked && <Lock className="dir-lock" aria-hidden="true" strokeWidth={1.75} />}
              {o.nameKo}
              {o.locked && <span className="sr-only"> ({P.locked})</span>}
            </label>
          ))}
        </div>
        {current && <p className="tac-explain">{current.effectKo}</p>}
        {reason && <p className="dir-req"><Lock className="dir-lock" aria-hidden="true" strokeWidth={1.75} />{reason}</p>}
        {locked.map((o) => (
          <p key={o.id} className="dir-req">
            <span className="dir-req-name">{o.nameKo}</span> {P.requires}:{' '}
            {o.requirements.map((r, i) => (
              <span key={i} data-met={r.met ? '' : undefined}>{i > 0 ? ' · ' : ''}{r.labelKo}</span>
            ))}
          </p>
        ))}
      </div>
    </div>
  );
}

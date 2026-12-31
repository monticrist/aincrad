import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export interface Fold {
  id: string;
  title: ReactNode;
  /** what it stands at now: a setting is never hidden, only its controls are */
  now?: ReactNode;
  /** a mark that this one was set apart from the rest */
  set?: boolean;
  /** belongs to the entry above it */
  sub?: boolean;
  body: ReactNode;
}

/**
 * A list of settings or entries on one page: every line says what it is and what it stands at, and the open one shows its
 * controls. One is open at a time, so the list stays as long as it is.
 */
export function Folds({ items, open, onOpen, label, level = 'h3' }: {
  items: readonly Fold[]; open: string | null; onOpen: (id: string | null) => void; label?: string; level?: 'h2' | 'h3' | 'h4';
}) {
  const H = level;
  return (
    <ul className="folds" aria-label={label}>
      {items.map((it) => {
        const on = it.id === open;
        return (
          <li key={it.id} id={it.id} className="fold" data-open={on ? '' : undefined} data-set={it.set ? '' : undefined} data-sub={it.sub ? '' : undefined}>
            <H className="fold-title">
              <button type="button" id={`${it.id}-head`} aria-expanded={on} aria-controls={on ? `${it.id}-body` : undefined} onClick={() => onOpen(on ? null : it.id)}>
                <span className="fold-name" id={`${it.id}-name`}>{it.title}</span>
                {it.now !== undefined && <span className="fold-now">{it.now}</span>}
                <ChevronDown aria-hidden="true" strokeWidth={1.75} />
              </button>
            </H>
            {on && <div className="fold-body" role="region" id={`${it.id}-body`} aria-labelledby={`${it.id}-name`}>{it.body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

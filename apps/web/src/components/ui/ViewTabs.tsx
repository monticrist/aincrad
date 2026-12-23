import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface ViewTab<V extends string = string> {
  id: V;
  label: string;
  /** how much in there waits for the player, or is new */
  news?: number;
  newsLabel?: string;
}

/**
 * The views of one page, one open at a time: each answers a part of the page's question. Arrow keys move along the tabs.
 * `name` tells several rows of tabs on one page apart.
 */
export function ViewTabs<V extends string>({ label, tabs, value, onChange, name = 'view' }: {
  label: string; tabs: readonly ViewTab<V>[]; value: V; onChange: (view: V) => void; name?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === value);
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length]!;
    onChange(next.id);
    row.current?.querySelector<HTMLElement>(`#${name}-tab-${next.id}`)?.focus();
  };
  return (
    <div className="views" role="tablist" aria-label={label} ref={row} onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.id} type="button" role="tab" id={`${name}-tab-${t.id}`} aria-controls={`${name}-panel`} aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1} className="view-tab" onClick={() => onChange(t.id)}
        >
          {t.label}
          {!!t.news && <span className="view-news num" aria-label={t.newsLabel}>{t.news}</span>}
        </button>
      ))}
    </div>
  );
}

/** What the open tab shows. */
export function ViewPanel({ view, name = 'view', children }: { view: string; name?: string; children: ReactNode }) {
  return <div className="view-panel" role="tabpanel" id={`${name}-panel`} aria-labelledby={`${name}-tab-${view}`} key={view}>{children}</div>;
}

import type { ReactNode } from 'react';

interface PlateProps {
  title: ReactNode;
  meta?: ReactNode;
  tone?: 'default' | 'caution' | 'danger';
  flush?: boolean;
  className?: string;
  headingLevel?: 'h1' | 'h2';
  children: ReactNode;
  id?: string;
  /** without a head of its own, where the tab above it already names it: the title is then for screen readers */
  bare?: boolean;
}

/** Shared system panel with a daylight or tactical surface inherited from its container. */
export function Plate({ title, meta, tone = 'default', flush, className, headingLevel = 'h2', children, id, bare }: PlateProps) {
  const H = headingLevel;
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`plate ${className ?? ''}`} data-tone={tone} aria-labelledby={headingId} id={id}>
      <div className="plate-inner">
        {bare ? <H id={headingId} className="sr-only">{title}</H> : (
          <header className="plate-head">
            <span className="plate-lozenge" aria-hidden="true" />
            <H id={headingId}>{title}</H>
            {meta !== undefined && <div className="plate-meta">{meta}</div>}
          </header>
        )}
        <div className="plate-body" data-flush={flush ? '' : undefined}>{children}</div>
      </div>
    </section>
  );
}

import type { ReactNode } from 'react';

/**
 * The frame of a page one decides on. The wide side (`board-main`) is for choosing, one view at a time; the narrow side is
 * the card with what the decision hangs on (`board-card`) and the one main button (`board-act`). On a wide screen both fit
 * the window and scroll within themselves; on a narrow one everything is one column, and the `board-act` stays at the
 * bottom of the screen. `head`: a line over both. A page to read has no `side`: its views take the whole width.
 */
export function Board({ children, side, sideLabel, head, className }: {
  children: ReactNode; side?: ReactNode; sideLabel?: string; head?: ReactNode; className?: string;
}) {
  return (
    <div className={`board ${className ?? ''}`} data-fit="" data-solo={side ? undefined : ''}>
      {head}
      <div className="board-main">{children}</div>
      {side && <aside className="board-side" aria-label={sideLabel}>{side}</aside>}
    </div>
  );
}

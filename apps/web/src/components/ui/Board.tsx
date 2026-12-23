import type { ReactNode } from 'react';

/**
 * The frame of a page one decides on. The wide side is for choosing, one view at a time; the narrow side is the card with
 * what the decision hangs on and the one main button. On a wide screen both fit the window and scroll within themselves; on
 * a narrow one the card follows below, and what is in a `.board-act` stays at the bottom of the screen.
 */
export function Board({ children, side, sideLabel, className }: { children: ReactNode; side: ReactNode; sideLabel: string; className?: string }) {
  return (
    <div className={`board ${className ?? ''}`} data-fit="">
      <div className="board-main">{children}</div>
      <aside className="board-side" aria-label={sideLabel}>{side}</aside>
    </div>
  );
}

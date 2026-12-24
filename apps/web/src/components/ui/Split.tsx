import type { ReactNode } from 'react';
import { useWide } from '../../lib/view.ts';
import { Folds, type Fold } from './Folds.tsx';

/** Which entry is open: `undefined` as long as nobody has chosen, `null` once it was folded away. */
export type Picked = string | null | undefined;

/**
 * A list and what stands behind each entry. On a wide screen the list keeps its place and the open entry stands beside it;
 * on a narrow one it unfolds under its line. The markup is the same, so are links to an entry (`#id`).
 * Until something is chosen the first entry is open; hand over `null` for a list that starts folded where it can.
 * Goes into a `Plate` of the class `split-plate`, which gives it the height to scroll in.
 */
export function Split({ items, open, onOpen, label, level }: {
  items: readonly Fold[]; open: Picked; onOpen: (id: string | null) => void; label?: string; level?: 'h2' | 'h3';
}) {
  const wide = useWide();
  const at = open === null && !wide ? null : (items.find((i) => i.id === open) ?? items[0])?.id ?? null;
  return <div className="split"><Folds items={items} open={at} onOpen={onOpen} label={label} level={level} /></div>;
}

/** A line of an entry in the list: what it stands at, marks first. */
export const SplitNow = ({ children }: { children: ReactNode }) => <span className="split-now">{children}</span>;

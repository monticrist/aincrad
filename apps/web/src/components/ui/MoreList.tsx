import { useState, type ReactNode } from 'react';
import { ko } from '@aincrad/shared';
import { useWide } from '../../lib/view.ts';
import { Button } from './Button.tsx';

const FEW = 3;

/** How much of a list that other people fill stands in one column: its first few, until one asks for the rest. */
export function useFew(total: number, few = FEW) {
  const wide = useWide(), [all, setAll] = useState(false);
  // for one row more no button is worth its room
  const long = !wide && total > few + 1;
  return { few, long, all, cut: long && !all, turn: () => setAll(!all) };
}

/** The one button under such a list; `children` says how many more there are. */
export function MoreButton({ of, children }: { of: ReturnType<typeof useFew>; children: ReactNode }) {
  if (!of.long) return null;
  return (
    <Button kind="quiet" size="sm" aria-expanded={of.all} onClick={({ currentTarget }) => {
      of.turn();
      // with the rows above it the place where one was is gone: stay at the button
      if (of.all) requestAnimationFrame(() => currentTarget.scrollIntoView({ block: 'center' }));
    }}>{of.all ? ko.common.fewer : children}</Button>
  );
}

/**
 * Rows that other people fill (parties, raids, letters): what one does with a row stands beside its name on a phone as well, and in one
 * column no more than `few` stand there at first, so that no page grows with how many play. What `keep` names is never held back.
 */
export function MoreList<T>({ items, few = FEW, unit, keep, children }: {
  items: readonly T[]; few?: number; unit?: string; keep?: (item: T) => boolean; children: (item: T) => ReactNode;
}) {
  const first = items.filter((item, i) => i < few || keep?.(item));
  const of = useFew(few + items.length - first.length, few);
  const shown = of.cut ? first : items;
  return <>
    <ul className="mk-list mk-beside">{shown.map(children)}</ul>
    <MoreButton of={of}>{ko.common.more(items.length - shown.length, unit)}</MoreButton>
  </>;
}

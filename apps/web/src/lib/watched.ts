import { useSyncExternalStore } from 'react';
import type { StageView } from '@aincrad/shared';

/**
 * How far the scene of a hunt has been played: the fight it is at, and the time within that fight. A fight is settled before it
 * is seen, so whatever counts beside the scene would say a creature is dead while it still stands. Null while no scene runs:
 * then everything that is settled counts.
 */
interface Seen { at: number; t: number }
let seen: Seen | null = null;
const readers = new Set<() => void>();
const show = (next: Seen | null) => { seen = next; readers.forEach((f) => f()); };
export const watched = {
  /** `at`: when the fight began (ISO); `t`: the last moment of it that was played, before its first one if left out */
  reach: (at: string, t = -1) => show({ at: Date.parse(at), t }),
  over: () => { if (seen) show(null); },
};

const subscribe = (f: () => void) => { readers.add(f); return () => { readers.delete(f); }; };
/** What the fights still to be seen have brought already. */
export function useUnseen(stage: StageView | null | undefined): { kills: number; xp: number; col: number } {
  const now = useSyncExternalStore(subscribe, () => seen), sum = { kills: 0, xp: 0, col: 0 };
  if (!now || !stage) return sum;
  for (const b of stage.bouts) {
    const at = Date.parse(b.at);
    if (at < now.at) continue;
    for (const e of b.ev) if (e.k === 'kill' && (at > now.at || e.t > now.t)) { sum.kills++; sum.xp += e.xp; sum.col += e.col; }
  }
  return sum;
}

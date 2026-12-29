import { BALANCE } from '@aincrad/game-data/public';

/**
 * The moment of a bout that came nearest to somebody's death (A62): what a player who was away is shown first. Pure and
 * public. The server picks the one bout of an absence by it, and the page that plays this bout tells it around the same moment.
 */
export interface ClosestMoment {
  /** fight time (ms) */
  t: number;
  /** whose moment it was: 0 = the character, i = companion i */
  who: number;
  /** the share of its HP the blow left it with */
  low: number;
  /** how near it was, for comparing bouts: `FATAL` for a death, below it for everything one walked away from */
  peril: number;
}

/** As much of a recorded bout as it takes, whether as the engine wrote it down or as the client is told it. */
export interface RecordedBout {
  h0: number;
  maxHp: number;
  party?: readonly { maxHp: number }[];
  ev: readonly { t: number; k: string }[];
}
type Blow = { dmg: number; h: number; tgt?: number; ah?: number };

const A = BALANCE.hunting.away;
/** the peril of a death: whatever is as near as this was one */
export const FATAL = 2;

/** Null where nobody was hurt: a walk, a rest, a fight without a scratch. */
export function closestMoment(b: RecordedBout): ClosestMoment | null {
  let best: ClosestMoment | null = null;
  const take = (t: number, who: number, low: number, peril: number) => {
    if (!best || peril > best.peril) best = { t, who, low, peril };
  };
  for (const e of b.ev) {
    if (e.k === 'mon' || e.k === 'flank') {
      const { dmg, h, tgt, ah } = e as unknown as Blow, max = tgt ? b.party?.[tgt - 1]?.maxHp : b.maxHp;
      if (!dmg || !max) continue;
      const low = Math.max(0, Math.min(1, (tgt ? ah ?? max : h) / max));
      take(e.t, tgt ?? 0, low, (1 - low) * (tgt ? A.companionWeight : 1));
    } else if (e.k === 'down') take(e.t, (e as unknown as { i: number }).i, 0, A.companionWeight);
    else if (e.k === 'dead') take(e.t, 0, 0, FATAL);
  }
  // Whoever needed a crystal to get out was in for it, whatever the bar said at that moment.
  if (b.ev.some((e) => e.k === 'crystal' && (e as unknown as { done: boolean }).done)) {
    const own = best && (best as ClosestMoment).who === 0 ? best as ClosestMoment : { t: b.ev.find((e) => e.k === 'crystal')!.t, who: 0, low: b.h0 / b.maxHp, peril: 1 - b.h0 / b.maxHp };
    if (own.peril < FATAL) return { ...own, peril: own.peril + A.crystalPeril };
  }
  return best;
}

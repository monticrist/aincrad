import type { ErrandDef, ErrandPay, ErrandVisit } from '@aincrad/game-data';
import type { HuntAccount } from './quests.ts';

/**
 * Errands (A49, docs/QUESTS.md). What one is after is counted as it lies in the pack: every hunt fills it, on whichever
 * ground and whether anybody is there or not, and nothing is lost by coming late. Only handing it over takes the player.
 */

/** how many there are of what, by item */
export type Pack = Readonly<Record<string, number>>;

/** how many full lots of an errand lie in the pack */
export const lotsIn = (wants: Pack, pack: Pack): number =>
  Math.min(...Object.entries(wants).map(([id, n]) => Math.floor((pack[id] ?? 0) / n)));

/** What so many lots are made of, or are repaid with. */
export const manyLots = (of: Pack, lots: number): Record<string, number> => Object.fromEntries(Object.entries(of).map(([id, n]) => [id, n * lots]));
export const payFor = ({ gives }: Pick<ErrandDef, 'gives'>, lots: number): ErrandPay =>
  ({ ...(gives.col && { col: gives.col * lots }), ...(gives.items && { items: manyLots(gives.items, lots) }) });

/**
 * When a hunt, or a part of one, brought the first full lot together: the end of the bout that did. Null if it has not, and
 * if there was one already. `before`: the pack as that part began, so that a hunt cut into parts tells of it once.
 */
export function filledAt(wants: Pack, before: Pack, hunt: Pick<HuntAccount, 'deeds' | 'from' | 'boutMs'>): number | null {
  if (lotsIn(wants, before) > 0) return null;
  const pack = { ...before };
  for (const { bout, drops } of hunt.deeds) {
    if (!drops) continue;
    for (const [id, n] of Object.entries(drops)) pack[id] = (pack[id] ?? 0) + n;
    if (lotsIn(wants, pack) > 0) return hunt.from + (bout + 1) * hunt.boutMs;
  }
  return null;
}

/** What is said on the visit after `made` of them. The last one is where it stays, however often one comes back. */
export const visitAfter = ({ visits }: Pick<ErrandDef, 'visits'>, made: number): ErrandVisit => visits[Math.min(made, visits.length - 1)]!;
/** Visits are remembered only as far as there is something new to say: nobody keeps a tally of favours. */
export const visitsMade = ({ visits }: Pick<ErrandDef, 'visits'>, made: number): number => Math.min(made + 1, visits.length);

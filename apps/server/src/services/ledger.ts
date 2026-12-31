import { sql } from 'drizzle-orm';
import type { Tx } from '../db/client.ts';
import { colLedger } from '../db/schema.ts';

/**
 * Where Col comes from and where it goes (docs/ECONOMY_REFERENCES.md). One line for a character, a day, a cause and a floor:
 * a hunt settles every few minutes, so what it earns is added up and not written down each time.
 *
 * Whoever changes `characters.col` says so here, in the same transaction and after that update: the row lock on the character
 * then also orders the lines, and for every character the lines add up to the balance (tested in ledger.api.test.ts).
 */
export const COL_CAUSES = {
  /** Col that comes into being */
  made: ['start', 'hunt', 'shop_sell', 'quest', 'errand', 'raid', 'bounty', 'chest'],
  /** Col that is gone for good */
  gone: ['shop_buy', 'enhance', 'learn', 'sow', 'hire', 'fee', 'cake', 'share', 'work', 'death'],
  /** from one player to another, or held for a bid; what a character had before there was a ledger */
  moved: ['trade', 'opening'],
} as const;
export type ColCause = (typeof COL_CAUSES)[keyof typeof COL_CAUSES][number];

export async function recordCol(tx: Tx, characterId: string, cause: ColCause, amount: number, at: Date, floor = 0) {
  if (!amount) return;
  await tx.insert(colLedger).values({ characterId, day: at.toISOString().slice(0, 10), cause, floor, amount, times: 1 }).onConflictDoUpdate({
    target: [colLedger.characterId, colLedger.day, colLedger.cause, colLedger.floor],
    set: { amount: sql`${colLedger.amount} + excluded.amount`, times: sql`${colLedger.times} + 1` },
  });
}

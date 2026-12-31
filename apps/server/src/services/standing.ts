import { desc, eq } from 'drizzle-orm';
import type { WorkStanding } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { worldSteps } from '../db/schema.ts';

/** The works of the towns that stand on a floor now (A85): what the last step written says of them, for that step never changes. */
export async function worksNow(db: Db | Tx, floor: number): Promise<readonly WorkStanding[]> {
  const [last] = await db.select({ state: worldSteps.state }).from(worldSteps).where(eq(worldSteps.floor, floor)).orderBy(desc(worldSteps.step)).limit(1);
  return last?.state.works ?? [];
}

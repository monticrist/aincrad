import { TOTAL_FLOORS } from '@aincrad/game-data';
import type { Db } from './client.ts';
import { worldFloors } from './schema.ts';

/** Idempotent: creates the 100 floors once. Floor 1 starts as the frontier. */
export async function seedWorld(db: Db): Promise<void> {
  const rows = Array.from({ length: TOTAL_FLOORS }, (_, i) => ({
    floor: i + 1,
    state: (i === 0 ? 'frontier' : 'locked') as 'frontier' | 'locked',
    openedAt: i === 0 ? new Date() : null,
  }));
  await db.insert(worldFloors).values(rows).onConflictDoNothing({ target: worldFloors.floor });
}

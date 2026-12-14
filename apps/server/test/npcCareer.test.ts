import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { eq } from 'drizzle-orm';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { npcCareers } from '../src/db/schema.ts';
import { readNpcCareer,settleNpcCareers } from '../src/services/npcCareer.ts';
let handle:Awaited<ReturnType<typeof openDb>>;
const start=new Date('2026-12-15T00:00:00Z');
beforeAll(async()=>{handle=await openDb('pglite://memory');await seedWorld(handle.db);});
afterAll(async()=>{await handle?.close();});
describe('NPC career storage',()=>{
  it('initializes once and settles a due slot exactly once across repeated calls',async()=>{
    const id=NPC_ADVENTURERS[0]!.id;
    expect(await settleNpcCareers(handle.db,start)).toBe(0);
    const before=await readNpcCareer(handle.db,id);
    expect(before?.steps).toBe(0);
    const due=new Date(start.getTime()+60000);
    expect(await settleNpcCareers(handle.db,due)).toBeGreaterThan(0);
    const after=await readNpcCareer(handle.db,id);
    expect(after?.steps).toBe(1);
    expect(await settleNpcCareers(handle.db,due)).toBe(0);
    expect(await readNpcCareer(handle.db,id)).toEqual(after);
    const [row]=await handle.db.select().from(npcCareers).where(eq(npcCareers.npcId,id));
    expect(row?.nextAt.getTime()).toBe(due.getTime()+60000);
  });
});

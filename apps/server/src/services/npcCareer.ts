import { and, eq, lte, ne } from 'drizzle-orm';
import { NPC_ADVENTURERS, getNpc, type NpcAdventurerDef } from '@aincrad/game-data';
import { advanceNpcCareer, createNpcCareer, NPC_CAREER_STEP_MS, npcStepMs, type NpcCareer } from '@aincrad/game-engine';
import type { Db, Tx } from '../db/client.ts';
import { npcCareers, parties, partyMembers, worldFloors } from '../db/schema.ts';

type CareerRow=typeof npcCareers.$inferSelect;
export async function readNpcCareers(db:Db|Tx):Promise<Map<string,NpcCareer>>{
  const rows=await db.select().from(npcCareers);
  return new Map(rows.map(r=>[r.npcId,r.career]));
}
export async function readNpcCareer(db:Db|Tx,id:string):Promise<NpcCareer|undefined>{
  const [r]=await db.select().from(npcCareers).where(eq(npcCareers.npcId,id));
  return r?.career;
}
export async function ensureNpcCareer(db:Db|Tx,n:NpcAdventurerDef,now:Date){
  await db.insert(npcCareers).values({npcId:n.id,career:createNpcCareer(n),updatedAt:now,
    nextAt:new Date(now.getTime()+NPC_CAREER_STEP_MS)}).onConflictDoNothing({target:npcCareers.npcId});
}
/** Hire and advancement use the same row lock, so an autonomous death cannot race with recruitment. */
export async function lockNpcCareer(tx:Tx,n:NpcAdventurerDef,now:Date):Promise<CareerRow>{
  await ensureNpcCareer(tx,n,now);
  const [row]=await tx.select().from(npcCareers).where(eq(npcCareers.npcId,n.id)).for('no key update');
  if(!row)throw Error('NPC career missing after initialization');
  return row;
}
export async function hiredNpcIds(db:Db|Tx):Promise<Set<string>>{
  const rows=await db.select({npcId:partyMembers.npcId}).from(partyMembers)
    .innerJoin(parties,eq(parties.id,partyMembers.partyId)).where(ne(parties.status,'disbanded'));
  return new Set(rows.map(r=>r.npcId).filter((id):id is string=>id!==null));
}
async function isHired(tx:Tx,id:string){
  const [row]=await tx.select({id:partyMembers.id}).from(partyMembers)
    .innerJoin(parties,eq(parties.id,partyMembers.partyId))
    .where(and(eq(partyMembers.npcId,id),ne(parties.status,'disbanded'))).limit(1);
  return !!row;
}
/** Independent of client traffic. One due slot per NPC per pass; downtime is not retroactively farmed.
 * The due check and write occur under one DB row lock, including the hired-state test.
 * Player-specific companion projections never write this career. */
export async function settleNpcCareers(db:Db,now:Date):Promise<number>{
  const open=await db.select({floor:worldFloors.floor}).from(worldFloors).where(ne(worldFloors.state,'locked'));
  const floors=new Set(open.map(r=>r.floor));
  const existing=new Set((await db.select({npcId:npcCareers.npcId}).from(npcCareers)).map(r=>r.npcId));
  for(const n of NPC_ADVENTURERS)if(floors.has(n.floor)&&!existing.has(n.id))await ensureNpcCareer(db,n,now);
  const due=await db.select({npcId:npcCareers.npcId}).from(npcCareers).where(lte(npcCareers.nextAt,now)).orderBy(npcCareers.nextAt).limit(32);
  let advanced=0;
  for(const {npcId} of due){
    const n=getNpc(npcId);
    if(!n||!floors.has(n.floor))continue;
    const count=await db.transaction(async tx=>{
      const row=await lockNpcCareer(tx,n,now);
      if(row.nextAt.getTime()>now.getTime())return 0;
      const paused=row.career.activity==='dead'||await isHired(tx,npcId);
      const career=paused?row.career:advanceNpcCareer(row.career,n);
      await tx.update(npcCareers).set({career,updatedAt:now,
        // at home there is nothing to work out: the next step comes when it goes out again
        nextAt:new Date(now.getTime()+(paused?NPC_CAREER_STEP_MS:npcStepMs(career)))})
        .where(eq(npcCareers.npcId,npcId));
      return paused?0:1;
    });
    advanced+=count;
  }
  return advanced;
}

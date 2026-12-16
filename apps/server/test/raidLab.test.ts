import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { raidLabSchema, simulateRaidLab } from '../src/services/raidLab.ts';
import { raidLabRoutes } from '../src/routes/raidLab.ts';
describe('isolated raid lab',()=>{
  it('defaults to 48 allies, verified knowledge and chain, with bounded input',()=>{
    const d=raidLabSchema.parse({});
    expect(d).toMatchObject({parties:8,members:6,knowledge:'verified',strategy:'chain'});
    expect(raidLabSchema.safeParse({parties:9}).success).toBe(false);
    expect(raidLabSchema.safeParse({members:7}).success).toBe(false);
    expect(raidLabSchema.safeParse({parties:1,orders:[{issuedTick:1,partyId:'H',kind:'withdraw'}]}).success).toBe(false);
  });
  it('replays the same seed and real operations without persisted state',()=>{
    const input=raidLabSchema.parse({parties:2,members:3,seed:9});
    const a=simulateRaidLab(input),b=simulateRaidLab(input);
    expect(a).toEqual(b);
    expect(a.metrics.allies).toBe(6);
    expect(a.operationEnabled).toBe(true);
    expect(a.view.frames.length).toBeGreaterThan(1);
    expect(a.view.events.some(e=>e.k==='mission')).toBe(true);
  },60000);
  it('builds a maximum roster and reports actual body radii',()=>{
    const a=simulateRaidLab(raidLabSchema.parse({seed:9}));
    expect(a.metrics.allies).toBe(48);
    expect(a.view.raid?.parties).toHaveLength(8);
    expect(a.view.units.every(u=>a.debug[u.id]!.radius>0)).toBe(true);
  },60000);
  it('does not register the route in production or without dev login',async()=>{
    for(const config of [{NODE_ENV:'production' as const,devLoginEnabled:true},{NODE_ENV:'development' as const,devLoginEnabled:false}]){
      const app=Fastify();raidLabRoutes(app,config);
      expect((await app.inject({method:'POST',url:'/api/dev/raid-lab/run',payload:{}})).statusCode).toBe(404);
      await app.close();
    }
  });
});

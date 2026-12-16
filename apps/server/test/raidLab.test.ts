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
  it('Stage 3 review settings: stepped replay equals runCombat, 1.6 drops the support reach exception, duel has no operation',()=>{
    const duel=simulateRaidLab(raidLabSchema.parse({parties:1,members:2,sentinels:false,rules:'combat-1.6',field:'60x40',loadout:'novice',seed:4}));
    expect(duel.rulesVersion).toBe('combat-1.6');
    expect(duel.operationEnabled).toBe(false);
    expect(duel.view.field).toEqual({w:60,h:40});
    expect(duel.view.units.filter(u=>u.side==='enemy')).toHaveLength(1);
    expect(duel.view.units.find(u=>u.boss)?.body).toBeGreaterThan(1);
    expect(duel.intents.length).toBeGreaterThan(0);
    expect(duel.spatial.contactBeyondPct).toBe(0);
    const p6=raidLabSchema.parse({parties:1,members:6,seed:3,rules:'combat-1.6'});
    const r=simulateRaidLab(p6);
    expect(Object.values(r.debug).some(d=>d.supportException)).toBe(false);
    expect(simulateRaidLab(p6)).toEqual(r);
    const old=simulateRaidLab(raidLabSchema.parse({parties:1,members:6,seed:3}));
    expect(old.rulesVersion).toBe('combat-1.5');
    expect(Object.values(old.debug).some(d=>d.supportException)).toBe(true);
  },60000);
  it('does not register the route in production or without dev login',async()=>{
    for(const config of [{NODE_ENV:'production' as const,devLoginEnabled:true},{NODE_ENV:'development' as const,devLoginEnabled:false}]){
      const app=Fastify();raidLabRoutes(app,config);
      expect((await app.inject({method:'POST',url:'/api/dev/raid-lab/run',payload:{}})).statusCode).toBe(404);
      await app.close();
    }
  });
});

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { raidLabSchema, simulateRaidLab } from '../src/services/raidLab.ts';
import { raidLabRoutes } from '../src/routes/raidLab.ts';
describe('isolated raid lab',()=>{
  it('uses the personal crystal policy and exposes the two-second cast and completed escape',()=>{
    const run=simulateRaidLab(raidLabSchema.parse({parties:1,members:2,seed:7,rules:'combat-1.9',
      crystalAt:null,crystalOverrides:{'A-p1':100}}));
    expect(run.view.events.filter(e=>e.k==='crystal')).toEqual([expect.objectContaining({u:'A-p1',t:0,until:20,res:'hp'})]);
    expect(run.view.events.find(e=>e.k==='teleport')).toMatchObject({u:'A-p1',t:20});
    expect(run.metrics).toMatchObject({crystalsUsed:1,teleports:1});
    expect(raidLabSchema.safeParse({crystalOverrides:{'A-p1':101}}).success).toBe(false);
  });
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
  it('Stage 4 (combat-1.7): controlled experiments replay deterministically and show what a viewer may see',()=>{
    expect(raidLabSchema.safeParse({rules:'combat-1.7',scenario:'nope'}).success).toBe(false);
    const input=raidLabSchema.parse({rules:'combat-1.7',scenario:'counter',seed:5});
    const a=simulateRaidLab(input),b=simulateRaidLab(input);
    expect(a).toEqual(b);
    expect(a.rulesVersion).toBe('combat-1.7');
    expect(a.operationEnabled).toBe(false);
    expect(a.metrics).toMatchObject({clashFull:1,windows:1});
    // the warning carries the weapon's path; the clash result is shown, its ratio and timing error are not
    const tg=a.view.events.find(e=>e.k==='telegraph');
    expect(tg?.traj).toMatchObject({kind:'sweepRL'});
    const clash=a.view.events.find(e=>e.k==='clash')!;
    expect(clash).toMatchObject({res:'full'});
    expect(Object.keys(clash)).not.toContain('ratio');
    expect(Object.keys(clash)).not.toContain('errMs');
    // the vulnerability is visible, its length is not (the 'steady' event marks its end)
    const v=a.view.events.find(e=>e.k==='vulnerable')!;
    expect(v.until).toBeUndefined();
    expect(a.view.events.some(e=>e.k==='steady')).toBe(true);
    // a scenario is ignored under older rules (the ordinary raid room runs)
    const old=simulateRaidLab(raidLabSchema.parse({rules:'combat-1.6',scenario:'counter',parties:1,members:2,sentinels:false,seed:5}));
    expect(old.view.events.some(e=>e.k==='telegraph'&&e.traj)).toBe(false);
  });
  it('combat-1.8: assault experiments replay deterministically with technique spaces; the view masks enemy timing',()=>{
    const input=raidLabSchema.parse({rules:'combat-1.8',scenario:'assaultE',seed:2});
    const a=simulateRaidLab(input),b=simulateRaidLab(input);
    expect(a).toEqual(b);
    expect(a.rulesVersion).toBe('combat-1.8');
    expect(a.assault!.length).toBeGreaterThan(0);
    expect(a.assault!.every(x=>x.from<=x.to&&(x.state==='tentative'||x.state==='committed'))).toBe(true);
    const ev=a.view.events;
    expect(ev.some(e=>e.k==='prep'&&e.held)).toBe(true);
    expect(ev.some(e=>e.k==='commit'&&e.until!==undefined)).toBe(true);
    expect(a.metrics.assaultPrepared).toBeGreaterThan(0);
    // a 1.7 scenario under 1.8 rules (and the reverse) falls back to the raid room
    expect(simulateRaidLab(raidLabSchema.parse({rules:'combat-1.8',scenario:'counter',parties:1,members:2,sentinels:false,seed:5})).view.units.filter(u=>u.side==='ally').length).toBe(2);
    expect(simulateRaidLab(raidLabSchema.parse({rules:'combat-1.7',scenario:'assaultA',parties:1,members:2,sentinels:false,seed:5})).assault).toBeUndefined();
  });
  it('combat-1.9: the calibrated raid room runs deterministically and keeps the 1.8 lab instruments',()=>{
    const input=raidLabSchema.parse({rules:'combat-1.9',parties:2,members:6,seed:3});
    const a=simulateRaidLab(input),b=simulateRaidLab(input);
    expect(a).toEqual(b);
    expect(a.rulesVersion).toBe('combat-1.9');
    expect(a.assault).toBeDefined();
    expect(a.metrics.contacts).toBeGreaterThan(0);
  });
  it('does not register the route in production or without dev login',async()=>{
    for(const config of [{NODE_ENV:'production' as const,devLoginEnabled:true},{NODE_ENV:'development' as const,devLoginEnabled:false}]){
      const app=Fastify();raidLabRoutes(app,config);
      expect((await app.inject({method:'POST',url:'/api/dev/raid-lab/run',payload:{}})).statusCode).toBe(404);
      await app.close();
    }
  });
});

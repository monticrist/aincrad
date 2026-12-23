import { describe, expect, it } from 'vitest';
import { bossRaid, DEFAULT_POLICY, huntInTurns, npcAlly, PARTY6, runCombat, simulateHunting, type Command } from '@aincrad/game-engine';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { indexActions, readBouts, type StageView } from '@aincrad/shared';
import { raid } from '../../../packages/game-engine/test/combat.helpers.ts';
import { area, makeState, NO_POLICY } from '../../../packages/game-engine/test/hunting-helpers.ts';
import { PlaybackBuffer, restRise, scheduleBout } from '../../web/src/components/game/playback.ts';
import { formationAt } from '../../web/src/components/game/combatMotion.ts';
import { mockPacket, scenarios, type Scenario } from '../../web/src/lab/mockServer.ts';
import { EncounterCache } from '../src/services/encounterCache.ts';
import { inTurns } from '../src/turns.ts';

const packet = (id:Scenario):StageView=>JSON.parse(mockPacket(id,{foe:'F',partner:'P',skill:'S',move:'M'}));
const west = area('f1-west-field');
describe('resolved field protocol',()=>{
  it('replays every packet without mutations, including simultaneous events and old saves',()=>{
    for (const id of scenarios) {
      const p=packet(id), before=structuredClone(p);
      const bout=readBouts(p)[0]!;
      expect(bout.ev.map(e=>e.t)).toEqual(bout.ev.map(e=>e.t).sort((a,b)=>a-b));
      expect(indexActions(bout.ev)).toEqual(bout.ev);
      const run=()=>scheduleBout(bout,p.boutMs,0);
      expect(run()).toEqual(run());
      expect(p).toEqual(before);
      expect(readBouts({...p,version:undefined})[0]!.ev).toEqual(bout.ev);
    }
    expect(()=>readBouts({...packet('cut'),version:2} as unknown as StageView)).toThrow();
  });
  it('groups multi-impact actions, follows a resolved relay and never creates a cover or cut strike',()=>{
    const plan=(id:Scenario)=>scheduleBout(packet(id).bouts[0]!,15000,0);
    const hits=plan('multi').bout.ev.filter(e=>e.k==='hit');
    expect(hits.map(e=>e.action)).toEqual([1,1,1,1]);
    expect(plan('cut').motion.hunters[0]).toEqual([]);
    expect(plan('relay').bout.ev.at(5)?.link).toBe(4);
    const cover=plan('cover');
    expect(cover.motion.hunters.flat()).toEqual([]);
    const positions=formationAt(cover.motion,cover.end,i=>({x:i,y:0}));
    expect(positions.map(p=>p.at.x)).toEqual([3,0]);
  });
  it('de-duplicates reconnects and limits the queue even when the only fight is old',()=>{
    const buffer=new PlaybackBuffer(), p=packet('relay');
    const many={...p,bouts:Array.from({length:8},(_,i)=>({...p.bouts[0]!,at:new Date(i*15000).toISOString(),ev:i?[]:p.bouts[0]!.ev}))};
    buffer.append(many); buffer.append(many);
    expect(buffer.length).toBe(2);
    expect(buffer.append({...p,bouts:[{...p.bouts[0]!,at:new Date(30*15000).toISOString()}]})).toBe(true);
    expect(buffer.length).toBe(1);
  });
  it('shows a resting hunter resting, not the fight before it (A48)',()=>{
    const at=(i:number)=>new Date(i*15000).toISOString();
    const fight=packet('solo').bouts[0]!, rest=packet('hide').bouts[0]!, quiet={...fight,ev:[]};
    const opened=(...bouts:typeof fight[])=>{
      const buffer=new PlaybackBuffer(), order:string[]=[];
      buffer.append({...packet('solo'),bouts:bouts.map((b,i)=>({...b,at:at(i)}))});
      for(let b=buffer.shift();b;b=buffer.shift()) order.push(b.ev[0]?.k??'quiet');
      return order;
    };
    expect(opened(fight,rest,rest)).toEqual(['camp']);
    expect(opened(fight,rest,quiet)).toEqual(['enc','quiet']);

    // The scene stands from the first moment, stays long enough to be seen, and gives way to the next round of the rest.
    const plan=scheduleBout(rest,15000,0);
    expect(plan.times).toEqual([0,0]);
    expect(plan.end).toBeGreaterThanOrEqual(4000);
    expect(plan.end).toBeLessThan(15000);
    expect(restRise(rest,15000)).toBeGreaterThan(plan.end);
    // Whoever finds the hunter comes into a rest that has been seen, and the fight then runs as usual.
    const found=scheduleBout(packet('found').bouts[0]!,15000,0), alone=scheduleBout(fight,15000,0);
    const met=found.bout.ev.findIndex(e=>e.k==='enc');
    expect(found.times.slice(0,met)).toEqual([0,0]);
    expect(found.times[met]).toBeGreaterThan(1500);
    expect(restRise(found.bout,15000)).toBeLessThanOrEqual(found.times[met]!);
    expect(found.times[met+1]!-found.times[met]!).toBeCloseTo(alone.times[1]!-alone.times[0]!);
  });
});

describe('settlement boundaries',()=>{
  it('carries actual formation, confidence and supplies across offline partitions',()=>{
    const state=makeState({armorDef:80,weapon:'ironSword',prof:220});
    state.knowledgeCounts={}; state.knowledge={};
    state.party={role:'striker',allies:NPC_ADVENTURERS.slice(0,2).map(npc=>npcAlly(npc))};
    const policy={...NO_POLICY,rest:'full',switch:'mutual'} as const;
    const full=simulateHunting(state,west,policy,48,52,{traceBouts:48});
    expect(full.switches).toBeGreaterThan(0);
    let s=state,seed=52;
    for(const n of [1,3,8,1,35]){
      const part=simulateHunting(s,west,policy,n,seed);
      s=part.state;seed=part.rngState;
      if(part.outcome!=='continue')break;
    }
    expect(seed).toBe(full.rngState);
    expect(s).toEqual(full.state);
    for(const [i,b] of full.trace.entries()){
      const slots=b.slots!.slice();
      for(const e of b.ev)if(e.k==='switch')[slots[e.from],slots[e.to]]=[slots[e.to]!,slots[e.from]!];
      expect(full.trace[i+1]?.slots??s.formation?.slots).toEqual(slots);
    }
  });
  it('settles a night in turns, with others served in between, exactly as in one go',async()=>{
    const state=makeState({armorDef:80,weapon:'ironSword',prof:220});
    state.party={role:'striker',allies:NPC_ADVENTURERS.slice(0,5).map(npc=>npcAlly(npc))};
    const hunt=[state,west,{...DEFAULT_POLICY,rest:'full'},1920,77,{traceBouts:4,deeds:true}] as const;
    let turns=0; const spin=setInterval(()=>{turns++;},0);
    const night=await inTurns(huntInTurns(...hunt),5);
    clearInterval(spin);
    expect(night.boutsUsed).toBeGreaterThan(200);
    expect(turns).toBeGreaterThan(5);
    expect(night).toEqual(simulateHunting(...hunt));
  });
  it('stops at lethal contact even for an eight-hour request without any subsequent practice or loot',()=>{
    const state=makeState({potions:0});
    const field={...west,surroundChance:1,encounterChance:1};
    // A composed character may still flee such orders (Phase 12): take the first fixed seed that ends in death.
    const seed=[7,...Array.from({length:64},(_,i)=>100+i)].find(x=>simulateHunting(state,field,{...DEFAULT_POLICY,...NO_POLICY},1920,x).outcome==='dead')!;
    const run=(n:number)=>simulateHunting(state,field,{...DEFAULT_POLICY,...NO_POLICY},n,seed,{traceBouts:2});
    const r=run(1920);
    expect(r.outcome).toBe('dead');
    expect(r).toEqual(run(r.boutsUsed));
    expect(r.trace.at(-1)!.ev.at(-1)).toMatchObject({k:'dead',t:r.deathMs});
    expect(r.boutsUsed).toBeLessThan(1920);
  });
  it('shares one encounter across readers, never changes a prior view and can recover from eviction',()=>{
    const cache=new EncounterCache(1);
    const init=raid('f1-boss',4,{level:9,seed:3});
    const first=cache.read('a',init,[],125);
    const second=cache.read('a',init,[],225);
    expect(cache.read('a',init,[],225)).toBe(second);
    expect(first.state.tick).toBe(125);
    expect(second).toEqual(runCombat(init,[],225,10));
    cache.read('b',init,[],20);
    expect(cache.read('a',init,[],225)).toEqual(second);
  });
  it('continues a battle through a new order, and catches up in steps, exactly as one replay from the start',async()=>{
    const init=bossRaid({parties:2,npcs:PARTY6,seed:3,rules:'combat-1.9'});
    const order={kind:'order',atTick:300,seq:1,issuerAccountId:'x',issuerRole:'raid',partyId:'B',order:{kind:'move',destination:{kind:'zone',zoneId:'rally'}},requestId:'r1'} as Command;
    const cache=new EncounterCache(2);
    cache.read('a',init,[],290);
    const continued=cache.read('a',init,[order],420);
    const whole=runCombat(init,[order],420,10);
    expect(whole.events).not.toEqual(runCombat(init,[],420,10).events);
    expect(continued).toEqual(whole);
    // an order reaching back into what was simulated (never issued by the server) is replayed, not ignored
    expect(cache.read('a',init,[{...order,atTick:200}],420)).toEqual(runCombat(init,[{...order,atTick:200}],420,10));
    // a cold catch-up lets other work run in between
    const cold=new EncounterCache(2);
    let turns=0; const spin=setInterval(()=>{turns++;},0);
    await Promise.all([cold.catchUp('a',init,[order],420),cold.catchUp('a',init,[order],420)]);
    clearInterval(spin);
    expect(turns).toBeGreaterThan(3);
    expect(cold.read('a',init,[order],420)).toEqual(whole);
  });
  it('answers late readers and late orders from the last seconds, never by fighting the battle again',async()=>{
    const init=bossRaid({parties:3,npcs:PARTY6,seed:5,rules:'combat-1.9'});
    const cache=new EncounterCache();
    const orders:Command[]=[];
    await cache.catchUp('a',init,orders,600);
    expect(cache.worked).toBe(600);
    // three viewers a second, one of them always answered after somebody who asked later; now and then an order that takes
    // effect at a tick the others have already seen
    for(let tick=600;tick<900;tick+=10){
      cache.read('a',init,[...orders],tick+4);
      cache.read('a',init,[...orders],tick+8);
      if(tick%50===0) orders.push({atTick:tick+3,seq:orders.length+1,issuerAccountId:'x',scope:{kind:'party',partyId:'A'},category:'formation',directiveId:tick%100?'spread':'tight'} as Command);
      const late=cache.read('a',init,[...orders],tick+2);
      expect(late.state.tick).toBe(tick+2);
    }
    const now=cache.read('a',init,orders,900);
    expect(now).toEqual(runCombat(init,orders,900,10));
    expect(now.events.filter(e=>e.k==='tactic').length).toBe(orders.length);
    expect(cache.worked).toBeLessThan(2000);
    // somebody held up for a minute is shown the battle as it is known, not made to wait for all of it once more
    const before=cache.worked;
    expect(cache.read('a',init,[],5).state.tick).toBeGreaterThan(5);
    expect(cache.worked).toBe(before);
    // of battles that are over only the last few are kept
    const small=new EncounterCache(16,1), short={...init,maxTicks:40};
    for(const id of ['x','y']) expect(small.read(id,short,[],40).state.outcome).toBe('timeout');
    const twice=small.worked;
    small.read('y',short,[],40);
    expect(small.worked).toBe(twice);
    small.read('x',short,[],40);
    expect(small.worked).toBe(twice+40);
  });
});

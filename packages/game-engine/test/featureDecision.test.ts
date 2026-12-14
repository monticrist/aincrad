import { describe, expect, it } from 'vitest';
import type { FeatureId } from '@aincrad/shared';
import { chooseSituationalTechnique, observationHoldMs, preferPartyCandidate, wantsReactiveCounter, simulateHunting, DEFAULT_POLICY, npcAlly } from '../src/index.ts';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

const quick={id:'quick',startupMs:250,power:1};
const heavy={id:'heavy',startupMs:1100,power:3};
const options=[
  {skill:quick,allowed:true,safe:true,affinity:'unknown' as const,read:false},
  {skill:heavy,allowed:true,safe:false,affinity:'unknown' as const,read:false},
];

describe('contextual feature decisions',()=>{
  it('chooses a safe alternative for balanced and opportunistic orders even with a heavy preference',()=>{
    expect(chooseSituationalTechnique(options,['heavyHitter'],'balanced')?.id).toBe('quick');
    expect(chooseSituationalTechnique(options,['heavyHitter'],'opportunistic')?.id).toBe('quick');
    expect(chooseSituationalTechnique(options,['heavyHitter'],'aggressive')?.id).toBe('heavy');
    expect(chooseSituationalTechnique(options,['heavyHitter'],'none')).toBeUndefined();
    expect(chooseSituationalTechnique(options.map(x=>({...x,allowed:false})),['heavyHitter'],'balanced')).toBeUndefined();
  });
  it('prioritizes actual observed affinity, avoids read skills and diversifies from the last actual action',()=>{
    const safe=options.map(x=>({...x,safe:true}));
    expect(chooseSituationalTechnique(safe,['unorthodox'],'balanced',heavy.id,heavy.id)?.id).toBe('quick');
    expect(chooseSituationalTechnique(safe.map(x=>({...x,read:x.skill.id==='quick'})),['counterattacker'],'balanced')?.id).toBe('heavy');
    expect(chooseSituationalTechnique([{...safe[0]!,affinity:'resist'},{...safe[1]!,affinity:'weak'}],['counterattacker'],'balanced')?.id).toBe('heavy');
    expect(chooseSituationalTechnique([{...safe[0]!,allowed:false},safe[1]!],['counterattacker'],'balanced')?.id).toBe('heavy');
  });
  it('never holds without a visible imminent targeted cue or above the bounded duration',()=>{
    const base={features:['opportunist'] as FeatureId[],mode:'balanced' as const,now:250,deadline:900,tickMs:250,
      visible:true,targeted:true,alreadyHeld:false,constrained:false,safeTechnique:false};
    expect(observationHoldMs(base)).toBe(1000);
    for(const override of [{visible:false},{targeted:false},{alreadyHeld:true},{constrained:true},{safeTechnique:true},{deadline:10000},{deadline:0},{mode:'aggressive' as const},{mode:'none' as const},{features:['firstStrike'] as FeatureId[]}])
      expect(observationHoldMs({...base,...override})).toBe(0);
  });
  it('respects explicit interrupt preference',()=>{
    expect(wantsReactiveCounter(['counterattacker'],undefined)).toBe(true);
    expect(wantsReactiveCounter(['counterattacker'],false)).toBe(false);
    expect(wantsReactiveCounter(['heavyHitter'],undefined)).toBe(false);
    expect(wantsReactiveCounter(['heavyHitter'],true)).toBe(true);
  });
  it('ranks only eligible party candidates and never inserts an unavailable protector',()=>{
    const feats:Record<string,FeatureId[]>={a:['switchLover'],b:['protector'],c:['selfless']};
    expect(preferPartyCandidate(['a','b'],x=>feats[x],'cover')).toEqual(['b','a']);
    expect(preferPartyCandidate(['b','a'],x=>feats[x],'switch')).toEqual(['a','b']);
    expect(preferPartyCandidate(['a'],x=>feats[x],'cover')).toEqual(['a']);
    expect(preferPartyCandidate([],x=>feats[x],'cover')).toEqual([]);
  });
  it('keeps fixed NPC orders distinct from autonomous defaults',()=>{
    const n=NPC_ADVENTURERS[0]!;
    const auto=npcAlly(n);
    const manual=npcAlly(n,{delayMs:250,steps:['basic','basic']});
    expect(auto.features?.length).toBe(2);
    expect(manual.features).toBeUndefined();
    expect(manual.chain).toEqual(['basic','basic']);
    expect(manual.delayMs).toBe(250);
  });
  it('preserves trace-independent settlement and explicit no-skill orders with traits',()=>{
    const initial={...makeState({prof:600,armorDef:30}),features:['counterattacker','analyst'] as FeatureId[]};
    const field={...area('f1-west-field'),encounterChance:1,surroundChance:0,
      spawns:[{monsterId:'ruinKoboldTrooper',weight:1}]};
    const traced=simulateHunting(initial,field,DEFAULT_POLICY,8,29,{traceBouts:8});
    const plain=simulateHunting(initial,field,DEFAULT_POLICY,8,29);
    expect(traced.state).toEqual(plain.state);
    expect(traced.rngState).toBe(plain.rngState);
    const none=simulateHunting(initial,field,{...NO_POLICY,swordSkills:'none',interrupt:true},3,29,{traceBouts:3});
    expect(none.trace.flatMap(b=>b.ev).some(e=>e.k==='act'&&e.a==='skill'&&!e.i)).toBe(false);
    expect(initial.familiarity).toEqual({patterns:{},weapons:{}});
  });
});

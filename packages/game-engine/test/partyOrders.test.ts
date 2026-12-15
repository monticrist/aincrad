import { describe,expect,it } from 'vitest';
import { canUsePartyOrder,effectivePartyOrder,huntingPolicySchema } from '@aincrad/shared';
import { DEFAULT_POLICY,simulateHunting,npcAlly } from '../src/index.ts';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { area,makeState,NO_POLICY } from './hunting-helpers.ts';
const progress=(value:number)=>({value,encounters:100});
describe('conditional leadership',()=>{
  it('requires server leader authority and demonstrated mastery',()=>{
    expect(effectivePartyOrder('relayReady',undefined,true)).toBe('formation');
    expect(effectivePartyOrder('relayReady',{leadership:progress(3)},false)).toBe('formation');
    expect(effectivePartyOrder('relayReady',{leadership:progress(1)},true)).toBe('relayReady');
    expect(canUsePartyOrder('coverHealthy',{leadership:progress(1.99)},true)).toBe(false);
    expect(canUsePartyOrder('adaptive',{leadership:progress(3)},true)).toBe(false);
    expect(effectivePartyOrder('adaptive',{leadership:progress(3),tacticalPlanning:progress(1)},true)).toBe('adaptive');
  });
  it('records leadership only for the actual party leader when a Switch occurs',()=>{
    const initial=makeState({level:6,prof:160,weapon:'ironSword',armorDef:15,potions:20});
    const allies=NPC_ADVENTURERS.slice(0,2).map(n=>npcAlly(n));
    const field={...area('f1-labyrinth-outskirts'),encounterChance:1,surroundChance:0};
    let witnessed=false;
    for(let seed=1;seed<=24&&!witnessed;seed++){
      const run=(leader:boolean)=>simulateHunting({...initial,party:{leader,role:'striker',allies}},field,NO_POLICY,8,seed);
      const leader=run(true);
      if(!leader.switches)continue;
      witnessed=true;
      expect(leader.state.familiarity.abilityPractice?.leadership?.value??0).toBeGreaterThan(0);
      expect(run(false).state.familiarity.abilityPractice?.leadership).toBeUndefined();
    }
    expect(witnessed).toBe(true);
  });
  it('validates only known orders and retains old policy compatibility',()=>{
    expect(huntingPolicySchema.parse(DEFAULT_POLICY).partyOrder).toBeUndefined();
    expect(huntingPolicySchema.parse({...DEFAULT_POLICY,partyOrder:'adaptive'}).partyOrder).toBe('adaptive');
    expect(huntingPolicySchema.safeParse({...DEFAULT_POLICY,partyOrder:'overrideConsent'}).success).toBe(false);
  });
});

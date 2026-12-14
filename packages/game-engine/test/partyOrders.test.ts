import { describe,expect,it } from 'vitest';
import { canUsePartyOrder,effectivePartyOrder,huntingPolicySchema } from '@aincrad/shared';
import { DEFAULT_POLICY } from '../src/index.ts';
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
  it('validates only known orders and retains old policy compatibility',()=>{
    expect(huntingPolicySchema.parse(DEFAULT_POLICY).partyOrder).toBeUndefined();
    expect(huntingPolicySchema.parse({...DEFAULT_POLICY,partyOrder:'adaptive'}).partyOrder).toBe('adaptive');
    expect(huntingPolicySchema.safeParse({...DEFAULT_POLICY,partyOrder:'overrideConsent'}).success).toBe(false);
  });
});

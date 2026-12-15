import { describe,expect,it } from 'vitest';
import type { FeatureHistory,FeatureId } from '@aincrad/shared';
import { evolveFeatures,characterFeatures,simulateHunting,DEFAULT_POLICY } from '../src/index.ts';
import { makeState,area } from './hunting-helpers.ts';
describe('earned features',()=>{
  it('credits each kind once per encounter and ignores invalid opportunity weight',()=>{
    const current:FeatureId[]=['quickFinish','analyst'];
    expect(evolveFeatures(current,undefined,['deflector','deflector'],1).history?.evidence.deflector).toBe(1);
    expect(evolveFeatures(current,undefined,['deflector'],0).history).toBeUndefined();
    expect(evolveFeatures(current,undefined,['deflector'],NaN).history).toBeUndefined();
  });
  it('acquires a feature from repeated actual evidence without rerolling innate traits',()=>{
    let history:FeatureHistory|undefined;
    let f:FeatureId[]=['quickFinish','analyst'];
    for(let i=0;i<18;i++){
      const r=evolveFeatures(f,history,['deflector'],1);f=r.features;history=r.history;
    }
    expect(f).toEqual(['quickFinish','analyst','deflector']);
    expect(history?.acquired).toEqual(['deflector']);
    expect(evolveFeatures(['firstStrike','analyst'],undefined,['counterattacker'],1).history).toBeUndefined();
  });
  it('allows replacing an acquired feature only with stronger sustained evidence',()=>{
    const previous:FeatureHistory={acquired:['deflector','opportunist'],evidence:{dancer:35},changes:[]};
    const r=evolveFeatures(['quickFinish','analyst','deflector','opportunist'],previous,['dancer'],1);
    expect(r.replaced).toBe('deflector');
    expect(r.features).toEqual(['quickFinish','analyst','opportunist','dancer']);
    expect(previous.acquired).toEqual(['deflector','opportunist']);
    expect(r.history?.evidence).toEqual({});
    const seed=123;
    const innate=characterFeatures(seed);
    expect(characterFeatures(seed,{acquired:[],evidence:{},changes:[]})).toEqual(innate);
  });
  it('settles actual field evidence identically with and without traces',()=>{
    const initial={...makeState({prof:600,armorDef:30}),features:['quickFinish','analyst'] as FeatureId[]};
    const field={...area('f1-west-field'),encounterChance:1,surroundChance:0};
    const a=simulateHunting(initial,field,DEFAULT_POLICY,40,24);
    const b=simulateHunting(initial,field,DEFAULT_POLICY,40,24,{traceBouts:40});
    expect(a.state.familiarity.featureHistory).toEqual(b.state.familiarity.featureHistory);
    expect(a.state.features).toEqual(b.state.features);
    expect(initial.familiarity.featureHistory).toBeUndefined();
  });
});

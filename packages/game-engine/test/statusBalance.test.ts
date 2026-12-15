import { describe,expect,it } from 'vitest';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { STATUS_IDS,STATUS_DEFINITIONS,type FeatureId } from '@aincrad/shared';
import { createNpcCareer,advanceNpcCareer,simulateHunting,DEFAULT_POLICY,compatibleFeatures,deriveSeed } from '../src/index.ts';
import { makeState,area } from './hunting-helpers.ts';

describe('long horizon status invariants',()=>{
  it('keeps the revised catalog at 30, with 26 active capacities and no combat outcome rows',()=>{
    expect(STATUS_IDS).toHaveLength(30);
    expect(STATUS_IDS.filter(id=>STATUS_DEFINITIONS[id].source.kind!=='planned')).toHaveLength(26);
    for(const id of ['accuracy','parrying','guarding','evasion','attackPower','defense'])expect(STATUS_IDS).not.toContain(id);
  });
  it('maintains bounded resources, skill levels and compatible traits across long autonomous careers',()=>{
    for(const n of NPC_ADVENTURERS){
      let c=createNpcCareer(n);
      for(let i=0;i<180&&c.activity!=='dead';i++)c=advanceNpcCareer(c,n);
      expect(c.hunt.hp).toBeGreaterThanOrEqual(0);
      expect(c.hunt.hp).toBeLessThanOrEqual(c.hunt.maxHp);
      expect(c.hunt.level).toBeGreaterThanOrEqual(n.level);
      expect(c.hunt.weaponSkill?.proficiency).toBeGreaterThanOrEqual(n.proficiency);
      expect(c.hunt.weaponSkill?.proficiency).toBeLessThanOrEqual(1000);
      expect(c.col).toBeGreaterThanOrEqual(0);
      expect(c.hunt.potions).toBeGreaterThanOrEqual(0);
      const f=c.hunt.features??[];
      expect(f.length).toBeLessThanOrEqual(4);
      f.forEach((a,i)=>f.slice(i+1).forEach(b=>expect(compatibleFeatures(a,b)).toBe(true)));
      if(c.activity==='dead')expect(advanceNpcCareer(c,n)).toEqual(c);
    }
  });
  it('keeps trait-dependent settlements deterministic and never bypasses a no-skill order',()=>{
    const f:FeatureId[][]=[['counterattacker','analyst'],['heavyHitter','rival'],['survivalist','cautious']];
    const field={...area('f1-west-field'),encounterChance:1};
    for(const features of f)for(let seed=1;seed<=4;seed++){
      const initial={...makeState({prof:200,potions:5}),features};
      const policy={...DEFAULT_POLICY,swordSkills:'none' as const,interrupt:true};
      const rng=deriveSeed(81,seed);
      const a=simulateHunting(initial,field,policy,12,rng);
      const b=simulateHunting(initial,field,policy,12,rng,{traceBouts:12});
      expect(a.state).toEqual(b.state);
      expect(a.rngState).toBe(b.rngState);
      expect(b.trace.flatMap(x=>x.ev).some(e=>e.k==='act'&&e.a==='skill'&&!e.i)).toBe(false);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { FEATURES, FEATURE_IDS, STATUS_IDS, STATUS_DEFINITIONS, type GrowthPackage, type FeatureId } from '@aincrad/shared';
import { NPC_ADVENTURERS, ITEMS } from '@aincrad/game-data';
import { adventurer, characterFeatures, compatibleFeatures, chooseFeatureGrowth, preferredTechnique, featureDefersUnsafeCadence, baseDamage, attackIntervalMs, parryRating, guardActionRating, startingAttributes, Rng, simulateHunting } from '../src/index.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';

describe('status V2 and character features', () => {
  it('has 30 distinct broad statuses and 43 stable feature definitions', () => {
    expect(STATUS_IDS).toHaveLength(30);
    expect(new Set(STATUS_IDS).size).toBe(30);
    expect(FEATURE_IDS).toHaveLength(43);
    expect(STATUS_IDS).not.toContain('parrying');
    expect(STATUS_IDS).not.toContain('guarding');
    expect(STATUS_IDS).not.toContain('accuracy');
    for (const feature of Object.values(FEATURES)) for (const key of Object.keys(feature.development)) expect(STATUS_IDS).toContain(key);
    expect(Object.keys(STATUS_DEFINITIONS)).toHaveLength(30);
  });
  it('assigns two stable compatible traits without changing the combat RNG', () => {
    for (let seed=0;seed<100;seed++) {
      const [a,b] = characterFeatures(seed);
      expect(a && b && compatibleFeatures(a,b)).toBe(true);
      expect(characterFeatures(seed)).toEqual([a,b]);
    }
  });
  it('chooses different legal techniques and equal-budget growth from the same options', () => {
    const skills = [{id:'quick',startupMs:250,power:1},{id:'heavy',startupMs:1000,power:3}];
    expect(preferredTechnique(skills,['counterattacker'])?.id).toBe('quick');
    expect(preferredTechnique(skills,['heavyHitter'])?.id).toBe('heavy');
    expect(preferredTechnique([skills[0]!],['heavyHitter'])?.id).toBe('quick');
    expect(featureDefersUnsafeCadence(['ironWall'])).toBe(true);
    const choices: GrowthPackage[] = [
      { archetype:'mental',deltas:{ reaction:1,anticipation:1 },value:2 },
      { archetype:'offensive',deltas:{ strength:1,guarding:1 },value:2 },
    ];
    expect(chooseFeatureGrowth(choices,['counterattacker'])).toEqual(choices[0]);
    expect(chooseFeatureGrowth(choices,['heavyHitter'])).toEqual(choices[1]);
  });
  it('derives combat outcomes from capacities without increasing equipment damage from strength', () => {
    const a = startingAttributes('oneHandedSword',new Rng(1));
    const weapon = ITEMS.smallSword!.weapon!;
    expect(baseDamage(weapon,{...a,strength:a.strength+10})).toBe(baseDamage(weapon,a));
    expect(attackIntervalMs(weapon,{...a,strength:a.strength+10})).toBeLessThanOrEqual(attackIntervalMs(weapon,a));
    expect(parryRating({...a,reaction:a.reaction+5})).toBeGreaterThan(parryRating(a));
    expect(guardActionRating({...a,judgment:a.judgment+5})).toBeGreaterThan(guardActionRating(a));
  });
  it('changes an actual automatic field action for identical stats and respects explicit skill policy', () => {
    const initial=makeState({prof:600,armorDef:30});
    const field={...area('f1-west-field'), encounterChance:1, surroundChance:0,
      spawns:[{monsterId:'ruinKoboldTrooper',weight:1}]};
    const policy={...NO_POLICY,swordSkills:'aggressive' as const,interrupt:false};
    const first=(feature:FeatureId,seed:number,p=policy)=>{
      const result=simulateHunting({...initial,features:[feature]},field,p,1,seed,{traceBouts:1});
      const event=result.trace.flatMap(b=>b.ev).find(e=>e.k==='act'&&e.a==='skill'&&!e.i);
      return event?.k==='act' ? event.ss : undefined;
    };
    let found=false;
    for(let seed=1;seed<=32&&!found;seed++){
      const fast=first('counterattacker',seed), heavy=first('heavyHitter',seed);
      if(!fast||!heavy||fast===heavy)continue;
      found=true;
      expect(fast).toBe('swordBind'); // 375ms, ahead of Rage Spike at 450ms
      expect(heavy).toBe('vorpalStrike');
      const pinned={...policy,swordSkillId:'slant'};
      expect(first('counterattacker',seed,pinned)).toBe('slant');
      expect(first('heavyHitter',seed,pinned)).toBe('slant');
    }
    expect(found).toBe(true);
  });
  it('builds deterministic NPC traits and legal plans without extra growth points', () => {
    for (const npc of NPC_ADVENTURERS) {
      const a = adventurer(npc);
      expect(a.features).toHaveLength(2);
      expect(a).toEqual(adventurer(npc));
      expect(a.plan.steps.every(x=>x==='basic' || a.skills.some(s=>s.id===x))).toBe(true);
    }
  });
});

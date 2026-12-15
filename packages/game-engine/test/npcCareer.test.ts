import { describe, expect, it } from 'vitest';
import { NPC_ADVENTURERS, HUNTING_AREAS } from '@aincrad/game-data';
import { advanceNpcCareer, adventurer, chooseNpcArea, createNpcCareer, npcAlly, npcCareerPolicy } from '../src/index.ts';

describe('persistent autonomous NPC careers',()=>{
  const n=NPC_ADVENTURERS[0]!;
  it('creates a deterministic career from the same recruit build',()=>{
    const c=createNpcCareer(n);
    expect(c).toEqual(createNpcCareer(n));
    expect(c.hunt.attributes).toEqual(adventurer(n).attributes);
    expect(c.hunt.features).toEqual(adventurer(n).features);
  });
  it('makes deterministic progress without mutating the starting checkpoint',()=>{
    const initial=createNpcCareer(n);
    let a=initial,b=JSON.parse(JSON.stringify(initial)) as typeof initial;
    for(let i=0;i<30;i++){a=advanceNpcCareer(a,n);b=advanceNpcCareer(b,n);}
    expect(a).toEqual(b);
    expect(a.steps).toBeGreaterThan(0);
    expect(initial.steps).toBe(0);
    expect(a.hunt.hp).toBeGreaterThanOrEqual(0);
    expect(a.hunt.hp).toBeLessThanOrEqual(a.hunt.maxHp);
    expect(a.col).toBeGreaterThanOrEqual(0);
    expect(npcAlly(n,null,a).level).toBe(a.hunt.level);
    expect(adventurer(n,a).attributes).toEqual(a.hunt.attributes);
  });
  it('chooses public safe destinations according to traits and preserves survival policy',()=>{
    const c=createNpcCareer(n);
    c.hunt.level=5;
    c.hunt.features=['survivalist'];
    expect(chooseNpcArea(c,Object.values(HUNTING_AREAS),1)?.risk).toBe('low');
    c.hunt.features=['adventurous','wanderer'];
    expect(chooseNpcArea(c,Object.values(HUNTING_AREAS),1)?.risk).toBe('uncertain');
    expect(npcCareerPolicy(['survivalist']).disengageAt).toBeGreaterThan(npcCareerPolicy(['heavyHitter']).disengageAt);
  });
  it('does not revive or advance the dead',()=>{
    const c=createNpcCareer(n);
    c.activity='dead';c.hunt.hp=0;
    expect(advanceNpcCareer(c,n)).toEqual(c);
  });
});

import { describe, expect, it } from 'vitest';
import { FLOORS, NPC_ADVENTURERS, HUNTING_AREAS } from '@aincrad/game-data';
import { advanceNpcCareer, adventurer, chooseNpcArea, createNpcCareer, homeGrounds, npcAlly, npcCareerPolicy } from '../src/index.ts';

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
  it('has ground of its own to live on in every town, even where all beside it is too dangerous to enter alone',()=>{
    const areas=Object.values(HUNTING_AREAS);
    // the marsh and the lake lie at the ferry, the mine at the lamp dell: the way to all of them leaves from the pass
    for(const home of ['f1-reed-ferry','f1-lamp-dell'])expect(homeGrounds(home,areas),home).toContain('f1-east-pass');
    expect(homeGrounds('f2-taran',areas)).toContain('f2-savanna');
    // a town with a ground one can enter alone keeps to that, and to those beside it
    expect([...homeGrounds('f1-medai',areas)]).toEqual(['f1-east-pass']);
    expect(homeGrounds('f1-horunka',areas)).toEqual(new Set(['f1-horunka-forest','f1-nepent-grove']));
    for(const x of NPC_ADVENTURERS){
      const c=createNpcCareer(x);
      // whoever is past the first levels and not given to roaming goes out near home
      if(x.level<5||c.hunt.features!.some(f=>['pioneer','wanderer','adventurous','tracker','collector','researcher'].includes(f)))continue;
      const goes=chooseNpcArea(c,areas,x.floor,x)!;
      expect(['low','uncertain'],x.id).toContain(goes.risk);
      if(x.home!=='f1-town-of-beginnings')expect(homeGrounds(x.home,areas),x.id).toContain(goes.id);
    }
  });
  it('leaves no town of the first five floors without somebody to hire',()=>{
    for(const floor of [1,2,3,4,5])for(const town of FLOORS[floor]!.towns)
      expect(NPC_ADVENTURERS.filter(x=>x.home===town.id).length,town.id).toBeGreaterThanOrEqual(2);
  });
  it('does not revive or advance the dead',()=>{
    const c=createNpcCareer(n);
    c.activity='dead';c.hunt.hp=0;
    expect(advanceNpcCareer(c,n)).toEqual(c);
  });
});

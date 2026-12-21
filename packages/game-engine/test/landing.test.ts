import {expect,it} from 'vitest';
import {boundTick,type LeapSim} from '../src/bossLeap.ts';
import type {Unit,CombatEvent} from '../src/combat.ts';

function land(held=false) {
  const boss={id:'boss',side:'enemy',monsterId:'koboldLord',atk:100,pos:{x:5,y:5},
    flow:{bound:{from:{x:2,y:5},to:{x:5,y:5},start:0,land:3,until:5,held:held?'direct':undefined}}} as unknown as Unit;
  const member=(id:string,x:number,hp=100)=>({id,side:'ally',pos:{x,y:5},hp,maxHp:100,state:'active',stats:{},holdUntil:0} as unknown as Unit);
  const members=[member('direct',5),member('near',7),member('edge',7.65),member('outside',8.1),member('low',7,1)];
  const events:CombatEvent[]=[];
  const sim={t:3,s:{units:[boss,...members]},init:{floorOneRevision:2,field:{w:35,h:20}},rng:{next:()=>.5},allies:()=>members,
    ev:(e:CombatEvent)=>events.push(e),damage:(u:Unit,n:number)=>{u.hp=Math.max(0,u.hp-n);}
  } as unknown as LeapSim;
  boundTick(sim,boss);
  boundTick(sim,boss);
  return {events,hp:members.map(u=>u.hp)};
}
it('applies radial damage once with distance falloff, without hitting a trampled fighter twice',()=>{
  const {events,hp}=land();
  expect(hp[0]).toBe(35);
  expect(hp[1]).toBeLessThan(hp[2]!);
  expect(hp[2]).toBeLessThan(100);
  expect(hp[3]).toBe(100);
  expect(hp[4]).toBe(0);
  expect(events.filter(e=>e.k==='shockwave')).toHaveLength(3);
  expect(events.filter(e=>e.k==='knock')).toHaveLength(2);
  expect(events.filter(e=>e.k==='bound')).toHaveLength(1);
});
it('a line that catches the bound prevents the shockwave',()=>{
  const {events,hp}=land(true);
  expect(hp).toEqual([100,100,100,100,1]);
  expect(events.some(e=>e.k==='shockwave')).toBe(false);
});

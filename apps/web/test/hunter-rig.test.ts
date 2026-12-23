import { expect, it } from 'vitest';
import { sampleRig, type RigInput } from '../src/components/game/hunterRig.ts';
import { stances, type RigWeapon } from '../src/components/game/weaponStances.ts';
import { attackCycle, buildMotion, strikePose } from '../src/components/game/combatMotion.ts';
import { SWORD_SKILLS, WEAPON_SKILLS } from '@aincrad/game-data/public';
import { SWORD_SKILL_CATALOG } from '../src/choreography/catalog.ts';
import { skillJoints } from '../src/components/game/skillJoints.ts';
import { sampleHunterPrepVisual } from '../src/components/game/swordSkillPrep.ts';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { frameStateAt, sampleStage } from '../src/components/game/stage/sampler.ts';
import type { BattleFrame, BattleUnitView } from '@aincrad/shared';

const base:RigInput = {look:0, combat:true, yaw:Math.PI/2, time:0, weapon:'oneHandedSword'};

it('uses explicit split results as the four contacts of one continuous slash sequence',()=>{
  const times=[400,715,990,1320];
  const track=buildMotion([
    {k:'act',a:'skill',skillId:'horizontalSquare',t:0,d:1850,s:400},
    ...times.map(t=>({k:'hit' as const,action:0,t,dmg:8,m:.5,skill:'호리즌탈 스퀘어'})),
  ],[0,...times],1).hunters[0]!;
  expect(track).toHaveLength(1);
  times.forEach((time,i)=>{
    expect(attackCycle(track[0]!,time).beat).toBe(i);
    expect(strikePose(track[0]!,time).reach).toBe(1);
  });
});

it('drives all live techniques from the same rig on hunting and raid clocks',()=>{
  expect(Object.keys(SWORD_SKILL_CATALOG).sort()).toEqual(SWORD_SKILLS.map(s=>s.id).sort());
  const poses=new Set<string>();
  for(const {id,weaponSkillId,hits,nameKo} of SWORD_SKILLS) {
    const def=SWORD_SKILL_CATALOG[id]!;
    const weapon=def.weapon;
    expect(WEAPON_SKILLS[weapon].id).toBe(weaponSkillId);
    expect(def.supportedHits).toBe(hits);
    expect(skillJoints(id,undefined)).not.toBeNull();
    const prep=sampleHunterPrepVisual(undefined,nameKo,weapon,1,300)!;
    expect(prep.skillId).toBe(id);
    const guard=sampleRig({...base,weapon,prep});
    poses.add(JSON.stringify([guard.blade,guard.grip]));
    const track=buildMotion([
      {k:'act',a:'skill',d:1800,s:600,t:0,i:1,skillId:id},
      {k:'ally',t:600,i:1,dmg:100,skill:nameKo,m:.5},
    ],[0,600],2).hunters[1]!;
    expect(track).toHaveLength(1);
    const s=track[0]!;
    const u:BattleUnitView={id:'a',nameKo:'A',kind:'player',side:'ally',maxHp:100,partyId:null,role:null,isMe:true,weapon};
    const frames:BattleFrame[]=[0,22].map(t=>({t,u:[['a',0,0,100,'idle',0]]}));
    const script=buildMotionScript([u],[
      {t:0,k:'prep',u:'a',act:'skill',held:true,until:3,skillId:id},
      {t:3,k:'arm',u:'a'},{t:3,k:'commit',u:'a',until:6},
      {t:6,k:'hit',u:'a',target:'b',skillId:id,dmg:100},
      {t:6,k:'recover',u:'a',until:20},
    ],100);
    const raid=(ms:number)=>sampleStage([u],frames,script,ms/100)[0]!;
    expect(raid(335).prep?.skillId).toBe(id);
    const interval=Math.min(155,540/Math.max(1,hits-1));
    for(let k=0;k<=2*(hits-1);k++){
      const ms=600+k*.5*interval;
      const a=raid(ms), cycle=attackCycle(s,ms);
      expect(a.action?.skillId).toBe(id);
      expect(cycle.skillId).toBe(id);
      expect(a.action?.beat).toBeCloseTo(k*.5);
      expect(cycle.beat).toBeCloseTo(k*.5);
      expect(cycle.pull).toBeCloseTo(k%2);
      expect(a.pose?.reach).toBe(1);
      expect(strikePose(s,ms).reach).toBe(1);
      const rig=sampleRig({...base,weapon,action:cycle});
      expect(Number.isFinite(rig.blade.length+rig.grip.x+rig.waist.y)).toBe(true);
    }
    expect(script.actions.get('a')![0]!.strikes).toHaveLength(1);
    expect(raid(1950).action).toBeUndefined();
    expect(raid(600).action?.cut).toBe(1);
  }
  expect(poses.size).toBe(SWORD_SKILLS.length);
});

it('sits down on the ground with both feet on it and hands on its knees, by degrees',()=>{
  const seated=(sit:number,yaw=Math.PI/4)=>sampleRig({...base,combat:false,weapon:null,yaw,sit});
  const up=seated(0), half=seated(.5), down=seated(1);
  // heights are drawn upwards, so a smaller y is higher
  expect(up.waist.y).toBeLessThan(half.waist.y);
  expect(half.waist.y).toBeLessThan(down.waist.y);
  expect(-down.waist.y).toBeLessThan(12);
  for(const yaw of [0,Math.PI/2,2.4,-1.2]) {
    const p=seated(1,yaw);
    for(const l of p.legs) {
      expect(Math.hypot(l.knee.x-l.hip.x,l.knee.y-l.hip.y)).toBeLessThan(20);
      expect(l.knee.y).toBeLessThan(l.hip.y);
      expect(Number.isFinite(l.toe.x+l.toe.y)).toBe(true);
    }
    for(const a of p.arms) expect(Math.min(...p.legs.map(l=>Math.hypot(l.knee.x-a.hand.x,l.knee.y-a.hand.y)))).toBeLessThan(6);
    expect(p.head.y).toBeLessThan(p.chest.y);
  }
  expect(sampleRig({...base,sit:0})).toEqual(sampleRig(base));
});

it('clears an interrupted held technique without starting a combo or hiding the preceding preparation',()=>{
  const u:BattleUnitView={id:'a',nameKo:'A',kind:'player',side:'ally',maxHp:100,partyId:null,role:null,isMe:true,weapon:'rapier'};
  const frames:BattleFrame[]=[0,20].map(t=>({t,u:[['a',0,0,100,'idle',0]]}));
  const script=buildMotionScript([u],[
    {t:0,k:'prep',u:'a',act:'skill',held:true,until:4,skillId:'rapierStarSplash'},
    {t:2,k:'cut',u:'a'},
  ],100);
  const at=(t:number)=>sampleStage([u],frames,script,t)[0]!;
  for(const t of [2,3,8,12]){
    expect(at(t).action).toBeUndefined();
    expect(at(t).charge).toBe(false);
    expect(at(t).prep).toBeNull();
  }
  expect(at(1.5).prep?.skillId).toBe('rapierStarSplash');
});

it('projects 47 distinct guards at every quarter turn and locks secondary grips to the shaft', () => {
  const weapons=Object.keys(stances) as RigWeapon[];
  expect(weapons).toHaveLength(10);
  expect(weapons.flatMap(w=>[...stances[w]])).toHaveLength(47);
  for (const weapon of weapons) {
    const seen=new Set<string>();
    for (const stance of stances[weapon].keys()) {
      for(let i=0;i<16;i++){
        const p=sampleRig({...base,weapon,stance,yaw:i*Math.PI/8});
        expect(Number.isFinite(p.blade.angle+p.blade.length+p.grip.x+p.head.y)).toBe(true);
        if(i===4)seen.add(JSON.stringify([p.grip,p.blade]));
        if(['greatsword','katana','spear','battleAxe','scythe'].includes(weapon)){
          expect(p.arms[1]!.hand.x-p.grip.x).toBeCloseTo(Math.cos(p.blade.angle)*p.gap);
          expect(p.arms[1]!.hand.y-p.grip.y).toBeCloseTo(Math.sin(p.blade.angle)*p.gap);
        }
      }
    }
    expect(seen.size).toBe(stances[weapon].length);
  }
  const ox=sampleRig({...base,stance:2});
  expect(ox.grip.y).toBeLessThan(ox.head.y);
  expect(Math.abs(ox.blade.angle)).toBeLessThan(.15);
  expect(sampleRig({...base,stance:4}).blade.angle).toBeGreaterThan(.65);
});

it('uses distance for footfalls and preserves it across seeks',()=>{
  const frames:BattleFrame[]=[0,6,12,12].map((x,i)=>({t:i*2,u:[['a',x,0,100,'move',0]]}));
  const step=(t:number)=>frameStateAt(frames,t).get('a')!;
  expect(step(3).travel).toBeCloseTo(.9);
  expect(step(5).moving).toBe(false);
  expect(step(1).travel).toBeCloseTo(.3);
  const legs=(time:number)=>sampleRig({...base,running:true,travel:step(3).travel,time}).legs;
  expect(legs(70)).toEqual(legs(700));
});

it('keeps the sword loaded from arm through commit, then swings through the server impact',()=>{
  const u:BattleUnitView={id:'a',nameKo:'A',kind:'player',side:'ally',maxHp:100,partyId:null,role:null,isMe:true,weapon:'oneHandedSword'};
  const frames:BattleFrame[]=[0,10].map(t=>({t,u:[['a',0,0,100,'idle',0]]}));
  const script=buildMotionScript([u],[
    {t:0,k:'prep',u:'a',act:'skill',held:true,until:3,skillId:'vertical'},
    {t:3,k:'arm',u:'a'}, {t:3,k:'commit',u:'a',until:6},
    {t:6,k:'hit',u:'a',skillId:'vertical',target:'b',dmg:3},
  ],100);
  const at=(tick:number)=>sampleStage([u],frames,script,tick)[0]!;
  for(const tick of [2.9,3,3.5,4.2])expect(at(tick).prep?.stanceKind).toBe('overhead_twohand');
  expect(at(6).action?.cut).toBe(1);
  const action=attackCycle({start:0,dash:360,at:500,hold:600,end:1100,skill:true,target:0},290);
  const angle=(style:RigInput['style'])=>sampleRig({...base,action,style}).blade.angle;
  expect(Math.abs(angle('vertical')-angle('thrust'))).toBeGreaterThan(1.5);
});

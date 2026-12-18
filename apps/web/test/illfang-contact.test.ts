import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { strikeProgress } from '@aincrad/game-engine/public';
import type { BattleEventView, BattleFrame, BattleUnitView } from '@aincrad/shared';
import { buildMotionScript } from '../src/components/game/stage/motionScript.ts';
import { sampleStage } from '../src/components/game/stage/sampler.ts';
import { contactAim } from '../src/components/game/stage/illfangContact.ts';
import { axeEdge, parseIllfangGlb, sampleIllfangRig } from '../src/components/game/stage/illfangRigRuntime.js';
import { indexIllfangTimeline, selectIllfangPose } from '../src/components/game/stage/illfangPose.js';
import { telegraphSpans } from '../src/components/game/telegraph.ts';

const bytes=readFileSync(new URL('../../../assets/bosses/illfang/v0.4/illfang_axe.glb',import.meta.url));
const model=parseIllfangGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
const units=[
  {id:'boss',side:'enemy',nameKo:'일루팡 더 코볼트 로드',body:1.1,boss:true,kind:'monster'},
  {id:'ally',side:'ally',nameKo:'A',body:.3,maxHp:100,kind:'npc'}
] as BattleUnitView[];
const cone={shape:'cone' as const,x:0,y:0,radius:3.6,angle:140,dir:0};
const half=70*Math.PI/180;
const sweep:BattleEventView={k:'telegraph',u:'boss',t:0,until:17,area:cone,
  traj:{kind:'sweepRL',x:0,y:0,dir:0,a0:half,sweep:-2*half,half,r0:.6,r1:3.6,curve:'smoothstep',start:0,unfolded:2,warned:13,end:17}};
function replay(events:BattleEventView[],x:number,y:number,tick:number){
  const frames:BattleFrame[]=[0,20].map(t=>({t,u:[['boss',0,0,1000,'prep',0],['ally',x*10,y*10,100,'idle',0]]}));
  const actors=sampleStage(units,frames,buildMotionScript(units,events,100),tick);
  const boss=actors[0]!;
  const timeline=indexIllfangTimeline(telegraphSpans(events),events);
  const pose=selectIllfangPose(boss,timeline,tick,100,strikeProgress);
  const aim=contactAim(boss,timeline,tick,pose,actors,frames);
  const {worlds}=sampleIllfangRig(model,pose.clip,pose.time,false,aim);
  const [lateral,height,forward]=axeEdge(model,worlds);
  return {x:forward,y:-lateral,height:height*1.35,aim,worlds};
}
test('the bevel reaches a fighter on the leading ray at tick 13 and follows the signed arc',()=>{
  for(const t of [13,13.75,15,16.2,17]){
    const a=half*(1-2*strikeProgress(sweep.traj!,t));
    const x=2.1*Math.cos(a),y=2.1*Math.sin(a);
    const p=replay([sweep],x,y,t);
    expect(Math.hypot(x-p.x,y-p.y)).toBeLessThan(.1);
    expect(p.height).toBeGreaterThan(.65);
    expect(p.height).toBeLessThan(1.6);
    for(const i of [7,8]){
      const distance=Math.hypot(...[12,13,14].map(k=>p.worlds[i]![k]!-p.worlds[i-1]![k]!));
      const reference=sampleIllfangRig(model,'axe_idle',0).worlds;
      expect(distance).toBeCloseTo(Math.hypot(...[12,13,14].map(k=>reference[i]![k]!-reference[i-1]![k]!)),5);
    }
  }
});
test('basic attack crosses the prepared target on impact, before following through',()=>{
  const events:BattleEventView[]=[{t:0,k:'prep',u:'boss',target:'ally',act:'ability'},
    {t:0,k:'telegraph',u:'boss',area:{...cone,angle:120,radius:2.9},until:5}];
  const p=replay(events,2.6,-.95,5);
  expect(Math.hypot(p.x-2.6,p.y+.95)).toBeLessThan(.12);
  expect(p.height).toBeLessThan(1.6);
  expect(replay(events,2.6,-.95,4.5).y).toBeGreaterThan(p.y);
  expect(replay(events,2.6,-.95,6).y).toBeLessThan(p.y);
});
test('overhead follows the advancing lane and a spin crosses the rear arc',()=>{
  const line:BattleEventView={...sweep,area:{...cone,shape:'line',width:1.4,radius:4.5},
    traj:{...sweep.traj!,kind:'thrust',a0:0,sweep:0,half:.7,r1:4.5,curve:'easeIn'}};
  const hit=replay([line],2.1,0,13+4*Math.sqrt(1.2/3.9));
  expect(Math.abs(hit.y)).toBeLessThan(.05);
  expect(Math.abs(hit.x-2.1)).toBeLessThan(.3);
  expect(hit.height).toBeLessThan(1.6);
  const spin:BattleEventView={...sweep,area:{...cone,shape:'circle',radius:4},
    traj:{...sweep.traj!,kind:'spin',a0:Math.PI/2,sweep:-2*Math.PI,curve:'linear',half:0,r1:4}};
  const back=replay([spin],-2.3,0,16);
  expect(Math.hypot(back.x+2.3,back.y)).toBeLessThan(.1);
});
test('clash freezes the blade and a cancelled windup cannot create a contact',()=>{
  const stopped=[sweep,{k:'sweepStop',u:'boss',t:15,at:14.37,p:.27}] as BattleEventView[];
  expect(replay(stopped,2,1,14).x).toEqual(replay([sweep],2,1,14).x);
  const p=replay(stopped,2,1,14.37);
  expect(replay(stopped,2,1,15.5).x).toBeCloseTo(p.x,5);
  expect(replay(stopped,2,1,15.5).y).toBeCloseTo(p.y,5);
  expect(replay([sweep,{k:'cut',u:'boss',t:12}],2,1,13).aim).toBeNull();
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {axeEdge,parseIllfangGlb,sampleIllfangRig,rigProjection,RIG_FOOT_Y} from '../apps/web/src/components/game/stage/illfangRigRuntime.js';
import {indexIllfangTimeline,selectIllfangPose,supportsIllfang} from '../apps/web/src/components/game/stage/illfangPose.js';
const dir=process.argv[2]??fileURLToPath(new URL('../assets/bosses/illfang/v0.4/',import.meta.url));let samples=0;
for(const phase of ['axe','spear']){
 const bytes=readFileSync(join(dir,`illfang_${phase}.glb`)),m=parseIllfangGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));assert.equal(m.phase,phase);assert.equal(m.clips.size,6);
 const parts=new Set(m.primitives.map(p=>p.equipment).filter(Boolean));assert.deepEqual([...parts].sort(),phase==='axe'?['axe','shield']:['spear']);assert(m.primitives.some(p=>!p.equipment));
 const gear=m.primitives.filter(p=>p.equipment);
 if(m.grip){
   // Compare the point used by the IK and trail with actual skinned bevel
   // vertices. A mesh or socket revision must keep this calibration valid.
   const edge=gear.find(p=>p.equipment==='axe' && p.material==='edge');
   assert(edge);
   for(const [clip,t] of [['axe_cleave',1.3],['axe_cleave',1.5],['axe_spin',1.75],['axe_overhead',1.35]]){
     const {worlds,joints}=sampleIllfangRig(m,clip,t);
     const tip=axeEdge(m,worlds),pos=edge.attributes[0];
     let error=Infinity;
     for(let i=0;i<pos.length;i+=3){
       const delta=tip.map((x,k)=>joints[128+k]*pos[i]+joints[132+k]*pos[i+1]+joints[136+k]*pos[i+2]+joints[140+k]-x);
       error=Math.min(error,Math.hypot(...delta));
     }
     assert(error<.005,clip+' bevel calibration drift');
     assert(tip[1]>0 && tip[1]<1.3,clip+' passes above the fighter');
   }
 }
 // Bound the projection at every yaw, including when the axe is overhead.
 // Each vertex sweeps a horizontal circle around the vertical axis.
 for(const [clip,a] of m.clips)for(let f=0;f<=Math.ceil(a.dur*60);f++){
   const {joints}=sampleIllfangRig(m,clip,f/60);
   for(const part of gear){
     const [pos,,ids]=part.attributes,base=ids[0]*16;
     for(let i=0;i<pos.length;i+=3){
       const coord=k=>joints[base+k]*pos[i]+joints[base+4+k]*pos[i+1]+joints[base+8+k]*pos[i+2]+joints[base+12+k];
       const r=Math.hypot(coord(0),coord(2))*55;
       const y=RIG_FOOT_Y-coord(1)*55*1.35, dy=r*Math.hypot(.34,.55);
       assert(r*Math.hypot(.94,.45)<256 && y-dy>0 && y+dy<512,clip+' equipment clipped at '+f);
     }
   }
 }
 if(phase==='spear'){
   // The spear runs along right-hand local +Z. A second grip must never return
   // between key poses, including the transition out of a thrust.
   for(const [clip,a] of m.clips)for(let f=0;f<=Math.ceil(a.dur*60);f++){
     const {worlds}=sampleIllfangRig(m,clip,f/60);
     const r=worlds[8],l=worlds[14],delta=[0,1,2].map(i=>l[i+12]-r[i+12]);
     const z=Math.max(-1.2,Math.min(2.32,delta.reduce((v,x,i)=>v+x*r[i+8],0)));
     assert(Math.hypot(...delta.map((x,i)=>x-r[i+8]*z))>.5,clip+' second grip at '+f);
   }
 }
 const reference=new Map();
 for(const [clip,a] of m.clips)for(const t of [0,.08,a.dur*.4,a.dur*.9,a.dur]){
   const {joints:j,worlds}=sampleIllfangRig(m,clip,t);
   assert.equal(j.length,288);assert(j.every(Number.isFinite));
   assert.deepEqual(j,sampleIllfangRig(m,clip,t).joints);
   // Skin each rigid vertex in the same bind space as the shader. Its distance
   // from its assigned hand must stay invariant even during a spin or flurry.
   for(const part of gear){
     const hand=part.equipment==='shield'?14:8;
     const [pos,,ids,weights]=part.attributes;
     const h=worlds[hand],mat=j.subarray(hand*16,hand*16+16);
     const previous=reference.get(part), distances=new Float32Array(part.count);
     for(let k=0;k<part.count;k++){
       assert.equal(ids[k*4],hand);
       assert.equal(weights[k*4],1);
       const v=3*k;
       const delta=r=>mat[r]*pos[v]+mat[r+4]*pos[v+1]+mat[r+8]*pos[v+2]+mat[r+12]-h[r+12];
       distances[k]=Math.hypot(delta(0),delta(1),delta(2));
       if(previous)assert(Math.abs(distances[k]-previous[k])<1e-5,`${clip} ${t}s: ${part.equipment} drift`);
     }
     if(!previous)reference.set(part,distances);
   }
   samples++;
 }
}
const a={id:'e1',side:'enemy',boss:true,name:'일루팡 더 코볼트 로드',phase:'prep',windup:1,moving:false};
const tr={kind:'sweepRL',start:0,warned:13,end:17};const span={caster:'e1',start:0,traj:tr,end:17};const linear=(r,t)=>(t-r.warned)/(r.end-r.warned);
const idx=indexIllfangTimeline([span],[{k:'phase',u:'e1',t:20,nameKo:'근위병 호출'},{k:'phase',u:'e1',t:40,nameKo:'무기 교체'}]);
assert(supportsIllfang(a));assert(!supportsIllfang({...a,name:'다른 보스'}));
assert.equal(selectIllfangPose(a,idx,40,100,linear).clip,'spear_idle');
assert.equal(selectIllfangPose({...a,phase:'idle'},idx,39,100,linear).clip,'axe_idle');
assert.equal(selectIllfangPose(a,idx,13,100,linear).time,1.3);assert.equal(selectIllfangPose(a,idx,17,100,linear).time,1.7);
const stopped=indexIllfangTimeline([{...span,stop:{t:15,p:.5}}],[]);assert.equal(selectIllfangPose(a,stopped,15,100,linear).time,1.5);assert.equal(selectIllfangPose(a,stopped,18,100,linear).clip,'axe_stagger');
const cancelled=indexIllfangTimeline([{...span,cancelled:true,end:8}],[]);assert.equal(selectIllfangPose(a,cancelled,7,100,linear).clip,'axe_cleave');assert.equal(selectIllfangPose(a,cancelled,8,100,linear).clip,'axe_stagger');
const basic={caster:'e1',start:61,impact:66,end:66,area:{shape:'cone'}};
const phase=[{k:'phase',u:'e1',t:60,weaponChange:'spear'},{k:'phase',u:'e1',t:60,nameKo:'근위병 호출'}];
const thrust=indexIllfangTimeline([basic],phase);
const flinch={...a,reel:'flinch',reelAge:300};
assert.deepEqual(selectIllfangPose(flinch,thrust,66,100,linear),{clip:'spear_thrust',time:.95});
assert.equal(selectIllfangPose(flinch,thrust,67,100,linear).clip,'spear_stagger');
const cut=indexIllfangTimeline([{...basic,cancelled:true,end:64}],phase);
assert.equal(selectIllfangPose(a,cut,64,100,linear).clip,'spear_stagger');
const swing=indexIllfangTimeline([basic],[]);
assert.deepEqual(selectIllfangPose(a,swing,66,100,linear),{clip:'axe_cleave',time:1.5});
const interrupted=indexIllfangTimeline([{...basic,cancelled:true,end:64}],[]);
assert.equal(selectIllfangPose(a,interrupted,64,100,linear).clip,'axe_stagger');
const p=rigProjection(0,50,512,512,256,360);assert(Math.abs(p[8]-2*50*.94/512)<1e-6);assert(Math.abs(p[9]-2*50*.34/512)<1e-6);
console.log(`${samples} pose samples; deterministic seek, clip landmarks, cancellation, clash stop, visible phase and projection passed`);

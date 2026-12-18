import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {parseIllfangGlb,sampleIllfangRig,rigProjection} from '../apps/web/src/components/game/stage/illfangRigRuntime.js';
import {indexIllfangTimeline,selectIllfangPose,supportsIllfang} from '../apps/web/src/components/game/stage/illfangPose.js';
const dir=process.argv[2]??fileURLToPath(new URL('../assets/bosses/illfang/v0.3/',import.meta.url));let samples=0;
for(const phase of ['axe','spear']){
 const bytes=readFileSync(join(dir,`illfang_${phase}.glb`)),m=parseIllfangGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));assert.equal(m.phase,phase);assert.equal(m.clips.size,6);
 const parts=new Set(m.primitives.map(p=>p.equipment).filter(Boolean));assert.deepEqual([...parts].sort(),phase==='axe'?['axe','shield']:['spear']);assert(m.primitives.some(p=>!p.equipment));
 for(const [clip,a] of m.clips)for(const t of [0,.08,a.dur*.4,a.dur*.9,a.dur]){const j=sampleIllfangRig(m,clip,t).joints;assert.equal(j.length,288);assert(j.every(Number.isFinite));assert.deepEqual(j,sampleIllfangRig(m,clip,t).joints);samples++}
}
const a={id:'e1',side:'enemy',boss:true,name:'일루팡 더 코볼트 로드',phase:'prep',windup:1,moving:false};
const tr={kind:'sweepRL',start:0,warned:13,end:17};const span={caster:'e1',start:0,traj:tr,end:17};const linear=(r,t)=>(t-r.warned)/(r.end-r.warned);
const idx=indexIllfangTimeline([span],[{k:'phase',u:'e1',t:20,nameKo:'근위병 호출'},{k:'phase',u:'e1',t:40,nameKo:'무기 교체'}]);
assert(supportsIllfang(a,idx,39));assert(!supportsIllfang(a,idx,40));assert(!supportsIllfang({...a,name:'다른 보스'},idx,0));
assert.equal(selectIllfangPose(a,idx,13,100,linear).time,1.3);assert.equal(selectIllfangPose(a,idx,17,100,linear).time,1.7);
const stopped=indexIllfangTimeline([{...span,stop:{t:15,p:.5}}],[]);assert.equal(selectIllfangPose(a,stopped,15,100,linear).time,1.5);assert.equal(selectIllfangPose(a,stopped,18,100,linear).clip,'axe_stagger');
const cancelled=indexIllfangTimeline([{...span,cancelled:true,end:8}],[]);assert.equal(selectIllfangPose(a,cancelled,7,100,linear).clip,'axe_cleave');assert.equal(selectIllfangPose(a,cancelled,8,100,linear).clip,'axe_stagger');
const p=rigProjection(0,50,512,512,256,360);assert(Math.abs(p[8]-2*50*.94/512)<1e-6);assert(Math.abs(p[9]-2*50*.34/512)<1e-6);
console.log(`${samples} pose samples; deterministic seek, clip landmarks, cancellation, clash stop, visible phase and projection passed`);

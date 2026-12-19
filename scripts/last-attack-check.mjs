// No npm dependencies required: node --experimental-strip-types --test scripts/last-attack-check.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAST_ATTACK, planLastAttack, toPresentationMs, toSceneMs, lastAttackCameraWeight } from '../apps/web/src/components/game/stage/lastAttack.ts';
import { DEATH_CAPTURE, DeathShatter, makeShards } from '../apps/web/src/components/game/stage/deathShatter.ts';

const units=[{id:'a',side:'ally',nameKo:'공격자 A'},{id:'b',side:'ally',nameKo:'공격자 B'},
  {id:'boss',side:'enemy',boss:true},{id:'add',side:'enemy'}];
const tickMs=100;
const events=[{t:96,k:'hit',u:'b',target:'boss'},{t:100,k:'down',u:'boss',by:'a',skillId:'sonicLeap',nameKo:'소닉 리프',seq:2},
  {t:100,k:'hit',u:'a',target:'boss'},{t:100,k:'hit',u:'b',target:'add'},{t:100,k:'end',outcome:'won'}];
const plan=(ev=events,outcome='won',reduced=false,end=100)=>planLastAttack(units,ev,tickMs,end,outcome,reduced);
test('same-tick hit order cannot steal authoritative last attack',()=>{
  const p=plan();assert.equal(p.attackerId,'a');assert.equal(p.attackerName,'공격자 A');
  assert.equal(p.hitMs,10000);assert.equal(p.endMs,10000);assert.equal(p.resultAtMs,12200);assert.equal(p.sceneEndMs,12200+LAST_ATTACK.resultMs);
  assert.deepEqual(plan(),p);
  assert.equal(p.skillName,'소닉 리프');
});
test('no inferred award for old logs, unrelated deaths, or failed/unsettled replays',()=>{
  assert.equal(plan(events.map(e=>e.k==='down'?{...e,skillId:undefined}:e)),null);
  assert.equal(plan(events.map(e=>e.k==='down'?{...e,by:undefined}:e)),null);
  assert.equal(plan(events.map(e=>e.k==='down'?{...e,by:'unknown'}:e)),null);
  assert.equal(plan(events.map(e=>e.k==='down'?{...e,by:'add'}:e)),null);
  assert.equal(plan(events.map(e=>e.k==='down'?{...e,u:'add'}:e)),null);
  for(const outcome of ['lost','timeout','withdrawn','running'])assert.equal(plan(events,outcome),null);
  assert.equal(plan(events.slice(0,-1)),null);
  assert.equal(plan(events,'won',false,101).hitMs,10000);
  assert.equal(plan(events,'won',false,102),null);
});
test('last boss contact can precede victory: result waits for encounter end',()=>{
  const ev=[...events.slice(0,-1),{t:130,k:'end',outcome:'won'}];
  const p=plan(ev,'won',false,130);
  assert.equal(p.hitMs,10000);assert.equal(p.resultAtMs,13000);assert.equal(p.sceneEndMs,13000+LAST_ATTACK.resultMs);
});
test('clock slows only near contact, holds exactly, resumes and supports postroll scrubbing',()=>{
  const p=plan(),hit=p.hitMs;
  assert.equal(toPresentationMs(hit-500,p),hit-500);
  assert.ok(Math.abs(toPresentationMs(hit-300,p)-(hit-500+200/.6))<1e-9);
  const contact=toPresentationMs(hit,p);
  assert.equal(toSceneMs(contact+LAST_ATTACK.holdMs/2,p),hit);
  assert.ok(Math.abs(toSceneMs(contact+LAST_ATTACK.holdMs+1,p)-(hit+1))<1e-9);
  for(let t=0;t<=p.sceneEndMs;t+=37)assert.ok(Math.abs(toSceneMs(toPresentationMs(t,p),p)-t)<1e-7);
  assert.ok(Math.abs(toSceneMs(toPresentationMs(p.sceneEndMs,p),p)-p.sceneEndMs)<1e-9);
  assert.equal(toSceneMs(123,null),123);assert.equal(toPresentationMs(123,null),123);
});
test('short encounter and reduced motion remain valid',()=>{
  const tiny=planLastAttack(units,[{t:1,k:'down',u:'boss',by:'a',skillId:'sonicLeap'},{t:1,k:'end',outcome:'won'}],100,1,'won');
  assert.ok(Math.abs(toSceneMs(toPresentationMs(50,tiny),tiny)-50)<1e-9);
  const p=plan(events,'won',true);
  assert.equal(toPresentationMs(p.hitMs,p),p.hitMs);assert.equal(toSceneMs(p.sceneEndMs,p),p.sceneEndMs);
  assert.equal(p.resultAtMs,10200);assert.equal(lastAttackCameraWeight(p,p.hitMs),0);
});
test('camera envelope rises before hit then returns, seek-independent',()=>{
  const p=plan();assert.equal(lastAttackCameraWeight(p,p.hitMs-500),0);
  assert.equal(lastAttackCameraWeight(p,p.hitMs-400),.5);assert.equal(lastAttackCameraWeight(p,p.hitMs-300),1);
  assert.equal(lastAttackCameraWeight(p,p.hitMs),1);
  assert.equal(lastAttackCameraWeight(p,p.hitMs+900),1);assert.equal(lastAttackCameraWeight(p,p.hitMs+2400),0);
});
test('seeded polygon tessellation covers full capture without overlapping triangles',()=>{
  const s=makeShards(1234);assert.deepEqual(s,makeShards(1234));assert.notDeepEqual(s,makeShards(1235));
  const area=s.reduce((sum,{a,b,c})=>sum+Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/2,0);
  assert.ok(Math.abs(area-DEATH_CAPTURE.size**2)<1e-6);
  for(const {a,b,c} of s)for(const v of [a,b,c])assert.ok(v.x>=0&&v.x<=512&&v.y>=0&&v.y<=512);
});
test('shatter cache, reduced-motion and terminal visibility through recording canvas',()=>{
  // A minimal 2D context records draw operations; this verifies state/geometry logic, not real browser pixels.
  const commands=[];let captures=0;
  const ctx=()=>new Proxy({getImageData(){const data=new Uint8ClampedArray(512*512*4);for(let y=160;y<360;y++)for(let x=210;x<300;x++)data[(y*512+x)*4+3]=255;return {data};}},
    {get(o,k){return k in o?o[k]:(...args)=>{commands.push([k,...args])}},set(o,k,v){o[k]=v;return true}});
  globalThis.document={createElement:()=>({getContext:()=>ctx()})};
  try{
    const r=new DeathShatter(), g=ctx(), paint=()=>{captures++}, draw=(age,reduced=false,key='one')=>r.draw(g,{x:0,y:0},40,age,reduced,key,123,paint);
    assert.equal(draw(-1),false);assert.equal(captures,0);
    assert.equal(draw(100),true);assert.equal(captures,1);
    commands.length=0;assert.equal(draw(1100),true);assert.equal(captures,1);assert.ok(commands.some(c=>c[0]==='clip'));
    commands.length=0;draw(1100);assert.ok(commands.some(c=>c[0]==='clip'));
    commands.length=0;assert.equal(draw(2200),true);assert.equal(commands.length,0);
    assert.equal(draw(100,true,'two'),true);assert.equal(captures,2);assert.ok(!commands.some(c=>c[0]==='clip'));
    commands.length=0;assert.equal(draw(200,true,'two'),true);assert.equal(commands.length,0);
  }finally{delete globalThis.document}
});

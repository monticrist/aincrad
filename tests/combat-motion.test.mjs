import assert from 'node:assert/strict';
import test from 'node:test';
import { activeStrike, buildMotion, formationAt, playbackDelta, recoil, strikePose } from '../apps/web/src/components/game/combatMotion.ts';

const enc = {k:'enc',t:0};
const hit = (skill=null) => ({k:'hit',dmg:10,skill,m:0.8});
const ally = (i,skill='Relay') => ({k:'ally',i,dmg:10,skill,m:0.6});
const slot = i => ({x:i*30,y:i*10});
const plan=(ev,times,count=2)=>buildMotion(ev,times,count);

test('basic act and impact share server time but still have a pre-impact dash',()=>{
  const p=plan([enc,{k:'act',a:'basic',d:500},hit()],[0,400,400]);
  const s=p.hunters[0][0];
  assert.ok(s.start<s.dash&&s.dash<s.at);
  assert.equal(strikePose(s,s.at).reach,1);
  assert.ok(s.end-s.hold>2*(s.at-s.dash));
  assert.ok(strikePose(s,(s.hold+s.end)/2).lift>10);
  assert.equal(strikePose(s,s.end).reach,0);
});
test('skill swing arrives at impact; same-time combo does not replace heavy pose',()=>{
  const p=plan([enc,{k:'act',a:'skill',s:300,d:500},hit('Slash'),hit()],[0,100,400,400]);
  const s=p.hunters[0][0];
  assert.equal(p.hunters[0].length,1);
  assert.equal(s.skill,true);
  assert.equal(strikePose(s,400).swing,1);
});
test('canceled startup never synthesizes an attack',()=>{
  const p=plan([enc,{k:'act',a:'skill',s:300,d:500},{k:'cut',i:0}],[0,100,200]);
  assert.equal(p.hunters[0].length,0);
});
test('relay exchanges identities after actual incoming impact and persists',()=>{
  const p=plan([enc,hit('Slash'),{k:'switch',from:0,to:1,prepared:1},ally(1)],[0,500,500,750]);
  const e=p.exchanges[0];
  assert.equal(e.impact,750);
  assert.ok(e.start>750);
  assert.deepEqual(formationAt(p,750,slot).map(x=>x.at),[slot(0),slot(3)]);
  const middle=formationAt(p,(e.start+e.end)/2,slot);
  assert.ok(middle[0].lift>middle[1].lift);
  assert.deepEqual(formationAt(p,e.end+1000,slot).map(x=>x.at),[slot(3),slot(0)]);
});
test('cover exchanges without inventing an attack; reduced motion snaps only at exchange start',()=>{
  const p=plan([enc,{k:'switch',from:0,to:1,cover:1}],[0,400]);
  const e=p.exchanges[0];
  assert.equal(p.hunters[1].length,0);
  assert.equal(e.impact,null);
  assert.deepEqual(formationAt(p,e.start-1,slot,true).map(x=>x.at),[slot(0),slot(3)]);
  assert.deepEqual(formationAt(p,e.start,slot,true).map(x=>x.at),[slot(3),slot(0)]);
});
test('overlapping/repeated exchange preserves final slot ownership',()=>{
  const p=plan([enc,{k:'switch',from:0,to:1,cover:1},{k:'switch',from:1,to:0,cover:1}],[0,400,500]);
  assert.deepEqual(formationAt(p,2000,slot).map(x=>x.at),[slot(0),slot(3)]);
});
test('rapid successive hits preserve each actual impact',()=>{
  const p=plan([enc,hit(),hit()],[0,400,450]);
  const [a,b]=p.hunters[0];
  assert.equal(activeStrike(p.hunters[0],400),a);
  assert.equal(activeStrike(p.hunters[0],450),b);
  assert.equal(strikePose(a,400).reach,1);
  assert.equal(strikePose(b,450).reach,1);
});
test('freeze and slow consume exact partial frame intervals',()=>{
  assert.equal(playbackDelta(100,116,110,0),6);
  assert.equal(playbackDelta(100,116,120,0),0);
  assert.ok(Math.abs(playbackDelta(100,120,105,115)-9.8)<1e-8);
  assert.equal(playbackDelta(100,120,105,115,true),15);
  assert.equal(recoil(0),1); assert.equal(recoil(220),0);
});
test('enemy attacks use actual target and are authored before impact',()=>{
  const p=plan([enc,{k:'wind',w:500,tgt:1},{k:'mon',tgt:1,ability:'Bite'}],[0,200,700]);
  const s=p.foes.get(0)[0];
  assert.equal(s.target,1); assert.ok(s.dash<s.at);
});

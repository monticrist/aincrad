// Isolated benchmark. No .env, credentials or external database.
// Every hunt runs by the server's rules: the engine's own (`liveState`) and those stored for the server to settle (`huntRules`).
import os from 'node:os';
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildApp } from '../apps/server/src/app.ts';
import { loadConfig } from '../apps/server/src/config.ts';
import { openDb } from '../apps/server/src/db/client.ts';
import { seedWorld } from '../apps/server/src/db/seed.ts';
import * as T from '../apps/server/src/db/schema.ts';
import { DEFAULT_DIRECTIVES, HUNTING_AREAS } from '@aincrad/game-data';
import { DEFAULT_POLICY, huntRules, runCombat, simulateHunting } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';
import { raid } from '../packages/game-engine/test/combat.helpers.ts';

const baseline = process.argv.includes('--legacy');
const levels = (process.env.LOAD_SIZES || '10,50,100,250,500,1000').split(',').map(Number);
const rounds = Number(process.env.LOAD_ROUNDS || 2);
const paced = process.env.LOAD_PACED === '1';
const report = { baseline, rounds, paced, node:process.version, cpu:os.cpus()[0].model, threads:os.cpus().length,
  platform:os.platform()+' '+os.release(), ramGB:Math.round(os.totalmem()/2**30), db:'PGlite memory', rows:[] };
const round = n=>Math.round(n*100)/100;
const save=()=>writeFileSync((paced?'docs/combat-paced.json':process.env.LOAD_CHECK?'test-results/diagnostic.json':'docs/combat-'+(baseline?'legacy-poll':'load')+'.json'),JSON.stringify(report,null,2)+'\n');
const policy = {...DEFAULT_POLICY,disengageAt:0, retreatAt:0,crystalAt:null,rest:'full'};
const field=HUNTING_AREAS['f1-west-field'];
const init=raid('f1-boss',4,{level:9,seed:3});
let t=performance.now();
const raidRun=runCombat(init,[]);
report.raid={actors:init.combatants.length,ms:round(performance.now()-t),ticks:raidRun.state.tick,events:raidRun.events.length};
t=performance.now();
const long=simulateHunting(liveState({prof:220,armorDef:80,weapon:'ironSword'}),field,policy,1920,15,{traceBouts:8});
report.long={ms:round(performance.now()-t),bouts:long.boutsUsed,retained:long.trace.length,outcome:long.outcome};
t=performance.now();
let events=0;
for(let i=1;i<=500;i++) events+=simulateHunting(liveState(),field,policy,4,i,{traceBouts:4}).trace.reduce((n,b)=>n+b.ev.length,0);
report.engine={events,ms:round(performance.now()-t),eventsPerSecond:round(events*1000/(performance.now()-t))};
console.log(JSON.stringify(report));
const handle=await openDb('pglite://memory');
const db=handle.db;
await seedWorld(db);
let reads=0,writes=0;
db._.session.options.logger=db._.session.logger={ logQuery(q){ if(/^select/i.test(q)) reads++; else if(/^(insert|update|delete)/i.test(q)) writes++; }};
let txTime=[];
const transaction=db.transaction.bind(db);
db.transaction=async (...args)=>{
  const start=performance.now();
  try { return await transaction(...args); } catch(err) {console.error('transaction',err.cause?.message ?? err.message);throw err;} finally { txTime.push(performance.now()-start); }
};
let now=new Date('2026-12-01T12:00:00Z');
const config=loadConfig({NODE_ENV:'test',DEV_LOGIN:'true',PUBLIC_ORIGIN:'http://localhost:5173'});
const app=await buildApp({db,config,now:()=>now});
let live=0,peak=0;
app.server.on('connection',s=>{peak=Math.max(peak,++live);s.once('close',()=>live--);});
app.server.keepAliveTimeout=120000;
await app.listen({host:'127.0.0.1',port:0,backlog:2048});
const port=app.server.address().port;
const st=liveState({prof:100,weapon:'ironSword'});
async function seed(users){
  for(let j=0;j<users.length;j+=100){
    const chunk=users.slice(j,j+100);
    const insert=(table,fn)=>db.insert(table).values(chunk.map(fn));
    await insert(T.accounts,u=>({id:u.id,displayName:u.id}));
    await insert(T.sessions,u=>({accountId:u.id,tokenHash:createHash('sha256').update(u.token).digest('hex'),expiresAt:new Date(+now+86400000)}));
    await insert(T.characters,u=>({id:u.id,accountId:u.id,name:u.id.slice(0,14),hp:st.hp,maxHp:st.hp,attributes:st.attributes,startingWeapon:'oneHandedSword',rngSeed:u.i,createdAt:now}));
    await insert(T.characterSkills,u=>({characterId:u.id,skillId:st.weaponSkill.id,slot:0,proficiency:100}));
    await db.insert(T.inventoryItems).values(chunk.flatMap(u=>['ironSword','clothTunic','healingPotion'].map((itemId,i)=>({characterId:u.id,itemId,stackable:i===2,quantity:i===2?3:1,equippedSlot:['weapon','armor',null][i]}))));
    await insert(T.activities,u=>({characterId:u.id,type:'hunting',params:{areaId:field.id,locationId:field.id,policy},state:huntRules(),startedAt:now,checkpointAt:now,rngState:u.i+1,totals:{xp:0,proficiency:0,bouts:0}}));
    const groups=chunk.filter(u=>u.i%4===0);
    if(groups.length){
      await db.insert(T.parties).values(groups.map(u=>({id:u.id,leaderCharacterId:u.id,name:'Load',tactics:DEFAULT_DIRECTIVES})));
      await db.insert(T.partyMembers).values(groups.flatMap(u=>[{partyId:u.id,characterId:u.id,role:'striker'},{partyId:u.id,npcId:'npc-tank-1',role:'tank'},{partyId:u.id,npcId:'npc-support-1',role:'support'}]));
    }
  }
}
async function wave(users,kind){
  // Avoid overflowing the Windows TCP accept backlog by opening the sockets first.
  // Then send all authenticated requests at once, including after a forced disconnect.
  if (users[0].agent && kind !== 'poll') {
    for (let j=0;j<users.length;j+=25) await Promise.all(users.slice(j,j+25).map(u=>new Promise((ok,fail)=>{
      http.get({host:'127.0.0.1',port,path:'/api/health',agent:u.agent},res=>{res.resume();res.on('end',ok);}).on('error',fail);
    })));
  }
  const lat=[];
  let sent=0,rx=0,watched=0,summary=0,ev=0,active=0,retained=0,errors=0;
  txTime=[];reads=writes=0;peak=live;
  const cpu=process.cpuUsage(),start=performance.now();
  await Promise.all(users.map(u=>new Promise((resolve,reject)=>{
    const watch=u.i%2===0;
    const params=watch?'stage':'summary';
    const path='/api/dashboard'+(baseline?'':'?interest='+params+(kind==='poll' && watch && u.cursor?'&after='+u.cursor:''));
    const ts=performance.now();
    let beforeIn=0,beforeOut=0;
    const req=http.get({host:'127.0.0.1',port,path,agent:u.agent,headers:{cookie:'aincrad_session='+u.token,'accept-encoding':'gzip'}},res=>{
      const buf=[];
      res.on('data',d=>buf.push(d));
      res.on('end',()=>{
        const bytes=req.socket.bytesRead-beforeIn;
        sent+=bytes;rx+=req.socket.bytesWritten-beforeOut;
        if(watch) watched+=bytes; else summary+=bytes;
        lat.push(performance.now()-ts);
        if(res.statusCode!==200) { if(errors<3)console.error('HTTP',res.statusCode,u.i,Buffer.concat(buf).toString().slice(0,140));errors++;resolve();return; }
        const data=Buffer.concat(buf);
        const a=JSON.parse(res.headers['content-encoding']==='gzip'?gunzipSync(data):data).character?.activity;
        if(a){active++;u.cursor=Date.parse(a.checkpointAt);}
        const bouts=a?.stage?.bouts??[];
        retained=Math.max(retained,bouts.length);
        for(const b of bouts)ev+=b.ev.length;
        resolve();
      });
    });
    req.on('socket',s=>{beforeIn=s.bytesRead;beforeOut=s.bytesWritten;});
    req.on('error',reject);
  })));
  const ms=performance.now()-start, cost=process.cpuUsage(cpu);
  lat.sort((a,b)=>a-b);
  txTime.sort((a,b)=>a-b);
  const row={txP95:round(txTime[Math.ceil(txTime.length*.95)-1]??0),kind,n:users.length,peak,active,errors,ms:round(ms),p95:round(lat[Math.ceil(lat.length*.95)-1]),cpuMs:round((cost.user+cost.system)/1000),
    rssMiB:round(process.memoryUsage().rss/2**20),reads,writes,sent,rx,watched,summary,wireOutBps:round(sent*1000/ms),eventsDelivered:ev,retained};
  report.rows.push(row);console.log(JSON.stringify(row));save();
  if(!reads||errors||(!writes&&kind==='connect'))throw Error('check instrumentation or HTTP status');
}
try {
  for(const n of levels){
    const users=Array.from({length:n},(_,i)=>({i,id:randomUUID(),token:randomUUID(),agent:new http.Agent({keepAlive:true,maxSockets:1})}));
    await seed(users);
    const started = performance.now();
    const offset = report.rows.length;
    for(let r=0;r<rounds;r++){
      if(paced) await new Promise(ok=>setTimeout(ok,Math.max(0,started+(r+1)*15000-performance.now())));
      now=new Date(+now+15000);
      await wave(users,r===0?'connect':'poll');
      if(baseline)for(let i=0;i<2;i++)await wave(users,'repeat');
    }
    if (paced) {
      const elapsed = (performance.now()-started)/1000;
      const rows = report.rows.slice(offset);
      const sum = key=>rows.reduce((a,b)=>a+b[key],0);
      report.pacing = {n,seconds:round(elapsed),outBpsPerAccount:round(sum('sent')/n/elapsed),
        inBpsPerAccount:round(sum('rx')/n/elapsed),watchOut:round(sum('watched')/Math.ceil(n/2)/elapsed),
        summaryOut:round(sum('summary')/Math.floor(n/2)/elapsed)};
      console.log(report.pacing);save();
    }
    for(const u of users)u.agent.destroy();
    now=new Date(+now+15000);
    await wave(users,'reconnect');
    for(const u of users)u.agent.destroy();
  }
  const offline=Array.from({length:10},(_,i)=>({i,id:randomUUID(),token:randomUUID(),agent:false}));
  await seed(offline);now=new Date(+now+8*3600000);await wave(offline,'offline8h');
} finally { await app.close(); await handle.close(); }

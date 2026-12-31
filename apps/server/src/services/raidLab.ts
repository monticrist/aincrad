import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { BALANCE, getMonster, phaseNameKo } from '@aincrad/game-data';
import { ASSAULT_RULES_VERSION, CALIBRATION_RULES_VERSION, assaultRecorder, bossRaid, illfangScenario, ILLFANG_SCENARIOS, PARTY6, SPATIAL_RULES_VERSION, SWEEP_RULES_VERSION, WITHDRAW_RULES_VERSION, type IllfangScenario, frameOf, hasOperation, initCombat, stepCombat, spatialObserver, bodyRadius, reachTo, swingRoom, type Command, type CombatEvent, type Frame } from '@aincrad/game-engine';
import type { BattleView, BattleFrame, BattleEventView, LiveOrder } from '@aincrad/shared';
import { viewEvent } from './battle.ts';

export const labOrderSchema = z.object({
  issuedTick: z.number().int().min(0).max(Math.max(BALANCE.raid.bossMaxTicks,BALANCE.combat.calibration.pacing.maxTicks)-1),
  partyId: z.enum(['A','B','C','D','E','F','G','H']),
  /** standbyNorth/South (combat-1.9 rooms): wait at an inner passage for the guard waves */
  kind: z.enum(['engageBoss','clearAdds','regroup','withdraw','hold','move','standbyNorth','standbySouth']),
});
export const raidLabSchema = z.object({
  parties: z.number().int().min(1).max(8).default(8),
  members: z.number().int().min(1).max(6).default(6),
  seed: z.number().int().min(1).max(2147483646).optional(),
  knowledge: z.enum(['none','observed','inferred','verified']).default('verified'),
  strategy: z.enum(['chain','crowd','independent','sync','opportunistic']).default('chain'),
  competency: z.number().int().min(-3).max(3).default(0),
  orders: z.array(labOrderSchema).max(20).default([]),
  crystalAt: z.number().int().min(0).max(100).nullable().default(15),
  crystalOverrides: z.record(z.string().regex(/^[A-H]-(p1|n[0-4])$/), z.number().int().min(0).max(100).nullable()).default({}),
  /** Illfang Stage 3 review: combat rules (1.6 = spatial combat front), room size, Sentinels and Sword Skill loadout */
  rules: z.enum([WITHDRAW_RULES_VERSION,SPATIAL_RULES_VERSION,SWEEP_RULES_VERSION,ASSAULT_RULES_VERSION,CALIBRATION_RULES_VERSION]).default(WITHDRAW_RULES_VERSION),
  /** Illfang controlled experiment: replaces the raid room with a laboratory scenario (Stage 4 scenarios under
   *  combat-1.7, the Sword Skill assault experiments assaultA–H under combat-1.8) */
  scenario: z.enum(ILLFANG_SCENARIOS as [IllfangScenario,...IllfangScenario[]]).optional(),
  field: z.enum(['40x20','60x40']).default('40x20'),
  sentinels: z.boolean().default(true),
  loadout: z.enum(['default','novice','experienced']).default('default'),
}).superRefine((o,ctx)=>{
  for(const order of o.orders) {
    // a paced combat-1.9 room runs longer (and has the inner passages); every other room keeps the raid limit
    const paced=o.rules===CALIBRATION_RULES_VERSION&&o.sentinels&&!o.scenario;
    const limit=paced?BALANCE.combat.calibration.pacing.maxTicks:BALANCE.raid.bossMaxTicks;
    if('ABCDEFGH'.indexOf(order.partyId)>=o.parties || order.issuedTick+BALANCE.raid.operation.orderTicks.raid>=limit
      || ((order.kind==='standbyNorth'||order.kind==='standbySouth')&&!paced))
      ctx.addIssue({code:'custom',message:'invalid party or relay time',path:['orders']});
  }
});
export type RaidLabInput = z.infer<typeof raidLabSchema>;

/** Isolated synthetic roster. No database, rewards, account character, or world mutation.
 * The engine and production view masking are shared; this is a precomputed replay,
 * not a live multiplayer session. Orders branch the deterministic timeline.
 */
export function simulateRaidLab(input: RaidLabInput) {
  const seed=input.seed ?? randomInt(1,2147483647);
  const tactics = input.strategy==='crowd'
    ? {swordSkill:'finisher',timing:'independent',formation:'tight'}
    : {timing:input.strategy};
  // without Sentinels there is nothing to divide among parties: the room is a plain duel (no operation layer)
  const lab=input.scenario&&input.rules===(input.scenario.startsWith('assault')?ASSAULT_RULES_VERSION:SWEEP_RULES_VERSION)?input.scenario:null;
  const init=lab?illfangScenario(lab,seed):bossRaid({parties:input.parties,npcs:PARTY6.slice(0,input.members-1),
    seed,knowledge:input.knowledge,competency:input.competency,rules:input.rules,
    operation:input.sentinels,sentinels:input.sentinels,field:input.field,
    ...(input.loadout==='default'?{}:{loadout:input.loadout}),tactics});
  if(!lab&&input.sentinels&&!hasOperation(init)) throw new Error('raid lab requires operations');
  if(input.rules===CALIBRATION_RULES_VERSION) init.floorOneRevision=2;
  // Keep initial builds and knowledge independent of the chosen timing doctrine.
  // Give each synthetic character a unique display name without changing its ID.
  for(const u of init.combatants) if(u.side==='ally') {
    u.nameKo = u.partyId+' · '+u.nameKo;
    if(!lab && input.rules===CALIBRATION_RULES_VERSION){
      const custom=input.crystalOverrides[u.id];
      const pct=custom===undefined?input.crystalAt:custom;
      if(pct!==null)u.crystal={at:pct/100,count:1};
    }
  }
  const relay=BALANCE.raid.operation.orderTicks.raid;
  const commands:Command[]=input.orders.map((o,seq)=>{
    const order:LiveOrder = o.kind==='move'||o.kind==='hold'
      ? {kind:o.kind,destination:{kind:'zone',zoneId:'rally'},arrival:{quorum:'majority'}}
      : o.kind==='standbyNorth'||o.kind==='standbySouth'
        ? {kind:'standbyAdds',destination:{kind:'zone',zoneId:o.kind==='standbyNorth'?'gateNorth':'gateSouth'},between:'wait'}
        : {kind:o.kind};
    return {kind:'order',atTick:o.issuedTick+relay,seq:seq+1,issuerAccountId:'raid-lab',
      issuerRole:'raid',partyId:o.partyId,order,requestId:'lab-'+seq};
  });
  // stepped tick by tick (same result as runCombat) so the spatial observer can watch every tick
  const s=initCombat(init);
  const bossId=s.units.find(u=>u.monsterId==='koboldLord')!.id;
  const watch=spatialObserver(init,s,bossId);
  // combat-1.8: every prepared and committed technique's space, for the reservation overlay
  const assault=init.rulesVersion===ASSAULT_RULES_VERSION||init.rulesVersion===CALIBRATION_RULES_VERSION?assaultRecorder():null;
  const frames0:Frame[]=[frameOf(s)];
  const evs:CombatEvent[]=[];
  while(s.tick<init.maxTicks&&!s.outcome){
    watch.before();
    const e=stepCombat(init,s,commands,s.tick+1);
    watch.after(e);
    assault?.step(s);
    for(const x of e)evs.push(x);
    if(s.tick%2===0||s.outcome)frames0.push(frameOf(s));
  }
  const r={state:s,events:evs,frames:frames0};
  const byId=new Map(s.units.map(u=>[u.id,u]));
  const enemies=new Set(s.units.filter(u=>u.side==='enemy').map(u=>u.id));
  const allies=s.units.filter(u=>u.side==='ally');
  const boss=s.units.find(u=>u.monsterId==='koboldLord')!;
  const parties=Object.keys(init.tactics);
  const spearNames:Record<string,string>={lordSlash:'창 찌르기',lordOverhead:'돌진 찌르기',lordSweep:'회전 휩쓸기'};
  let spear=false;
  const abilityName=(id:string,a:string)=>(spear && id===boss.id ? spearNames[a] : undefined)
    ?? byId.get(id)?.abilities.find(x=>x.id===a)?.nameKo
    ?? byId.get(id)?.patterns?.find(x=>x.id===a)?.nameKo ?? (byId.get(id)?.bossBasic?.id===a?byId.get(id)?.bossBasic?.nameKo:undefined) ?? '알 수 없는 능력';
  const events:BattleEventView[]=r.events.map((e,seq)=>{
    const v=viewEvent(e,enemies,abilityName,()=>false,(id,p)=>({
      nameKo:phaseNameKo(getMonster(byId.get(id)?.monsterId??''),p),discovery:false}));
    v.seq=seq;
    if(e.k==='phase' && e.u===boss.id && e.phase==='weapon'){
      spear=true;
      v.weaponChange='spear';
    }
    if((e.k==='prep'||e.k==='hit')&&e.skill&&!enemies.has(e.u))v.skillId=e.skill;
    return v;
  });
  const frames:BattleFrame[]=r.frames.map(f=>({t:f.t,u:f.u.map(([id,x,y,hp,ph,fa])=>
    [id,x,y,enemies.has(id)?Math.round(hp/(byId.get(id)?.maxHp??1)*20)*50:hp,ph,fa])}));
  const view:BattleView={version:1,id:'raid-lab-'+seed,encounterNameKo:'제1층 보스 방',areaNameKo:'미궁 외곽',
    status:s.outcome??'running',startedAt:new Date(0).toISOString(),serverTime:new Date(0).toISOString(),
    tickMs:BALANCE.combat.tickMs,maxTicks:init.maxTicks,currentTick:s.tick,field:init.field,scene:'ruins',
    units:s.units.map(u=>{const m=u.monsterId?getMonster(u.monsterId):undefined;return {
      id:u.id,side:u.side,kind:u.kind,role:u.role,nameKo:u.nameKo,partyId:u.partyId,
      maxHp:u.side==='ally'?u.maxHp:null,isMe:u.id===allies[0]?.id,
      ...(u.side==='ally'?{weapon:u.weaponType??null,body:bodyRadius(u)}:{sprite:m?.art??m?.sprite??null,boss:Boolean(m?.boss),body:bodyRadius(u)})};}),
    frames,events,isLeader:false,partyId:parties[0]??null,lockReasons:{},
    raid:{nameKo:'실험실 레이드',isRaidLeader:false,parties:parties.map((id,i)=>({id,name:id+' 파티',isMine:i===0}))},
    directives:[],operation:null,report:null};
  const spatial=input.rules===SPATIAL_RULES_VERSION||input.rules===SWEEP_RULES_VERSION||input.rules===ASSAULT_RULES_VERSION||input.rules===CALIBRATION_RULES_VERSION;
  const sum2=(key:'assaultPrepared'|'assaultAnticipated'|'assaultCommits'|'assaultCancels'|'assaultLapses'|'assaultCuts'|'spaceWaitTicks'|'interference')=>
    allies.reduce((n,u)=>n+(u.stats[key]??0),0);
  const sum=(key:'dmgDealt'|'dmgTaken'|'skillsUsed'|'switches'|'obstructed'|'lungesBlocked'|'waitTicks'|'potionsUsed')=>
    allies.reduce((n,u)=>n+(u.stats[key]??0),0);
  const debug=Object.fromEntries(s.units.map(u=>[u.id,{
    radius:bodyRadius(u),reachToBoss:u.role==='support'&&!spatial?Math.max(u.reach,6):reachTo(u,boss),
    swingWidth:swingRoom(u,u.partyId?init.tactics[u.partyId]?.formation:undefined),
    supportException:u.role==='support'&&!spatial,
  }]));
  // combat-1.6: every reconsidered place (attack / ready / observe, boss-relative) for the debug map
  const intents=watch.intents;
  const metrics={allies:allies.length,down:allies.filter(u=>u.state==='down').length,
    crystalsUsed:r.events.filter(e=>e.k==='crystal').length,teleports:r.events.filter(e=>e.k==='teleport').length,
    potionsUsed:sum('potionsUsed'),
    withdrawn:allies.filter(u=>u.state==='withdrawn').length,damage:sum('dmgDealt'),taken:sum('dmgTaken'),
    skills:sum('skillsUsed'),switches:sum('switches'),blocked:sum('obstructed')+sum('lungesBlocked'),
    waitTicks:sum('waitTicks'),groupClashes:r.events.filter(e=>e.k==='guardClash'&&e.participants.length>1).length,
    fullParries:r.events.filter(e=>e.k==='parryResolve'&&e.res==='full').length,
    majorStaggers:r.events.filter(e=>e.k==='stagger'&&e.kind==='major').length,
    // combat-1.7: weapon contacts, Sword Skill clashes by result, counter windows (opened / refused) and hits inside them
    contacts:r.events.filter(e=>e.k==='hit'&&e.order!==undefined).length,
    clashFull:r.events.filter(e=>e.k==='clash'&&e.res==='full').length,
    clashPartial:r.events.filter(e=>e.k==='clash'&&e.res==='partial').length,
    clashFailed:r.events.filter(e=>e.k==='clash'&&e.res==='failed').length,
    windows:r.events.filter(e=>e.k==='vulnerable'&&e.res==='open').length,
    windowsRefused:r.events.filter(e=>e.k==='vulnerable'&&e.res==='refractory').length,
    windowHits:r.events.filter(e=>e.k==='hit'&&e.vuln).length,
    attentionChanges:r.events.filter(e=>e.k==='attention').length,
    // combat-1.8: Sword Skill preparation (prepared, of which ahead of a clash; committed; given up) and conflicts of space
    ...(assault?{assaultPrepared:sum2('assaultPrepared'),assaultAnticipated:sum2('assaultAnticipated'),assaultCommits:sum2('assaultCommits'),
      assaultReleased:sum2('assaultCancels')+sum2('assaultLapses')+sum2('assaultCuts'),spaceWaitTicks:sum2('spaceWaitTicks'),
      interference:sum2('interference')}:{})};
  return {settings:{...input,seed},rulesVersion:init.rulesVersion,operationEnabled:hasOperation(init),relayTicks:relay,
    view,debug,metrics,spatial:watch.summary(),intents,
    // combat-1.8 lab overlay: technique spaces over time, and the boss's counter windows (engine truth: laboratory only)
    ...(assault?{assault:assault.spans,windows:r.events.flatMap(e=>e.k==='vulnerable'&&e.res==='open'?[{t:e.t,until:e.until}]:[])}:{})};
}

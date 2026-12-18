/** Authored v0.1 clip landmarks; times in seconds. Visual-only, not engine hitboxes. */
const LANDMARKS={sweepRL:['axe_cleave',1.30,1.70,2.60],spin:['axe_spin',1.40,2.10,3.10],thrust:['axe_overhead',1.10,1.35,2.45]};
const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,p)=>a+(b-a)*clamp(p);
/** Indexed once per observable event stream. Stable ordering is retained for equal-tick events. */
export function indexIllfangTimeline(spans,events){
  const by=new Map();const slot=id=>{if(!by.has(id))by.set(id,{spans:[],phases:[],preps:[]});return by.get(id)};
  for(const s of spans)slot(s.caster).spans.push(s);
  for(const e of events){
    if(!e.u)continue;
    if(e.k==='phase'&&(e.weaponChange==='spear'||e.nameKo==='무기 교체'))slot(e.u).phases.push(e);
    else if(e.k==='prep')slot(e.u).preps.push(e);
  }
  for(const s of by.values()){s.spans.sort((a,b)=>a.start-b.start);s.phases.sort((a,b)=>a.t-b.t);s.preps.sort((a,b)=>a.t-b.t)}return by;
}
function latest(list,t,key){let lo=0,hi=list.length;while(lo<hi){const m=(lo+hi)>>1;if(key(list[m])<=t)lo=m+1;else hi=m}return list[lo-1]}
export function supportsIllfang(actor){
  return !!actor.boss && actor.side==='enemy' && /^일(?:루)?팡 더 코볼트 로드$/.test(actor.name);
}
// HP is rounded to 5% in replays. Only the observed change is authoritative.
export function illfangWeapon(id,index,tick){
  return latest(index.get(id)?.phases??[],tick,e=>e.t)?'spear':'axe';
}
function spearPose(a,tick,tickMs,span,prep,change,strikeProgress){
  const stagger=age=>({clip:'spear_stagger',time:clamp(age/1100)*1.1});
  if(a.down)return stagger(1050);
  if(span && span.start>=change.t && (!prep || prep.t<=span.start)){
    const tr=span.traj,kind=tr?.kind;
    const combo=kind==='spin'||kind==='sweepRL'||kind==='sweepLR';
    const charge=kind==='radial'||kind==='thrust'||span.area?.shape==='line';
    const [clip,wind,hit,end]=combo?['spear_flurry',.35,1.43,2.1]:charge?['spear_charge',.55,.85,1.5]:['spear_thrust',.75,.95,1.75];
    if(span.cancelled && tick>=span.end){
      if((tick-span.end)*tickMs<450)return stagger((tick-span.end)*tickMs);
    }else if(span.stop && tick>=span.stop.t){
      const age=(tick-span.stop.t)*tickMs;
      if(age<=160)return {clip,time:lerp(wind,hit,span.stop.p)};
      if(age<1100)return stagger(age);
    }else{
      const ready=tr?.warned??lerp(span.start,span.impact,.7);
      if(tick<ready)return {clip,time:lerp(0,wind,(tick-span.start)/Math.max(.001,ready-span.start))};
      if(tick<=span.impact)return {clip,time:lerp(wind,hit,tr?strikeProgress(tr,tick):(tick-ready)/Math.max(.001,span.impact-ready))};
      const age=(tick-span.impact)*tickMs/1000;
      if(!a.reel && (a.phase==='recover'||a.phase==='prep') && age<end-hit)return {clip,time:hit+age};
    }
  }
  if(a.reel)return stagger(a.reelAge);
  if(prep && prep.t>=change.t && a.phase==='prep' && a.windup>0)return {clip:'spear_thrust',time:.75*a.windup};
  return {clip:a.moving?'spear_walk':'spear_idle',time:(tick-change.t)*tickMs/1000,loop:true};
}
/** Shared trajectory progress is injected from the engine's public strikeProgress. Never seek from wall-clock time. */
export function selectIllfangPose(a,index,tick,tickMs,strikeProgress){
  const now=tick*tickMs,entry=index.get(a.id),span=latest(entry?.spans??[],tick,s=>s.start),prep=latest(entry?.preps??[],tick,e=>e.t);
  const change=latest(entry?.phases??[],tick,e=>e.t);
  if(change)return spearPose(a,tick,tickMs,span,prep,change,strikeProgress);
  if(a.down)return {clip:'axe_stagger',time:1.05};
  if(span?.traj&&(!prep||prep.t<=span.start)){
    const tr=span.traj,mark=LANDMARKS[tr.kind];
    if(mark){const [clip,wind,strike,end]=mark;
      const cancelled=span.cancelled&&tick>=span.end;
      const stopped=span.stop&&tick>=span.stop.t;
      if(!cancelled){
        if(stopped){const age=(tick-span.stop.t)*tickMs;if(age<=160)return {clip,time:lerp(wind,strike,span.stop.p)};if(age<1100)return {clip:'axe_stagger',time:age/1000};}
        else if(tick<tr.warned)return {clip,time:lerp(0,wind,(tick-tr.start)/Math.max(.001,tr.warned-tr.start))};
        else if(tick<=tr.end)return {clip,time:lerp(wind,strike,strikeProgress(tr,tick))};
        else if(a.phase==='recover'&&(tick-tr.end)*tickMs<(end-strike)*1000)return {clip,time:Math.min(end,strike+(tick-tr.end)*tickMs/1000)};
      } else if((tick-span.end)*tickMs<450)return {clip:'axe_stagger',time:Math.max(0,(tick-span.end)*tickMs/1000)};
    }
  }
  if(a.reel)return {clip:'axe_stagger',time:Math.min(1.1,Math.max(0,a.reelAge/1000))};
  // The short basic swing and ground slam publish one impact, without a directional sweep.
  if(span && !span.traj && (!prep || prep.t<=span.start) && span.impact>span.start){
    const [clip,wind,last,end]=span.area?.shape==='cone'?LANDMARKS.sweepRL:LANDMARKS.thrust;
    const hit=clip==='axe_cleave'?(wind+last)/2:last;
    if(span.cancelled && tick>=span.end){
      const age=(tick-span.end)*tickMs;
      if(age<450)return {clip:'axe_stagger',time:age/1000};
    }else if(tick<=span.impact){
      const progress=(tick-span.start)/(span.impact-span.start);
      return {clip,time:progress<.7?lerp(0,wind,progress/.7):lerp(wind,hit,(progress-.7)/.3)};
    }else if((a.phase==='recover'||a.phase==='prep') && (tick-span.impact)*tickMs<(end-hit)*1000){
      return {clip,time:hit+(tick-span.impact)*tickMs/1000};
    }
  }
  // Unknown attacks lack a published exact weapon trajectory.
  if(a.phase==='prep'&&a.windup>0)return {clip:'axe_cleave',time:Math.min(.65,a.windup*.65)};
  return {clip:a.moving?'axe_walk':'axe_idle',time:now/1000,loop:true};
}

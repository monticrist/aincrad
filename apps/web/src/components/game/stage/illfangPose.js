/** Authored v0.1 clip landmarks; times in seconds. Visual-only, not engine hitboxes. */
const LANDMARKS={sweepRL:['axe_cleave',1.30,1.70,2.60],spin:['axe_spin',1.40,2.10,3.10],thrust:['axe_overhead',1.10,1.35,2.45]};
const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,p)=>a+(b-a)*clamp(p);
/** Indexed once per observable event stream. Stable ordering is retained for equal-tick events. */
export function indexIllfangTimeline(spans,events){
  const by=new Map();const slot=id=>{if(!by.has(id))by.set(id,{spans:[],phases:[],preps:[]});return by.get(id)};
  for(const s of spans)slot(s.caster).spans.push(s);
  for(const e of events){if(!e.u)continue;if(e.k==='phase'&&e.nameKo!=='근위병 호출')slot(e.u).phases.push(e);else if(e.k==='prep')slot(e.u).preps.push(e)}
  for(const s of by.values()){s.spans.sort((a,b)=>a.start-b.start);s.phases.sort((a,b)=>a.t-b.t);s.preps.sort((a,b)=>a.t-b.t)}return by;
}
function latest(list,t,key){let lo=0,hi=list.length;while(lo<hi){const m=(lo+hi)>>1;if(key(list[m])<=t)lo=m+1;else hi=m}return list[lo-1]}
export function supportsIllfang(actor,index,tick){
  if(!actor.boss||actor.side!=='enemy'||!/^일(?:루)?팡 더 코볼트 로드$/.test(actor.name))return false;
  // Legacy combat still switches to a blade. Do not misrepresent it as the proposed spear phase.
  return !latest(index.get(actor.id)?.phases??[],tick,e=>e.t);
}
/** Shared trajectory progress is injected from the engine's public strikeProgress. Never seek from wall-clock time. */
export function selectIllfangPose(a,index,tick,tickMs,strikeProgress){
  const now=tick*tickMs,entry=index.get(a.id),span=latest(entry?.spans??[],tick,s=>s.start),prep=latest(entry?.preps??[],tick,e=>e.t);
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

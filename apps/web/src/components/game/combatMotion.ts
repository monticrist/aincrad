import type { StageEventView } from '@aincrad/shared';

/** Presentation only: times are the settled replay's milliseconds, never simulation time. */
export type Point = { x: number; y: number };
export type Strike = { at: number; start: number; dash: number; hold: number; end: number; skill: boolean; target: number };
export type Pose = { reach: number; lift: number; swing: number; lean: number; squash: number; trail: number };
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b-a)*t;
export const smooth = (v: number) => { const t=clamp01(v); return t*t*(3-2*t); };
const out = (v: number) => 1-(1-clamp01(v))**3;
const idle: Pose = { reach:0, lift:0, swing:0, lean:0, squash:0, trail:0 };

export interface Exchange { from: number; to: number; start: number; end: number; declared: number; impact: number | null; cover: boolean }
export interface MotionPlan { hunters: Strike[][]; foes: Map<number, Strike[]>; exchanges: Exchange[]; initial: number[] }

/** Forward motion is short and linear; retreat is longer, airborne and eases into landing. */
export function strikePose(s: Strike | undefined, now: number): Pose {
  if (!s || now < s.start || now >= s.end) return idle;
  if (now < s.dash) {
    const p=smooth((now-s.start)/Math.max(1,s.dash-s.start));
    return { reach:-0.12*p, lift:0, swing:-0.65*p, lean:-0.35*p, squash:0.1*p, trail:0 };
  }
  if (now < s.at) {
    const p=clamp01((now-s.dash)/Math.max(1,s.at-s.dash));
    return { reach:mix(-0.12,1,p), lift:0, swing:mix(-0.65,1.0,p**2), lean:0.72*p-0.35*(1-p), squash:-0.07*p, trail:Math.sin(p*Math.PI)*0.85 };
  }
  if (now < s.hold) {
    const p=clamp01((now-s.at)/Math.max(1,s.hold-s.at));
    return { reach:1, lift:0, swing:1+0.22*out(p), lean:0.72-0.18*p, squash:-0.07+0.07*p, trail:0 };
  }
  const p=clamp01((now-s.hold)/Math.max(1,s.end-s.hold));
  const hop=4*p*(1-p);
  return { reach:1-smooth(p), lift:hop*(s.skill?22:17), swing:1.22*(1-out(p)), lean:0.54*(1-p)-0.65*hop, squash:0.10*Math.max(0,1-Math.abs(p-0.91)/0.09), trail:0 };
}

/** Latest authored stroke, not an animation restarted by an impact callback. */
export function activeStrike(track: Strike[] | undefined, now: number): Strike | undefined {
  if (!track) return undefined;
  let lo=0, hi=track.length;
  while(lo<hi) { const mid=(lo+hi)>>>1; if(track[mid]!.start<=now) lo=mid+1; else hi=mid; }
  const s=track[lo-1];
  return s && now<s.end ? s : undefined;
}

export function buildMotion(events: StageEventView[], times: number[], count: number, initial?: number[]): MotionPlan {
  const hunters: Strike[][]=Array.from({length:count},()=>[]);
  const foes=new Map<number,Strike[]>();
  const pending=new Map<number,number>();
  let wind=0, enc=0;
  const add=(track:Strike[],at:number,skill:boolean,target:number,earliest:number,enemy=false)=>{
    const previous=track.at(-1);
    // Combo traces can contain two damage results on the same beat: retain the stronger stroke.
    if(previous?.at===at) { if(skill) previous.skill=true; return; }
    const afterPrevious=previous ? previous.at+Math.min(45,(at-previous.at)*0.25) : 0;
    // Longer approach/hold windows so dash → contact → retreat reads as weight, not a teleport
    const start=Math.min(at,Math.max(earliest,at-(skill?280:190),afterPrevious));
    const dash=Math.max(start,at-(skill?135:95));
    const hold=at+(skill?125:72);
    const stroke={at,start,dash,hold,end:hold+(enemy?280:skill?390:320),skill,target};
    // End the preceding recovery before the next wind-up. No duplicate impacts.
    if(previous && previous.end>start) {
      previous.end=start;
      previous.hold=Math.min(previous.hold,previous.at+(start-previous.at)*0.55);
    }
    track.push(stroke);
  };
  events.forEach((e,i)=>{
    const at=times[i]!;
    if(e.k==='enc') { enc=at; wind=at; pending.clear(); return; }
    if(e.k==='act') { if(e.a==='skill') pending.set(e.i??0,at); else pending.delete(e.i??0); return; }
    if(e.k==='cut') { pending.delete(e.i??0); return; }
    if(e.k==='wind') { wind=at; return; }
    if(e.k==='break') { wind=at; return; }
    if(e.k==='hit'||e.k==='miss'||e.k==='ally') {
      const actor=e.k==='ally'?e.i:0;
      const track=hunters[actor];
      if(track) add(track,at,!!e.skill,0,Math.max(enc,pending.get(actor)??enc));
      pending.delete(actor);
    } else if(e.k==='mon'||e.k==='flank') {
      const index=e.k==='flank'?e.side:0;
      const track=foes.get(index)??[];
      add(track,at,e.k==='mon'&&!!e.ability,e.tgt??0,e.k==='mon'?Math.max(enc,wind):enc,true);
      foes.set(index,track);
    }
  });
  let lastStart=0;
  const exchanges:Exchange[]=[];
  events.forEach((e,i)=>{
    if(e.k!=='switch'||e.from===e.to||!hunters[e.from]||!hunters[e.to]) return;
    const declared=times[i]!;
    // Cover is defensive: it must not create an attack that the trace never recorded.
    // A relay swaps ranks around the incoming hunter's actual next impact, if close enough.
    const linked = events.findIndex((x,j) => j>i && x.link===i && (x.k==='hit'||x.k==='ally'||x.k==='miss'));
    const next=e.cover ? undefined : hunters[e.to]!.find(s=>linked>=0 ? s.at===times[linked] : s.at>=declared&&s.at<=declared+650);
    const desired=next?next.at+55:declared+65;
    const start=Math.max(lastStart,desired);
    lastStart=start;
    exchanges.push({from:e.from,to:e.to,start,end:start+(e.cover?280:340),declared,impact:next?.at??null,cover:!!e.cover});
  });
  return {hunters,foes,exchanges,initial:initial??Array.from({length:count},(_,i)=>[0,3,1,4,2,5,6][i]??i)};
}

/** Formation slots are owned by identities. Exchanges persist until a new bout; no swapping HP/name/weapon. */
export function formationAt(plan: MotionPlan, now: number, slot: (i:number)=>Point, reduced=false): {at:Point; lift:number}[] {
  const owners=[...plan.initial];
  type Move={from:Point; to:Point; start:number; end:number; back:boolean};
  const moves=new Map<number,Move>();
  const get=(i:number,t:number):{at:Point;lift:number}=>{
    const m=moves.get(i);
    if(!m) return {at:slot(owners[i]??i),lift:0};
    const p=reduced?1:clamp01((t-m.start)/(m.end-m.start));
    if(p===1) return {at:m.to,lift:0};
    if(p===0) return {at:m.from,lift:0};
    const k=m.back?smooth(p):out(p);
    // A slight lateral separation prevents the two silhouettes crossing exactly.
    const side= reduced?0:Math.sin(Math.PI*p)*(m.back?8:-8);
    return {at:{x:mix(m.from.x,m.to.x,k),y:mix(m.from.y,m.to.y,k)+side},lift:reduced?0:(m.back?18:4)*4*p*(1-p)};
  };
  for(const e of plan.exchanges) {
    if(e.start>now) break;
    const from=get(e.from,e.start).at,to=get(e.to,e.start).at;
    const old=owners[e.from]!;
    owners[e.from]=owners[e.to]!; owners[e.to]=old;
    moves.set(e.from,{from,to:slot(owners[e.from]!),start:e.start,end:e.end,back:true});
    moves.set(e.to,{from:to,to:slot(owners[e.to]!),start:e.start,end:e.end,back:false});
  }
  return owners.map((_,i)=>get(i,now));
}

/** Impact recoil peaks immediately, then settles asymmetrically. */
export function recoil(age:number, duration=220):number {
  if(age<0||age>=duration) return 0;
  return (1-clamp01(age/duration))**2;
}

/** A hit-stop consumes only the actual overlapping part of this wall-clock frame. */
export function playbackDelta(previous:number, real:number, freezeUntil:number, slowUntil:number, reduced=false):number {
  const from=Math.max(previous,real-100,freezeUntil);
  if(from>=real) return 0;
  const slowed=reduced?0:Math.max(0,Math.min(real,slowUntil)-from);
  return real-from-slowed*0.52;
}

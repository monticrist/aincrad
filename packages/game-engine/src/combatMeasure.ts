/**
 * Pure spatial primitives. No RNG, I/O, engine state, or renderer dependency.
 * Scaffold only: callers must version-gate and supply actual authored timings,
 * reachable poses, observed threats and live occupants. Never grants a hit.
 */
import type { EffectiveMeasure } from './combatMeasureProfiles.ts';
export type Point = {x:number;y:number};
export type Phase = 'prepare'|'entry'|'contact'|'recover'|'exit';
export interface SpaceBody {id:string;pos:Point;radius:number}
export interface Capsule {a:Point;b:Point;radius:number}
export interface Reservation {
  owner:string;
  action:string;
  phase:Phase;
  kind:'body'|'weapon';
  startMs:number;
  endMs:number;
  shape:Capsule;
  /** Only the intended target's weapon-contact volume can be exempted. */
  contactTarget?:string;
}
const EPS = 1e-8;
const sq = (v:number) => v*v;
const d2 = (a:Point,b:Point) => sq(a.x-b.x)+sq(a.y-b.y);
const cross = (a:Point,b:Point,c:Point) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const clamp = (n:number,lo:number,hi:number) => Math.max(lo,Math.min(hi,n));
export function pointSegmentDistance(p:Point,a:Point,b:Point):number {
  const len=d2(a,b);
  const t=len<=EPS?0:clamp(((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/len,0,1);
  return Math.hypot(p.x-a.x-t*(b.x-a.x),p.y-a.y-t*(b.y-a.y));
}
function segmentsCross(a:Point,b:Point,c:Point,d:Point):boolean {
  const ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);
  return ((ab1>EPS&&ab2< -EPS)||(ab2>EPS&&ab1< -EPS)) &&
    ((cd1>EPS&&cd2< -EPS)||(cd2>EPS&&cd1< -EPS));
}
export function capsuleDistance(a:Capsule,b:Capsule):number {
  if (segmentsCross(a.a,a.b,b.a,b.b)) return 0;
  return Math.min(pointSegmentDistance(a.a,b.a,b.b),pointSegmentDistance(a.b,b.a,b.b),
    pointSegmentDistance(b.a,a.a,a.b),pointSegmentDistance(b.b,a.a,a.b));
}
export function capsulesOverlap(a:Capsule,b:Capsule):boolean {
  return capsuleDistance(a,b)+EPS<a.radius+b.radius;
}
export function bodyCapsule(body:SpaceBody):Capsule {
  return {a:body.pos,b:body.pos,radius:body.radius};
}
/** Centre-to-target-surface convention. No change to existing reachTo semantics. */
export function surfaceDistance(actor:Point,target:SpaceBody):number {
  return Math.max(0,Math.sqrt(d2(actor,target.pos))-target.radius);
}
export type DistanceState = 'tooClose'|'direct'|'between'|'ready'|'far';
export function distanceState(distance:number,p:EffectiveMeasure):DistanceState {
  if(distance<p.direct.min) return 'tooClose';
  if(distance<=p.direct.max) return 'direct';
  if(distance<p.ready.min) return 'between';
  return distance<=p.ready.max?'ready':'far';
}
export function localPoint(pos:Point,heading:number,forward:number,lateral=0):Point {
  const c=Math.cos(heading),s=Math.sin(heading);
  return {x:pos.x+c*forward-s*lateral,y:pos.y+s*forward+c*lateral};
}
export function timeOverlaps(a:Reservation,b:Reservation):boolean {
  return a.startMs<b.endMs&&b.startMs<a.endMs;
}
function validInterval(startMs:number,endMs:number) {
  if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs) throw new RangeError('invalid reservation interval');
}
/** Swept body, not merely endpoint collision. For entry/exit or a movement substep. */
export function travelReservation(o:{owner:string;action:string;phase:'entry'|'exit'|'recover';from:Point;to:Point;radius:number;startMs:number;endMs:number}):Reservation {
  validInterval(o.startMs,o.endMs);
  return {owner:o.owner,action:o.action,phase:o.phase,kind:'body',startMs:o.startMs,endMs:o.endMs,shape:{a:o.from,b:o.to,radius:o.radius}};
}
/**
 * Conservative 2D footprint at a fixed pose. Lateral width is full width.
 * Contact uses caller-supplied physical forward reach (NOT activation/lunge range).
 * A rotating/translating weapon must be sampled into additional phase intervals by
 * the integration adapter. This is not exact animated sword/weapon collision.
 */
export function poseReservations(o:{owner:string;action:string;phase:'prepare'|'contact'|'recover';pos:Point;heading:number;bodyRadius:number;forward:number;measure:EffectiveMeasure;startMs:number;endMs:number;targetId?:string}):Reservation[] {
  validInterval(o.startMs,o.endMs);
  const p=o.measure;
  const width=Math.max(o.bodyRadius,p.width/2);
  const rear=Math.max(o.bodyRadius,p.rear);
  const forward=Math.max(o.bodyRadius,o.forward);
  const common={owner:o.owner,action:o.action,phase:o.phase,startMs:o.startMs,endMs:o.endMs};
  const body:Reservation={...common,kind:'body',shape:{a:o.pos,b:o.pos,radius:o.bodyRadius}};
  // Capsule conservatively covers the operating corridor including rear clearance.
  // Wide sweeps need a wider capsule; the style-specific profile determines width.
  const weapon:Reservation={...common,kind:'weapon',shape:{
    a:localPoint(o.pos,o.heading,-rear),
    b:localPoint(o.pos,o.heading,forward),
    radius:width
  },...(o.phase==='contact'&&o.targetId?{contactTarget:o.targetId}:{})};
  return [body,weapon];
}
export interface SpaceConflict {kind:'body'|'reservation'|'boundary';withId:string;phase:Phase}
export function insideField(s:Capsule,field:{w:number;h:number}):boolean {
  return [s.a,s.b].every(p=>p.x-s.radius>=-EPS&&p.x+s.radius<=field.w+EPS&&p.y-s.radius>=-EPS&&p.y+s.radius<=field.h+EPS);
}
/**
 * Caller supplies observed static bodies for candidate planning, and actual
 * authoritative bodies at execution/contact. Reservation conflict is deliberately
 * conservative: swept segments at different times in the same interval may
 * conflict, so keep windows short and subdivide moving phases.
 */
export function conflicts(candidate:readonly Reservation[],bodies:readonly SpaceBody[],existing:readonly Reservation[],field:{w:number;h:number}):SpaceConflict[] {
  const out:SpaceConflict[]=[];
  for(const r of candidate) {
    if(!insideField(r.shape,field)) out.push({kind:'boundary',withId:'field',phase:r.phase});
    for(const b of bodies) {
      if(b.id===r.owner||(r.kind==='weapon'&&r.phase==='contact'&&b.id===r.contactTarget)) continue;
      if(capsulesOverlap(r.shape,bodyCapsule(b))) out.push({kind:'body',withId:b.id,phase:r.phase});
    }
    for(const other of existing) {
      if(other.owner===r.owner||!timeOverlaps(r,other)) continue;
      if(capsulesOverlap(r.shape,other.shape)) out.push({kind:'reservation',withId:other.owner,phase:r.phase});
    }
  }
  return out;
}
/** Pure reservation book operations. Authority owns lifecycle and tie-breaking. */
export function expireReservations(book:readonly Reservation[],nowMs:number):Reservation[] {
  return book.filter(r=>r.endMs>nowMs);
}
export function releaseAction(book:readonly Reservation[],owner:string,action:string):Reservation[] {
  return book.filter(r=>r.owner!==owner||r.action!==action);
}
/** A waiting/entry candidate must be in the preferred distance band and field.
 * Safety, reachable paths, missions, and timing are evaluated by the caller.
 * Stable ordering starts at the actor's preferred angle; no random spreading.
 */
export function readyCandidates(target:SpaceBody,measure:EffectiveMeasure,preferredAngle:number,field:{w:number;h:number},radius:number):Point[] {
  const out:Point[]=[];
  for(const surface of [measure.ready.min,(measure.ready.min+measure.ready.max)/2,measure.ready.max]) {
    for(let k=0;k<16;k++) {
      const a=preferredAngle+Math.ceil(k/2)*(k%2?1:-1)*Math.PI/8;
      const p=localPoint(target.pos,a,target.radius+surface);
      if(insideField({a:p,b:p,radius},field)) out.push(p);
    }
  }
  return out;
}

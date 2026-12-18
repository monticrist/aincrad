import { isSweep, strikeProgress, weaponAt } from '@aincrad/game-engine/public';
import type { BattleFrame } from '@aincrad/shared';
import { axePath } from './illfangAxe.js';
import { frameStateAt, type StageActor } from './sampler.ts';
import type { IllfangTimeline } from './illfangPose.js';
import type { AxeAim } from './illfangRigRuntime.js';

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));

/** Resolve only the visible attack. Neither future hits nor the outcome of a swing
 * selects the pose. Use the centre line of the blade, not the animated hand. */
export function contactAim(boss:StageActor,timeline:IllfangTimeline,tick:number,
  pose:{clip:string;time:number},actors:StageActor[],frames:BattleFrame[]):AxeAim|null {
  const aim=axePath(pose.clip,pose.time);
  if(!aim || aim.weight<=0)return null;
  const entry=timeline.get(boss.id);
  const span=entry?.spans.findLast(s=>s.start<=tick);
  if(!span || (span.cancelled && tick>=span.end))return null;
  const tr=span.traj;
  const stopped=span.stop && tick>=span.stop.t ? span.stop : undefined;
  const contactTime=Math.min(tick,stopped?.t??span.impact);
  const fixed=contactTime<tick?frameStateAt(frames,contactTime):null;
  const origin=fixed?.get(boss.id)??boss;
  const area=span.area;
  const angle=tr?.dir??area.dir;
  if(tr && tr.kind==='thrust'){
    const p=stopped?.p??strikeProgress(tr,tick);
    const front=weaponAt(tr,p);
    // The descending edge meets the front at melee height, then the remaining
    // ground wave continues beyond the physical reach of the arm.
    const drop=clamp(p/.22,0,1);
    aim.angle=wrap(front.angle-boss.facing);
    aim.reach=clamp(front.front+.2,1.56,3.1);
    aim.height=3.12-2.26*(drop*drop*(3-2*drop))-.34*p;
    if(p>0 && pose.time<=1.35)aim.weight=Math.max(aim.weight,drop);
    return aim;
  }

  const sweep=tr && isSweep(tr.kind);
  let heading=angle;
  if(sweep){
    const p=stopped?.p??strikeProgress(tr,tick);
    heading=weaponAt(tr,p).angle;
  }
  const half=(area.angle??120)*Math.PI/360;
  const primary=entry?.preps.findLast(e=>e.t<=span.start)?.target;
  let target=angle,reach=aim.reach,weighted=0,total=0;
  for(const actor of actors){
    if(actor.side!=='ally')continue;
    const point=fixed?.get(actor.id)??actor;
    if(('ph' in point?point.ph:point.phase)==='down')continue;
    const x=point.x-origin.x,y=point.y-origin.y,r=Math.hypot(x,y);
    if(r<.1 || r>area.radius+(actor.body??.3))continue;
    const dir=Math.atan2(y,x),offset=wrap(dir-angle);
    if(area.shape==='cone' && Math.abs(offset)>half+.15)continue;
    if(!sweep && actor.id===primary){
      target=angle+clamp(offset,-half,half);
      reach=r;
      break;
    }
    // Only flex the elbow in a directional sweep. Its angular progress stays
    // locked to the engine even if an ally dodges or another enters the path.
    const weight=Math.exp(-.5*(wrap(dir-heading)/.29)**2);
    weighted+=r*weight;
    total+=weight;
  }
  if(sweep){
    reach=(weighted+.065*aim.reach)/(total+.065);
  }else{
    // A basic cone resolves at one instant. Meet the intended opponent at
    // that instant and let the end of the arc play during recovery.
    const p=clamp((pose.time-1.30)/.40,0,1);
    heading=p<.5?angle+half+(target-angle-half)*p*2:target+(angle-half-target)*(p-.5)*2;
  }
  aim.angle=wrap(heading-boss.facing);
  aim.reach=clamp(reach,1.52,3.18);
  return aim;
}

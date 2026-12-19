import { strikeProgress } from '@aincrad/game-engine/public';
import type { BattleFrame } from '@aincrad/shared';
import { contactAim } from './illfangContact.ts';
import { axeEdge, createIllfangRigRenderer, RIG_FOOT_Y, sampleIllfangRig, type IllfangRigRenderer } from './illfangRigRuntime.js';
import { supportsIllfang, selectIllfangPose, type IllfangTimeline } from './illfangPose.js';
import type { StageActor } from './sampler.ts';
import { actorScale, AXIS_X, AXIS_Y, type Vec } from './projection.ts';
import { paintRigCast } from './painter.ts';

// Vite bundles the exact committed asset. Fetch only when the raid-lab option is enabled.
const AXE_URL = new URL('../../../../../../assets/bosses/illfang/v0.4/illfang_axe.glb', import.meta.url).href;
const SPEAR_URL = new URL('../../../../../../assets/bosses/illfang/v0.4/illfang_spear.glb', import.meta.url).href;
export async function loadIllfangStage(signal:AbortSignal, weapon:'axe'|'spear'='axe'):Promise<IllfangRigRenderer> {
  const response=await fetch(weapon==='spear'?SPEAR_URL:AXE_URL,{signal});
  if(!response.ok)throw Error(`Illfang GLB HTTP ${response.status}`);
  const bytes=await response.arrayBuffer();
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const rig=createIllfangRigRenderer(bytes);
  if(rig.model.phase!==weapon){rig.dispose();throw Error('Unexpected Illfang phase')}
  return rig;
}
export interface RiggedActorLayer {
  paintTrail(g:CanvasRenderingContext2D):void;
  supports(a:StageActor):boolean;
  draw(g:CanvasRenderingContext2D,a:StageActor,at:Vec,opacity:number):boolean;
}
// Sample the cutting edge from the same solved skeleton as the mesh. Rebuild
// the last 110 ms from the playback cursor so a pause or seek leaves no ghost.
function edgeTrail(rig:IllfangRigRenderer,boss:StageActor,timeline:IllfangTimeline,
  tick:number,tickMs:number,actors:StageActor[],frames:BattleFrame[],s:number) {
  const points:Vec[]=[];
  const c=Math.cos(boss.facing),sn=Math.sin(boss.facing);
  for(let i=5;i>=0;i--){
    const at=tick-i*22/tickMs;
    const pose=selectIllfangPose(boss,timeline,at,tickMs,strikeProgress);
    const aim=contactAim(boss,timeline,at,pose,actors,frames);
    if(!aim || aim.weight<.35)continue;
    const {worlds}=sampleIllfangRig(rig.model,pose.clip,pose.time,false,aim);
    const [x,y,z]=axeEdge(rig.model,worlds);
    const dx=x*sn+z*c,dy=-x*c+z*sn;
    points.push({x:s*(AXIS_X.x*dx+AXIS_Y.x*dy),y:s*(AXIS_X.y*dx+AXIS_Y.y*dy-1.35*y)});
  }
  return points;
}
function drawEdgeTrail(g:CanvasRenderingContext2D,points:Vec[],origin:Vec,s:number){
  if(points.length<2)return;
  g.save();g.translate(origin.x,origin.y);g.lineCap='round';
  for(let i=1;i<points.length;i++){
    const p=points[i-1]!,q=points[i]!,t=i/(points.length-1);
    if(Math.hypot(p.x-q.x,p.y-q.y)<.2)continue;
    g.beginPath();g.moveTo(p.x,p.y);g.lineTo(q.x,q.y);
    g.strokeStyle='#ffb656';g.globalAlpha=.32*t;g.lineWidth=Math.max(1,.17*s*t);g.stroke();
    g.strokeStyle='#fff4ca';g.globalAlpha=.93*t;g.lineWidth=Math.max(1,.046*s*t);g.stroke();
  }
  g.restore();
}
/** Render into a small transparent WebGL canvas, immediately composite in the existing depth-sort pass. */
export function illfangLayer(rig:IllfangRigRenderer,timeline:IllfangTimeline,tick:number,tickMs:number,pxPerM:number,actors:StageActor[],frames:BattleFrame[],reduced:boolean,defeated=false):RiggedActorLayer {
  let trail: {points:Vec[];origin:Vec}|undefined;
  return {
    paintTrail(g){if(trail)drawEdgeTrail(g,trail.points,trail.origin,pxPerM)},
    supports:supportsIllfang,
    draw(g,a,at,opacity){
      if(!supportsIllfang(a))return false;
      const pose=defeated ? {clip:`${rig.model.phase}_stagger`, time:a.reelAge/1000}
        : selectIllfangPose(a,timeline,tick,tickMs,strikeProgress);
      const fade=a.down?Math.max(0,1-(a.downAge??0)/1200):1;
      if(fade===0)return true;
      // Bound the intermediate resolution; the foot anchor and world-space scale stay unchanged.
      const scale=Math.min(55,Math.max(14,pxPerM*(window.devicePixelRatio||1)));
      try {
        const aim=!defeated&&rig.model.phase==='axe'?contactAim(a,timeline,tick,pose,actors,frames):null;
        if(!rig.render({...pose,aim,facing:a.facing,scale,flash:a.flash?1:0}))return false;
        g.canvas.dataset.bossClip=pose.clip;
        const s=pxPerM/scale;
        g.save();
        try {
          g.globalAlpha=opacity*fade;
          if(!a.down){g.fillStyle='#263a4559';g.beginPath();g.ellipse(at.x,at.y+1,(a.body??1.1)*pxPerM*.95,(a.body??1.1)*pxPerM*.43,0,0,Math.PI*2);g.fill()}
          // The sampled bound already respects reduced motion. Keep the footprint grounded.
          const k=actorScale(pxPerM);
          const y=at.y-a.hop*k;
          g.translate(at.x,y);
          if(aim && !reduced){
            const points=edgeTrail(rig,a,timeline,tick,tickMs,actors,frames,pxPerM);
            trail={points,origin:{x:at.x,y}};
            const edge=points.at(-1);
            if(edge && aim.weight>.85 && Math.abs(edge.x)<1.1*pxPerM && edge.y<-1.45*pxPerM){
              g.globalAlpha*=.68;
            }
          }
          paintRigCast(g,a,k,false);
          g.drawImage(rig.canvas,-256*s,-RIG_FOOT_Y*s,512*s,512*s);
          paintRigCast(g,a,k,true);
        } finally {g.restore()}
        return true;
      } catch {return false} // Never prevent the legacy renderer from drawing the encounter.
    },
  };
}

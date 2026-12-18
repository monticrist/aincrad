import { strikeProgress } from '@aincrad/game-engine/public';
import { createIllfangRigRenderer, RIG_FOOT_Y, type IllfangRigRenderer } from './illfangRigRuntime.js';
import { supportsIllfang, selectIllfangPose, type IllfangTimeline } from './illfangPose.js';
import type { StageActor } from './sampler.ts';
import { actorScale, type Vec } from './projection.ts';
import { paintRigCast } from './painter.ts';

// Vite bundles the exact committed asset. Fetch only when the raid-lab option is enabled.
const AXE_URL = new URL('../../../../../../assets/bosses/illfang/v0.4/illfang_axe.glb', import.meta.url).href;
export async function loadIllfangStage(signal:AbortSignal, previewSpearUrl?: string):Promise<IllfangRigRenderer> {
  const response=await fetch(previewSpearUrl ?? AXE_URL,{signal});
  if(!response.ok)throw Error(`Illfang GLB HTTP ${response.status}`);
  const bytes=await response.arrayBuffer();
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const rig=createIllfangRigRenderer(bytes);
  if(rig.model.phase!==(previewSpearUrl ? 'spear' : 'axe')){rig.dispose();throw Error('Unexpected Illfang phase')}
  return rig;
}
export interface RiggedActorLayer {
  supports(a:StageActor):boolean;
  draw(g:CanvasRenderingContext2D,a:StageActor,at:Vec,opacity:number):boolean;
}
/** Render into a small transparent WebGL canvas, immediately composite in the existing depth-sort pass. */
export function illfangLayer(rig:IllfangRigRenderer,timeline:IllfangTimeline,tick:number,tickMs:number,pxPerM:number):RiggedActorLayer {
  return {
    supports:a=>supportsIllfang(a,timeline,tick),
    draw(g,a,at,opacity){
      if(!supportsIllfang(a,timeline,tick))return false;
      const pose=selectIllfangPose(a,timeline,tick,tickMs,strikeProgress);
      const fade=a.down?Math.max(0,1-(a.downAge??0)/1200):1;
      if(fade===0)return true;
      // Bound the intermediate resolution; the foot anchor and world-space scale stay unchanged.
      const scale=Math.min(55,Math.max(14,pxPerM*(window.devicePixelRatio||1)));
      try {
        if(!rig.render({...pose,facing:a.facing,scale,flash:a.flash?1:0}))return false;
        const s=pxPerM/scale;
        g.save();
        try {
          g.globalAlpha=opacity*fade;
          if(!a.down){g.fillStyle='#263a4559';g.beginPath();g.ellipse(at.x,at.y+1,(a.body??1.1)*pxPerM*.95,(a.body??1.1)*pxPerM*.43,0,0,Math.PI*2);g.fill()}
          // The sampled bound already respects reduced motion. Keep the footprint grounded.
          const k=actorScale(pxPerM);
          const y=at.y-a.hop*k;
          g.translate(at.x,y);
          paintRigCast(g,a,k,false);
          g.drawImage(rig.canvas,-256*s,-RIG_FOOT_Y*s,512*s,512*s);
          paintRigCast(g,a,k,true);
        } finally {g.restore()}
        return true;
      } catch {return false} // Never prevent the legacy renderer from drawing the encounter.
    },
  };
}

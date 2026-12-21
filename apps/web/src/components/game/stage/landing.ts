import { AXIS_X, AXIS_Y, project, type Camera, type Viewport } from './projection.ts';
import type { MotionScript } from './motionScript.ts';

export const SCAR_MS=5000;
export const WAVE_MS=580;
const tau=2*Math.PI;
const sat=(v:number)=>Math.max(0,Math.min(1,v));

export function landingAt(age:number) {
  if(age<0 || age>=SCAR_MS) return null;
  const q=sat(age/WAVE_MS);
  return {cracks:sat((SCAR_MS-age)/1350),front:.14+.86*(1-(1-sat(q*1.55))**3),light:(1-q)**1.5};
}

// The arena texture is never written to. Rebuild the footprint in world space
// from the event, so paused frames, backward seeks and zoom agree.
export function paintLandings(g:CanvasRenderingContext2D,events:MotionScript['landings'],now:number,
  cam:Camera,vp:Viewport,reduced:boolean) {
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]!,age=now-e.atMs;
    if(age>=SCAR_MS)break;
    const frame=landingAt(age);
    if(!frame)continue;
    const at=project(cam,vp,e.x,e.y);
    const r=cam.s*e.radius;
    if(r<=0||at.x< -2*r||at.y< -2*r||at.x>vp.w+2*r||at.y>vp.h+2*r)continue;
    let seed=(Math.round(e.x*1301+e.y*691)+e.atMs)|0;
    function rand(){seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296;}
    const {cracks,front,light}=frame;
    g.save();
    g.translate(at.x,at.y);
    g.transform(AXIS_X.x*r,AXIS_X.y*r,AXIS_Y.x*r,AXIS_Y.y*r,0,0);
    g.lineJoin='round';
    const circle=(d:number)=>{g.beginPath();g.arc(0,0,d,0,tau);};
    g.globalAlpha=cracks*.26;
    g.fillStyle='#251b25';circle(.32);g.fill();
    // Broken dark seams with a narrow highlight on the raised edge.
    const seams=new Path2D();
    for(let j=0;j<10;j++){
      const a=tau*(j+rand()*.65)/10,dx=Math.cos(a),dy=Math.sin(a);
      const reach=.50+rand()*.48;
      seams.moveTo(dx*.08,dy*.08);
      for(let k=1;k<=5;k++){
        const t=reach*k/5,side=(rand()-.5)*.16;
        const x=dx*t-dy*side,y=dy*t+dx*side;
        seams.lineTo(x,y);
        if(k===3){
          const b=a+(rand()>.5?1:-1)*.92;
          seams.lineTo(x+Math.cos(b)*.14,y+Math.sin(b)*.14);
          seams.lineTo(x+Math.cos(b-.45)*.23,y+Math.sin(b-.45)*.23);
          seams.moveTo(x,y);
        }
      }
    }
    g.globalAlpha=.83*cracks;
    g.lineWidth=Math.max(.033,1.5/r);g.strokeStyle='#251924';g.stroke(seams);
    g.translate(.006,.014);g.lineWidth=Math.max(.009,.6/r);
    g.strokeStyle=light>.16?'#ffd884':'#fff3dc';g.stroke(seams);g.translate(-.006,-.014);
    if(light>0){
      const d=reduced?1:front;
      g.globalAlpha=light*(reduced?.24:.76);
      const wave=g.createRadialGradient(0,0,0,0,0,d);
      wave.addColorStop(0,'#ff8a2700');wave.addColorStop(.58,'#ffa13338');wave.addColorStop(1,'#fff0be');
      circle(d);g.fillStyle=wave;g.fill();
      circle(1);g.lineWidth=.035;g.strokeStyle='#ff893f';g.stroke();
      circle(d);g.lineWidth=.105;g.strokeStyle='#ff6619';g.stroke();
      g.lineWidth=.052;g.strokeStyle='#fff7da';g.stroke();
      circle(d*.78);g.lineWidth=.019;g.stroke();
      if(!reduced)for(let n=0;n<23;n++){
        const a=rand()*tau,t=age/WAVE_MS;
        const dist=(.18+rand()*.79)*d;
        const h=Math.sin(t*Math.PI)*(.12+.44*rand());
        const x=Math.cos(a)*dist,y=Math.sin(a)*dist;
        const size=(.017+.044*rand())*(1-t);
        g.fillStyle=n%3?'#ffde94':'#44333c';
        g.beginPath();g.moveTo(x+size,y-h);g.lineTo(x-size,y-h+size);g.lineTo(x,y-h-size*2);g.fill();
      }
    }
    g.restore();
  }
}

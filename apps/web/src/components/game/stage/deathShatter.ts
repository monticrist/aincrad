import { LAST_ATTACK, smooth01 } from './lastAttack.ts';
import type { Vec } from './projection.ts';

export const DEATH_CAPTURE = { size: 512, foot: { x: 256, y: 360 }, scale: 40 } as const;
type Capture = (g: CanvasRenderingContext2D) => void;
type Shard = { a: Vec; b: Vec; c: Vec; center: Vec; vx: number; vy: number; spin: number; delay: number };

function random(seed: number) {
  let state = seed || 1;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
}

/** Shared jittered vertices form a tessellation, rather than unrelated particles. */
export function makeShards(seed: number): Shard[] {
  const rnd = random(seed);
  const n = 24, step = DEATH_CAPTURE.size / n;
  const vertices = Array.from({ length: n+1 }, (_, y) => Array.from({ length: n+1 }, (_, x) => ({
    x: x*step + (x===0||x===n?0:(rnd()-.5)*step*.65),
    y: y*step + (y===0||y===n?0:(rnd()-.5)*step*.65),
  })));
  const out: Shard[] = [];
  function add(a: Vec,b: Vec,c: Vec) {
    const center={x:(a.x+b.x+c.x)/3,y:(a.y+b.y+c.y)/3};
    out.push({a,b,c,center,vx:(center.x-256)*.62+(rnd()-.5)*120,vy:-70-rnd()*115,
      spin:(rnd()-.5)*4.5,delay:rnd()*.32});
  }
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const a=vertices[y]![x]!, b=vertices[y]![x+1]!, c=vertices[y+1]![x]!, d=vertices[y+1]![x+1]!;
    if(rnd()<.5){add(a,b,c);add(b,d,c)}else{add(a,b,d);add(a,d,c)}
  }
  return out;
}

/** Capture one genuine rendered pose, then disperse pieces of its silhouette. Works with both stage renderers. */
export class DeathShatter {
  private source: HTMLCanvasElement | null = null;
  private tint: HTMLCanvasElement | null = null;
  private shards: Shard[] = [];
  private key = '';
  private capture(key: string, seed: number, paint: Capture) {
    if(this.key===key&&this.source&&this.tint)return;
    const source=document.createElement('canvas'); source.width=source.height=DEATH_CAPTURE.size;
    const g=source.getContext('2d',{willReadFrequently:true});
    if(!g)return;
    paint(g);
    const {size}=DEATH_CAPTURE;
    const img=g.getImageData(0,0,size,size);
    // Exclude translucent ground shadows, without adding any new body geometry.
    for(let i=3;i<img.data.length;i+=4)if(img.data[i]!<100)img.data[i]=0;
    g.putImageData(img,0,0);
    // A thin sword or silhouette edge must not disappear between sample points.
    const inside=(p:Vec,a:Vec,b:Vec,c:Vec)=>{
      const cross=(u:Vec,v:Vec)=>(v.x-u.x)*(p.y-u.y)-(v.y-u.y)*(p.x-u.x);
      const x=cross(a,b),y=cross(b,c),z=cross(c,a);
      return (x>=0&&y>=0&&z>=0)||(x<=0&&y<=0&&z<=0);
    };
    this.shards=makeShards(seed).filter(s=>{
      const x0=Math.max(0,Math.floor(Math.min(s.a.x,s.b.x,s.c.x))), x1=Math.min(size-1,Math.ceil(Math.max(s.a.x,s.b.x,s.c.x)));
      const y0=Math.max(0,Math.floor(Math.min(s.a.y,s.b.y,s.c.y))), y1=Math.min(size-1,Math.ceil(Math.max(s.a.y,s.b.y,s.c.y)));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)
        if(img.data[(y*size+x)*4+3]!>0&&inside({x:x+.5,y:y+.5},s.a,s.b,s.c))return true;
      return false;
    });
    const tint=document.createElement('canvas'); tint.width=tint.height=size;
    const tg=tint.getContext('2d'); if(!tg)return;
    tg.drawImage(source,0,0); tg.globalCompositeOperation='source-in';tg.fillStyle='#bceeff';tg.fillRect(0,0,size,size);
    this.source=source;this.tint=tint;this.key=key;
  }
  draw(g:CanvasRenderingContext2D,at:Vec,scale:number,age:number,reduced:boolean,key:string,seed:number,paint:Capture):boolean {
    if(age<0)return false;
    if(age>=(reduced?200:LAST_ATTACK.shatterEndMs))return true;
    try { this.capture(key,seed,paint); } catch { return false; }
    const src=this.source,tint=this.tint; if(!src||!tint)return false;
    const ratio=scale/DEATH_CAPTURE.scale;
    g.save();g.translate(at.x-DEATH_CAPTURE.foot.x*ratio,at.y-DEATH_CAPTURE.foot.y*ratio);g.scale(ratio,ratio);
    if(reduced||age<LAST_ATTACK.shatterStartMs) {
      g.globalAlpha=reduced?1-age/200:1;
      g.drawImage(src,0,0);
      if(!reduced){g.globalAlpha=.12+.42*smooth01(age/LAST_ATTACK.shatterStartMs);g.drawImage(tint,0,0);}
    }else{
      const progress=(age-LAST_ATTACK.shatterStartMs)/(LAST_ATTACK.shatterEndMs-LAST_ATTACK.shatterStartMs);
      for(const s of this.shards) {
        const t=Math.max(0,Math.min(1,(progress-s.delay)/(1-s.delay)));
        g.save();g.translate(s.center.x+s.vx*t,s.center.y+s.vy*t+30*t*t);g.rotate(s.spin*t);g.translate(-s.center.x,-s.center.y);
        g.beginPath();g.moveTo(s.a.x,s.a.y);g.lineTo(s.b.x,s.b.y);g.lineTo(s.c.x,s.c.y);g.closePath();g.clip();
        g.globalAlpha=1-smooth01((t-.28)/.72);g.drawImage(src,0,0);
        g.globalAlpha*=.55+.3*t;g.drawImage(tint,0,0);
        g.restore();
      }
    }
    g.restore();return true;
  }
}

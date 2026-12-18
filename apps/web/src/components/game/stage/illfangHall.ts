import { AXIS_X as X, AXIS_Y as Y, project, type Camera, type Viewport } from './projection.ts';

type G = CanvasRenderingContext2D;
const xy = (x:number,y:number) => [X.x*x+Y.x*y, X.y*x+Y.y*y] as const;
const glass=['#a9dfbd','#bda4dc','#e4b8c9','#73c4ae','#aacce2','#d7dc90','#8a94bf'];
function gradient(g:G,x:number,y:number,u:number,v:number,...colors:string[]){
  const fill=g.createLinearGradient(x,y,u,v);
  colors.forEach((c,i)=>fill.addColorStop(i/(colors.length-1),c));
  return fill;
}
function halo(g:G,x:number,y:number,r:number,color:string){
  const light=g.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,color); light.addColorStop(1,color.slice(0,7)+'00');
  g.fillStyle=light;g.fillRect(x-r,y-r,2*r,2*r);
}
function oval(g:G,x:number,y:number,w:number,h:number,fill:string|CanvasGradient){
  g.fillStyle=fill;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
}

// Draw the hall once in projected metres. Camera follow, zoom and replay seek
// only blit this layer. Floor marks and the playable boundary share the actor projection.
function buildHall(w:number,h:number){
  const left=-6,top=X.y*(w+6)-12;
  const width=X.x*w+Y.x*h+16,height=Y.y*h+6-top;
  const scale=Math.min(54,3072/width,2150/height);
  const image=document.createElement('canvas');
  image.width=Math.ceil(width*scale); image.height=Math.ceil(height*scale);
  const g=image.getContext('2d')!;
  g.setTransform(scale,0,0,scale,-left*scale,-top*scale);
  let seed=324;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const ground=()=>g.transform(X.x,X.y,Y.x,Y.y,0,0);
  // Hand-leaded, petal-shaped glass panels on the two uncut walls.
  function windows(x:number,y:number,axis:typeof X,length:number){
    g.save();g.translate(...xy(x,y));g.transform(axis.x,axis.y,0,1,0,0);
    g.fillStyle='#232939';g.fillRect(0,-10,length,10);
    const count=Math.ceil(length/6),d=length/count;
    for(let k=0;k<count;k++){
      g.save();g.translate(d*(k+.5),-4.33);g.scale(d/6,1);
      g.beginPath();g.rect(-2.97,-5.8,5.94,9);g.clip();
      g.fillStyle=gradient(g,0,-5,0,3,'#557a77','#293647','#372d4a');g.fillRect(-3,-6,6,10);
      g.translate(.4*Math.sin(2*k),.54*Math.cos(3*k));
      for(let j=0;j<8;j++){
        g.save();g.rotate(j*Math.PI/4+.18+.36*k);
        for(let i=0;i<2;i++){
          const a=glass[(k*3+j+i)%7]!,b=glass[(j*3+k+2)%7]!;
          g.fillStyle=gradient(g,-1,-.3,1,-4,a,b,j%4===0?'#f9c994':a);
          g.strokeStyle='#f6f4da91';g.lineWidth=.038;
          g.beginPath();g.moveTo(0,-.6);
          g.bezierCurveTo(.57,-1.37,1.84,-2.85,.12,-3.62);
          g.bezierCurveTo(-1.42,-3.36,-.86,-1.28,0,-.6);
          g.fill();g.stroke();g.translate(0,-3.62);
        }
        g.restore();
      }
      oval(g,0,0,.54,.54,'#ffefbf');
      oval(g,0,0,.432,.432,'#70959e');
      halo(g,.18,-.2,3.7,'#fff5ce47');
      g.fillStyle=gradient(g,0,-5.5,0,3.7,'#15243322','#f7efcf15','#202036bd');g.fillRect(-4,-7,8,12);
      for(let i=0;i<2800;i++){
        g.fillStyle=i%2?'#fffaba3d':'#33134524';
        g.fillRect(rand()*6-3,rand()*9-5.6,rand()*.072,.035);
      }
      g.restore();
    }
    for(const [y,size,c] of [[-1.25,.08,'#f6e9c8'],[-1.17,1.17,'#293346'],[-1,.07,'#8b96a4'],[-.24,.18,'#596377']] as const){
      g.fillStyle=c;g.fillRect(0,y,length,size);
    }
    for(let i=.5;i<length;i+=.8){
      g.strokeStyle='#667282';g.lineWidth=.05;g.beginPath();
      g.moveTo(i,-.28);g.lineTo(i-.29,-.59);g.lineTo(i,-.91);g.lineTo(i+.29,-.59);g.closePath();g.stroke();
    }
    g.restore();
  }
  windows(-4,-2,X,w+8);
  windows(w+4,-2,Y,h+5);
  g.save();ground();
  g.beginPath();g.rect(-4,-2,w+8,h+5);g.clip();
  g.fillStyle='#444254';g.fillRect(-4,-2,w+8,h+5);
  const n=Math.round(w/4),d=w/n,b=h/6;
  for(let i=-2;i<=n+1;i++)for(let j=-1;j<=6;j++){
    const x=d*i,y=b*j;
    g.fillStyle=['#8c8e9e','#908e9a','#9699a2','#879399'][Math.floor(rand()*4)]!;
    g.fillRect(x+.021,y+.022,d-.043,b-.044);
    g.fillStyle='#f8f2da70';g.fillRect(x+.034,y+.026,d-.056,.026);g.fillRect(x+.033,y+.025,.026,b-.055);
    for(let k=0;k<14;k++){
      const xx=x+rand()*d,yy=y+rand()*b;
      oval(g,xx,yy,rand()*.33,rand()*.12,k%2?'#342a5008':'#fff7d709');
    }
  }
  const carpet=Math.min(h*.26,5.6);
  g.save();g.translate(0,h*.5);g.scale(1,carpet/5);
  g.fillStyle=gradient(g,0,-2.5,0,2.5,'#302a46','#4b4c5a','#49405a','#334f52','#29293f');
  g.fillRect(-4,-2.55,w+8,5.1);
  for(let i=0;i<125;i++){
    const x=rand()*(w+4)-4;
    g.fillStyle=['#73c7a635','#ef8ba536','#bba4ed32','#ffdd7a34'][i%4]!;
    g.beginPath();g.moveTo(x,-2.45);g.lineTo(x+rand()*2,-2.45);g.lineTo(x+rand()*3,2.45);g.lineTo(x,2.45);g.fill();
  }
  for(const s of [-1,1]){
    g.fillStyle='#ead9ad';g.fillRect(-4,2.46*s,w+8,.034);
    g.fillStyle='#a9bfae';g.fillRect(-4,2.37*s,w+8,.018);
  }
  // Two interlaced violet ribbons with an ivory inlay. Repeat in world space.
  const weave=()=>{
    const path=new Path2D();
    path.moveTo(-2,0);
    path.bezierCurveTo(-1.12,.02,.09,2.09,1.12,2.09);
    path.bezierCurveTo(2.82,2.09,1.41,-.25,-.54,.06);
    path.bezierCurveTo(-1.95,.28,-1.59,1.74,-.6,1.47);
    path.bezierCurveTo(.52,1.19,.9,.03,2,0);
    for(const [width,color] of [[.435,'#29213f'],[.365,'#fff1d5'],[.265,'#6c4f88']] as const){
      g.strokeStyle=color;g.lineWidth=width;g.stroke(path);
    }
  };
  for(let i=-1;i<=n;i++){
    g.save();g.translate((i+.5)*d,0);g.scale(d/4,1);
    weave();g.scale(-1,-1);weave();g.restore();
  }
  g.restore();
  for(let i=0;i<=n;i++){
    halo(g,i*d,-.4,10,glass[(i+2)%7]+'8f');
    halo(g,i*d-2,h-1,9,glass[(i+4)%7]+'95');
    halo(g,i*d+2,h*.5,5,i%2?'#ef84ae35':'#d5e6a344');
  }
  halo(g,w*.66,h*.21,8,'#f039993a');halo(g,w*.33,h*.78,8,'#46ffb330');
  for(let i=0;i<45000;i++){
    const size=.008+rand()*.049;
    g.fillStyle=i%2?'#2b254138':'#fffcf339';
    g.fillRect(rand()*(w+8)-4,rand()*(h+5)-2,size,size);
  }
  g.fillStyle=gradient(g,0,-2,0,h+3,'#261936c9','#23173c18','#f9dabb00','#211f370f','#15122ecc');
  g.fillRect(-4,-2,w+8,h+5);
  g.fillStyle=gradient(g,-4,0,w+4,0,'#13162d7d','#c9b4cb00','#30203a0e','#21153198');
  g.fillRect(-4,-2,w+8,h+5);
  g.strokeStyle='#fff6d492';g.lineWidth=.056;g.strokeRect(0,0,w,h);
  // Raised steps live beyond the walkable floor.
  for(let i=0;i<7;i++){
    g.fillStyle=i%2?'#454663':'#62617a';
    g.fillRect(w+.45+i*.47,h/2-4+i*.17,.48,8-i*.34);
    g.fillStyle='#cdc8c590';g.fillRect(w+.45+i*.47,h/2-4+i*.17,.04,8-i*.34);
  }
  g.restore();
  // Recessed round gate at the end of the runner.
  g.save();g.translate(...xy(w+3.45,h/2));g.transform(.88,.47,0,1,0,0);
  g.translate(0,-2.87);
  halo(g,0,0,6.4,'#a0fbdfac');
  for(const [r,c] of [[3.09,'#213347'],[2.95,'#81d8c6'],[2.85,'#374065'],[2.68,'#c4befc'],[2.54,'#26253e'],[2.35,'#494372'],[2.22,'#25243a']] as const)oval(g,0,0,r,r,c);
  for(let i=0;i<16;i++){
    g.rotate(Math.PI/8);g.strokeStyle='#9ba3d9';g.lineWidth=.045;
    g.beginPath();g.ellipse(0,-1.29,.28,.92,.2,0,Math.PI*2);g.stroke();
    oval(g,0,-2.61,.075,.123,'#fdf6dd');
  }
  oval(g,0,0,.35,.35,'#d4fff3');halo(g,0,0,1.58,'#7bffe4af');g.restore();
  function pillar(x:number,y:number,far:boolean){
    g.save();ground();g.translate(x,y);
    oval(g,-1.4,.13,2.48,.67,'#2b203e40');
    g.fillStyle='#423856';g.fillRect(-.84,-.84,1.68,1.68);
    g.fillStyle='#a6a6bd';g.fillRect(-.79,-.87,1.57,1.57);
    g.restore();
    g.save();g.translate(...xy(x,y));
    const shaft=gradient(g,-.51,0,.51,0,'#242238','#515572','#24233c','#34304d','#837397','#c7b8d0');
    const ring=gradient(g,-.77,0,.77,0,'#383357','#aaa9ca','#534563','#7e719c','#eddfd0');
    function drum(y:number,r:number,size:number,fill:CanvasGradient){
      oval(g,0,y,r,r*.36,fill);g.fillStyle=fill;g.fillRect(-r,y-size,r*2,size);
      oval(g,0,y-size,r,r*.36,'#b2adc9');
      oval(g,0,y-size-.012,r*.87,r*.31,'#433a60');
    }
    drum(0,.697,.13,ring);drum(-.17,.553,.27,shaft);
    const tall=far?7.4:1.04;
    drum(-.4,.434,tall,shaft);
    if(far){
      drum(-3.6,.456,.05,ring);drum(-6.84,.52,.17,ring);drum(-7.12,.648,.45,shaft);
      drum(-7.6,.86,.15,ring);drum(-7.88,.55,2.6,shaft);
      drum(-10.48,.768,.18,ring);
      oval(g,0,-10.63,.68,.251,'#70718a');
      halo(g,.29,-7.42,1.92,'#bbe9ff32');
    }else{
      drum(-1.45,.545,.12,ring);
      oval(g,0,-1.56,.474,.179,'#85829a');
      oval(g,0,-1.59,.177,.088,'#d5d5dd');
    }
    g.restore();
  }
  for(let i=n-1;i>=0;i--)pillar((i+.5)*d,-.71,true);
  for(const side of [-1,1])pillar(w+2.6,h/2+side*Math.min(h/2-.5,7.9),true);
  for(let i=0;i<n;i++)pillar((i+.5)*d,h+1.7,false);
  return {image,left,top,scale};
}

let cached: {w:number;h:number;layer:ReturnType<typeof buildHall>}|undefined;
export function paintHall(g:G,cam:Camera,vp:Viewport,field:{w:number;h:number}){
  const {w,h}=field;
  if(!cached||cached.w!==w||cached.h!==h)cached={w,h,layer:buildHall(w,h)};
  const {image,left,top,scale}=cached.layer;
  const origin=project(cam,vp,0,0);
  g.fillStyle='#171827';g.fillRect(0,0,vp.w,vp.h);
  g.drawImage(image,origin.x+cam.s*left,origin.y+cam.s*top,image.width*cam.s/scale,image.height*cam.s/scale);
}

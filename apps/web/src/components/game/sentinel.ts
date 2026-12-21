import { smooth } from './combatMotion.ts';

export const isSentinel=(name:string)=>/루인 코볼트 센티[넬널]/.test(name);

export function axePose(wind:number,age:number|undefined,skill:boolean,reduced=false){
  const t=age ?? -Infinity;
  const cut=smooth((t+(skill?165:0))/(skill?165:85));
  const settle=1-smooth((t-(skill?125:105))/(skill?410:260));
  const load=t>=0 ? 1 : smooth(wind*1.7);
  return {raise:reduced?0:load*(1-cut),swing:reduced?0:cut*settle,
    follow:reduced?0:smooth(t/135)*settle,glow:skill?Math.max(.2,load)*settle:0};
}

const ink='#121725',dark='#292f32',shade='#5c6859',plate='#a8b491',edge='#e1e6be',shine='#ffffed';
const hide='#83362d',red='#bf5a41';

// Local space faces left. The raised shoulder, forearm, axe and visor have
// separate pivots, with the wrist always on the haft.
export function drawSentinel(g:CanvasRenderingContext2D,p:ReturnType<typeof axePose>,step:number,flash:boolean) {
  const poly=(fill:string,...xy:number[])=>{
    g.beginPath();g.moveTo(xy[0]!,xy[1]!);
    for(let i=2;i<xy.length;i+=2)g.lineTo(xy[i]!,xy[i+1]!);
    g.closePath();g.fillStyle=fill;g.fill();
  };
  const line=(c:string,w:number,x:number,y:number,X:number,Y:number)=>{
    g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
  };
  const disc=(c:string,x:number,y:number,w:number,h:number)=>{
    g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fillStyle=c;g.fill();
  };
  const limb=(x:number,y:number,X:number,Y:number,w:number,armor:boolean)=>{
    g.save();g.translate(x,y);g.rotate(Math.atan2(Y-y,X-x));
    const d=Math.hypot(X-x,Y-y);
    line(ink,w+2,0,0,d,0);line(dark,w,0,0,d,0);
    if(armor){
      poly(ink,-4,-w*.74,d-1,-w*.45,d+1,w*.44,1,w*.75);
      poly(plate,-3,-w*.63,d-1,-w*.33,d-1,w*.33,1,w*.62);
      poly(shade,-1,-w*.32,d-1,-w*.31,d-2,0,1,.3);
      line(edge,1.2,-1,w*.5,d-1,w*.26);
      line(shine,1.3,1,.9,d*.55,.6);
    }else for(let x=2;x<d;x+=3)line('#414540',.7,x,-w*.44,x,w*.44);
    g.restore();
  };
  const {raise,swing,follow,glow}=p;
  const bodyX=3*raise-6*swing;
  const bob=-4*raise+4*follow;
  g.lineJoin='round';g.lineCap='round';
  for(const side of [-1,1]){
    const x=side*12+side*step*8-swing*4, y=-3-Math.max(0,-side*step)*6;
    const knee=side*11-4+side*step*5;
    limb(bodyX+side*4,-21+bob,knee,-14+bob*.5,10,true);
    limb(knee,-14+bob*.5,x,y,7,true);
    disc(ink,x-1,y,6,3.9);disc(hide,x-1,y,5.2,3.1);
    for(let j=0;j<3;j++)poly('#d7b771',x-5+j*3,y,x-7+j*3,y+4,x-3+j*3,y+1);
  }
  g.save();g.translate(bodyX,bob);
  limb(-9,-35,-16,-25,6,false);limb(-16,-25,-16+6*swing,-13,7,true);
  disc(hide,-16+6*swing,-12,3.9,4.8);
  for(let j=0;j<3;j++)line(ink,1,-19+6*swing+j*2,-12,-18+6*swing+j*2,-8);
  poly(ink,-14,-40,3,-46,15,-39,10,-23,11,-16,0,-8,-12,-18,-9,-24);
  poly(shade,-12,-39,4,-44,13,-37,7,-21,9,-16,0,-10,-10,-18);
  poly(plate,-11,-39,4,-43,9,-34,-2,-22,-11,-30);
  poly(edge,-10,-36,3,-39,-3,-26);
  poly(dark,-9,-25,-2,-20,8,-27,6,-21,0,-15,-8,-21);
  poly(edge,-7,-19,0,-14,6,-19,0,-11);
  for(const x of [-12,9]){
    disc(ink,x,-38,9.6,10);disc(shade,x,-38,8.5,9);
    poly(plate,x-8,-38,x-6,-45,x,-47,x+7,-43,x+8,-35,x+1,-31);
    poly(shine,x-8,-39,x-5,-45,x,-46,x+6,-43,x-3,-43);
    poly(edge,x-7,-37,x+7,-40,x+7,-38,x-6,-35);
  }
  // Ridged helmet with ear sockets and a long barred muzzle.
  g.save();g.translate(-5+3*raise,-43-2*raise);g.rotate(-follow*.24);
  for(const x of [-8,9]){
    const s=Math.sign(x);
    poly(ink,x-4,-6,x+5*s,-23,x+4,-4);
    poly(red,x-3,-5,x+4.5*s,-20,x+3,-5);
    poly('#e7a58b',x-1,-6,x+3.6*s,-17,x+1,-6);
  }
  poly(ink,-14,-3,-9,-10,-3,-12,7,-11,13,-5,11,5,2,13,-6,15,-16,5);
  poly(plate,-13,-3,-8,-9,1,-11,8,-9,12,-3,9,5,1,12,-6,13,-15,5);
  poly(edge,-12,-3,-7,-9,1,-10,8,-8,5,-4,-4,-6);
  poly(shine,-9,-6,-4,-9,2,-10,6,-8,1,-7);
  poly(dark,-3,-10,0,-15,4,-10);poly(edge,0,-14,3,-10,1,-10);
  poly(shade,7,-7,12,-3,9,5,2,11);
  poly(ink,-15,1,-5,-5,7,1,5,7,-6,15,-16,6);
  poly(edge,-15,1,-5,-6,7,0,6,2,-5,-3,-15,3);
  for(let i=-1;i<=1;i++){
    const x=-5+i*6;
    poly(shade,-5+i*2,-3,x+1,5,-6,13,x-1.5,5);
    poly(edge,-5+i*2,-3,x+1,4,x-1.5,5);
  }
  line(glow?'#ffb85a':'#98eeff',1.2,-1,2,1,2.8);
  g.restore();
  const hx=-6+16*raise-16*swing,hy=-18-32*raise-12*swing+9*follow;
  const ex=9+7*raise-13*swing,ey=-23-16*raise-4*swing;
  limb(11,-36,ex,ey,6,false);limb(ex,ey,hx,hy,8,true);
  g.save();g.translate(hx,hy);g.rotate(-2.62+1.98*raise-.5*swing-.58*follow);g.scale(1,-1);
  line(ink,3.8,-9,0,23,0);line('#674136',2,-8,0,23,0);
  line('#b7ac98',2.8,-9,0,-7,0);line('#c5c5b1',3,17,0,20,0);
  if(glow>0){g.shadowColor='#ff671a';g.shadowBlur=9*glow;}
  poly(ink,17,-2,19,-8,24,-11,22,-4,27,-2,29,10,21,12,11,8,16,6,19,2);
  poly('#747d85',18,-2,22,-9,21,-3,26,-1,28,9,20,11,13,8,18,6,20,1);
  poly(glow>.4?'#ff9a48':'#bbc3c7',26,-1,28,9,20,11,13,8,21,8,25,5);
  line(glow>.25?'#fff6b1':'#fbffff',1.3,27,1,28,9);line(shine,1,28,9,21,11);
  disc(ink,21,0,2.4,2.7);disc('#ccd2cb',21,0,1.4,1.6);
  g.restore();
  disc(ink,hx,hy,4.5,4.2);disc(hide,hx,hy,3.7,3.5);line(red,1.3,hx-2,hy-1,hx+2,hy-2);
  if(flash){g.globalAlpha*=.45;disc('#ffb28d',0,-31,15,22);}
  g.restore();g.restore();
}

import type { RigWeapon } from './weaponStances.ts';
import { attackCycle, strikePose } from './combatMotion.ts';
import { sampleRig, type Joint, type Outfit, type HunterPose, type RigInput } from './hunterRig.ts';

type Ctx = CanvasRenderingContext2D;
type Point = Pick<Joint,'x'|'y'>;
const ink = '#222332', gold = '#f1c67b', white = '#fff4db';
// Hair, shadow, light, cloth, trim, iris, skin. No role colours or equipment baked into the body.
const palettes = [
  ['#534041','#281e2b','#966852','#315667','#e6d4a6','#48abb9','#ffdbb3'],
  ['#ac482e','#542639','#ef9357','#794037','#d89950','#7ad2a9','#efb084'],
  ['#413949','#211f30','#89788a','#424964','#a4bdd1','#df8f4a','#be7a54'],
  ['#c3d1e5','#676686','#f6fcff','#395587','#bfd5f8','#428cde','#ffe1c8'],
  ['#e8a345','#925137','#ffe5a1','#227361','#f3bb72','#269981','#ffe1bb'],
  ['#6c517f','#35283f','#c898c1','#633d78','#e2b5bd','#c89744','#ffdcc1'],
  ['#9c4147','#4e283a','#ea8c66','#824251','#fbe2af','#8c71d0','#efb38c'],
] as const;
const capes = {
  teal:['#103442','#1c6972','#39959a'], red:['#501e36','#9b343d','#d96355'], ivory:['#796e70','#dbccaf','#fff2d7'],
} as const;

function poly(g:Ctx, fill:string, ...v:number[]) {
  g.fillStyle=fill; g.beginPath();
  for(let i=0;i<v.length;i+=2)g.lineTo(v[i]!,v[i+1]!);
  g.closePath(); g.fill();
}
function oval(g:Ctx,color:string,x:number,y:number,w:number,h:number) {
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
}
function line(g:Ctx,color:string,w:number,x:number,y:number,u:number,v:number) {
  g.strokeStyle=color; g.lineWidth=w; g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
}
function bone(g:Ctx, a:Point,b:Point,w:number, w2:number, base:string, light:string) {
  const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
  g.save();g.translate(a.x,a.y);g.rotate(Math.atan2(-dx,dy));
  poly(g,ink,-w-.42,-.7,w+.42,-.7,w2+.42,len+.6,-w2-.42,len+.6);
  poly(g,base,-w,0,w,0,w2,len,-w2,len);
  poly(g,light,-w,0,-w*.24,0,-w2*.45,len,-w2,len);
  g.restore();
}
function mix(a:Point,b:Point,k:number) {return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k};}

function leg(g:Ctx, l:HunterPose['legs'][number], rear:boolean) {
  const {hip,knee,ankle,toe}=l;
  bone(g,hip,knee,3.05,2.24,rear?'#242333':'#302d40',rear?'#393646':'#4b4655');
  oval(g,ink,knee.x,knee.y,2.52,2.5);
  bone(g,knee,ankle,2.22,1.65,'#422e31',rear?'#584037':'#80503c');
  bone(g,knee,mix(knee,ankle,.21),2.5,2.4,'#5d4034',rear?'#926142':'#ba8150');
  const strap=mix(knee,ankle,.78);
  line(g,'#b58a5b',.8,strap.x-1.7,strap.y,strap.x+1.7,strap.y-.6);
  line(g,ink,4.6,ankle.x,ankle.y,toe.x,toe.y);
  line(g,'#503637',3.7,ankle.x,ankle.y-.45,toe.x,toe.y-.45);
  line(g,'#a77955',1,ankle.x-1,ankle.y-1.55,toe.x,toe.y-1.55);
}

function mantle(g:Ctx,p:HunterPose,kind:Outfit['cape']) {
  if(kind==='none')return;
  const [shade,cloth,light]=capes[kind];
  const {neck:a,hem:b}=p.cape, drift=Math.sin(p.flutter*.42)*1.8;
  const width=3.6+Math.abs(p.c)*7.8;
  const x=b.x+drift,y=b.y;
  g.beginPath();g.moveTo(a.x-6,a.y);
  g.bezierCurveTo(a.x-8,a.y+10,x-width+2,y-9,x-width,y);
  g.lineTo(x-1,y+2);g.lineTo(x+width,y-1);
  g.quadraticCurveTo(a.x+7,a.y+12,a.x+6,a.y);g.closePath();
  g.lineWidth=1.05;g.strokeStyle=ink;g.stroke();g.fillStyle=cloth;g.fill();
  poly(g,shade,a.x-4,a.y+1,x-width,y,x-width*.34,y+1,a.x-1,a.y+7,x+2,y+1,x+width*.54,y);
  poly(g,light,a.x+1,a.y+2,x+width*.7,y-1,x+width*.36,y,a.x-1,a.y+2);
  line(g,gold,.65,x-width+.6,y-2,x,y);
  line(g,gold,.65,x,y,x+width-.2,y-3);
  if(Math.abs(p.c)>.5){
    const at=mix(a,b,.55);
    g.save(); g.translate(at.x,at.y);g.scale(Math.abs(p.c),1);
    poly(g,gold,0,-4,2.8,0,0,4,-2.8,0);poly(g,shade,0,-2.4,1.6,0,0,2.4,-1.6,0);
    g.restore();
  }
}

function jacket(g:Ctx,p:HunterPose,gear:Outfit,look:number) {
  const [, , ,cloth,trim] = palettes[look]!;
  const leather = gear.armor==='leatherCoat';
  const shirt = gear.armor==='none';
  const width = Math.hypot(p.c*5.9,p.s*4.3)+(look===2?1.2:0);
  const hem=shirt?2:leather?8:5.4;
  const w=width, h=Math.hypot(p.waist.y-p.chest.y,p.waist.x-p.chest.x);
  g.save();g.translate(p.chest.x,p.chest.y);g.rotate(Math.atan2(p.chest.x-p.waist.x,p.waist.y-p.chest.y));
  const clothBase=shirt?'#a49989':cloth;
  const dx=-p.s*p.flutter*.36;
  poly(g,ink,-w-.8,-.4,0,-2.8,w+.8,-.4,w-.3,h-4,w+1.8+dx,h+hem,dx,h+hem+1,-w-2+dx,h+hem,-w+.3,h-4);
  poly(g,clothBase,-w,0,0,-2,w,0,w-1,h-4,w+1+dx,h+hem-.65,dx,h+hem+.3,-w-1+dx,h+hem-.65,-w+1,h-4);
  poly(g,'#11183255',-w,0,0,-2,-w*.35,h-4,-w-1+dx,h+hem-.65,-w+1,h-4);
  poly(g,'#ffedd326',0,-1,w-.2,.4,w-2,h-4,1,h-1);
  if(!shirt)line(g,trim,.74,dx-w-.5,h+hem-1.8,dx+w+.5,h+hem-1.8);
  if(leather) {
    poly(g,'#38252a',-w,-1,w,-1,w+.2,8,0,12,-w-.2,9);
    poly(g,'#85503a',-w,.2,-1,1.8,w,0,w-.65,7,0,10.8,-w+.4,8.2);
    poly(g,'#ae7650',-w+.5,1,0,2,0,9,-w+.6,7);
    poly(g,'#5a342d',-w+.5,8,0,9,w-.5,7,0,10.6);
    line(g,'#efad64',.55,-w+.7,1.2,w-.3,.6);
    for(const side of [-1,1]) {
      line(g,'#40252b',2.5,side*w*.65,-1.5,side*w*.61,3.8);
      line(g,'#b97d55',1.35,side*w*.65,-1.5,side*w*.61,3.3);
      oval(g,gold,side*w*.61,3.4,.52,.52);
    }
  }
  const front=p.s*w*.72;
  if(p.c>0) {
    line(g,'#332330',2.2,-w*.78,0,w*.74,h-3);
    line(g,'#86573c',1.22,-w*.78,0,w*.74,h-3);
    poly(g,trim,front-2.3,-.8,front,3.1,front+2.3,-.8);
  }
  line(g,ink,3.4,-w+.4,h-3,w-.4,h-3);
  line(g,'#654134',2.1,-w+.4,h-3,w-.4,h-3);
  if(p.c>.12){g.fillStyle=gold;g.fillRect(front-1.4,h-4.35,2.8,2.6);g.fillStyle='#342731';g.fillRect(front-.68,h-3.7,1.4,1.25);}
  g.fillStyle='#432831';g.fillRect(-w-1,h-3,3.5,4.2);g.fillStyle='#bf8255';g.fillRect(-w-.6,h-2.6,2.8,1.65);
  g.restore();
}

function face(g:Ctx,p:HunterPose,look:number,hurt:boolean) {
  const [hair,dark,shine,,,iris,skin] = palettes[look]!;
  const short = look===1 || look===2 || look===4;
  g.save();g.translate(p.head.x,p.head.y);
  // A turned face narrows on the far side and disappears behind the back of the hair.
  if(p.s<0)g.scale(-1,1);
  const side=Math.abs(p.s), front=Math.max(0,p.c);
  const hairline = -2.8+side*.5;
  if(look===3 || look===6) {
    const x=-side*5;
    poly(g,dark,x,-4,x-4,-4,x-6-p.flutter*.32,7,x-3-p.flutter*.35,12,x,5,x+2,-2);
    poly(g,hair,x,-3,x-3,-3,x-5-p.flutter*.32,6,x-3-p.flutter*.35,10,x-1,4);
    line(g,gold,1,x-2,-3.4,x-1,-.8);
  }
  oval(g,ink,0,0,6.16,6.54);
  oval(g,dark,0,-.1,5.78,6.12);
  if(!short)poly(g,dark,-5.55,.4,-6.1,6.1,-3.6,5.2,-2.2,6.2,2.4,5.8,4.8,5.4,5,-1);
  const profile = p.c > -.31;
  if(profile) {
    g.save();g.translate(2.65*side,0);g.scale(.64+.36*front,1);
    poly(g,ink,-5,-2,5,-2,5.2,2.3,3.6,4.6,.65,6.45,-2.6,5.4,-4.7,3);
    poly(g,skin,-4.6,-2,4.7,-2,4.85,2.1,3.4,4.2,.7,5.95,-2.3,5,-4.3,2.85);
    poly(g,'#b85b495c',-4.6,-2,4.7,-2,4.7,.45,2.55,-.45,-1.4,.9,-3.7,3.9);
    for(const sideEye of [-1,1]){
      if(sideEye===1&&p.c<.4)continue;
      const x=sideEye*2.3+side*1.55+Math.max(0,-p.c)*7;
      if (!hurt) {
        oval(g,'#fffdf3',x,1.62,1.25,1.12);oval(g,ink,x+.18,1.62,.87,1.22);
        oval(g,iris,x+.21,1.95,.64,.77);oval(g,'#221b2a',x+.19,1.43,.42,.66);
        oval(g,'white',x+.49,1.12,.28,.28);
      }
      line(g,'#35212a',.5,x-sideEye*1.07,1.03,x+sideEye*1.31,.58);
      line(g,dark,.36,x-1,-.08-sideEye*.3,x+1,-.08+sideEye*.3);
    }
    line(g,'#8a453f',.28,.02+side*1.45,4.02,1.32+side*1.45,3.91);
    g.restore();
    oval(g,'#d9906b',-4.45+side*3,2.33,1.08,1.42);
    if(look===3||look===5) oval(g,gold,-4.58+side*3,3.8,.59,.59);
  }
  g.save();
  const edge=profile ? hairline : 3.25;
  poly(g,dark,-5.75,2.4,-6.7,-.9,-5.6,-4,-3.25,-5.8,-4.45,-6.5,-.9,-6.4,1.8,-7.45,1.55,-6.5,5,-5.4,6.45,-2.1,5.95,edge+3.4,4.1,edge+1.4,3,edge+2.6,1.68,edge+2.4,-.7,edge+3.5,-.5,edge+1.75,-3.4,edge+4.4,-3.8,edge+3.3,-4.9,edge+5.3);
  poly(g,hair,-5.64,.45,-5.9,-2.4,-3.45,-5.26,-.6,-5.93,1.07,-6.72,.88,-5.91,4.42,-5.06,5.88,-2.2,5.55,edge+2.44,4.04,edge+.8,2.5,edge+2.28,2.82,edge+.15,.08,edge+2.35,.55,edge+.43,-2.99,edge+3.12,-2.67,edge+1.45,-4.45,edge+3.19);
  poly(g,shine,-4.86,-3.19,-2,-5.05,1.8,-5.34,4.12,-4.17,1.14,-4.59,-1.54,-3.47,-1.28,-4.28);
  if(short)poly(g,hair,-4.68,-4.9,-7.4,-5.6,-5.48,-2,-7.45,-2.76,-5.28,.34,-4,1);
  if(look===5)line(g,gold,.72,-4.9,-1.74,-2.55,-.92);
  g.restore();g.restore();
}

function arm(g:Ctx,a:HunterPose['arms'][number],gear:Outfit,look:number) {
  const { shoulder:q,elbow:e,hand:h }=a;
  const [, , ,cloth,trim,,skin]=palettes[look]!;
  bone(g,q,e,2.5,1.8,'#a69082','#edd7b5');
  oval(g,ink,e.x,e.y,2.01,2.13);
  bone(g,e,h,2,1.35,'#402d32','#845641');
  const cuff=mix(e,h,.65);
  line(g,trim,.82,cuff.x-1.46,cuff.y-.44,cuff.x+1.46,cuff.y+.4);
  oval(g,ink,h.x,h.y,1.95,2.23);
  oval(g,'#674236',h.x,h.y-.24,1.66,1.84);
  oval(g,skin,h.x+.35,h.y+.75,1.28,.78);
  if(gear.armor==='none')return;
  const leather=gear.armor==='leatherCoat';
  g.save();g.translate(q.x,q.y);g.rotate(Math.atan2(q.x-e.x,e.y-q.y));
  poly(g,ink,-2.9,-1.3,0,-2.5,2.77,-1.6,3.4,3.8,0,5,-3.4,4);
  poly(g,leather?'#855236':cloth,-2.5,-1,0,-2,2.35,-1.4,2.88,3.3,0,4.2,-2.92,3.62);
  poly(g,leather?'#bb7c4d':trim,-2.5,-1,0,-2,2.35,-1.4,.5,-.66,-1.7,.23,-2.92,3.6);
  if(leather){line(g,gold,.44,-2.9,2.7,2.6,2.43);oval(g,gold,0,.83,.67,.67);}
  g.restore();
}

function weaponArt(g:Ctx,p:HunterPose,w:RigWeapon,glow:number,color:string,flash:number) {
  const {length:l,angle}=p.blade;
  g.save();g.translate(p.grip.x,p.grip.y);g.rotate(angle);
  const grip=w==='spear'||w==='scythe'?-19:w==='battleAxe'?-12:p.second?-7:-5.5;
  const silver=glow>.18?'#e5feff':'#b6c9de';
  if(glow>0){
    g.save();g.globalAlpha=.7*glow; g.shadowColor=color;g.shadowBlur=13;
    line(g,color,5.6,3,0,l,0);g.restore();
  }
  line(g,ink,2.92,grip,0,3,0);line(g,'#76453b',1.6,grip,0,3,0);
  oval(g,gold,grip,0,1.4,1.32);
  if(w==='mace') {
    line(g,ink,3.05,1,0,l-3,0);line(g,'#b47342',1.83,1,0,l-3,0);
    poly(g,ink,l-10,-3.6,l-2,-5.3,l+.6,-3,l+.6,3,l-2,5.3,l-10,3.6);
    poly(g,'#895236',l-9,-3,l-2,-4.6,l,-2.3,l,2.3,l-2,4.6,l-9,3);
    poly(g,'#d09a5f',l-9,-2.46,l-2,-4.11,l-2,-1.6,l-9,-.68);
    for(const n of [l-8,l-2])line(g,silver,1.24,n,-3.68,n,3.68);
  } else if(w==='spear') {
    line(g,ink,2.45,0,0,l-6,0);line(g,'#bf814c',1.3,0,0,l-6,0);
    poly(g,ink,l-12,0,l-8,-2.54,l+.6,0,l-8,2.54);
    poly(g,white,l-11,0,l-8,-1.82,l,0,l-8,1.8);poly(g,'#617a9b',l-11,0,l,0,l-8,1.8);
    poly(g,'#b73538',l-12,0,l-18,4,l-16,1);line(g,gold,1.35,l-12,-1,l-12,1);
  } else if(w==='battleAxe'||w==='scythe') {
    line(g,ink,3.1,0,0,l,0);line(g,'#794538',1.94,0,0,l,0);
    line(g,gold,3,l-6,0,l-4,0);
    if(w==='scythe') {
      // A hooked crescent mounted across the end of the shaft.
      g.beginPath();g.moveTo(l-4,-2);
      g.bezierCurveTo(l+6,-10,l+7,19,l-17,31);
      g.quadraticCurveTo(l-2,16,l-5,2);g.closePath();
      g.strokeStyle=ink;g.lineWidth=1.2;g.stroke();g.fillStyle=silver;g.fill();
      g.beginPath();g.moveTo(l-3,0);g.quadraticCurveTo(l+4,12,l-14,28);
      g.quadraticCurveTo(l-2,12,l-4,1);g.fillStyle='#465576';g.fill();
      oval(g,gold,l-2,0,2.4,2.4);oval(g,'#137b8c',l-2,0,1.4,1.4);
    } else {
      for(const sign of [-1,1]) {
        g.save();g.scale(1,sign);
        poly(g,ink,l-7,0,l-11,10,l-5,12,l+3,11,l+5,9,l,0);
        poly(g,silver,l-6,0,l-10,9,l-5,11,l+3,10,l+4,9,l-1,0);
        poly(g,'#45516c',l-6,0,l-8,7,l-5,8,l+2,7,l-1,0);
        g.restore();
      }
      line(g,gold,3.5,l-7,0,l+1,0);
    }
  } else if(w==='katana'||w==='curvedSword') {
    const curve=w==='curvedSword'?8:3.5;
    g.beginPath();g.moveTo(2,-1.5);g.quadraticCurveTo(l*.75,0,l,-curve);
    g.quadraticCurveTo(l*.87,4,2,1.6);g.closePath();
    g.strokeStyle=ink;g.lineWidth=1;g.stroke();g.fillStyle=silver;g.fill();
    g.beginPath();g.moveTo(3,.65);g.quadraticCurveTo(l*.82,2,l-1,-curve+1);
    g.strokeStyle=white;g.lineWidth=.75;g.stroke();
    if(w==='curvedSword'){
      g.beginPath();g.moveTo(2,4);g.quadraticCurveTo(-4,6,-5,0);g.strokeStyle=gold;g.lineWidth=1.15;g.stroke();
    }
    oval(g,ink,2,0,1.28,4.45);oval(g,gold,2,0,.85,4);
  } else {
    const r=w==='rapier'?.72:w==='dagger'?2:w==='greatsword'?2.7:1.7;
    poly(g,ink,2,-r-.56,l*.78,-r-.36,l+1,0,l*.78,r+.36,2,r+.56);
    poly(g,silver,2,-r,l*.77,-r,l,0,l*.77,r,2,r);
    poly(g,glow>.25?color:'#748cab',2,0,l,0,l*.77,r,2,r);
    line(g,'#fff',.6,3,-r+.15,l*.77,-r+.15);
    if(w==='rapier'){
      g.beginPath();g.ellipse(-.2,.9*Math.sin(p.blade.roll),4.5,2.5+1.25*Math.abs(Math.cos(p.blade.roll)),p.blade.roll*.24,0,Math.PI*2);g.strokeStyle=gold;g.lineWidth=.77;g.stroke();
      oval(g,gold,2.78,0,1.65,3.46);
    } else {
      poly(g,ink,1,-4.98,3.4,-4.3,4,0,3.4,4.3,1,4.98,1.96,0);
      poly(g,gold,1.37,-4.47,2.89,-4.08,3.5,0,2.89,4.08,1.37,4.47,2.37,0);
    }
    oval(g,'#277588',2.6,0,.91,.92);
  }
  if(p.second>.8){oval(g,ink,p.gap,0,2,2.1);oval(g,'#76453b',p.gap,0,1.6,1.7);}
  g.rotate(p.blade.roll);
  oval(g,'#452d2c',0,0,1.8,1.65);line(g,'#cc9260',.67,-.7,-1.2,.6,-1.2);
  g.rotate(-p.blade.roll);
  if(flash>0 || glow>.2){
    g.save();g.translate(flash>0?l:3,0);g.globalAlpha=flash||glow;
    const r=flash>0?12:4;
    g.shadowColor=color;g.shadowBlur=8;
    poly(g,'#f2ffff',0,-r,1.16,-1,r*.76,0,1.16,1,0,r,-1,1,-r*.76,0,-1,-1);
    g.restore();
  }
  g.restore();
}

export interface HunterInput extends RigInput, Outfit {
  effects?:boolean;
  charge?:boolean; down?:boolean;
  footprint?: { w:number; h:number };
}

// A short ribbon swept out by the projected blade, recomputed on seek. The root
// stays at the actor's current location so this never duplicates the dash trail.
function bladeTrail(g:Ctx,r:HunterInput,p:HunterPose) {
  const a=r.action;
  if(!a?.skillId || !a.glowColor || r.reduced || r.finish || r.down || r.effects===false) return;
  const stroke=a.stroke, now=stroke.at+a.age;
  if(now<=stroke.dash || now>=stroke.hold+45) return;
  const edge=(pose:HunterPose,part:number)=>{
    const {grip,blade}=pose;
    return {x:grip.x+part*blade.length*Math.cos(blade.angle),y:grip.y+part*blade.length*Math.sin(blade.angle)};
  };
  let tip=edge(p,1), inner=edge(p,.38);
  g.save();
  for(let i=1;i<=3;i++){
    const t=Math.max(stroke.dash,now-i*15);
    const prev=sampleRig({...r,time:r.time+t-now,action:attackCycle(stroke,t),motion:strikePose(stroke,t)});
    const end=edge(prev,1),from=edge(prev,.38);
    g.globalAlpha=(4-i)*.095;
    poly(g,a.glowColor,inner.x,inner.y,tip.x,tip.y,end.x,end.y,from.x,from.y);
    g.globalAlpha=(4-i)*.2;
    line(g,a.glowColor,1.8,tip.x,tip.y,end.x,end.y);
    line(g,'#fff',.62,tip.x,tip.y,end.x,end.y);
    tip=end; inner=from;
    if(t===stroke.dash) break;
  }
  g.restore();
}

function render(g:Ctx,r:HunterInput) {
  const p=sampleRig(r);
  const look=r.look%palettes.length;
  const mask=r.finish?.mask;
  const glow=mask || r.effects===false ? 0 : r.prep?.glow ?? (r.charge ? .88 : r.action?.skill ? r.action.weight*.85 : 0);
  const flash=mask || !r.finish || r.finish.age<0 ? 0 : Math.max(0,1-r.finish.age/220);
  g.lineJoin='round'; g.lineCap='round';
  if(r.down) {g.rotate(-1.35);g.scale(.74,.74);g.globalAlpha*=.55;}
  const beside=p.s>=0?1:0;
  const farLeg=p.legs[beside]!, nearLeg=p.legs[1-beside]!;
  const farArm=p.arms[beside]!, nearArm=p.arms[1-beside]!;
  const weapon=()=>{if(r.weapon)weaponArt(g,p,r.weapon,glow,r.prep?.glowColor??r.action?.glowColor??'#80efff',flash);};
  const bladeBehind=p.grip.z+p.blade.depth*.36<p.chest.z-1;
  bladeTrail(g,r,p);
  if(bladeBehind)weapon();
  if(p.c>=0)mantle(g,p,r.cape);
  // Drawn-up knees come out in front of the body of whoever sits facing the viewer.
  const seated=p.sit>.5&&p.c>0;
  if(!seated){leg(g,farLeg,true);leg(g,nearLeg,false);}
  arm(g,farArm,r,look);
  jacket(g,p,r,look);
  if(seated){leg(g,farLeg,true);leg(g,nearLeg,false);}
  if(p.c<0)mantle(g,p,r.cape);
  // Elevated wrists (Ochs, Prima) pass in front of the near temple.
  const raised = nearArm.hand.y < p.chest.y-2 && nearArm.hand.z>p.head.z;
  if(!raised)arm(g,nearArm,r,look);
  const neck=mix(p.chest,p.head,.34);
  line(g,ink,5,p.chest.x,p.chest.y,neck.x,neck.y);
  oval(g,ink,neck.x,neck.y,4.8,2.8);
  oval(g,r.cape==='none'?palettes[look]![4]:capes[r.cape][1],neck.x,neck.y-.45,4.53,2.35);
  if(r.cape!=='none'&&p.c>0)oval(g,gold,neck.x+p.s*3,neck.y+1.55,1.14,1.27);
  face(g,p,look,!!r.hurt);
  if(raised)arm(g,nearArm,r,look);
  if(!bladeBehind)weapon();
  if(r.hurt){g.globalAlpha*=.32;oval(g,'#ff8f74',p.chest.x,p.chest.y,9,15);}
}

// Most actors in a 48-member overview occupy only 10–30 CSS pixels. Cache the
// quiet poses there. Close-ups, strikes and special actions always use live joints.
const sprites = new Map<string,HTMLCanvasElement>();
function thumbnail(g:Ctx,r:HunterInput) {
  const turn = Math.round(r.yaw * 8 / Math.PI) & 15;
  const offset=r.phaseOffset??r.look*1.71;
  const phase=r.travel===undefined?r.time/86:r.travel*Math.PI/.87;
  const moving=r.running&&!r.reduced;
  const frame = moving ? Math.floor((phase+offset)*8/Math.PI)&15 : r.reduced?0:Math.floor(r.time/170+offset)&7;
  const key=[r.look,turn,frame,moving,r.combat,r.stance,r.weapon,r.armor,r.cape].join('/');
  let sprite=sprites.get(key);
  if(!sprite) {
    sprite=document.createElement('canvas');
    sprite.width=136;sprite.height=124;
    const ctx=sprite.getContext('2d');
    if(!ctx)return render(g,r);
    ctx.translate(68,100);
    render(ctx,{...r,yaw:turn*Math.PI/8,travel:undefined,phaseOffset:0,time:moving?frame*Math.PI*86/8:frame*170});
    if(sprites.size>=320)sprites.delete(sprites.keys().next().value!);
    sprites.set(key,sprite);
  }
  g.drawImage(sprite,-68,-100);
}

export function drawRig(g:Ctx,at:Point,k:number,r:HunterInput) {
  g.save();g.translate(at.x,at.y);g.scale(k,k);
  if(!r.finish?.mask) {
    const rise=(r.motion?.lift??0)/24;
    const seat=r.sit??0;
    oval(g,'#17233755',0,1,r.footprint?.w??(9-rise*2+seat*6),r.footprint?.h??(3.5-rise+seat*2));
  }
  if(k<.56&&!r.action&&!r.parry&&!r.charge&&!r.down&&!r.hurt&&!r.resting&&!r.sit&&!r.prep&&!r.finish&&!r.motion?.lift&&!r.motion?.swing&&!r.motion?.lean&&!r.motion?.reach&&!r.motion?.squash)thumbnail(g,r);
  else render(g,r);
  g.restore();
}

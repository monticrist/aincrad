// Presentation-only three-link solve for the v0.4 rigid axe. Model +Z is forward,
// -X is the right shoulder. The engine remains the owner of path, hits and timing.
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const norm=v=>scale(v,1/Math.max(1e-10,Math.hypot(...v)));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
const inv=([x,y,z,w])=>[-x,-y,-z,w];
const mul=([x,y,z,w],[a,b,c,d])=>[
  w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c
];
const rotate=(q,v)=>mul(mul(q,[...v,0]),inv(q)).slice(0,3);
const yaw=a=>[0,Math.sin(a/2),0,Math.cos(a/2)];
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const radial=a=>[-Math.sin(a),0,Math.cos(a)];
function align(a,b){
  const x=norm(a),y=norm(b),w=1+dot(x,y);
  if(w<1e-7)return [...norm(cross(x,Math.abs(x[1])<.9?[0,1,0]:[1,0,0])),0];
  return norm([...cross(x,y),w]);
}

// Solve a triangle without scaling a bone. The pole selects the bend plane.
function hinge(base,tip,l1,l2,pole){
  const axis=sub(tip,base),d=Math.max(1e-6,Math.hypot(...axis)),n=norm(axis);
  const along=clamp((d*d+l1*l1-l2*l2)/(2*d),-l1,l1);
  const lift=norm(sub(pole,scale(n,dot(n,pole))));
  return add(add(base,scale(n,along)),scale(lift,Math.sqrt(Math.max(0,l1*l1-along*along))));
}

// In the viewer use the authored landmarks and a nominal melee range. Replays
// override the angle and distance with the published path and visible bodies.
export function axePath(clip,time){
  if(clip==='axe_overhead'){
    const p=smooth((time-1.10)/.25);
    return {angle:0,reach:2.72,height:3.24-2.77*p,weight:smooth((time-.92)/.22)*smooth((1.91-time)/.45)};
  }
  const spin=clip==='axe_spin';
  if(!spin&&clip!=='axe_cleave')return null;
  const start=spin?1.4:1.3,end=spin?2.1:1.7;
  const p=clamp((time-start)/(end-start),0,1);
  return {angle:spin?Math.PI*(.5-2*p):Math.PI*70/180*(1-2*p),
    reach:spin?2.72:2.48,height:.82,weight:smooth((time-start+.26)/.26)*smooth((end+.43-time)/.43)};
}

// Calibrate the actual bevel from build-illfang.mjs in hand space, including
// socket translation. Aiming the pommel or the hand would miss by over a metre.
export function axeGrip(socket){
  const q=socket.rotation,t=socket.translation;
  const point=add(t,rotate(q,[-.831,1.01,0]));
  return {point,normal:rotate(q,[0,0,1]),length:Math.hypot(...point)};
}

export function aimAxe(tr,q,grip,aim,slerp){
  if(!aim || aim.weight<=0)return;
  const {angle,weight}=aim;
  const forward=radial(angle),right=radial(angle+Math.PI/2);
  const target=add(scale(forward,aim.reach),[0,aim.height,0]);
  const original=q.slice();
  // Share the follow-through between the planted turn and the chest.
  const hips=mul(q[0],q[1]),body=mul(hips,q[2]),chest=mul(body,q[3]);
  const shoulder=rotate(chest,tr[6]);
  const trail=clamp(.60-(aim.reach-2.2)*.36,.12,.83);
  const turn=wrap(Math.atan2(-shoulder[0],shoulder[2])-angle-trail);
  const pivot=yaw(turn*.44);
  q[1]=mul(pivot,q[1]);
  q[3]=mul(inv(body),mul(yaw(turn*.56),chest));
  const torso=mul(yaw(turn),chest);
  const origin=add(tr[1],rotate(pivot,add(rotate(hips,tr[2]),rotate(body,tr[3]))));
  const start=add(origin,rotate(torso,tr[6]));
  const upper=Math.hypot(...tr[7]),lower=Math.hypot(...tr[8]);
  const d=Math.hypot(...sub(target,start));
  const arm=clamp(d-grip.length+.24,.88,upper+lower-.012);
  const wrist=hinge(start,target,arm,grip.length,add([0,1,0],scale(right,.55)));
  const elbow=hinge(start,wrist,upper,lower,add(right,[0,-.64,0]));
  // Reorient each segment in its parent's frame. Never translate a socket.
  q[6]=align(tr[7],rotate(inv(torso),sub(elbow,start)));
  const upperQ=mul(torso,q[6]);
  q[7]=align(tr[8],rotate(inv(upperQ),sub(wrist,elbow)));
  const armQ=mul(upperQ,q[7]);
  const cut=norm(sub(target,wrist));
  const edge=align(grip.point,cut);
  const normal=rotate(edge,grip.normal);
  const roll=norm(cross(cut,add([0,-1,0],scale(right,-.35))));
  const twist=Math.atan2(dot(cross(normal,roll),cut),dot(normal,roll));
  q[8]=mul(inv(armQ),mul([...scale(cut,Math.sin(twist/2)),Math.cos(twist/2)],edge));
  if(weight<1)for(const i of [1,3,6,7,8])q[i]=slerp(original[i],q[i],weight);
}

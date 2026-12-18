/** Minimal GLB skin renderer for Illfang v0.1 through v0.4 assets. No engine or clock ownership.
 * Supports the exporter subset (non-indexed triangles, contiguous float/u16 accessors, 18 joints,
 * LINEAR translation/quaternion channels). Reject other formats and let the stage fall back.
 */
import { aimAxe, axeGrip, axePath } from './illfangAxe.js';
const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b,x));
const mix = (a,b,t) => a+(b-a)*t;
function multiply(a,b) {
  const out=new Float32Array(16);
  for(let col=0;col<4;col++) for(let row=0;row<4;row++) for(let k=0;k<4;k++) out[col*4+row]+=a[k*4+row]*b[col*4+k];
  return out;
}
function local(t,q) {
  const [x,y,z,w]=q;
  return new Float32Array([1-2*y*y-2*z*z,2*x*y+2*z*w,2*x*z-2*y*w,0,2*x*y-2*z*w,1-2*x*x-2*z*z,2*y*z+2*x*w,0,2*x*z+2*y*w,2*y*z-2*x*w,1-2*x*x-2*y*y,0,...t,1]);
}
function slerp(a,b,t) {
  let dot=a.reduce((s,v,i)=>s+v*b[i],0);
  if(dot<0){dot=-dot;b=b.map(v=>-v)}
  let q;
  if(dot>.9995) q=a.map((v,i)=>mix(v,b[i],t));
  else {const h=Math.acos(clamp(dot,-1,1)),s=Math.sin(h);q=a.map((v,i)=>(v*Math.sin((1-t)*h)+b[i]*Math.sin(t*h))/s)}
  const d=Math.hypot(...q)||1;return q.map(v=>v/d);
}
function sample(c,t) {
  const a=c.times,n=c.path==='rotation'?4:3;
  if(a.length===1||t<=a[0])return Array.from(c.values.subarray(0,n));
  if(t>=a[a.length-1])return Array.from(c.values.subarray((a.length-1)*n,a.length*n));
  let l=0,r=a.length-1;while(r-l>1){const m=(l+r)>>1;if(a[m]<=t)l=m;else r=m}
  const f=clamp((t-a[l])/(a[r]-a[l]));const x=Array.from(c.values.subarray(l*n,(l+1)*n)),y=Array.from(c.values.subarray(r*n,(r+1)*n));
  return n===4?slerp(x,y,f):x.map((v,i)=>mix(v,y[i],f));
}
export function parseIllfangGlb(buffer) {
  const dv=new DataView(buffer);
  if(buffer.byteLength<28||dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2||dv.getUint32(8,true)!==buffer.byteLength||dv.getUint32(16,true)!==0x4e4f534a)throw Error('Invalid GLB header');
  const n=dv.getUint32(12,true),bin=28+n;
  if(bin>buffer.byteLength||dv.getUint32(24+n,true)!==0x004e4942||bin+dv.getUint32(20+n,true)!==buffer.byteLength)throw Error('Invalid GLB chunks');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
  const skin=doc.skins?.[0];if(skin?.joints?.length!==18||skin.joints.some((j,i)=>j!==i))throw Error('Unsupported Illfang skeleton');
  function get(i){const a=doc.accessors[i],v=doc.bufferViews[a.bufferView],len={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type],T=a.componentType===5126?Float32Array:a.componentType===5123?Uint16Array:null;
    if(!len||!T||v.buffer!==0||v.byteStride||a.sparse)throw Error('Unsupported accessor');
    const start=(v.byteOffset||0)+(a.byteOffset||0),size=a.count*len*T.BYTES_PER_ELEMENT;
    if(start<0||size<0||start+size>(v.byteOffset||0)+v.byteLength||bin+start+size>buffer.byteLength)throw Error('Invalid accessor bounds');
    return new T(buffer,bin+start,a.count*len);
  }
  const parents=Array(18).fill(-1);for(let i=0;i<18;i++)for(const c of doc.nodes[i].children||[]){if(c>=18){if(!doc.nodes[c]?.extras?.equipmentSocket)throw Error('Unsupported hierarchy');continue}if(c<=i)throw Error('Unsupported hierarchy');parents[c]=i}
  const base=doc.nodes.slice(0,18).map(n=>({t:n.translation||[0,0,0],q:n.rotation||[0,0,0,1]}));
  const ib=get(skin.inverseBindMatrices);if(ib.length!==18*16)throw Error('Invalid inverse binds');
  const clips=new Map(doc.animations.map(a=>{
    const channels=a.channels.map(c=>{const s=a.samplers[c.sampler];if(s.interpolation!=='LINEAR'||c.target.node>=18||!['rotation','translation'].includes(c.target.path))throw Error('Unsupported animation channel');const times=get(s.input),values=get(s.output),width=c.target.path==='rotation'?4:3;if(!times.length||values.length!==times.length*width)throw Error('Invalid animation channel');return {node:c.target.node,path:c.target.path,times,values}});
    return [a.name,{name:a.name,channels,dur:Math.max(...channels.map(c=>c.times[c.times.length-1]))}];
  }));
  // Rigid equipment uses its own mesh in a socket under an animated hand. Convert to the
  // existing GPU's bind-space skin representation, without changing the source GLB hierarchy.
  const owners=new Map();doc.nodes.forEach((node,i)=>(node.children||[]).forEach(c=>owners.set(c,i)));
  const bindWorld=[];for(let i=0;i<18;i++){const m=local(base[i].t,base[i].q);bindWorld[i]=parents[i]<0?m:multiply(bindWorld[parents[i]],m)}
  const primitives=doc.nodes.flatMap((node,i)=>{if(node.mesh===undefined)return [];return doc.meshes[node.mesh].primitives.map(p=>{
    if(p.indices!==undefined||p.mode!==4)throw Error('Unsupported primitive');
    const pos=get(p.attributes.POSITION),norm=get(p.attributes.NORMAL),count=doc.accessors[p.attributes.POSITION].count;
    let attributes,equipment;
    if(node.skin===0){attributes=[pos,norm,get(p.attributes.JOINTS_0),get(p.attributes.WEIGHTS_0)]}
    else{
      const si=owners.get(i),socket=doc.nodes[si],hand=owners.get(si);
      if(!socket?.extras?.equipmentSocket||!node.extras?.rigid||!Number.isInteger(hand)||hand<0||hand>=18)throw Error('Unsupported rigid equipment');
      const sm=local(socket.translation||[0,0,0],socket.rotation||[0,0,0,1]),nm=local(node.translation||[0,0,0],node.rotation||[0,0,0,1]);
      const m=multiply(bindWorld[hand],multiply(sm,nm));const pp=new Float32Array(pos.length),nn=new Float32Array(norm.length),jj=new Uint16Array(count*4),ww=new Float32Array(count*4);
      for(let k=0;k<count;k++){const v=k*3;for(let h=0;h<3;h++){pp[v+h]=m[h]*pos[v]+m[4+h]*pos[v+1]+m[8+h]*pos[v+2]+m[12+h];nn[v+h]=m[h]*norm[v]+m[4+h]*norm[v+1]+m[8+h]*norm[v+2]}jj[k*4]=hand;ww[k*4]=1}
      attributes=[pp,nn,jj,ww];equipment=node.extras.equipment;
    }
    return {attributes,count,material:doc.materials[p.material].name,color:doc.materials[p.material].pbrMetallicRoughness.baseColorFactor.slice(0,3),equipment};
  })});
  const socket=doc.nodes.find(n=>n.name==='AxeSocket');
  const grip=socket && doc.extras?.rigVersion==='0.4'?axeGrip(socket):null;
  return {base,parents,ib,clips,primitives,phase:doc.extras?.phase,grip};
}
export function axeEdge(model,worlds){
  const m=worlds[8],p=model.grip.point;
  return [0,1,2].map(k=>m[12+k]+m[k]*p[0]+m[4+k]*p[1]+m[8+k]*p[2]);
}
/** Absolute seek, never increment an independent animation clock. */
export function sampleIllfangRig(model,clip,time,loop=false,aim){
  const a=model.clips.get(clip);if(!a)throw Error(`Unknown Illfang clip: ${clip}`);
  const t=loop&&a.dur>0?((time%a.dur)+a.dur)%a.dur:clamp(time,0,a.dur);
  const tr=model.base.map(n=>n.t),q=model.base.map(n=>n.q);
  for(const c of a.channels)(c.path==='rotation'?q:tr)[c.node]=sample(c,t);
  if(model.grip)aimAxe(tr,q,model.grip,aim===undefined?axePath(clip,t):aim,slerp);
  const worlds=[],joints=new Float32Array(18*16);
  for(let i=0;i<18;i++){const m=local(tr[i],q[i]),p=model.parents[i];worlds[i]=p<0?m:multiply(worlds[p],m);joints.set(multiply(worlds[i],model.ib.subarray(i*16,i*16+16)),i*16)}
  return {joints,worlds};
}
/** Oblique world->screen projection; local +Z faces the authoritative heading.
 * Model height is visually enlarged, horizontal footprint stays at model scale.
 */
export function rigProjection(facing,px,w,h,footX,footY,heightScale=1.35){
  const c=Math.cos(facing),s=Math.sin(facing),x0=.94*s-.45*c,y0=-.34*s-.55*c,x1=.94*c+.45*s,y1=-.34*c+.55*s;
  return new Float32Array([2*px*x0/w,-2*px*y0/h,-y0/12,0,0,2*px*heightScale/h,-.45/12,0,2*px*x1/w,-2*px*y1/h,-y1/12,0,2*footX/w-1,1-2*footY/h,0,1]);
}
const vertex=`#version 300 es
precision highp float;layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec4 j;layout(location=3) in vec4 w;uniform mat4 joints[18];uniform mat4 vp;uniform float facing;out vec3 norm;void main(){mat4 skin=joints[int(j.x)]*w.x+joints[int(j.y)]*w.y+joints[int(j.z)]*w.z+joints[int(j.w)]*w.w;gl_Position=vp*skin*vec4(p,1.);vec3 v=mat3(skin)*n;float c=cos(facing),s=sin(facing);norm=vec3(v.x*s+v.z*c,v.y,-v.x*c+v.z*s);}`;
const fragment=`#version 300 es
precision highp float;
in vec3 norm;uniform vec3 color;uniform float flash;out vec4 outColor;
void main(){
  vec3 n=normalize(norm);
  float d=dot(n,normalize(vec3(-.68,.88,.28)));
  float rim=abs(dot(n,normalize(vec3(-.45,.496,.94))));
  vec3 shade=d>.66?vec3(1.):d>.18?vec3(.88,.81,.86):d>-.3?vec3(.68,.53,.65):vec3(.41,.29,.45);
  vec3 col=pow(color*shade,vec3(.72));
  col=mix(vec3(.13,.065,.135),col,smoothstep(.012,.16,rim));
  outColor=vec4(mix(col,vec3(1.,.84,.60),flash*.38),1.);
}`;
// Leave room for the overhead axe and the low tip of the tail through a full turn.
export const RIG_FOOT_Y=400;
export function createIllfangRigRenderer(buffer){
  const model=parseIllfangGlb(buffer),canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});if(!gl)throw Error('WebGL2 unavailable');
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
  const v=shader(gl.VERTEX_SHADER,vertex),f=shader(gl.FRAGMENT_SHADER,fragment),program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const uniforms=Object.fromEntries(['joints[0]','vp','color','facing','flash'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const draws=model.primitives.map(p=>{const vao=gl.createVertexArray();gl.bindVertexArray(vao);const buffers=p.attributes.map((ar,i)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,ar,gl.STATIC_DRAW);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i<2?3:4,i===2?gl.UNSIGNED_SHORT:gl.FLOAT,false,0,0);return b});return {...p,vao,buffers}});
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);let disposed=false;
  return {model,canvas,
    render({clip,time,loop=false,facing,scale,flash=0,hiddenEquipment=[],aim}){
      if(disposed||gl.isContextLost())return false;
      const {joints}=sampleIllfangRig(model,clip,time,loop,aim);
      gl.viewport(0,0,512,512);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
      gl.uniformMatrix4fv(uniforms['joints[0]'],false,joints);gl.uniformMatrix4fv(uniforms.vp,false,rigProjection(facing,scale,512,512,256,RIG_FOOT_Y));gl.uniform1f(uniforms.facing,facing);gl.uniform1f(uniforms.flash,flash);
      for(const m of draws){if(m.equipment&&hiddenEquipment.includes(m.equipment))continue;gl.bindVertexArray(m.vao);gl.uniform3fv(uniforms.color,m.color);gl.drawArrays(gl.TRIANGLES,0,m.count)}
      return true;
    },dispose(){if(disposed)return;disposed=true;for(const m of draws){gl.deleteVertexArray(m.vao);for(const b of m.buffers)gl.deleteBuffer(b)}gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext()}
  };
}


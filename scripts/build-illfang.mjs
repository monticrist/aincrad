// Rebuild the review meshes on the v0.3 skeleton. No Blender or texture dependencies.
// Local +Y is up and +Z faces forward. Body parts use joint-local coordinates in metres.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out=new URL('../assets/bosses/illfang/v0.4/',import.meta.url);
mkdirSync(out,{recursive:true});
const palette={
 hide:'d75769', shade:'a23051', wine:'661b42', cheek:'b84258', ear:'ff8c88',
 ink:'23182b', iron:'393448', facet:'625975', gold:'ffb835', ivory:'ffe5d1',
 moss:'426640', jade:'68874b', trim:'a2bd74', belt:'231931', silk:'932f70',
 fold:'5a2158', rim:'92a9c4', steel:'536181', rune:'ffddd8',
 oak:'84614c', bark:'513c37', brass:'ad8b63', blade:'464253', edge:'dedbe1'
};
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,k)=>a.map(v=>v*k), unit=a=>mul(a,1/Math.hypot(...a));
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const {sin,cos,PI,sqrt}=Math, tau=2*PI;
const geom={body:new Map(),axe:new Map(),shield:new Map()};
let group=geom.body;
// The torso is barrel-shaped with the skull set forward between the shoulders.
// Resize in bind space so turning the character also shows the increased girth.
function shape(b){
 if(b===1||b===2)return [1.4,1.02,1.53];
 if(b===3)return [1.28,1,1.35];
 if(b===4||b===5)return [.75,.73,.75];
 if(b===9||b===15)return [1.33,1.04,1.28];
 if(b===10||b===16)return [1.18,.97,1.17];
 return [1.16,1.09,1.18];
}
const conjugate=([x,y,z,w])=>[-x,-y,-z,w];
function product([x,y,z,w],[a,b,c,d]){
 return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
}
const rot=(x,y=0,z=0)=>[z,y,x].reduce((q,t,i)=>{
 const axis=[0,0,0],a=t*PI/360;
 axis[2-i]=sin(a);return product(q,[...axis,cos(a)]);
},[0,0,0,1]);
const pull=[[.35,.75,.95,1.1,1.75]];
const blows={spear_thrust:pull,spear_charge:[[.55,.55,.85,.91,1.5]],
 spear_flurry:[[.35,.35,.58,.58,.78],[.78,.78,1.02,1.02,1.20],[1.20,1.20,1.43,1.43,2.1]]};
function spearArm(name,t,chest){
 let prep=0,extend=0;
 const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
 const hits=blows[name]??[];
 for(const [i,[ready,start,hit,hold,end]] of hits.entries()){
   if(t>end)continue;
   const wind=i===0?smooth(t/ready):1;
   const strike=smooth((t-start)/(hit-start));
   const release=smooth((t-hold)/(end-hold));
   prep=wind*(1-strike)+(i+1<hits.length?release:0);
   extend=strike*(1-release);
   break;
 }
 const walk=name==='spear_walk'?sin(t*tau):0;
 const reel=name==='spear_stagger'?sin(t*PI/1.1):0;
 // Draw the right elbow back, drive forward, then retract. The left arm
 // counterbalances the thrust and never seeks a second grip on the shaft.
 const upper=rot(-9+31*prep-76*extend+7*walk,0,-12+18*extend);
 const lower=rot(-51-18*prep+41*extend);
 const shaft=rot(-7+6*prep+10*extend-15*reel,18-7*extend);
 const wrist=product(conjugate(product(product(chest,upper),lower)),shaft);
 return {6:upper,7:lower,8:wrist,12:rot(-12-36*prep+48*extend-14*walk,0,16+13*reel),13:rot(-23-17*prep+7*extend),14:rot(10)};
}
function tri(b,m,a,c,d){
 if(group===geom.body){
   const scale=shape(b);
   [a,c,d]=[a,c,d].map(p=>p.map((x,i)=>x*scale[i]));
 }
 const n=cross(sub(c,a),sub(d,a));
 if(Math.hypot(...n)<1e-8)return;
 const normal=unit(n);
 if(!group.has(m))group.set(m,{pos:[],normal:[],ids:[]});
 const buf=group.get(m);
 for(const v of [a,c,d]){buf.pos.push(...v);buf.normal.push(...normal);buf.ids.push(b)}
}
function quad(b,m,a,c,d,e){tri(b,m,a,c,d);tri(b,m,d,e,a)}
function oval(b,m,center,[rx,ry,rz],roll=0,n=14,rows=8){
 function at(i,k){
   const t=PI*i/rows, a=tau*k/n, x=rx*sin(t)*cos(a), y=ry*cos(t);
   return add(center,[x*cos(roll)-y*sin(roll),y*cos(roll)+x*sin(roll),rz*sin(t)*sin(a)]);
 }
 for(let i=0;i<rows;i++)for(let k=0;k<n;k++)
   quad(b,m,at(i,k),at(i,k+1),at(i+1,k+1),at(i+1,k));
}
function tube(b,m,start,end,r,s=r,n=12){
 const axis=unit(sub(end,start)),u=unit(cross(axis,Math.abs(axis[2])<.9?[0,0,1]:[0,1,0])),v=cross(axis,u);
 const ring=(p,r,i)=>add(p,add(mul(u,r*cos(tau*i/n)),mul(v,r*sin(tau*i/n))));
 for(let i=0;i<n;i++){
   const a=ring(start,r,i),c=ring(start,r,i+1),d=ring(end,s,i+1),e=ring(end,s,i);
   quad(b,m,a,c,d,e);tri(b,m,start,c,a);tri(b,m,end,e,d);
 }
}
// Faceted band wrapped around the body. Radius and height can vary along each rim.
function band(b,m,top,bottom,n=24){
 const p=(a,[x,y,z,dip=0])=>[x*sin(a),y-dip*Math.max(0,cos(a))**6,z*cos(a)];
 for(let k=0;k<n;k++){
   const a=tau*k/n,c=tau*(k+1)/n;
   quad(b,m,p(a,top),p(a,bottom),p(c,bottom),p(c,top));
 }
}
function body(){
 oval(1,'shade',[0,-.02,0],[.72,.36,.46]);
 oval(2,'hide',[0,.025,.055],[.88,.69,.64],0,24,14);
 oval(3,'hide',[0,-.055,0],[.89,.46,.51],0,20,10);
 // Inlaid double lozenge follows the belly surface.
 const mark=(a,x,y)=>[x*a,.015+y*a,.072+.64*sqrt(1-(x*a/.88)**2-((y*a-.01)/.69)**2)];
 for(let i=0;i<4;i++){
   const edge=(a,t)=>mark(a,.38*((1-t)*sin(i*PI/2)+t*sin((i+1)*PI/2)),.36*((1-t)*cos(i*PI/2)+t*cos((i+1)*PI/2)));
   for(let k=0;k<10;k++)for(const [outer,inner] of [[1,.70],[.43,0]])
     quad(2,'rune',edge(outer,k/10),edge(inner,k/10),edge(inner,(k+1)/10),edge(outer,(k+1)/10));
 }
 // Curled tail attached to pelvis, taper inside the tip.
 const tail=[[0,-.02,-.27,.18],[-.08,-.26,-.64,.19],[-.21,-.53,-.94,.17],[-.42,-.68,-1.23,.14],[-.66,-.68,-1.39,.105],[-.84,-.60,-1.43,.064],[-.90,-.48,-1.38,.027],[-.89,-.42,-1.32,0]];
 for(let i=1;i<tail.length;i++){
   const a=tail[i-1],c=tail[i];
   tube(1,'wine',a.slice(0,3),c.slice(0,3),a[3],c[3]);
   if(c[3])oval(1,'wine',c.slice(0,3),[c[3],c[3],c[3]],0,10,6);
 }
 band(1,'silk',[.85,.075,.58,.06],[.79,-.28,.60,.17]);
 band(1,'fold',[.79,-.28,.60,.17],[.74,-.38,.56,.15]);
 band(1,'belt',[.84,.13,.574,.05],[.87,.01,.61,.08]);
 band(1,'rim',[.845,.14,.585,.05],[.85,.105,.60,.05]);
 for(let i=0;i<14;i++){
   const a=tau*i/14;
   oval(1,'fold',[.834*sin(a),-.035,.608*cos(a)],[.088,.08,.077],0,8,5);
 }
 quad(1,'belt',[-.18,-.01,.65],[-.20,-.59,.62],[.20,-.59,.62],[.18,-.01,.65]);
 quad(1,'silk',[-.15,-.04,.66],[-.17,-.56,.63],[.17,-.56,.63],[.15,-.04,.66]);
 quad(1,'fold',[-.16,-.31,.655],[-.16,-.40,.65],[.16,-.27,.66],[.16,-.21,.66]);
 for(const s of [-1,1]){
   tube(1,'rim',[0,-.05,.67],[s*.155,.13,.635],.028);
   oval(1,'brass',[s*.09,-.13,.67],[.026,.026,.018],0,8,4);
 }
 oval(3,'shade',[0,.313,.056],[.337,.198,.32]);
 band(3,'ink',[.369,.41,.368,.068],[.563,.269,.492,.095]);
 band(3,'moss',[.38,.406,.386,.068],[.55,.29,.49,.093]);
 band(3,'jade',[.527,.312,.48,.09],[.55,.292,.495,.093]);
 // Dark face mask, ridged helmet, canine muzzle and separate animated lower jaw.
 oval(4,'iron',[0,-.005,.07],[.366,.354,.36],0,18,10);
 oval(4,'ink',[0,-.101,.19],[.35,.22,.275]);
 oval(4,'ink',[0,-.215,.411],[.23,.083,.165]);
 oval(5,'cheek',[0,-.102,.153],[.235,.083,.177]);
 oval(4,'cheek',[0,-.123,.425],[.24,.122,.196]);
 oval(4,'ink',[0,-.06,.587],[.117,.067,.06]);
 for(let i=-2;i<=2;i++){
   const x=i*.073,z=.58-x*x*2;
   tube(4,'ivory',[x,-.19,z],[x,-.26,z+.01],.036,.004,6);
 }
 for(const s of [-1,1]){
   oval(3,'hide',[s*.365,.026,.328],[.46,.244,.245],s*.13,18);
   tube(5,'ivory',[s*.182,-.085,.255],[s*.196,.032,.28],.041,.002,7);
   tube(4,'shade',[s*.278,.071,.055],[s*.609,.435,-.03],.135,.004,6);
   tri(4,'ear',[s*.30,.09,.176],[s*.466,.155,.111],[s*.585,.408,-.011]);
   tube(4,'iron',[s*.15,.237,.132],[s*.134,.414,.065],.16,.005,5);
   oval(4,'ink',[s*.176,.032,.369],[.137,.114,.073],s*.46);
   oval(4,'gold',[s*.168,.02,.42],[.076,.052,.034],s*.48,12,6);
   oval(4,'ink',[s*.16,.02,.451],[.015,.042,.009],0,8,5);
   oval(4,'facet',[s*.163,.132,.359],[.174,.045,.053],s*.55,10,5);
   oval(4,'cheek',[s*.345,-.036,.222],[.063,.066,.061]);
   const u=s<0?6:12,f=u+1,h=u+2,l=u+3,k=u+4,p=u+5;
   oval(u,'hide',[s*.067,-.014,0],[.368,.333,.345]);
   oval(u,'hide',[s*.143,-.285,.049],[.267,.38,.269],s*.435);
   oval(u,'cheek',[s*.205,-.423,-.034],[.247,.242,.246]);
   tube(f,'moss',[0,-.01,.012],[s*.084,-.459,.062],.279,.206);
   tube(f,'ink',[0,.011,.01],[s*.015,-.07,.02],.296,.288);
   tube(f,'jade',[s*.014,-.06,.02],[s*.018,-.094,.021],.291,.284);
   tube(f,'ink',[s*.08,-.422,.058],[s*.09,-.47,.066],.224,.211);
   oval(h,'shade',[0,-.042,.027],[.205,.196,.20]);
   for(let j=-1;j<=1;j++)oval(h,'cheek',[j*.091,-.112,.139],[.063,.098,.072],0,9,5);
   oval(l,'hide',[s*.096,-.235,.05],[.36,.43,.37],s*.3);
   oval(k,'shade',[0,-.19,.027],[.227,.35,.235]);
   tube(k,'iron',[0,-.061,.028],[s*.029,-.395,.026],.248,.176);
   oval(p,'shade',[0,-.075,.135],[.25,.132,.339]);
   for(let j=-1;j<=1;j++)tube(p,'ivory',[j*.115,-.09,.38],[j*.124,-.171,.502],.057,0,7);
 }
}
function equipment(){
 group=geom.shield;
 const disc=(m,z,d,r,s=r)=>tube(0,m,[0,0,z],[0,0,z+d],r,s,32);
 disc('ink',.097,.143,.601);
 disc('steel',.203,.077,.616,.605);
 disc('rim',.28,.035,.605,.571);
 disc('iron',.315,.024,.563);
 disc('moss',.339,.056,.49,.41);
 disc('jade',.395,.044,.41,.217);
 disc('steel',.439,.081,.217,.125);
 for(let i=0;i<12;i++)oval(0,'rim',[.527*sin(tau*i/12),.527*cos(tau*i/12),.34],[.024,.024,.018],0,8,4);
 group=geom.axe;
 const haft=(m,a,b,r,s=r)=>tube(0,m,[0,a,0],[0,b,0],r,s);
 haft('oak',-.49,1.36,.061,.09);
 haft('bark',-.19,.198,.079);
 haft('oak',.54,1.37,.155,.188);
 for(const y of [.57,.928,1.285]){
   haft('bark',y-.052,y+.052,.203);
   haft('brass',y-.027,y+.032,.208);
 }
 haft('bark',1.37,1.435,.171,.14);
 haft('brass',1.435,1.463,.092,.076);
 // Swept, double-bevelled blade with the cutting edge proud of the haft.
 const rows=[[.46,-.04,.57],[.49,-.28,.66],[.56,-.481,.77],[.67,-.647,.85],
             [.82,-.762,.944],[1.01,-.831,1.054],[1.21,-.86,1.165],[1.422,-.824,1.238]];
 const point=([y,x,root],t,side)=>[x*t,y*t+root*(1-t),side*(.103-.099*t)];
 for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i];
   for(const side of [-1,1])for(const [t,u,mat] of [[0,.88,'blade'],[.88,1,'edge']]){
     const q=[point(a,t,side),point(b,t,side),point(b,u,side),point(a,u,side)];
     quad(0,mat,...(side===1?q:q.reverse()));
   }
 }
 for(const row of [rows[0],rows.at(-1)])quad(0,'steel',point(row,0,1),point(row,1,1),point(row,1,-1),point(row,0,-1));
}
body();equipment();

// Repack the source accessors so superseded vertices aren't shipped. Preserve the
// two independent animation sets and socket hierarchy. Rebind to the wider stance.
function build(phase){
 const file='illfang_'+phase+'.glb';
 const input=readFileSync(new URL('../v0.3/'+file,out));
 const header=input.readUInt32LE(12),src=JSON.parse(input.toString('utf8',20,20+header));
 const g=structuredClone(src), chunks=[];
 g.meshes=[];g.bufferViews=[];g.accessors=[];g.materials=[];
 g.extras.rigVersion='0.4';
 g.asset.generator='Aincrad / build-illfang.mjs';
 let offset=0;
 function write(a,bytes){
   const i=g.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length})-1;
   const pad=(4-bytes.length%4)%4;
   chunks.push(bytes,Buffer.alloc(pad));offset+=bytes.length+pad;
   return g.accessors.push({...a,bufferView:i})-1;
 }
 const copied=new Map();
 function copy(i){
   if(!copied.has(i)){
     const a=src.accessors[i],v=src.bufferViews[a.bufferView],start=header+28+(v.byteOffset||0);
     copied.set(i,write(a,input.subarray(start,start+v.byteLength)));
   }
   return copied.get(i);
 }
 g.nodes[4].translation=[0,.593,.384];
 g.nodes[5].translation=[0,-.131,.1875];
 for(const [b,s] of [[6,-1],[12,1]]){
   g.nodes[b].translation=[s*.962,.073,0];
   g.nodes[b+1].translation=[s*.278,-.578,.024];
   g.nodes[b+2].translation=[s*.104,-.523,.083];
   g.nodes[b+3].translation=[s*.572,-.06,0];
   g.nodes[b+4].translation=[s*.178,-.55,.06];
 }
 function floats(i){
   const a=src.accessors[i],v=src.bufferViews[a.bufferView];
   return new Float32Array(input.buffer,input.byteOffset+header+28+(v.byteOffset||0)+(a.byteOffset||0),a.count*(a.type==='VEC4'?4:1));
 }
 for(const clip of g.animations){
   const source=src.animations.find(a=>a.name===clip.name);
   const track=b=>source.samplers[source.channels.find(c=>c.target.node===b).sampler];
   const times=floats(track(3).input),chest=floats(track(3).output);
   const arms=phase==='spear'?Array.from(times,(t,i)=>spearArm(clip.name,t,chest.slice(i*4,i*4+4))):null;
   for(const [i,s] of clip.samplers.entries()){
     const b=clip.channels.find(c=>c.sampler===i).target.node;
     if(arms && arms[0][b]){
       s.input=copy(track(3).input);
       s.output=attribute(arms.flatMap(a=>a[b]),4);
     }else if(phase==='axe' && b===8){
       // Rest with the haft forward and the crescent facing the floor.
       // The lift and the strike keep their original wrist keys.
       const grip=src.nodes.find(n=>n.name==='AxeSocket').rotation;
       const forearm=product(rot(-12,0,-20),rot(-34));
       const rest=product(product(conjugate(forearm),product(rot(0,30),[.5,.5,.5,.5])),conjugate(grip));
       const keys=floats(s.output).slice();
       for(let k=0;k<keys.length;k+=4){
         if(k===0||k===keys.length-4||['axe_idle','axe_walk','axe_stagger'].includes(clip.name))keys.set(rest,k);
       }
       s.input=copy(s.input);
       s.output=attribute(keys,4);
     }else{
       s.input=copy(s.input);
       s.output=copy(s.output);
     }
   }
 }
 const worlds=[];
 for(let b=0;b<18;b++){
   const p=g.nodes.findIndex(v=>v.children?.includes(b));
   worlds.push(add(worlds[p]??[0,0,0],g.nodes[b].translation));
 }
 const material={};
 for(const [name,hex] of Object.entries(palette)){
   const rgb=hex.match(/../g).map(h=>(parseInt(h,16)/255)**(1/.72));
   material[name]=g.materials.push({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[...rgb,1],roughnessFactor:.84,metallicFactor:0}})-1;
 }
 function attribute(data,width,short=false,position=false){
   const a={type:width===3?'VEC3':'VEC4',count:data.length/width,componentType:short?5123:5126};
   const values=short?new Uint16Array(data):new Float32Array(data);
   if(position){
     a.min=[Infinity,Infinity,Infinity];a.max=a.min.map(x=>-x);
     values.forEach((v,i)=>{const k=i%3;a.min[k]=Math.min(a.min[k],v);a.max[k]=Math.max(a.max[k],v)});
   }
   return write(a,Buffer.from(values.buffer));
 }
 const inverse=worlds.flatMap(([x,y,z])=>[1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1]);
 g.skins[0].inverseBindMatrices=write({type:'MAT4',componentType:5126,count:18},Buffer.from(new Float32Array(inverse).buffer));
 function mesh(name){
   const primitives=[];
   for(const [color,{pos,normal,ids}] of geom[name]){
     const body=name==='body';
     const xyz=body?pos.map((v,i)=>v+worlds[ids[Math.floor(i/3)]][i%3]):pos;
     const attributes={POSITION:attribute(xyz,3,false,true),NORMAL:attribute(normal,3)};
     if(body){
       attributes.JOINTS_0=attribute(ids.flatMap(x=>[x,0,0,0]),4,true);
       attributes.WEIGHTS_0=attribute(ids.flatMap(()=>[1,0,0,0]),4);
     }
     primitives.push({mode:4,material:material[color],attributes});
   }
   return g.meshes.push({name,primitives})-1;
 }
 g.nodes.length=18;
 g.nodes.push({name:'Kobold Lord',mesh:mesh('body'),skin:0});
 g.scenes[0].nodes=[0,18];
 for(const socket of src.nodes.filter(n=>n.extras?.equipmentSocket)){
   const id=src.nodes.indexOf(socket),hand=src.nodes.findIndex(n=>n.children?.includes(id));
   const equip=structuredClone(src.nodes[socket.children[0]]);
   const name=equip.extras.equipment;
   if(name==='spear'){
     const spear=structuredClone(src.meshes[equip.mesh]);
     spear.primitives=spear.primitives.filter(p=>src.materials[p.material].name!=='boneDark');
     for(const p of spear.primitives){
       p.material=g.materials.push(src.materials[p.material])-1;
       for(const key of Object.keys(p.attributes))p.attributes[key]=copy(p.attributes[key]);
     }
     equip.mesh=g.meshes.push(spear)-1;
   }else equip.mesh=mesh(name);
   const child=g.nodes.length;
   g.nodes[hand].children=g.nodes[hand].children.map(x=>x===id?child:x);
   g.nodes.push({...socket,children:[child+1]},equip);
 }
 g.buffers=[{byteLength:offset}];
 const json=Buffer.from(JSON.stringify(g)),desc=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
 const words=(...values)=>Buffer.from(new Uint32Array(values).buffer);
 const bytes=Buffer.concat([words(0x46546c67,2,28+desc.length+offset,desc.length,0x4e4f534a),desc,words(offset,0x004e4942),...chunks]);
 writeFileSync(new URL(file,out),bytes);
 console.log(file,bytes.length,'bytes');
}
build('axe');build('spear');

import numpy as np, math, json, struct, os
from scipy.spatial.transform import Rotation
from PIL import Image, ImageDraw
from pathlib import Path
OUT=Path(__file__).parent
# metres, Y up, +Z forward; hierarchy local translations, rotation angles in degrees
bones=[]; parents=[]; offsets=[]
def bone(name,p,xyz):
 i=len(bones); bones.append(name);parents.append(p);offsets.append(np.array(xyz,float));return i
root=bone('Root',-1,(0,0,0)); hip=bone('Pelvis',root,(0,1.34,0)); spine=bone('Spine',hip,(0,.32,0)); chest=bone('Chest',spine,(0,.50,0)); head=bone('Head',chest,(0,.60,.02)); jaw=bone('Jaw',head,(0,-.18,.25));
for s,sign in [('R',-1),('L',1)]:
 sh=bone('UpperArm.'+s,chest,(sign*.73,.08,0)); el=bone('Forearm.'+s,sh,(sign*.24,-.53,.02)); ha=bone('Hand.'+s,el,(sign*.09,-.48,.07));
 th=bone('Thigh.'+s,hip,(sign*.34,-.06,0)); kn=bone('Shin.'+s,th,(sign*.08,-.55,.02)); ft=bone('Foot.'+s,kn,(sign*.025,-.53,.02));
B={s:i for i,s in enumerate(bones)}
world=[]
for p,o in zip(parents,offsets): world.append(o if p<0 else world[p]+o)
colors={'skin':(0.67,.20,.17),'darkskin':(.38,.09,.08),'muzzle':(.55,.14,.12),'mane':(.76,.61,.38),'manedark':(.53,.39,.22),'steel':(.25,.32,.44),'steelLight':(.47,.55,.65),'steelDark':(.13,.16,.22),'collar':(.23,.30,.24),'cloth':(.40,.20,.40),'clothdark':(.23,.11,.25),'teal':(.12,.60,.65),'bone':(.89,.79,.61),'boneDark':(.60,.49,.35),'wood':(.34,.19,.12),'wrap':(.19,.13,.12),'shield':(.46,.20,.16),'eye':(1,.14,.07),'black':(.08,.035,.035),'teeth':(.96,.88,.71)}
parts=[]
def mesh(name,v,f,mat,b,group='body'):
 parts.append((name,np.asarray(v,float),np.asarray(f,int),mat,B[b] if isinstance(b,str) else b,group))
def ell(name,b,c,r,mat,seg=14,rows=8,rot=None,group='body'):
 v=[[0,r[1],0]]
 for j in range(1,rows):
  t=math.pi*j/rows
  for k in range(seg):
   a=2*math.pi*k/seg;v.append([r[0]*math.sin(t)*math.cos(a),r[1]*math.cos(t),r[2]*math.sin(t)*math.sin(a)])
 v.append([0,-r[1],0]);f=[]
 for k in range(seg):f.append([0,1+(k+1)%seg,1+k])
 for j in range(rows-2):
  for k in range(seg):
   a=1+j*seg+k;bb=1+j*seg+(k+1)%seg;d=a+seg;e=bb+seg;f.extend([[a,bb,d],[bb,e,d]])
 for k in range(seg):f.append([len(v)-1,1+(rows-2)*seg+k,1+(rows-2)*seg+(k+1)%seg])
 v=np.array(v);v=Rotation.from_euler('xyz',rot,degrees=True).apply(v) if rot else v;mesh(name,v+c,f,mat,b,group)
def rod(name,b,a,z,r1,r2,mat,n=8,group='body'):
 a=np.array(a);z=np.array(z);d=z-a;d=d/np.linalg.norm(d);u=np.cross(d,[0,0,1] if abs(d[2])<.9 else [0,1,0]);u/=np.linalg.norm(u);w=np.cross(d,u);v=[]
 for p,r in [(a,r1),(z,r2)]:
  for k in range(n):v.append(p+r*(u*math.cos(k*2*math.pi/n)+w*math.sin(k*2*math.pi/n)))
 f=[]
 for k in range(n):j=(k+1)%n;f.extend([[k,j,k+n],[j,j+n,k+n]])
 for k in range(1,n-1):f.extend([[0,k+1,k],[n,n+k,n+k+1]])
 mesh(name,v,f,mat,b,group)
def prism(name,b,poly,depth,mat,center=(0,0,0),rot=None,group='body'):
 # polygon in XY, front +Z
 n=len(poly);v=np.array([[x,y,z] for z in [-depth/2,depth/2] for x,y in poly],float);f=[]
 for k in range(1,n-1):f.extend([[0,k+1,k],[n,n+k,n+k+1]])
 for k in range(n):j=(k+1)%n;f.extend([[k,j,n+k],[j,n+j,n+k]])
 if rot:v=Rotation.from_euler('xyz',rot,degrees=True).apply(v)
 mesh(name,v+center,f,mat,b,group)
# torso: stout, large belly and chest, short legs, armor and cloth
ell('Belly',spine,(0,.02,.025),(.74,.58,.49),'skin',20,12)
ell('Thorax',chest,(0,-.10,0),(.84,.48,.44),'skin',20,10)
for sign in [-1,1]:
 ell('Pectoral',chest,(sign*.35,.00,.27),(.44,.25,.25),'skin',16,8,rot=(0,0,sign*7))
ell('Pelvis',hip,(0,-.02,0),(.61,.31,.40),'darkskin',16,8)
# belly diamond follows front curved surface, use diamond ring facets
for y1,x1,y2,x2 in [( .34,0,0,.28),(0,.28,-.34,0),(-.34,0,0,-.28),(0,-.28,.34,0)]:
 pts=[];fs=[]
 for j in range(13):
  q=j/12;x=x1*(1-q)+x2*q;y=y1*(1-q)+y2*q
  for factor in [1,.63]:
   xx=x*factor;yy=y*factor
   zz=.025+.49*math.sqrt(max(.05,1-(xx/.74)**2-((yy-.02)/.58)**2))+.025;pts.append((xx,yy,zz))
 for j in range(12):i=j*2;fs.extend([[i,i+2,i+1],[i+1,i+2,i+3]])
 mesh('Belly rune',pts,fs,'teal',spine)
# belt and skirt panels
ell('Belt',hip,(0,.10,0),(.65,.12,.43),'steelDark',18,6)
prism('Belt plate',hip,[(-.27,.11),(.27,.11),(.21,-.10),(0,-.16),(-.21,-.10)],.08,'steelLight',(0,.08,.43))
for k in range(10):
 a=k*2*math.pi/10; p=[(-.20,.12),(.20,.12),(.26,-.34),(.09,-.48),(-.01,-.40),(-.22,-.52),(-.25,-.15)]
 # triangles fan works on near-convex jagged silhouette; panels slightly overlapping
 prism('Tattered skirt',hip,p,.035,'cloth' if k%2==0 else 'clothdark',(.54*math.sin(a),-.19,.39*math.cos(a)),(0,math.degrees(a),0))
# neck, collar, mane
ell('Neck',chest,(0,.37,0),(.34,.32,.30),'darkskin')
ell('Gorget',chest,(0,.31,.035),(.47,.13,.38),'collar',16,6)
for k in range(9):
 a=math.pi*.52+k*math.pi*.12; x=.36*math.sin(a);z=.31*math.cos(a)
 rod('Mane tuft',head,(x,.05,z),(x*1.7,-.38,z*1.45),.15,.008,'mane' if k%2==0 else 'manedark',5)
ell('Skull',head,(0,.04,.01),(.37,.39,.31),'skin',18,10)
ell('Muzzle',head,(0,-.105,.29),(.275,.19,.28),'muzzle',16,8)
ell('Nose',head,(0,-.02,.515),(.15,.08,.07),'black',12,6)
ell('Jaw',jaw,(0,-.035,.10),(.25,.10,.20),'darkskin',14,6)
ell('Mouth',jaw,(0,.025,.21),(.23,.05,.12),'black',14,5)
for x in [-.17,-.085,.0,.085,.17]:
 rod('Fang',head,(x,-.16,.43),(x,-.265 if abs(x)>.1 else -.22,.43),.034,0.005,'teeth',5)
# pointed ears on both sides
for sign in [-1,1]:
 v=[(sign*.24,.19,-.08),(sign*.71,.30,-.04),(sign*.48,-.04,.02),(sign*.31,.04,.15)]
 mesh('Pointed ear',v,[[0,1,3],[1,2,3],[2,0,3],[0,2,1]],'skin',head)
 mesh('Inner ear',[(sign*.31,.16,.01),(sign*.61,.255,-.012),(sign*.46,.025,.045)],[[0,1,2]],'darkskin',head)
 ell('Eye',head,(sign*.20,.11,.243),(.105,.049,.055),'black',10,6,rot=(0,sign*20,sign*15))
 ell('Glowing eye',head,(sign*.20,.113,.283),(.062,.028,.026),'eye',10,5,rot=(0,sign*20,sign*15))
 ell('Brow',head,(sign*.19,.166,.255),(.15,.066,.07),'darkskin',12,5,rot=(0,0,sign*18))
# helmet as upper dome ring mesh
v=[];n=18
for t in [0,.25,.55,.88,1.12,1.35]:
 for k in range(n):
  a=k*2*math.pi/n;v.append([.40*math.sin(t)*math.cos(a),.10+.36*math.cos(t),.35*math.sin(t)*math.sin(a)])
f=[]
for j in range(5):
 for k in range(n):a=j*n+k;c=j*n+(k+1)%n;f.extend([[a,c,a+n],[c,c+n,a+n]])
mesh('Helmet',v,f,'steel',head)
prism('Helmet brow',head,[(-.23,.28),(0,.36),(.23,.28),(.13,.16),(0,.22),(-.13,.16)],.055,'steelLight',(0,0,.29))
# arms and legs (overlapping volumes around joints)
for s,sign in [('R',-1),('L',1)]:
 u=B['UpperArm.'+s];e=B['Forearm.'+s];h=B['Hand.'+s];t=B['Thigh.'+s];k=B['Shin.'+s];ft=B['Foot.'+s]
 ell('Deltoid '+s,u,(sign*.05,-.08,0),(.32,.30,.31),'skin')
 ell('Upper arm '+s,u,(sign*.13,-.31,.00),(.245,.36,.23),'skin',14,8,rot=(0,0,sign*22))
 ell('Pauldron '+s,u,(sign*.045,.12,-.01),(.34,.19,.33),'steel',14,6)
 ell('Pauldron trim '+s,u,(sign*.06,.045,.02),(.35,.075,.34),'steelLight',14,5)
 ell('Forearm '+s,e,(sign*.035,-.19,.02),(.235,.30,.21),'skin')
 rod('Bracer '+s,e,(sign*.03,-.12,.025),(sign*.07,-.42,.06),.28,.225,'steelDark',12)
 rod('Bracer trim '+s,e,(sign*.03,-.10,.025),(sign*.035,-.15,.03),.287,.285,'steelLight',12)
 rod('Wrist trim '+s,e,(sign*.065,-.39,.06),(sign*.07,-.44,.065),.235,.23,'steelLight',12)
 ell('Fist '+s,h,(0,-.055,.035),(.205,.20,.19),'skin',12,7)
 for j in range(3):ell('Knuckle '+s,h,((j-1)*.09,-.15,.13),(.058,.075,.06),'muzzle',8,5)
 ell('Thigh '+s,t,(sign*.035,-.25,.01),(.29,.40,.31),'skin',14,8)
 ell('Calf '+s,k,(.00,-.22,.01),(.245,.32,.24),'skin',14,8)
 rod('Greave '+s,k,(0,-.13,.015),(sign*.025,-.49,.02),.285,.235,'steelDark',12)
 rod('Greave trim '+s,k,(0,-.11,.015),(0,-.17,.015),.292,.285,'steelLight',12)
 ell('Paw '+s,ft,(0,-.09,.13),(.25,.14,.33),'skin',14,7)
 for j in [-1,0,1]:ell('Claw '+s,ft,(j*.115,-.11,.37),(.06,.075,.10),'boneDark',8,5)
# Weapon group in hand coordinates; +Y extends forward along tool, shaft can be aimed by joints.
# Axe is right-hand, blade above fist. Shield left-hand front-facing.
R=B['Hand.R'];L=B['Hand.L']
rod('Axe haft',R,(0,-.46,.025),(0,1.08,.025),.064,.052,'wood',10,'axe')
rod('Axe grip',R,(0,-.22,.025),(0,.24,.025),.078,.078,'wrap',10,'axe')
rod('Axe pommel',R,(0,-.52,.025),(0,-.43,.025),.10,.075,'boneDark',8,'axe')
prism('Bone axe blade',R,[(.02,.56),(-.45,.43),(-.66,.63),(-.73,.91),(-.64,1.22),(-.49,1.38),(-.22,1.15),(.16,1.10),(.22,.82)],.13,'bone',(0,0,.025),group='axe')
prism('Axe binding',R,[(-.11,.59),(.12,.59),(.12,1.10),(-.11,1.10)],.18,'wrap',(0,0,.03),group='axe')
prism('Axe edge',R,[(-.45,.43),(-.66,.63),(-.73,.91),(-.64,1.22),(-.49,1.38),(-.51,1.16),(-.58,.91),(-.52,.68)],.14,'boneDark',(0,0,.025),group='axe')
shieldpoly=[(-.43,.58),(.43,.58),(.56,.26),(.48,-.40),(0,-.91),(-.48,-.40),(-.56,.26)]
prism('Shield rim',L,shieldpoly,.16,'steel',(0,.06,.22),group='axe')
prism('Shield face',L,[(x*.88,y*.88) for x,y in shieldpoly],.18,'shield',(0,.06,.28),group='axe')
for x in [-.23,0,.23]:rod('Shield stave',L,(x,-.55 if x else -.68,.383),(x,.53,.383),.013,.013,'wood',5,'axe')
for y in [-.14,.31]:prism('Shield strap',L,[(-.44,-.04),(.44,-.04),(.44,.04),(-.44,.04)],.04,'wood',(0,y,.39),group='axe')
# Spear in right hand: +Z is point, grip at origin; left hand animated toward shaft.
rod('Spear shaft',R,(0,0,-1.12),(0,0,1.70),.053,.050,'wood',10,'spear')
rod('Spear rear wrap',R,(0,0,-.28),(0,0,.28),.068,.068,'wrap',10,'spear')
rod('Spear forward grip',R,(0,0,.48),(0,0,.84),.065,.065,'boneDark',10,'spear')
rod('Spear ferrule',R,(0,0,1.58),(0,0,1.77),.075,.10,'steel',10,'spear')
# faceted spear blade elongated along Z
v=[(0,0,2.32),(-.21,0,1.76),(0,.075,1.81),(.21,0,1.76),(0,-.075,1.81),(0,0,1.66)]
mesh('Spear head',v,[[0,1,2],[0,2,3],[0,3,4],[0,4,1],[5,2,1],[5,3,2],[5,4,3],[5,1,4]],'bone',R,'spear')
rod('Spear butt',R,(0,0,-1.20),(0,0,-1.05),.025,.073,'steel',8,'spear')
# Animation keyframes on skeleton. Local Euler degrees; keys interpolated by glTF quaternion.
axeIdle={'UpperArm.R':(-12,0,-20),'Forearm.R':(-34,0,0),'Hand.R':(12,0,5),'UpperArm.L':(-17,0,18),'Forearm.L':(-45,0,0),'Head':(5,0,0),'Thigh.R':(-5,0,5),'Thigh.L':(-5,0,-5),'Shin.R':(9,0,0),'Shin.L':(9,0,0)}
spearIdle={'UpperArm.R':(-32,-25,30),'Forearm.R':(-65,0,-25),'Hand.R':(80,0,-15),'UpperArm.L':(-45,25,-38),'Forearm.L':(-60,0,20),'Hand.L':(0,0,0),'Head':(5,0,0),'Thigh.R':(-9,0,5),'Thigh.L':(-9,0,-5),'Shin.R':(12,0,0),'Shin.L':(12,0,0)}
# later compute spear stance using two-link IK offline: right and left hands linked to one weapon line.
# clips in seconds, pose overlays (absolute local Euler), root translation on pelvis only for weight shift.
clips={}
def clip(name,base,keys):clips[name]=(base,keys)
for phase,base in [('axe',axeIdle),('spear',spearIdle)]:
 clip(phase+'_idle',base,[(0,{},0),(.65,{'Chest':(-2,0,1),'Head':(2,3,0)},.025),(1.3,{},0)])
 clip(phase+'_walk',base,[(0,{'Thigh.R':(-28,0,0),'Thigh.L':(23,0,0),'Shin.R':(12,0,0),'Shin.L':(28,0,0),'Chest':(7,-5,0)},0),(.25,{'Thigh.R':(-5,0,0),'Thigh.L':(8,0,0),'Shin.R':(30,0,0),'Shin.L':(8,0,0),'Chest':(8,0,0)},.06),(.5,{'Thigh.R':(23,0,0),'Thigh.L':(-28,0,0),'Shin.R':(28,0,0),'Shin.L':(12,0,0),'Chest':(7,5,0)},0),(.75,{'Thigh.R':(8,0,0),'Thigh.L':(-5,0,0),'Shin.R':(8,0,0),'Shin.L':(30,0,0),'Chest':(8,0,0)},.06),(1,{'Thigh.R':(-28,0,0),'Thigh.L':(23,0,0),'Shin.R':(12,0,0),'Shin.L':(28,0,0),'Chest':(7,-5,0)},0)])
 clip(phase+'_stagger',base,[(0,{},0),(.12,{'Chest':(-20,-14,-9),'Head':(-18,0,0),'Thigh.R':(-20,0,5),'Thigh.L':(-20,0,-5),'Shin.R':(28,0,0),'Shin.L':(28,0,0)},-.18),(.55,{'Chest':(15,5,3),'Head':(16,0,0)},-.20),(1.1,{},0)])
clip('axe_cleave',axeIdle,[(0,{},0),(.22,{'Chest':(0,-25,0),'UpperArm.R':(-25,-15,-60),'Forearm.R':(-24,0,0)},-.04),(1.3,{'Chest':(-6,-48,-8),'UpperArm.R':(-22,-32,-82),'Forearm.R':(-22,0,0),'Hand.R':(12,0,15)},-.12),(1.50,{'Chest':(10,12,5),'UpperArm.R':(-65,35,5),'Forearm.R':(-10,0,0)},-.07),(1.70,{'Chest':(12,56,12),'UpperArm.R':(-52,60,40),'Forearm.R':(-40,0,0)},-.11),(2.6,{},0)])
clip('axe_overhead',axeIdle,[(0,{},0),(.3,{'Chest':(-9,0,0),'UpperArm.R':(-150,0,-15),'Forearm.R':(-35,0,0)},-.05),(1.1,{'Chest':(-15,0,0),'UpperArm.R':(-165,0,-8),'Forearm.R':(-30,0,0)},-.05),(1.35,{'Chest':(32,0,0),'UpperArm.R':(-65,0,0),'Forearm.R':(-6,0,0)},-.22),(2.45,{},0)])
clip('axe_spin',axeIdle,[(0,{},0),(.4,{'Pelvis':(0,-35,0),'Chest':(5,-30,0),'UpperArm.R':(-15,0,-86)},-.08),(1.4,{'Pelvis':(0,-65,0),'UpperArm.R':(-10,0,-85),'Forearm.R':(0,0,0)},-.08),(1.58,{'Pelvis':(0,20,0),'UpperArm.R':(-10,0,-85),'Forearm.R':(0,0,0)},-.07),(1.75,{'Pelvis':(0,115,0),'UpperArm.R':(-10,0,-85),'Forearm.R':(0,0,0)},-.07),(1.93,{'Pelvis':(0,220,0),'UpperArm.R':(-10,0,-85),'Forearm.R':(0,0,0)},-.07),(2.1,{'Pelvis':(0,295,0),'UpperArm.R':(-10,0,-85),'Forearm.R':(0,0,0)},-.09),(3.1,{'Pelvis':(0,360,0)},0)])
clip('spear_thrust',spearIdle,[(0,{},0),(.35,{'Chest':(-8,-16,0),'UpperArm.R':(-16,-38,35),'Forearm.R':(-88,0,-20),'UpperArm.L':(-24,15,-32),'Forearm.L':(-75,0,15)},-.12),(.75,{'Chest':(-8,-16,0),'UpperArm.R':(-16,-38,35),'Forearm.R':(-88,0,-20),'UpperArm.L':(-24,15,-32),'Forearm.L':(-75,0,15)},-.12),(.95,{'Chest':(19,12,0),'UpperArm.R':(-85,3,12),'Forearm.R':(-12,0,0),'UpperArm.L':(-82,-8,-12),'Forearm.L':(-20,0,0)},-.15),(1.1,{'Chest':(16,8,0),'UpperArm.R':(-79,4,15),'Forearm.R':(-18,0,0),'UpperArm.L':(-74,-8,-15),'Forearm.L':(-28,0,0)},-.12),(1.75,{},0)])
clip('spear_charge',spearIdle,[(0,{},0),(.55,{'Chest':(27,-12,0),'Thigh.R':(-30,0,5),'Thigh.L':(-15,0,-5),'Shin.R':(35,0,0),'Shin.L':(25,0,0)},-.24),(.85,{'Chest':(27,0,0),'UpperArm.R':(-85,0,12),'Forearm.R':(-12,0,0),'UpperArm.L':(-80,0,-12),'Forearm.L':(-15,0,0),'Thigh.R':(-40,0,0),'Thigh.L':(32,0,0)},-.10),(1.5,{},0)])
clip('spear_flurry',spearIdle,[(0,{},0),(.35,{'Chest':(-6,-13,0),'Forearm.R':(-90,0,-20)},-.06),(.58,{'Chest':(14,10,0),'UpperArm.R':(-78,0,14),'Forearm.R':(-12,0,0)},-.12),(.78,{'Chest':(-4,-10,0),'Forearm.R':(-90,0,-20)},-.06),(1.02,{'Chest':(15,10,0),'UpperArm.R':(-80,0,10),'Forearm.R':(-12,0,0)},-.14),(1.20,{'Chest':(-4,-10,0),'Forearm.R':(-90,0,-20)},-.06),(1.43,{'Chest':(17,10,0),'UpperArm.R':(-85,0,10),'Forearm.R':(-10,0,0)},-.16),(2.1,{},0)])
# Solve each arm for its grip position in chest coordinates. The spear is held by the right hand
# at origin, and by the left at +0.64 m along the shaft. Bake sampled rotations into glTF.
def align(a,b):
 a=np.array(a);a/=np.linalg.norm(a);b=np.array(b);b/=np.linalg.norm(b);c=np.cross(a,b);d=np.clip(a@b,-1,1)
 if np.linalg.norm(c)<1e-8:
  if d>0:return Rotation.identity()
  c=np.cross(a,[1,0,0] if abs(a[0])<.9 else [0,1,0]);c/=np.linalg.norm(c);return Rotation.from_rotvec(c*math.pi)
 return Rotation.from_rotvec(c/np.linalg.norm(c)*math.acos(d))
def pose_rots(p,phase):
 rs=[Rotation.from_euler('xyz',p.get(b,(0,0,0)),degrees=True) for b in bones]
 if phase!='spear':return rs
 # animation's right upper arm angle encodes extension; axial torso rotation comes from the existing pose.
 extension=np.clip((-p.get('UpperArm.R',(-32,0,0))[0]-25)/60,0,1)
 r=np.array([-.31+.30*extension,-.43+.13*extension,.30+.05*extension])
 d=np.array([.69-.53*extension,.12-.12*extension,.72+.27*extension]);d/=np.linalg.norm(d)
 l=r+.64*d;weapon=align(np.array([0.,0.,1.]),d)
 for side,target,sign in [('R',r,-1),('L',l,1)]:
  u=B['UpperArm.'+side];f=B['Forearm.'+side];h=B['Hand.'+side]
  a=offsets[u];v=target-a;length=np.linalg.norm(v);axis=v/length;A=np.linalg.norm(offsets[f]);C=np.linalg.norm(offsets[h]);L=np.clip(length,.12,A+C-.015)
  # bend elbows outward and downward
  pole=np.array([sign*.8,-1.,-.10]);pole-=axis*(pole@axis);pole/=np.linalg.norm(pole)
  along=(A*A+L*L-C*C)/(2*L);elbow=a+axis*along+pole*math.sqrt(max(0,A*A-along*along));end=a+axis*L
  upper=align(offsets[f],elbow-a);fore=align(offsets[h],end-elbow)
  rs[u]=upper;rs[f]=upper.inv()*fore;rs[h]=fore.inv()*weapon
 return rs
# Export GLB: real glTF skins with single-joint rigid weights for armor/body volumes, weapon as rigid skin to hand.
# Smooth weights on overlapping volumes are future refinement; independent phases share exact skeleton.
def export(phase):
 buf=bytearray();views=[];acc=[];meshes=[];nodes=[]
 def accessor(a,typ,component,target=None,bounds=False):
  a=np.ascontiguousarray(a);pad=(-len(buf))%4;buf.extend(b'\0'*pad);off=len(buf);buf.extend(a.tobytes());v={'buffer':0,'byteOffset':off,'byteLength':a.nbytes};
  if target:v['target']=target
  views.append(v);d={'bufferView':len(views)-1,'componentType':component,'count':len(a),'type':typ}
  if bounds:d.update(min=np.min(a,axis=0).reshape(-1).tolist(),max=np.max(a,axis=0).reshape(-1).tolist())
  acc.append(d);return len(acc)-1
 for i,n in enumerate(bones):
  kids=[j for j,p in enumerate(parents) if p==i];nd={'name':n,'translation':offsets[i].tolist()};
  if kids:nd['children']=kids
  nodes.append(nd)
 # build per material primitive, flat-shaded, with skin attributes. Outward face winding corrected using centroid heuristic on convex meshes; double sided for panels.
 for mat in colors:
  vs=[];ns=[];js=[]
  for name,v,f,m,b,grp in parts:
   if m!=mat or grp not in ('body',phase):continue
   tris=v[f];norm=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]);length=np.linalg.norm(norm,axis=1);ok=length>1e-8;tris=tris[ok];norm=norm[ok]/length[ok,None]
   # ensure normals point outwards, except flat surface pieces
   mid=tris.mean(axis=1)-v.mean(axis=0);flip=(norm*mid).sum(axis=1)<-1e-7
   tris[flip]=tris[flip][:,[0,2,1]];norm[flip]*=-1
   vs.extend((tris+world[b]).reshape(-1,3));ns.extend(np.repeat(norm,3,axis=0));js.extend([[b,0,0,0]]*(len(tris)*3))
  if not vs:continue
  pos=np.array(vs,dtype='<f4');normal=np.array(ns,dtype='<f4');j=np.array(js,dtype='<u2');w=np.zeros((len(pos),4),dtype='<f4');w[:,0]=1
  prim={'attributes':{'POSITION':accessor(pos,'VEC3',5126,34962,True),'NORMAL':accessor(normal,'VEC3',5126,34962),'JOINTS_0':accessor(j,'VEC4',5123,34962),'WEIGHTS_0':accessor(w,'VEC4',5126,34962)},'material':list(colors).index(mat),'mode':4}
  meshes.append({'name':mat,'primitives':[prim]});nodes.append({'name':mat+'_skin','mesh':len(meshes)-1,'skin':0})
 inv=[]
 for p in world:
  m=np.eye(4);m[:3,3]=-p;inv.append(m.T.ravel())
 ib=accessor(np.array(inv,dtype='<f4'),'MAT4',5126)
 animations=[]
 for name,(base,keys) in clips.items():
  if not name.startswith(phase):continue
  if phase=='spear':
   # Bake the arm constraint at 30 Hz instead of interpolating unrelated hand rotations.
   source=keys;sampled=[]
   for tt in np.unique(np.round(np.r_[np.arange(0,keys[-1][0],1/30),[k[0] for k in keys]],6)):
    idx=min(len(source)-2,max(0,np.searchsorted([k[0] for k in source],tt,side='right')-1));t0,p0,y0=source[idx];t1,p1,y1=source[idx+1];q=(tt-t0)/(t1-t0)
    pp={b:tuple(np.array(p0.get(b,base.get(b,(0,0,0))))*(1-q)+np.array(p1.get(b,base.get(b,(0,0,0))))*q) for b in bones};sampled.append((tt,pp,y0*(1-q)+y1*q))
   keys=sampled
  times=np.array([k[0] for k in keys],dtype='<f4');ti=accessor(times,'SCALAR',5126,bounds=True);sam=[];chan=[]
  rotations=[pose_rots({**base,**p},phase) for _,p,_ in keys]
  for i,b in enumerate(bones):
   vals=[rots[i].as_quat() for rots in rotations];
   for j in range(1,len(vals)):
    if np.dot(vals[j-1],vals[j])<0:vals[j]=-vals[j]
   ai=accessor(np.array(vals,dtype='<f4'),'VEC4',5126);sam.append({'input':ti,'output':ai,'interpolation':'LINEAR'});chan.append({'sampler':len(sam)-1,'target':{'node':i,'path':'rotation'}})
  trans=np.array([offsets[hip]+[0,dy,0] for _,_,dy in keys],dtype='<f4');ai=accessor(trans,'VEC3',5126);sam.append({'input':ti,'output':ai,'interpolation':'LINEAR'});chan.append({'sampler':len(sam)-1,'target':{'node':hip,'path':'translation'}})
  animations.append({'name':name,'samplers':sam,'channels':chan})
 mats=[{'name':m,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[*c,1],'metallicFactor':0,'roughnessFactor':.9},**({'emissiveFactor':[.65,.015,.005]} if m=='eye' else {})} for m,c in colors.items()]
 doc={'asset':{'version':'2.0','generator':'Illfang procedural rig prototype'},'scene':0,'scenes':[{'nodes':[0]+list(range(len(bones),len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':mats,'skins':[{'name':'Illfang skeleton','inverseBindMatrices':ib,'skeleton':root,'joints':list(range(len(bones)))}],'animations':animations,'buffers':[{'byteLength':len(buf)}],'bufferViews':views,'accessors':acc,'extras':{'phase':phase,'axis':'Y-up +Z-forward','units':'metres','authoritativeMovement':'in-place; simulation owns root'}}
 j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);buf.extend(b'\0'*((-len(buf))%4));total=12+8+len(j)+8+len(buf)
 path=OUT/f'illfang_{phase}.glb';path.write_bytes(struct.pack('<4sII',b'glTF',2,total)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
 print(path.name,len(buf),'bytes',len(animations),'clips',len(bones),'joints')
# CPU preview of actual geometry, posed from exported clips, no generated illustration.
def preview(phase,pose,filename):
 # orthographic three-quarter overhead, light from above left
 eye=np.array([-6.,3.5,8.] if phase=='spear' else [5.,3.5,8.]);eye/=np.linalg.norm(eye);right=np.cross([0,1,0],eye);right/=np.linalg.norm(right);up=np.cross(eye,right)
 Rs=[];Ps=[]
 rots=pose_rots(pose,phase)
 for i,b in enumerate(bones):
  r=rots[i].as_matrix();p=parents[i];Rs.append(r if p<0 else Rs[p]@r);Ps.append(offsets[i] if p<0 else Ps[p]+Rs[p]@offsets[i])
 faces=[];allp=[];light=np.array([-.5,.8,.6]);light/=np.linalg.norm(light)
 for name,v,f,m,b,grp in parts:
  if grp not in ('body',phase):continue
  vv=v@Rs[b].T+Ps[b];tr=vv[f];n=np.cross(tr[:,1]-tr[:,0],tr[:,2]-tr[:,0]);le=np.linalg.norm(n,axis=1);good=le>1e-8;tr=tr[good];n=n[good]/le[good,None];flip=(n*(tr.mean(axis=1)-vv.mean(axis=0))).sum(axis=1)<-1e-7;n[flip]*=-1
  # draw two-sided, depth sort
  px=np.stack([tr@right,tr@up],axis=-1);depth=(tr@eye);shade=np.where(n@light>.5,1.0,np.where(n@light>-.05,.76,.53));base=np.array(colors[m]);rgb=np.clip((base[None,:]*shade[:,None])**.72*255,0,255).astype(int)
  for z,p,c in zip(depth,px,rgb):faces.append((z,p,tuple(c)));allp.extend(p)
 a=np.array(allp);lo=a.min(axis=0);hi=a.max(axis=0);W,H=760,760;scale=min((W-100)/(hi[0]-lo[0]),(H-95)/(hi[1]-lo[1]));mid=(hi+lo)/2
 img=Image.new('RGB',(W,H),(224,225,222));d=ImageDraw.Draw(img)
 # ground shadow at feet, then depth ordered faces
 floor=(np.array([0,0,0])@up-mid[1]);sy=H/2-floor*scale;d.ellipse((W/2-105,sy-15,W/2+105,sy+15),fill=(181,185,181))
 arr=np.array(img);zbuf=np.full((H,W),-np.inf)
 for z,p,c in faces:
  xy=np.array([((q[0]-mid[0])*scale+W/2,H/2-(q[1]-mid[1])*scale) for q in p]);a,b,cx=xy
  x0=max(0,int(np.floor(xy[:,0].min())));x1=min(W-1,int(np.ceil(xy[:,0].max())));y0=max(0,int(np.floor(xy[:,1].min())));y1=min(H-1,int(np.ceil(xy[:,1].max())))
  if x1<x0 or y1<y0:continue
  u=b-a;v=cx-a;det=u[0]*v[1]-u[1]*v[0]
  if abs(det)<1e-8:continue
  xx,yy=np.meshgrid(np.arange(x0,x1+1)+.5-a[0],np.arange(y0,y1+1)+.5-a[1]);beta=(xx*v[1]-yy*v[0])/det;gamma=(u[0]*yy-u[1]*xx)/det;alpha=1-beta-gamma
  zz=alpha*z[0]+beta*z[1]+gamma*z[2];region=zbuf[y0:y1+1,x0:x1+1];mask=(alpha>=0)&(beta>=0)&(gamma>=0)&(zz>region);region[mask]=zz[mask];arr[y0:y1+1,x0:x1+1][mask]=c
 Image.fromarray(arr).save(OUT/filename)
if __name__=='__main__':
 for phase in ['axe','spear']:export(phase)
 preview('axe',axeIdle,'preview_axe.png');preview('spear',spearIdle,'preview_spear.png')

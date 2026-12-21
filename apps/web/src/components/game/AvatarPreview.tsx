import { useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import type { CharacterView } from '@aincrad/shared';
import { skillSpace } from '@aincrad/game-data/public';
import { isLiveWeapon, stances, type RigWeapon } from './weaponStances.ts';
import { drawRig } from './hunterArt.ts';
import { capeKey, capeNames, equippedLook, savedStance, stanceKey, type Cape, type Outfit } from './hunterRig.ts';
import { sampleHunterPrepVisual } from './swordSkillPrep.ts';
import { attackCycle, strikePose, withTechnique } from './combatMotion.ts';

export type PreviewAction = 'idle'|'guard'|'run'|'prepare'|'basic'|'strike';
export function AvatarPreview({look=0, weapon, outfit, action='idle', angle, rotate, time=0, skillId, effects=true, miniature=false}:{
  look?:number; weapon:RigWeapon|null; outfit:Outfit; action?:PreviewAction;
  angle:number; rotate:(a:number)=>void; time?:number; skillId?:string; effects?:boolean; miniature?:boolean;
}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const drag=useRef<{x:number; angle:number}|null>(null);
  useEffect(()=>{
    const canvas=ref.current;
    const g=canvas?.getContext('2d');
    if(!canvas||!g)return;
    g.clearRect(0,0,640,640);
    const skill=action==='strike'||action==='prepare';
    const prep=skill && (action==='prepare'||time<430) && weapon && isLiveWeapon(weapon)
      ? sampleHunterPrepVisual(skillId,undefined,weapon,action==='prepare'?1:time/430,time):null;
    const at=skill?590:470;
    const stroke=withTechnique({target:0,skill,start:skill?120:200,dash:skill?430:350,at,hold:at+110,end:at+540},skillId);
    const playing=action==='strike'||action==='basic';
    const motion=playing?strikePose(stroke,time):undefined;
    const cycle=playing&&time>=stroke.start&&time<stroke.end?attackCycle(stroke,time):undefined;
    const style=skill && skillId ? skillSpace(skillId).motion : null;
    const combat=action!=='idle';
    const scale=!combat?5.72:weapon==='scythe'?4.32:playing?4.65:weapon==='greatSword'?4.6:4.95;
    drawRig(g,{x:320,y:combat?490:505},scale,{...outfit,look,weapon,yaw:angle*Math.PI/180,time,
      running:action==='run',charge:!!prep,prep,motion,combat,style,action:cycle,effects});
  },[angle,weapon,outfit.armor,outfit.cape,outfit.stance,look,time,action,skillId,effects]);
  const turn=(n:number)=>rotate(((Math.round(n)%360)+360)%360);
  if(miniature)return <canvas ref={ref} className="avatar-spin" width={640} height={640} aria-hidden="true"/>;
  return <canvas ref={ref} className="avatar-spin" width={640} height={640} tabIndex={0}
    role="slider" aria-label="캐릭터 회전" aria-valuenow={angle} aria-valuetext={angle+'°'} aria-valuemin={0} aria-valuemax={359}
    onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();turn(angle+(e.key==='ArrowLeft'?-15:15));}
      if(e.key==='Home'){e.preventDefault();turn(0);} if(e.key==='End'){e.preventDefault();turn(359);}}}
    onPointerDown={e=>{drag.current={x:e.clientX,angle};e.currentTarget.setPointerCapture(e.pointerId);}}
    onLostPointerCapture={()=>{drag.current=null;}}
    onPointerMove={e=>{if(drag.current)turn(drag.current.angle+(e.clientX-drag.current.x)*360/e.currentTarget.clientWidth);}}/>;
}

export function useCape(c:CharacterView) {
  const [cape,change]=useState(()=>equippedLook(c).cape);
  const [temporary,warn]=useState(false);
  const setCape=(value:Cape)=>{
    change(value);
    try { localStorage.setItem(capeKey(c.id),value);warn(false); }
    catch {warn(true);}
  };
  return {cape,setCape,temporary};
}

export function CapePicker({cape,setCape,temporary}:ReturnType<typeof useCape>) {
  return <label className="cape-picker">망토
    <select value={cape} onChange={e=>setCape(e.target.value as Cape)}>
      {Object.entries(capeNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select><small>{temporary?'저장할 수 없어 미리보기에만 적용됩니다.':'외형 전용 · 이 기기에 저장'}</small></label>;
}

export function EquippedAvatar({character:c}:{character:CharacterView}) {
  const [angle,setAngle]=useState(65);
  const pref=useCape(c);
  const weapon=c.inventory.find(i=>i.equippedSlot==='weapon')?.weapon?.type??null;
  const [local,setLocal]=useState<{weapon:RigWeapon;stance:number;temporary:boolean}>();
  const stance=weapon ? local?.weapon===weapon ? local.stance : savedStance(c.id,weapon) : 0;
  return <div className="equipped-avatar">
    <AvatarPreview action="guard" weapon={weapon} outfit={{armor:equippedLook(c).armor,cape:pref.cape,stance}} angle={angle} rotate={setAngle}/>
    <div><button aria-label="왼쪽 회전" onClick={()=>setAngle((angle+315)%360)}><RotateCcw size={16}/></button>
      <span>{angle}°</span>
      <button aria-label="오른쪽 회전" onClick={()=>setAngle((angle+45)%360)}><RotateCw size={16}/></button></div>
    <CapePicker {...pref}/>
    {weapon&&<label className="cape-picker">전투 자세
      <select value={stance} onChange={e=>{
        const n=+e.target.value;
        let temporary=false;
        try {localStorage.setItem(stanceKey(c.id,weapon),String(n));} catch {temporary=true;}
        setLocal({weapon,stance:n,temporary});
      }}>{stances[weapon].map((s,i)=><option key={s.name} value={i}>{s.name}</option>)}</select>
      <small>{local?.weapon===weapon&&local.temporary?'미리보기에만 적용됩니다.':'외형 전용 · 무기별로 이 기기에 저장'}</small>
    </label>}
  </div>;
}

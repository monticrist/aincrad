import { useEffect, useState } from 'react';
import { WEAPON_TYPES, ko } from '@aincrad/shared';
import { NPC_ADVENTURERS, SWORD_SKILLS, WEAPON_SKILLS } from '@aincrad/game-data/public';
import { prototypes, stances, isLiveWeapon, type RigWeapon } from '../components/game/weaponStances.ts';
import { AvatarPreview, type PreviewAction } from '../components/game/AvatarPreview.tsx';
import { armorNames, capeNames, defaultOutfit, type Armor, type Cape } from '../components/game/hunterRig.ts';

export default function PlayerLab() {
  const [look, change]=useState(0);
  const [angle,rotate]=useState(90);
  const [weapon,equip]=useState<RigWeapon|null>('oneHandedSword');
  const [stance,pose]=useState(2);
  const [skill,pick]=useState('vertical');
  const [speed,setSpeed]=useState(1);
  const [effects,toggle]=useState(true);
  const options=weapon ? stances[weapon] : [];
  const skills=weapon&&isLiveWeapon(weapon) ? SWORD_SKILLS.filter(s=>s.weaponSkillId===WEAPON_SKILLS[weapon].id) : [];
  const selected=skills.find(s=>s.id===skill)??skills[0];
  const changeWeapon=(w:RigWeapon|null)=>{equip(w);pose(0);pick('');seek(0);setAction('guard');};
  const [armor,wear]=useState<Armor>('leatherCoat');
  const [cape,drape]=useState<Cape>('teal');
  const [action,setAction]=useState<PreviewAction>('guard');
  const [playing,play]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [time,seek]=useState(0);
  useEffect(()=>{
    if(!playing)return;
    let id=0, prev=performance.now();
    const advance=(t:number)=>{const delta=Math.min(100,t-prev);prev=t;seek(n=>(n+delta*speed)%1700);id=requestAnimationFrame(advance);};
    id=requestAnimationFrame(advance);return()=>cancelAnimationFrame(id);
  },[playing,speed]);
  return <main className="rl rig-lab">
    <header className="rl-header"><div><small>AINCRAD / AVATAR LAB</small><h1>플레이어 장비 검수</h1></div>
      <a href="/rig-lab">보스 리깅 →</a></header>
    <div className="rl-panel rig-panel">
      <div className="player-column"><section className="rig-view player-view">
        <AvatarPreview look={look} weapon={weapon} outfit={{armor,cape,stance}} action={action} time={time} angle={angle} rotate={rotate} skillId={selected?.id} effects={effects}/>
        <span>드래그로 회전 · {angle}°</span>
      </section>
      {options.length>0&&<div className="pose-grid">
        {options.map((opt,i)=><button key={opt.name} aria-pressed={stance===i} onClick={()=>{pose(i);setAction('guard');seek(0);}}>
          <AvatarPreview look={look} weapon={weapon} outfit={{armor,cape,stance:i}} action="guard" angle={90} rotate={rotate} miniature/>
          {opt.name.split(/[A-Z]/)[0]}</button>)}
      </div>}
      {options[stance]&&<p className="pose-note"><strong>{options[stance].name}</strong> · {options[stance].hint}</p>}
      </div>
      <section className="rig-tools">
        <label>캐릭터<select value={look} onChange={e=>{const i=+e.target.value;change(i);wear(defaultOutfit(i).armor);changeWeapon(NPC_ADVENTURERS[i-1]?.weapon??'oneHandedSword');}}>
          <option value="0">플레이어</option>{NPC_ADVENTURERS.map((n,i)=><option key={n.id} value={i+1}>{n.nameKo}</option>)}</select></label>
        <label>무기<select value={weapon??''} onChange={e=>changeWeapon(e.target.value as RigWeapon || null)}>
          <option value="">맨손</option>{WEAPON_TYPES.map(w=><option key={w} value={w}>{ko.weapons[w]}</option>)}
          <optgroup label="외형 시안">{Object.entries(prototypes).map(([w,name])=><option key={w} value={w}>{name}</option>)}</optgroup></select></label>
        <label>방어구<select value={armor} onChange={e=>wear(e.target.value as Armor)}>{Object.entries(armorNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>망토<select value={cape} onChange={e=>drape(e.target.value as Cape)}>{Object.entries(capeNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>동작<select value={action} onChange={e=>{setAction(e.target.value as PreviewAction);seek(0);}}>
          <option value="guard">전투 자세</option><option value="idle">휴식</option><option value="run">달리기</option><option value="basic">일반 공격</option>
          {skills.length>0&&<><option value="prepare">소드스킬 준비</option><option value="strike">소드스킬과 복귀</option></>}</select></label>
        {skills.length>0&&<label>소드스킬<select value={selected?.id} onChange={e=>{pick(e.target.value);setAction('strike');seek(0);play(true);}}>
          {skills.map(s=><option key={s.id} value={s.id}>{s.nameKo}</option>)}</select></label>}
        <label>방향 {angle}°<input type="range" min="0" max="359" value={angle} onChange={e=>rotate(+e.target.value)}/></label>
        <div className="rl-toolbar">{['정면','우측','후면','좌측'].map((name,i)=><button key={name} aria-pressed={angle===i*90} onClick={()=>rotate(i*90)}>{name}</button>)}</div>
        <label>재생 시점<input type="range" min="0" max="1699" value={Math.floor(time)} onChange={e=>{play(false);seek(+e.target.value);}}/></label>
        <div className="rl-toolbar">{[.25,.5,1].map(n=><button key={n} aria-pressed={speed===n} onClick={()=>setSpeed(n)}>{n}×</button>)}
          <label><input type="checkbox" checked={effects} onChange={e=>toggle(e.target.checked)}/> 발광</label></div>
        <div className="rl-toolbar"><button onClick={()=>{play(false);seek((time+1700-1000/60)%1700)}}>−1f</button>
          <button onClick={()=>play(!playing)}>{playing?'일시 정지':'재생'}</button>
          <button onClick={()=>{play(false);seek((time+1000/60)%1700)}}>+1f</button></div>
      </section>
    </div>
  </main>;
}

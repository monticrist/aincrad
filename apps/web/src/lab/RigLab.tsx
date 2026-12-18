import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ko } from '@aincrad/shared';
import { loadIllfangStage } from '../components/game/stage/illfangStage.ts';
import type { IllfangRigRenderer } from '../components/game/stage/illfangRigRuntime.js';
import './raid-lab.css';
import './rig-lab.css';

// This asset is available only in the development viewer. A blade phase stays a blade in replays.
const spearUrl = new URL('../../../../assets/bosses/illfang/v0.4/illfang_spear.glb', import.meta.url).href;
const L = ko.rigLab;
const clips = { axe: ['cleave','overhead','spin','idle','walk','stagger'], spear: ['thrust','charge','flurry','idle','walk','stagger'] } as const;
type Weapon = keyof typeof clips;
const frame = 1/60;

export default function RigLab() {
  const [weapon, equip] = useState<Weapon>(()=>new URLSearchParams(location.search).get('weapon')==='spear'?'spear':'axe');
  const [action, choose] = useState<string>(()=>new URLSearchParams(location.search).get('clip')==='idle'?'idle':clips[weapon][0]);
  const [playing, play] = useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [angle, rotate] = useState(90);
  const [speed, rate] = useState(1);
  const [visible, show] = useState(true);
  const [rig, setRig] = useState<IllfangRigRenderer|null>(null);
  const [failed, fail] = useState(false);
  const [time, setTime] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clip = weapon+'_'+action;
  const duration = rig?.model.clips.get(clip)?.dur ?? 0;
  useEffect(()=>{
    const ctl=new AbortController();
    let loaded: IllfangRigRenderer|undefined;
    fail(false);
    setRig(null);
    void loadIllfangStage(ctl.signal,weapon==='spear'?spearUrl:undefined).then(r=>{
      if(ctl.signal.aborted) return r.dispose();
      loaded=r;
      setRig(r);
    }).catch(()=>{ if(!ctl.signal.aborted) fail(true); });
    return ()=>{ ctl.abort(); loaded?.dispose(); };
  },[weapon]);
  useEffect(()=>{
    if(!duration || !playing || failed) return;
    let last=performance.now(), id=0;
    function step(now:number) {
      const dt=Math.max(0,Math.min(100,now-last));
      last=now;
      setTime(t=>(t+dt*speed/1000)%duration);
      id=requestAnimationFrame(step);
    }
    id=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(id);
  },[duration,playing,speed,failed]);
  useLayoutEffect(()=>{
    const g=canvas.current?.getContext('2d');
    if(!g)return;
    g.clearRect(0,0,512,512);
    if(!duration||!rig||failed)return;
    if(!rig.render({clip,time,scale:55,facing:angle*Math.PI/180,hiddenEquipment:visible?[]:['axe','shield','spear']})){
      fail(true);return;
    }
    // Centre the stance for inspection, leaving extra headroom during a raised swing.
    g.drawImage(rig.canvas,0,action==='idle'?-60:0);
  },[clip,rig,duration,time,angle,visible,failed]);
  const seek=(t:number)=>{play(false);setTime(Math.min(duration,Math.max(0,t)));};
  return <main className="rl rig-lab">
    <header className="rl-header"><div><small>AINCRAD / RIG LAB　v0.4</small><h1>{L.title}</h1></div>
      <a href="/raid-lab?rules=combat-1.9&preset=party6&loadout=experienced&seed=7&rig=1">{L.raid} →</a></header>
    <div className="rl-panel rig-panel">
      <section className="rig-view" data-action={action}>
        <canvas width={512} height={512} ref={canvas} aria-label={L.weapon[weapon]} />
        <span role="status">{failed?L.error:duration?L.weapon[weapon]+' · '+L.clips[action as keyof typeof L.clips]:L.loading}</span>
      </section>
      <section className="rig-tools">
        <div className="rl-toolbar">{(['axe','spear'] as const).map(w=>
          <button key={w} aria-pressed={weapon===w} onClick={()=>{equip(w);choose(clips[w][0]);setTime(0);show(true);}}>{L.weapon[w]}</button>)}</div>
        <label>{L.action}<select aria-label={L.action} value={action} onChange={e=>{choose(e.target.value);setTime(0);}}>
          {clips[weapon].map(c=><option key={c} value={c}>{L.clips[c]}</option>)}</select></label>
        <label>{L.angle} {angle}°<input type="range" min="0" max="360" value={angle} onChange={e=>rotate(+e.target.value)}/></label>
        <label>{L.time}　{time.toFixed(2)} / {duration.toFixed(2)} s<input key={clip} type="range" min="0" max={duration} disabled={!duration} step="any" value={time} onInput={e=>seek(e.currentTarget.valueAsNumber)}/></label>
        <div className="rl-toolbar">
          <button aria-label={L.back} onClick={()=>seek(time-frame)}>−1f</button>
          <button className="rl-primary" onClick={()=>play(!playing)}>{playing?ko.lab.pause:ko.lab.play}</button>
          <button aria-label={L.next} onClick={()=>seek(time+frame)}>+1f</button>
          <select aria-label={ko.lab.speed} value={speed} onChange={e=>rate(+e.target.value)}>{[.25,.5,1].map(x=><option key={x} value={x}>{x}×</option>)}</select>
        </div>
        <label><input type="checkbox" checked={visible} onChange={e=>show(e.target.checked)}/> {L.show}</label>
        <p className="rl-muted">{L.note}</p>
      </section>
    </div>
  </main>;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { ko, references, type StageView } from '@aincrad/shared';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { HuntingStage } from '../components/game/HuntingStage.tsx';
import { scheduleBout } from '../components/game/playback.ts';
import { mockPacket, scenarios, type Scenario } from './mockServer.ts';
import './lab.css';

const L = ko.lab;
const frameMs = 1000 / 60;
export default function CombatLab() {
  const [scenario, select] = useState<Scenario>('relay');
  const [latency, delay] = useState(150);
  return <main className="combat-lab">
    <header><div><h1>{L.title}</h1><small>{L.subtitle}</small></div>
      <label>{L.scenario}<select value={scenario} onChange={e=>select(e.target.value as Scenario)}>
        {scenarios.map(s=><option key={s} value={s}>{L.scenarios[s]}</option>)}
      </select></label>
      <label>{L.latency}<select value={latency} onChange={e=>delay(Number(e.target.value))}>
        {[0,150,500,1500,3000].map(ms=><option key={ms} value={ms}>{ms} ms</option>)}
      </select></label>
    </header>
    <Session key={scenario+'-'+latency} scenario={scenario} latency={latency}/>
  </main>;
}

/** The mock server owns an already resolved encounter and an independent live playhead.
 * Reconnect requests a full packet and seeks to its current position. No game account or API. */
function Session({scenario,latency}:{scenario:Scenario;latency:number}) {
  const [connected,setConnected] = useState(true);
  const [packet,receive] = useState('');
  const [playing,play] = useState(true);
  const [speed,setSpeed] = useState(1);
  const [revision,reset] = useState(0);
  const [time,show] = useState(0);
  const [live,showLive] = useState(0);
  const [synced,count] = useState(0);
  const clock = useRef(0);
  const origin = useRef(performance.now());
  const auto = useRef(scenario === 'rejoin');
  const [waiting,wait] = useState(true);
  const stage = useMemo<StageView|null>(()=>packet ? JSON.parse(packet) : null,[packet]);
  const plan = useMemo(()=>stage && scheduleBout(stage.bouts[0]!,stage.boutMs,0),[stage]);
  const end = plan?.end ?? 0;
  const seek = (ms:number) => {
    clock.current = ms;
    show(ms);
    reset(n=>n+1);
  };
  useEffect(()=>{
    if (!connected) return;
    wait(true);
    const id = window.setTimeout(()=>{
      const raw = mockPacket(scenario,{...L,skill:scenario==='multi'?L.multiSkill:L.skill});
      receive(raw);
      if (end) {
        seek(Math.min(end,performance.now()-origin.current));
        count(n=>n+1);
      } else origin.current=performance.now();
      wait(false);
    },latency);
    return ()=>clearTimeout(id);
    // The response itself must not trigger another request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[connected,scenario,latency]);
  useEffect(()=>{
    if (!end) return;
    let last=performance.now(), frame=0, lastUi=0;
    const update=(now:number)=>{
      const remote=Math.min(end,now-origin.current);
      if (auto.current && remote>950 && connected) setConnected(false);
      if (auto.current && remote>1950 && !connected) {auto.current=false;setConnected(true);}
      if (playing && connected && !waiting) {
        clock.current=Math.min(end,clock.current+Math.max(0,now-last)*speed);
        if(clock.current>=end) play(false);
      }
      if(now-lastUi>50 || clock.current===end) {
        showLive(remote);show(clock.current);lastUi=now;
      }
      last=now;
      frame=requestAnimationFrame(update);
    };
    frame=requestAnimationFrame(update);
    return ()=>cancelAnimationFrame(frame);
  },[end,playing,connected,speed,waiting]);
  const [selected, selectEvent] = useState<number | null>(null);
  const jump=(ms:number,index: number | null = null)=>{selectEvent(index);play(false);seek(ms);};
  const active=plan?.times.filter(t=>t<=time).length ?? 0;
  // A single impact can commit hit, clash and incoming damage at exactly the same time.
  const inspected = !playing && selected !== null && plan?.times[selected] === time ? selected : active - 1;
  const disabled=!connected?L.offline:waiting?L.loading:null;
  return <div className="lab-grid">
    <Plate title={L.scenarios[scenario]} meta={<span role="status">{disabled ?? L.ready}</span>}>
      {stage && plan ? <HuntingStage key={revision} preview={clock} areaName={L.field} stage={stage}
        hp={plan.bout.h0} maxHp={plan.bout.maxHp} companions={plan.bout.party??[]} returning={false}/> : <p>{L.waiting}</p>}
      <div className="lab-time num"><span>{L.time} {Math.round(time)} / {Math.round(end)} ms</span><span>{L.server} {Math.round(live)} ms</span></div>
      <input aria-label={L.time} type="range" min={0} max={end} step="any" value={time} disabled={!!disabled} onChange={e=>jump(Number(e.target.value))}/>
      <div className="lab-tools">
        <Button kind="primary" disabledReason={disabled} onClick={()=>{if(time>=end)seek(0);play(!playing);}}>{playing?L.pause:L.play}</Button>
        <Button disabled={!!disabled} onClick={()=>jump(Math.min(end,clock.current+frameMs))}>{L.step}</Button>
        <Button disabled={!!disabled} onClick={()=>{seek(0);play(true);}}>{L.restart}</Button>
        <select aria-label={L.speed} value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
          {[0.25,0.5,1,1.5,2].map(s=><option key={s} value={s}>{s}×</option>)}
        </select>
        <Button onClick={()=>{auto.current=false;setConnected(!connected);}}>{connected?L.drop:L.reconnect}</Button>
      </div>
      <p className="faint">{L.help}</p>
    </Plate>
    <aside>
      <Plate title={L.stream} meta={active+' / '+(plan?.times.length??0)}>
        <div className="lab-events num"><div><span>#</span><span>{L.sim}</span><span>{L.type}</span><span>{L.actor} → {L.target}</span></div>
          {plan?.bout.ev.map((e,i)=>{
            const {actor,target}=references(e);
            return <button key={i} aria-current={inspected===i} disabled={!!disabled} onClick={()=>jump(plan.times[i]!,i)}>
              <span>{i}</span><span>{e.t} ms</span><span>{e.k}</span><span>{actor} → {target}</span>
            </button>;
          })}
        </div>
        <pre>{inspected >= 0 && plan ? JSON.stringify(plan.bout.ev[inspected],null,2) : L.waiting}</pre>
      </Plate>
      <Plate title={L.packet} meta={new TextEncoder().encode(packet).length+' '+L.bytes}>
        <details><summary>JSON v{stage?.version} · {L.synced} {synced}</summary><pre>{stage && JSON.stringify(stage,null,2)}</pre></details>
      </Plate>
    </aside>
  </div>;
}

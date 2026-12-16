import { useEffect, useMemo, useRef, useState } from 'react';
import type { BattleView } from '@aincrad/shared';
import { CombatStage } from '../components/game/stage/CombatStage.tsx';
import { CombatEventLog, stateAt } from '../components/game/Battle.tsx';
import { areaOutline, svgPath, TELEGRAPH, telegraphsAt, telegraphSpans, waveLine } from '../components/game/telegraph.ts';
import './raid-lab.css';

type Strategy='chain'|'crowd'|'independent'|'sync'|'opportunistic';
type Knowledge='none'|'observed'|'inferred'|'verified';
type OrderKind='engageBoss'|'clearAdds'|'regroup'|'withdraw'|'hold'|'move';
type Party='A'|'B'|'C'|'D'|'E'|'F'|'G'|'H';
type LabOrder={issuedTick:number;partyId:Party;kind:OrderKind};
type Settings={parties:number;members:number;seed?:number;knowledge:Knowledge;strategy:Strategy;competency:number;orders:LabOrder[]};
type Result={settings:Settings & {seed:number};rulesVersion:string;operationEnabled:boolean;relayTicks:number;view:BattleView;
  debug:Record<string,{radius:number;reachToBoss:number;swingWidth:number;supportException:boolean}>;
  metrics:{allies:number;down:number;withdrawn:number;damage:number;taken:number;skills:number;switches:number;blocked:number;waitTicks:number;groupClashes:number;fullParries:number;majorStaggers:number}};
const labels:Record<Strategy,string>={chain:'연속 소드 스킬 교대',crowd:'밀집 평타 중심',independent:'개별 소드 스킬',sync:'동시 기술 타이밍',opportunistic:'틈 노리기'};
const orders:Record<OrderKind,string>={engageBoss:'보스 교전',clearAdds:'잡몹 정리',regroup:'재집결',withdraw:'철수',hold:'집결지 방어',move:'집결지 이동'};
const outcomes={running:'진행 중',won:'승리',lost:'패배',withdrawn:'철수',timeout:'시간 초과'};
const colors=['#8ac4f1','#93d3ab','#e2c078','#caacee','#70d5cd','#e7a28f','#a9b2f0','#d3d997'];
const fmt=(n:number)=>n.toLocaleString('ko-KR');
function DebugMap({result,tick,selected,onSelect}:{result:Result;tick:number;selected:string;onSelect:(id:string)=>void}){
  const {view,debug}=result;
  const st=useMemo(()=>stateAt(view.frames,tick),[view.frames,tick]);
  const focus=st.get(selected), data=debug[selected];
  const spans=useMemo(()=>telegraphSpans(view.events),[view.events]);
  const telegraphs=telegraphsAt(spans,tick,view.tickMs);
  const history=useMemo(()=>view.frames.filter(f=>f.t<=tick&&f.t>=tick-20).flatMap(f=>{
    const u=f.u.find(x=>x[0]===selected);return u?[[u[1]/10,u[2]/10]]:[];}),[view.frames,tick,selected]);
  return <div className="rl-debug"><h2>실제 좌표 · 충돌 디버그</h2>
    <label>검수 대상 <select value={selected} onChange={e=>onSelect(e.target.value)}>{view.units.map(u=><option key={u.id} value={u.id}>{u.nameKo} ({u.id})</option>)}</select></label>
    <svg viewBox={`-1 -1 ${view.field.w+2} ${view.field.h+2}`} role="img" aria-label="실제 전투 좌표와 충돌 반경">
      <rect width={view.field.w} height={view.field.h} fill="#233330" stroke="#60736d" strokeWidth=".08"/>
      {Array.from({length:Math.floor(view.field.w/5)+1},(_,i)=><path key={'x'+i} d={`M${i*5} 0 V${view.field.h}`} stroke="#65756c" opacity=".35" strokeWidth=".04"/>)}
      {Array.from({length:Math.floor(view.field.h/5)+1},(_,i)=><path key={'y'+i} d={`M0 ${i*5} H${view.field.w}`} stroke="#65756c" opacity=".35" strokeWidth=".04"/>)}
      {telegraphs.map(({span,state},i)=><g key={'tg'+i} opacity={state.alpha}>
        <path d={svgPath(areaOutline(span.area,state.unfold),true)} fill="var(--telegraph-area)" fillOpacity={TELEGRAPH.areaOpacity} stroke="var(--telegraph-boundary)" strokeOpacity={TELEGRAPH.boundaryOpacity} strokeWidth=".07"/>
        {state.pulse===0&&state.wave>.015&&<path d={svgPath(waveLine(span.area,state.wave),span.area.shape==='circle')} fill="none" stroke="var(--telegraph-wave)" strokeWidth=".14"/>}
      </g>)}
      {focus&&data&&focus.ph!=='withdrawn'&&focus.ph!=='down'&&<circle cx={focus.x} cy={focus.y} r={data.reachToBoss} fill="#c9d7f5" fillOpacity=".05" stroke="#f0d28b" strokeWidth=".08" strokeDasharray=".3 .2"/>}
      {history.length>1&&<polyline points={history.map(p=>p.join(',')).join(' ')} fill="none" stroke="#fff" strokeWidth=".1" strokeDasharray=".2 .15"/>}
      {view.units.map(u=>{const p=st.get(u.id);const d=debug[u.id];if(!p||!d||p.ph==='withdrawn')return null;const c=u.side==='enemy'?'#e7a18a':colors['ABCDEFGH'.indexOf(u.partyId??'')%8]??'#a2b9cb';
        return <g key={u.id} onClick={()=>onSelect(u.id)} style={{cursor:'pointer'}} opacity={p.ph==='down'?.35:1}>
          <circle cx={p.x} cy={p.y} r={d.radius} fill={c} fillOpacity=".68" stroke={u.id===selected?'#fff':c} strokeWidth={u.id===selected?.12:.055}/>
          <path d={`M${p.x} ${p.y} l${Math.cos(p.facing)*d.radius*1.5} ${Math.sin(p.facing)*d.radius*1.5}`} stroke="#fff" strokeWidth=".055"/>
        </g>;})}
    </svg>
    <p>{data?`신체 반경 ${data.radius.toFixed(2)}m · 보스 대상 중심 사거리 ${data.reachToBoss.toFixed(2)}m · 기본 횡폭 ${data.swingWidth.toFixed(2)}m`:'대상 선택'}{data?.supportException?' · 현재 지원형 사거리 예외 적용':''}</p>
    <p className="rl-muted">실제 프레임의 좌표(0.1m 단위)와 엔진 반경입니다. 점선은 선택 대상의 보스 상대 사거리, 흰 선은 최근 2초 이동 기록입니다. 예정 경로·공간 예약은 현재 규칙에 연결되지 않아 표시하지 않습니다.</p>
  </div>;
}
export default function RaidLab(){
  const [settings,setSettings]=useState<Settings>({parties:8,members:6,knowledge:'verified',strategy:'chain',competency:0,orders:[]});
  const [seedMode,setSeedMode]=useState<'random'|'fixed'>('random');
  const [seed,setSeed]=useState('39182');
  const [speed,setSpeed]=useState(1),[debug,setDebug]=useState(true),[tactical,setTactical]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const [head,setHead]=useState(0),[playing,setPlaying]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [selected,setSelected]=useState(''),[highlight,setHighlight]=useState<string|null>(null);
  const [orderParty,setOrderParty]=useState<Party>('A'),[orderKind,setOrderKind]=useState<OrderKind>('engageBoss');
  const lock=useRef(false);
  const duration=result?.view.currentTick??0;
  const patch=<K extends keyof Settings,>(key:K,value:Settings[K])=>setSettings(s=>({...s,[key]:value}));
  const submit=async(input:Settings,at=0)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setPlaying(false);setError('');
    try{
      const res=await fetch('/api/dev/raid-lab/run',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
      if(!res.ok)throw new Error(res.status===401?'먼저 게임에서 개발용 로그인 후 돌아오세요.':res.status===404?'개발용 서버 또는 DEV_LOGIN=true 설정을 확인하세요.':res.status===429?'요청 제한에 도달했습니다. 잠시 뒤 다시 실행하세요.':`시뮬레이션 오류 (HTTP ${res.status})`);
      const r=await res.json() as Result;
      setResult(r);setSeed(String(r.settings.seed));setHead(Math.min(at,r.view.currentTick));
      if(!r.view.units.some(u=>u.id===selected))setSelected(r.view.units.find(u=>u.isMe)?.id??'');
      if(!r.view.raid?.parties.some(p=>p.id===orderParty))setOrderParty('A');
      setPlaying(at<r.view.currentTick);
    }catch(e){setError(e instanceof Error?e.message:'시뮬레이션 실패');}
    finally{lock.current=false;setBusy(false);}
  };
  const start=(repeat=false)=>{
    const chosen=repeat?result?.settings.seed:seedMode==='fixed'?Number(seed):undefined;
    if(chosen!==undefined&&(!Number.isInteger(chosen)||chosen<1||chosen>2147483646)){setError('시드는 1~2147483646 사이의 정수여야 합니다.');return;}
    void submit({...settings,seed:chosen,orders:[]});
  };
  useEffect(()=>{
    if(!playing||!result)return;
    let raf=0,last=performance.now();
    const loop=(now:number)=>{
      const dt=Math.min(250,now-last);last=now;
      setHead(h=>Math.min(duration,h+dt/result.view.tickMs*speed));
      raf=requestAnimationFrame(loop);
    };
    raf=requestAnimationFrame(loop);
    return()=>cancelAnimationFrame(raf);
  },[playing,result,duration,speed]);
  useEffect(()=>{if(playing&&head>=duration)setPlaying(false);},[head,duration,playing]);
  const seek=(v:number)=>{setPlaying(false);setHead(Math.max(0,Math.min(duration,v)));};
  const issue=()=>{
    if(!result)return;
    const issuedTick=Math.floor(head);
    const next=[...result.settings.orders.filter(o=>o.issuedTick<=issuedTick),{issuedTick,partyId:orderParty,kind:orderKind}];
    void submit({...result.settings,orders:next},issuedTick);
  };
  const view=result?.view, m=result?.metrics;
  return <main className="rl">
    <header className="rl-header"><div><small>AINCRAD / DEVELOPMENT LAB</small><h1>레이드 시뮬레이션 실험실</h1><p>실제 엔진 · 격리된 가상 파티 · 결정론적 재생</p></div><a href="/">게임 / 로그인</a></header>
    <section className="rl-panel rl-settings" aria-label="레이드 설정">
      <label>파티 수<select value={settings.parties} onChange={e=>patch('parties',Number(e.target.value))}>{Array.from({length:8},(_,i)=><option key={i} value={i+1}>{i+1}개</option>)}</select></label>
      <label>파티당 인원<select value={settings.members} onChange={e=>patch('members',Number(e.target.value))}>{Array.from({length:6},(_,i)=><option key={i} value={i+1}>{i+1}명</option>)}</select></label>
      <label>난수<select value={seedMode} onChange={e=>setSeedMode(e.target.value as 'random'|'fixed')}><option value="random">매번 무작위</option><option value="fixed">시드 고정</option></select></label>
      {seedMode==='fixed'&&<label>시드<input type="number" min={1} max={2147483646} value={seed} onChange={e=>setSeed(e.target.value)}/></label>}
      <label>보스 지식<select value={settings.knowledge} onChange={e=>patch('knowledge',e.target.value as Knowledge)}><option value="none">미발견</option><option value="observed">관찰</option><option value="inferred">추론</option><option value="verified">검증 완료</option></select></label>
      <label>전술<select value={settings.strategy} onChange={e=>patch('strategy',e.target.value as Strategy)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>능력치 보정<select value={settings.competency} onChange={e=>patch('competency',Number(e.target.value))}>{[-3,-2,-1,0,1,2,3].map(n=><option key={n} value={n}>{n===0?'기준':n>0?'+'+n:n}</option>)}</select></label>
      <div className="rl-actions"><strong>{settings.parties*settings.members}명</strong><button className="rl-primary" disabled={busy} onClick={()=>start()}>{busy?'계산 중…':'새 레이드 시작'}</button><button disabled={busy||!result} onClick={()=>start(true)}>동일 시드로 재실행</button></div>
      <p className="rl-muted rl-wide">설정 변경은 다음 실행에 반영됩니다. 기준 로스터는 파티장 1명과 기존 NPC 템플릿입니다. 실제 계정의 장비·성장·월드 상태를 바꾸지 않습니다.</p>
      {error&&<p role="alert" className="rl-error rl-wide">{error}</p>}
    </section>
    {view&&result&&m?<><section className="rl-panel rl-run" aria-label="실행 정보">
      <strong>SEED {result.settings.seed}</strong><span>{result.rulesVersion} · 작전 {result.operationEnabled?'ON':'OFF'}</span><span>{m.allies}명 · {labels[result.settings.strategy]}</span><button onClick={()=>{setSeedMode('fixed');setSeed(String(result.settings.seed));}}>시드 고정</button>
      <span className="rl-muted">Combat Measure 기초 모듈은 현재 규칙에 미연동</span>
    </section><div className="rl-layout"><section className="rl-panel rl-field" aria-label="전장">
      <div className="rl-toolbar"><button onClick={()=>{if(head>=duration)setHead(0);setPlaying(p=>!p);}} disabled={busy}>{playing?'일시 정지':'재생'}</button><button onClick={()=>seek(0)}>처음</button><button onClick={()=>seek(Math.floor(head)-1)}>−1틱</button><button onClick={()=>seek(Math.floor(head)+1)}>+1틱</button>
      <label>속도 <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}×</option>)}</select></label>
      <label><input type="checkbox" checked={debug} onChange={e=>setDebug(e.target.checked)}/> 디버그</label><label><input type="checkbox" checked={tactical} onChange={e=>setTactical(e.target.checked)}/> 좌표만 보기</label></div>
      {!tactical&&<CombatStage key={result.settings.parties+'-'+result.settings.members} field={view.field} scene={view.scene??'ruins'} units={view.units} frames={view.frames} events={view.events} tick={head} tickMs={view.tickMs} highlight={highlight} onHover={setHighlight} myPartyId={view.partyId} parties={view.raid?.parties??[]} overlay={null} onPickPoint={null}/>}
      <input className="rl-scrub" type="range" aria-label="전투 시점" min={0} max={duration} step={1} value={Math.floor(head)} onChange={e=>seek(Number(e.target.value))}/>
      <div className="rl-time">{(head*view.tickMs/1000).toFixed(1)} / {(duration*view.tickMs/1000).toFixed(1)}초 · {Math.floor(head)}틱</div>
      {(debug||tactical)&&<DebugMap result={result} tick={head} selected={selected} onSelect={setSelected}/>}
    </section><aside className="rl-panel rl-side"><h2>전술 명령 분기</h2><p className="rl-muted">현재 시점에 명령을 내린 것으로 계산합니다. 기존 시드와 앞선 명령을 보존하고 {result.relayTicks}틱 전달 지연을 적용한 뒤 새 리플레이를 생성합니다.</p>
      <label>파티<select value={orderParty} onChange={e=>setOrderParty(e.target.value as Party)}>{view.raid?.parties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>임무<select value={orderKind} onChange={e=>setOrderKind(e.target.value as OrderKind)}>{Object.entries(orders).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <button disabled={busy||head+result.relayTicks>=duration||result.settings.orders.length>=20} onClick={issue}>현재 시점에서 명령 분기</button>
      <ol className="rl-orders">{result.settings.orders.map((o,i)=><li key={i}>{o.issuedTick}틱 → {o.issuedTick+result.relayTicks}틱 · {o.partyId} · {orders[o.kind]}</li>)}</ol>
      <h2>전투 로그</h2><CombatEventLog units={view.units} events={view.events} tick={Math.floor(head)} tickMs={view.tickMs} highlight={highlight} onHover={setHighlight}/>
      <details open={head>=duration}><summary>최종 결과 (스포일러)</summary><h3>{outcomes[view.status]}</h3><dl className="rl-metrics">{[['전투원',m.allies],['쓰러짐',m.down],['철수 완료',m.withdrawn],['가한 피해',m.damage],['받은 피해',m.taken],['소드 스킬',m.skills],['스위치',m.switches],['차단된 타격·돌진',m.blocked],['대기 누적 틱',m.waitTicks],['다인 방어 클래시',m.groupClashes],['완전 패링',m.fullParries],['대경직',m.majorStaggers]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{fmt(Number(v))}</dd></div>)}</dl></details>
    </aside></div></>:<section className="rl-panel rl-empty"><h2>48인 레이드 준비 완료</h2><p>개발용 로그인 상태에서 새 레이드를 시작하면 전투가 계산되고 재생됩니다.</p></section>}
  </main>;
}

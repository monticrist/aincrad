import { useEffect, useMemo, useRef, useState } from 'react';
import { ko, type BattleView } from '@aincrad/shared';
import { planLastAttack, toPresentationMs, toSceneMs } from '../components/game/stage/lastAttack.ts';
import { getSwordSkill } from '@aincrad/game-data/public';
import { CombatStage } from '../components/game/stage/CombatStage.tsx';
import { CombatEventLog, stateAt } from '../components/game/Battle.tsx';
import { areaOutline, bladeLine, passedSector, svgPath, TELEGRAPH, telegraphsAt, telegraphSpans, waveLine } from '../components/game/telegraph.ts';
import './raid-lab.css';

type Strategy='chain'|'crowd'|'independent'|'sync'|'opportunistic';
type Knowledge='none'|'observed'|'inferred'|'verified';
type OrderKind='engageBoss'|'clearAdds'|'regroup'|'withdraw'|'hold'|'move'|'standbyNorth'|'standbySouth';
type Party='A'|'B'|'C'|'D'|'E'|'F'|'G'|'H';
type LabOrder={issuedTick:number;partyId:Party;kind:OrderKind};
type Rules='combat-1.5'|'combat-1.6'|'combat-1.7'|'combat-1.8'|'combat-1.9';
/** Illfang controlled experiments (Stage 4 under combat-1.7, Sword Skill assault A–H under combat-1.8): packages/game-engine/src/illfangLab.ts */
type Scenario=''|'lethal'|'clash'|'ordered'|'evadeFirst'|'counter'|'window'|'rotation'|'failedRotation'|'spin'|'raid48'
  |'assaultA'|'assaultB'|'assaultC'|'assaultD'|'assaultE'|'assaultF'|'assaultG'|'assaultH';
/** combat-1.8: one stretch of a prepared or committed technique's space (engine AssaultSpan) */
type Span={u:string;skill:string;stage:string;state:'tentative'|'committed';from:number;to:number;origin:[number,number];dest:[number,number];tip:[number,number];
  lateral:number;rear:number;motion:string;impactAt:number;blocked?:{kind:string;with:string}};
type Overlays={space:boolean;conflicts:boolean;timing:boolean};
type FieldSize='40x20'|'60x40';
type Loadout='default'|'novice'|'experienced';
type Settings={parties:number;members:number;seed?:number;knowledge:Knowledge;strategy:Strategy;competency:number;orders:LabOrder[];
  crystalAt:number|null;crystalOverrides:Record<string,number|null>;
  rules:Rules;field:FieldSize;sentinels:boolean;loadout:Loadout;scenario:Scenario};
type Spatial={headingReversalsPerAllyMin:number;claimOnStandingPct:number;doubleClaimPct:number;blockedPct:number;contactHits:number;
  contactSurfaceMedian:number|null;contactSurfaceP90:number|null;contactBeyondPct:number;neutralHoldPct:number;positioningPct:number;
  modesPct:Record<string,number>;replansPerAllyMin:Record<string,number>;bossNearWallPct:number;bossPathPerMin:number};
type Intent={t:number;u:string;mode:string;theta:number;r:number;reason:string};
type Result={settings:Settings & {seed:number};rulesVersion:string;operationEnabled:boolean;relayTicks:number;view:BattleView;
  debug:Record<string,{radius:number;reachToBoss:number;swingWidth:number;supportException:boolean}>;
  metrics:{allies:number;down:number;withdrawn:number;crystalsUsed:number;teleports:number;potionsUsed:number;damage:number;taken:number;skills:number;switches:number;blocked:number;waitTicks:number;groupClashes:number;fullParries:number;majorStaggers:number;
    contacts?:number;clashFull?:number;clashPartial?:number;clashFailed?:number;windows?:number;windowsRefused?:number;windowHits?:number;attentionChanges?:number;
    assaultPrepared?:number;assaultAnticipated?:number;assaultCommits?:number;assaultReleased?:number;spaceWaitTicks?:number;interference?:number};
  spatial:Spatial;intents:Intent[];assault?:Span[];windows?:{t:number;until:number}[]};
/** Stage 3 review presets: Illfang against 1, 2, 6 and 48 fighters (no Sentinels below a full party) */
const PRESETS:Record<string,{label:string;parties:number;members:number;sentinels:boolean}>={
  solo:{label:'1명 (일리팡 단독)',parties:1,members:1,sentinels:false},duo:{label:'2명 (일리팡 단독)',parties:1,members:2,sentinels:false},
  party6:{label:'6명 1파티',parties:1,members:6,sentinels:true},raid48:{label:'48명 8파티',parties:8,members:6,sentinels:true}};
const DEFAULTS:Settings={parties:8,members:6,knowledge:'verified',strategy:'chain',competency:0,orders:[],rules:'combat-1.5',field:'40x20',sentinels:true,loadout:'default',scenario:'',crystalAt:15,crystalOverrides:{}};

function CrystalPolicy({s,onChange}:{s:Settings;onChange:(s:Settings)=>void}){
  const [slot,setSlot]=useState(0);
  const party=Math.min(slot,s.parties-1);
  const tag='ABCDEFGH'[party]!;
  const label=(at:number|null)=>at===null?'사용 안 함':'HP '+at+'% 이하';
  const options=<><option value="off">사용 안 함</option>{Array.from({length:20},(_,i)=>
    <option key={i} value={(i+1)*5}>{label((i+1)*5)}</option>)}</>;
  const parse=(value:string)=>value==='off'?null:Number(value);
  const count=Object.keys(s.crystalOverrides).length;
  return <details className="rl-wide rl-crystal">
    <summary>전이 크리스털 · {label(s.crystalAt)} · 발동 2초{count>0?' · 개별 설정 '+count+'명':''}</summary>
    <p className="rl-muted">각자 1개를 소지합니다. 발동 중에도 공격받습니다. HP 40% 미만이면 물러나 회복합니다. 치명상 위험이나 공황, 사기 10% 이하에서 부상·동요 시에는 먼저 전이할 수 있습니다.</p>
    <div className="rl-crystal-grid">
      <label>공통 탈출 기준<select value={s.crystalAt??'off'} onChange={e=>onChange({...s,crystalAt:parse(e.target.value)})}>{options}</select></label>
      <label>개별 설정 파티<select value={party} onChange={e=>setSlot(Number(e.target.value))}>
        {Array.from({length:s.parties},(_,i)=><option key={i} value={i}>{'ABCDEFGH'[i]} 파티</option>)}
      </select></label>
      {['플레이어','바렌','리안','미오','도르카','카이엔'].slice(0,s.members).map((name,i)=>{
        const id=tag+'-'+(i?'n'+(i-1):'p1');
        const at=s.crystalOverrides[id];
        return <label key={id}>{tag} · {name}<select value={at===undefined?'default':at??'off'} onChange={e=>{
          const next={...s.crystalOverrides};
          if(e.target.value==='default')delete next[id];else next[id]=parse(e.target.value);
          onChange({...s,crystalOverrides:next});
        }}><option value="default">공통 · {label(s.crystalAt)}</option>{options}</select></label>;
      })}
    </div>
    {count>0&&<button type="button" onClick={()=>onChange({...s,crystalOverrides:{}})}>전원 공통 기준 적용</button>}
  </details>;
}
const SCENARIOS:Record<Exclude<Scenario,''>,string>={lethal:'1 · 비탱커 무방비 첫 접촉',clash:'2 · 방어자 소드 스킬 클래시',ordered:'3 · 다섯 명 순차 접촉',evadeFirst:'4 · 첫 번째 회피 → 두 번째가 첫 접촉',
  counter:'5 · 완전 클래시 → 반격 틈',window:'6 · 틈 전·중·후 소드 스킬',rotation:'7 · 방어자 두 명 교대',failedRotation:'8 · 교대 실패 → 공격수에게 전환',spin:'9 · 회전 베기 가감속',raid48:'10 · 48인 레이드',
  assaultA:'A · 레이피어 셋 리니어',assaultB:'B · 창 찌르기 배치',assaultC:'C · 한손검 베기 공간',assaultD:'D · 혼합 무기',assaultE:'E · 클래시 예측 준비',assaultF:'F · 클래시 실패 대응',
  assaultG:'G · 센티널 동반',assaultH:'H · 48인 레이드'};
/** which rules a controlled experiment runs under */
const scenarioRules=(sc:Scenario):Rules=>sc.startsWith('assault')?'combat-1.8':'combat-1.7';
const stageLabel:Record<string,string>={preMotion:'준비 동작',armed:'준비 완료(유지)',committed:'발동'};
const conflictLabel:Record<string,string>={weapon:'무기-무기',weaponBody:'무기-신체',path:'이동 경로',rear:'뒤 공간'};
/** Reproducible replays: /raid-lab?preset=duo&rules=combat-1.6&field=60x40&loadout=novice&seed=7 */
function fromQuery(q:URLSearchParams):{settings:Settings;seed:string|null}{
  const s={...DEFAULTS};
  const pr=PRESETS[q.get('preset')??''];
  if(pr)Object.assign(s,{parties:pr.parties,members:pr.members,sentinels:pr.sentinels});
  const rules=q.get('rules');if(rules==='combat-1.5'||rules==='combat-1.6'||rules==='combat-1.7'||rules==='combat-1.8'||rules==='combat-1.9')s.rules=rules;
  const sc=q.get('scenario');if(sc&&sc in SCENARIOS)s.scenario=sc as Scenario;
  const field=q.get('field');if(field==='40x20'||field==='60x40')s.field=field;
  const lo=q.get('loadout');if(lo==='novice'||lo==='experienced'||lo==='default')s.loadout=lo;
  const sen=q.get('sentinels');if(sen==='0'||sen==='1')s.sentinels=sen==='1';
  const n=Number(q.get('parties'));if(Number.isInteger(n)&&n>=1&&n<=8)s.parties=n;
  const seed=q.get('seed');
  return {settings:s,seed:seed&&/^\d+$/.test(seed)?seed:null};
}
const modeLabel:Record<string,string>={attack:'공격 위치',ready:'준비 거리',observe:'관찰 거리'};
const labels:Record<Strategy,string>={chain:'연속 소드 스킬 교대',crowd:'밀집 평타 중심',independent:'개별 소드 스킬',sync:'동시 기술 타이밍',opportunistic:'틈 노리기'};
const orders:Record<OrderKind,string>={engageBoss:'보스 교전',clearAdds:'잡몹 정리',regroup:'재집결',withdraw:'철수',hold:'집결지 방어',move:'집결지 이동',standbyNorth:'근위병 대기 · 북쪽 안쪽 통로',standbySouth:'근위병 대기 · 남쪽 안쪽 통로'};
const outcomes={running:'진행 중',won:'승리',lost:'패배',withdrawn:'철수',timeout:'시간 초과'};
const colors=['#8ac4f1','#93d3ab','#e2c078','#caacee','#70d5cd','#e7a28f','#a9b2f0','#d3d997'];
const fmt=(n:number)=>n.toLocaleString('ko-KR');
function DebugMap({result,tick,selected,onSelect,overlays}:{result:Result;tick:number;selected:string;onSelect:(id:string)=>void;overlays:Overlays}){
  const {view,debug}=result;
  const st=useMemo(()=>stateAt(view.frames,tick),[view.frames,tick]);
  const focus=st.get(selected), data=debug[selected];
  const spans=useMemo(()=>telegraphSpans(view.events),[view.events]);
  const telegraphs=telegraphsAt(spans,tick,view.tickMs);
  // the latest reconsidered place of every fighter up to now (combat-1.6 only)
  const boss=view.units.find(u=>u.boss);
  const intentsNow=useMemo(()=>{const m=new Map<string,Intent>();for(const i of result.intents??[]){if(i.t>tick)break;m.set(i.u,i);}return [...m.values()];},[result.intents,tick]);
  const mine=intentsNow.find(i=>i.u===selected);
  // combat-1.8: technique spaces held at this tick (tentative dashed, committed solid), and the open counter window
  const spaces=useMemo(()=>(result.assault??[]).filter(x=>x.from<=tick&&tick<=x.to+1),[result.assault,tick]);
  const mySpace=spaces.find(x=>x.u===selected);
  const openWin=(result.windows??[]).find(w=>w.t<=tick&&tick<w.until);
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
        {state.traj&&state.traj.strike>.005&&<path d={svgPath(passedSector(state.traj.tr,state.traj.strike),true)} fill="var(--telegraph-wave)" fillOpacity={TELEGRAPH.passedOpacity}/>}
        {state.traj&&(state.traj.strike>=0||state.traj.warn>=0)&&['sweepRL','sweepLR','spin'].includes(state.traj.tr.kind)
          ?<path d={svgPath(bladeLine(state.traj.tr,state.traj.tr.a0+state.traj.tr.sweep*(state.traj.strike>=0?state.traj.strike:state.traj.warn)),false)} fill="none" stroke="var(--telegraph-wave)" strokeWidth={state.traj.strike>=0?'.22':'.14'}/>
          :state.pulse===0&&state.wave>.015&&<path d={svgPath(waveLine(span.area,state.wave),span.area.shape==='circle')} fill="none" stroke="var(--telegraph-wave)" strokeWidth=".14"/>}
      </g>)}
      {focus&&data&&focus.ph!=='withdrawn'&&focus.ph!=='down'&&<circle cx={focus.x} cy={focus.y} r={data.reachToBoss} fill="#c9d7f5" fillOpacity=".05" stroke="#f0d28b" strokeWidth=".08" strokeDasharray=".3 .2"/>}
      {intentsNow.map(i=>{const b=boss&&st.get(boss.id);if(!b)return null;const x=b.x+Math.cos(i.theta)*i.r,y=b.y+Math.sin(i.theta)*i.r;const me=i.u===selected;
        return <g key={'in'+i.u} opacity={me?1:.5}>{me&&<path d={`M${st.get(i.u)?.x??x} ${st.get(i.u)?.y??y} L${x} ${y}`} stroke="#fff" strokeWidth=".05" strokeDasharray=".15 .12"/>}
          {i.mode==='attack'?<path d={`M${x-.22} ${y-.22} L${x+.22} ${y+.22} M${x-.22} ${y+.22} L${x+.22} ${y-.22}`} stroke="#f0d28b" strokeWidth={me?.1:.06}/>
            :<circle cx={x} cy={y} r=".2" fill="none" stroke={i.mode==='ready'?'#93d3ab':'#a2b9cb'} strokeWidth={me?.09:.05}/>}</g>;})}
      {overlays.space&&spaces.map(x=>{const me=x.u===selected,c=x.state==='committed'?'#f0d28b':'#a2b9cb';
        const back=Math.atan2(x.dest[1]-x.tip[1],x.dest[0]-x.tip[0]);
        return <g key={'sp'+x.u+x.from} opacity={me?1:.6}>
          {(x.origin[0]!==x.dest[0]||x.origin[1]!==x.dest[1])&&<path d={`M${x.origin[0]} ${x.origin[1]} L${x.dest[0]} ${x.dest[1]}`} stroke={c} strokeWidth=".06" strokeDasharray=".18 .12"/>}
          <path d={`M${x.dest[0]} ${x.dest[1]} L${x.tip[0]} ${x.tip[1]}`} stroke={c} strokeOpacity=".22" strokeWidth={Math.max(.06,x.lateral*2)} strokeLinecap="round"/>
          <path d={`M${x.dest[0]} ${x.dest[1]} L${x.tip[0]} ${x.tip[1]}`} stroke={c} strokeWidth=".07" strokeDasharray={x.state==='committed'?undefined:'.25 .15'}/>
          {x.rear>0&&<path d={`M${x.dest[0]} ${x.dest[1]} l${Math.cos(back)*x.rear} ${Math.sin(back)*x.rear}`} stroke={c} strokeOpacity=".5" strokeWidth=".05"/>}
        </g>;})}
      {overlays.conflicts&&spaces.filter(x=>x.blocked).map(x=>{const a=st.get(x.u),b=st.get(x.blocked!.with);if(!a||!b)return null;
        return <path key={'cf'+x.u+x.from} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} stroke="#e7a18a" strokeWidth=".09" strokeDasharray=".12 .1"/>;})}
      {history.length>1&&<polyline points={history.map(p=>p.join(',')).join(' ')} fill="none" stroke="#fff" strokeWidth=".1" strokeDasharray=".2 .15"/>}
      {view.units.map(u=>{const p=st.get(u.id);const d=debug[u.id];if(!p||!d||p.ph==='withdrawn')return null;const c=u.side==='enemy'?'#e7a18a':colors['ABCDEFGH'.indexOf(u.partyId??'')%8]??'#a2b9cb';
        return <g key={u.id} onClick={()=>onSelect(u.id)} style={{cursor:'pointer'}} opacity={p.ph==='down'?.35:1}>
          <circle cx={p.x} cy={p.y} r={d.radius} fill={c} fillOpacity=".68" stroke={u.id===selected?'#fff':c} strokeWidth={u.id===selected?.12:.055}/>
          <path d={`M${p.x} ${p.y} l${Math.cos(p.facing)*d.radius*1.5} ${Math.sin(p.facing)*d.radius*1.5}`} stroke="#fff" strokeWidth=".055"/>
        </g>;})}
    </svg>
    <p>{data?`신체 반경 ${data.radius.toFixed(2)}m · 보스 대상 중심 사거리 ${data.reachToBoss.toFixed(2)}m · 기본 횡폭 ${data.swingWidth.toFixed(2)}m`:'대상 선택'}{data?.supportException?' · 현재 지원형 사거리 예외 적용':''}</p>
    {overlays.timing&&<p>{mySpace?`${stageLabel[mySpace.stage]??mySpace.stage} · ${getSwordSkill(mySpace.skill)?.nameKo??mySpace.skill} · ${mySpace.impactAt>=Math.floor(tick)?`예상 타격 ${mySpace.impactAt}틱 (${mySpace.impactAt-Math.floor(tick)}틱 뒤)`:`${mySpace.impactAt}틱 타격`}${mySpace.blocked?` · 공간 충돌: ${conflictLabel[mySpace.blocked.kind]??mySpace.blocked.kind} (${mySpace.blocked.with})`:''}`:'선택 대상의 준비 중인 소드 스킬 없음'}
      {' · '}{openWin?`반격 틈 남은 시간 ${((openWin.until-tick)*result.view.tickMs/1000).toFixed(1)}초`:'반격 틈 없음'}</p>}
    {mine&&<p>현재 의도: {modeLabel[mine.mode]??mine.mode} · 보스 중심 {mine.r.toFixed(2)}m · {mine.t}틱에 재검토 ({mine.reason})</p>}
    {(overlays.space||overlays.conflicts||overlays.timing)&&<p className="rl-muted">소드 스킬 공간: 회색 점선은 준비 중(임시 예약), 금색 실선은 발동(확정 예약)입니다. 굵은 띠는 기술의 횡폭, 가는 선은 돌진 경로와 뒤 공간입니다. 붉은 점선은 공간이 겹쳐 기다리는 상대입니다. 반격 틈 남은 시간은 엔진 내부 값으로 실험실에서만 보입니다.</p>}
    <p className="rl-muted">실제 프레임의 좌표(0.1m 단위)와 엔진 반경입니다. 점선은 선택 대상의 보스 상대 사거리, 흰 선은 최근 2초 이동 기록입니다. {result.intents?.length?'×는 예약된 공격 위치, 녹색 원은 준비 거리, 회색 원은 관찰 거리입니다(보스 기준, 마지막 재검토 시점).':'공간 의도는 combat-1.6에서만 표시됩니다.'}</p>
  </div>;
}
export default function RaidLab(){
  const q0=useMemo(()=>fromQuery(new URLSearchParams(window.location.search)),[]);
  const [settings,setSettings]=useState<Settings>(q0.settings);
  const [seedMode,setSeedMode]=useState<'random'|'fixed'>(q0.seed?'fixed':'random');
  const [seed,setSeed]=useState(q0.seed??'39182');
  const [speed,setSpeed]=useState(1),[debug,setDebug]=useState(true),[tactical,setTactical]=useState(false);
  const [riggedBoss,setRiggedBoss]=useState(()=>new URLSearchParams(window.location.search).get('rig')==='1');
  const [cinematic,setCinematic]=useState(()=>new URLSearchParams(window.location.search).get('lastAttack')!=='0');
  const reduced=useMemo(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches,[]);
  // combat-1.8 lab overlays: off by default
  const [overlays,setOverlays]=useState<Overlays>({space:false,conflicts:false,timing:false});
  const [result,setResult]=useState<Result|null>(null);
  const [presentationMs,setPresentationMs]=useState(0),[playing,setPlaying]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [selected,setSelected]=useState(''),[highlight,setHighlight]=useState<string|null>(null);
  const [orderParty,setOrderParty]=useState<Party>('A'),[orderKind,setOrderKind]=useState<OrderKind>('engageBoss');
  // combat-1.9 rooms have the inner passages the guard waves come through (and a party can wait there)
  const paced=result?.settings.rules==='combat-1.9'&&result.settings.sentinels&&!result.settings.scenario;
  const lock=useRef(false);
  const duration=result?.view.currentTick??0;
  const tickMs=result?.view.tickMs??100;
  const plan=useMemo(()=>result&&cinematic&&!tactical?planLastAttack(result.view.units,result.view.events,result.view.tickMs,result.view.currentTick,result.view.status,reduced):null,[result,cinematic,tactical,reduced]);
  const sceneEnd=plan?.sceneEndMs??duration*tickMs;
  const playbackEnd=toPresentationMs(sceneEnd,plan);
  const stageTick=Math.min(sceneEnd,toSceneMs(presentationMs,plan))/tickMs;
  const head=Math.min(duration,stageTick);
  const changeView=(nextCinematic:boolean,nextTactical:boolean)=>{
    const next=result&&nextCinematic&&!nextTactical?planLastAttack(result.view.units,result.view.events,tickMs,duration,result.view.status,reduced):null;
    setPresentationMs(toPresentationMs(Math.min(stageTick*tickMs,next?.sceneEndMs??duration*tickMs),next));
    setCinematic(nextCinematic);setTactical(nextTactical);
  };
  const patch=<K extends keyof Settings,>(key:K,value:Settings[K])=>setSettings(s=>({...s,[key]:value}));
  const submit=async(input:Settings,at=0)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setPlaying(false);setError('');
    try{
      const {scenario,...rest}=input;
      const body=scenario&&input.rules===scenarioRules(scenario)?{...rest,scenario}:rest;
      const res=await fetch('/api/dev/raid-lab/run',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      if(!res.ok)throw new Error(res.status===401?'먼저 게임에서 개발용 로그인 후 돌아오세요.':res.status===404?'개발용 서버 또는 DEV_LOGIN=true 설정을 확인하세요.':res.status===429?'요청 제한에 도달했습니다. 잠시 뒤 다시 실행하세요.':`시뮬레이션 오류 (HTTP ${res.status})`);
      const r=await res.json() as Result;
      setResult(r);setSeed(String(r.settings.seed));const next=cinematic&&!tactical?planLastAttack(r.view.units,r.view.events,r.view.tickMs,r.view.currentTick,r.view.status,reduced):null;
      setPresentationMs(toPresentationMs(Math.min(at,r.view.currentTick)*r.view.tickMs,next));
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
      setPresentationMs(h=>Math.min(playbackEnd,h+dt*speed));
      raf=requestAnimationFrame(loop);
    };
    raf=requestAnimationFrame(loop);
    return()=>cancelAnimationFrame(raf);
  },[playing,result,playbackEnd,speed]);
  useEffect(()=>{if(playing&&presentationMs>=playbackEnd)setPlaying(false);},[presentationMs,playbackEnd,playing]);
  const seek=(v:number)=>{setPlaying(false);setPresentationMs(toPresentationMs(Math.max(0,Math.min(sceneEnd,v*tickMs)),plan));};
  const issue=()=>{
    if(!result)return;
    const issuedTick=Math.floor(head);
    const next=[...result.settings.orders.filter(o=>o.issuedTick<=issuedTick),{issuedTick,partyId:orderParty,kind:orderKind}];
    void submit({...result.settings,orders:next},issuedTick);
  };
  const view=result?.view, m=result?.metrics;
  return <main className="rl">
    <header className="rl-header"><div><small>AINCRAD / DEVELOPMENT LAB</small><h1>레이드 시뮬레이션 실험실</h1><p>실제 엔진 · 격리된 가상 파티 · 결정론적 재생</p></div><nav className="rl-toolbar"><a href="/rig-lab">{ko.rigLab.title}</a><a href="/">게임 / 로그인</a></nav></header>
    <section className="rl-panel rl-settings" aria-label="레이드 설정">
      <label>파티 수<select value={settings.parties} onChange={e=>patch('parties',Number(e.target.value))}>{Array.from({length:8},(_,i)=><option key={i} value={i+1}>{i+1}개</option>)}</select></label>
      <label>파티당 인원<select value={settings.members} onChange={e=>patch('members',Number(e.target.value))}>{Array.from({length:6},(_,i)=><option key={i} value={i+1}>{i+1}명</option>)}</select></label>
      <label>난수<select value={seedMode} onChange={e=>setSeedMode(e.target.value as 'random'|'fixed')}><option value="random">매번 무작위</option><option value="fixed">시드 고정</option></select></label>
      {seedMode==='fixed'&&<label>시드<input type="number" min={1} max={2147483646} value={seed} onChange={e=>setSeed(e.target.value)}/></label>}
      <label>보스 지식<select value={settings.knowledge} onChange={e=>patch('knowledge',e.target.value as Knowledge)}><option value="none">미발견</option><option value="observed">관찰</option><option value="inferred">추론</option><option value="verified">검증 완료</option></select></label>
      <label>전술<select value={settings.strategy} onChange={e=>patch('strategy',e.target.value as Strategy)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>검토 프리셋<select value={Object.entries(PRESETS).find(([,p])=>p.parties===settings.parties&&p.members===settings.members&&p.sentinels===settings.sentinels)?.[0]??''} onChange={e=>{const p=PRESETS[e.target.value];if(p)setSettings(s=>({...s,parties:p.parties,members:p.members,sentinels:p.sentinels}));}}><option value="">직접 설정</option>{Object.entries(PRESETS).map(([k,p])=><option key={k} value={k}>{p.label}</option>)}</select></label>
      <label>전투 규칙<select value={settings.rules} onChange={e=>patch('rules',e.target.value as Rules)}><option value="combat-1.5">combat-1.5 (현재)</option><option value="combat-1.6">combat-1.6 (공간 전선)</option><option value="combat-1.7">combat-1.7 (방향 공격·반격 틈)</option><option value="combat-1.8">combat-1.8 (소드 스킬 준비·공간 예약)</option><option value="combat-1.9">combat-1.9 (피해 보정·전열 교대)</option></select></label>
      {(settings.rules==='combat-1.7'||settings.rules==='combat-1.8')&&<label>통제 실험<select value={settings.scenario&&scenarioRules(settings.scenario)===settings.rules?settings.scenario:''} onChange={e=>patch('scenario',e.target.value as Scenario)}><option value="">레이드 방 (위 설정)</option>{Object.entries(SCENARIOS).filter(([k])=>scenarioRules(k as Scenario)===settings.rules).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
      <label>전장 크기<select value={settings.field} onChange={e=>patch('field',e.target.value as FieldSize)}><option value="40x20">40 × 20 m</option><option value="60x40">60 × 40 m</option></select></label>
      <label>소드 스킬 구성<select value={settings.loadout} onChange={e=>patch('loadout',e.target.value as Loadout)}><option value="default">기본 (NPC 고유)</option><option value="novice">초보 (숙련도 0)</option><option value="experienced">숙련 (숙련도 250)</option></select></label>
      <label><span><input type="checkbox" checked={settings.sentinels} onChange={e=>patch('sentinels',e.target.checked)}/> 센티널 포함</span></label>
      <label>능력치 보정<select value={settings.competency} onChange={e=>patch('competency',Number(e.target.value))}>{[-3,-2,-1,0,1,2,3].map(n=><option key={n} value={n}>{n===0?'기준':n>0?'+'+n:n}</option>)}</select></label>
      <div className="rl-actions"><strong>{settings.parties*settings.members}명</strong><button className="rl-primary" disabled={busy} onClick={()=>start()}>{busy?'계산 중…':'새 레이드 시작'}</button><button disabled={busy||!result} onClick={()=>start(true)}>동일 시드로 재실행</button></div>
      {settings.rules==='combat-1.9'&&<CrystalPolicy s={settings} onChange={setSettings}/>}
      <p className="rl-muted rl-wide">설정 변경은 다음 실행에 반영됩니다. 기준 로스터는 파티장 1명과 기존 NPC 템플릿입니다. 실제 계정의 장비·성장·월드 상태를 바꾸지 않습니다.</p>
      {error&&<p role="alert" className="rl-error rl-wide">{error}</p>}
    </section>
    {view&&result&&m?<><section className="rl-panel rl-run" aria-label="실행 정보">
      <strong>SEED {result.settings.seed}</strong><span>{result.rulesVersion} · 작전 {result.operationEnabled?'ON':'OFF'}</span><span>{m.allies}명 · {labels[result.settings.strategy]}</span><button onClick={()=>{setSeedMode('fixed');setSeed(String(result.settings.seed));}}>시드 고정</button>
      <span>{result.settings.field.replace('x',' × ')} m · {result.settings.sentinels?'센티널 포함':'일리팡 단독'} · {result.settings.loadout==='novice'?'초보 구성':result.settings.loadout==='experienced'?'숙련 구성':'기본 구성'}</span>
      <code className="rl-muted">{`?preset=${Object.entries(PRESETS).find(([,p])=>p.parties===result.settings.parties&&p.members===result.settings.members&&p.sentinels===result.settings.sentinels)?.[0]??'custom'}&rules=${result.settings.rules}&field=${result.settings.field}&loadout=${result.settings.loadout}${result.settings.scenario?`&scenario=${result.settings.scenario}`:''}&seed=${result.settings.seed}`}</code>
    </section><div className="rl-layout"><section className="rl-panel rl-field" aria-label="전장">
      <div className="rl-toolbar"><button onClick={()=>{if(presentationMs>=playbackEnd)setPresentationMs(0);setPlaying(p=>!p);}} disabled={busy}>{playing?'일시 정지':'재생'}</button><button onClick={()=>seek(0)}>처음</button><button onClick={()=>seek(Math.floor(stageTick)-1)}>−1틱</button><button onClick={()=>seek(Math.floor(stageTick)+1)}>+1틱</button>
      <label>속도 <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.25,.5,1,2,4].map(v=><option key={v} value={v}>{v}×</option>)}</select></label>
      <label><input type="checkbox" checked={debug} onChange={e=>setDebug(e.target.checked)}/> 디버그</label><label><input type="checkbox" checked={tactical} disabled={busy} onChange={e=>changeView(cinematic,e.target.checked)}/> 좌표만 보기</label><label><input type="checkbox" checked={riggedBoss} onChange={e=>setRiggedBoss(e.target.checked)}/> 일팡 3D (실험)</label>
      <label><input type="checkbox" checked={cinematic} disabled={tactical||busy} onChange={e=>changeView(e.target.checked,tactical)}/> {ko.stage.lastAttackOption}</label>{plan&&<button onClick={()=>seek(Math.max(0,plan.hitMs/tickMs-5000/tickMs))}>{ko.stage.reviewEnding}</button>}
      {result.assault&&(['space','conflicts','timing'] as const).map(k=><label key={k}><input type="checkbox" checked={overlays[k]} onChange={e=>setOverlays(o=>({...o,[k]:e.target.checked}))}/> {k==='space'?'기술 공간':k==='conflicts'?'공간 충돌':'예상 타격·틈'}</label>)}</div>
      {!tactical&&<CombatStage key={result.settings.parties+'-'+result.settings.members+'-'+result.settings.field} field={view.field} scene={view.scene??'ruins'} units={view.units} frames={view.frames} events={view.events} tick={stageTick} tickMs={view.tickMs} highlight={highlight} onHover={setHighlight} myPartyId={view.partyId} parties={view.raid?.parties??[]} overlay={null} onPickPoint={null} riggedBoss={riggedBoss} lastAttack={plan}/>}
      <input className="rl-scrub" type="range" aria-label="전투 시점" min={0} max={Math.ceil(sceneEnd/tickMs)} step={1} value={stageTick*tickMs>=sceneEnd?Math.ceil(sceneEnd/tickMs):Math.floor(stageTick)} onChange={e=>seek(Number(e.target.value))}/>
      <div className="rl-time">{(head*view.tickMs/1000).toFixed(1)} / {(duration*view.tickMs/1000).toFixed(1)}초 · {Math.floor(head)}틱{stageTick>duration&&' · '+ko.stage.lastAttackPostRoll}</div>
      {(debug||tactical)&&<DebugMap result={result} tick={head} selected={selected} onSelect={setSelected} overlays={overlays}/>}
    </section><aside className="rl-panel rl-side"><h2>전술 명령 분기</h2><p className="rl-muted">현재 시점에 명령을 내린 것으로 계산합니다. 기존 시드와 앞선 명령을 보존하고 {result.relayTicks}틱 전달 지연을 적용한 뒤 새 리플레이를 생성합니다.</p>
      <label>파티<select value={orderParty} onChange={e=>setOrderParty(e.target.value as Party)}>{view.raid?.parties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>임무<select value={orderKind} onChange={e=>setOrderKind(e.target.value as OrderKind)}>{Object.entries(orders).filter(([k])=>!k.startsWith('standby')||paced).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <button disabled={busy||!result.operationEnabled||head+result.relayTicks>=duration||result.settings.orders.length>=20} title={result.operationEnabled?undefined:'작전 계층이 없는 단독 교전에서는 명령을 내릴 수 없습니다.'} onClick={issue}>현재 시점에서 명령 분기</button>
      {!result.operationEnabled&&<p className="rl-muted">센티널이 없는 단독 교전은 작전 계층이 없어 명령 분기를 쓸 수 없습니다.</p>}
      <ol className="rl-orders">{result.settings.orders.map((o,i)=><li key={i}>{o.issuedTick}틱 → {o.issuedTick+result.relayTicks}틱 · {o.partyId} · {orders[o.kind]}</li>)}</ol>
      <h2>전투 로그</h2><CombatEventLog units={view.units} events={view.events} tick={Math.floor(head)} tickMs={view.tickMs} highlight={highlight} onHover={setHighlight}/>
      <details open={head>=duration}><summary>최종 결과 (스포일러)</summary><h3>{outcomes[view.status]}</h3><dl className="rl-metrics">{[['전투원',m.allies],['쓰러짐',m.down],['철수 완료',m.withdrawn],['전이 성공 / 사용',m.teleports+' / '+m.crystalsUsed],['회복약 사용',m.potionsUsed],['가한 피해',m.damage],['받은 피해',m.taken],['소드 스킬',m.skills],['스위치',m.switches],['차단된 타격·돌진',m.blocked],['다인 방어 클래시',m.groupClashes],['완전 패링',m.fullParries],['대경직',m.majorStaggers],
        ...(result.rulesVersion==='combat-1.8'||result.rulesVersion==='combat-1.9'?[['소드 스킬 준비',m.assaultPrepared??0],['클래시 예측 준비',m.assaultAnticipated??0],['발동',m.assaultCommits??0],['준비 해제(취소·만료·끊김)',m.assaultReleased??0],['공간 대기 틱',m.spaceWaitTicks??0],['실제 간섭',m.interference??0]]:[]),
        ...(result.rulesVersion==='combat-1.7'||result.rulesVersion==='combat-1.8'||result.rulesVersion==='combat-1.9'?[['무기 접촉',m.contacts??0],['완전 클래시',m.clashFull??0],['부분 클래시',m.clashPartial??0],['클래시 실패',m.clashFailed??0],['반격 틈',m.windows??0],['틈 거부(재사용 대기)',m.windowsRefused??0],['틈 안 소드 스킬 적중',m.windowHits??0],['주의 대상 전환',m.attentionChanges??0]]:[])].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{fmt(Number(v))}</dd></div>)}</dl></details>
      <details open><summary>공간 지표 (보스 생존 구간)</summary><dl className="rl-metrics">{([
        ['이동 방향 반전 / 인·분',result.spatial.headingReversalsPerAllyMin],['점유된 공격 위치 예약',result.spatial.claimOnStandingPct+'%'],
        ['중복 공격 위치 예약',result.spatial.doubleClaimPct+'%'],['이동 차단 틱',result.spatial.blockedPct+'%'],
        ['실제 타격 표면 거리 (중앙)',result.spatial.contactSurfaceMedian===null?'—':result.spatial.contactSurfaceMedian+'m'],['타격 표면 거리 (P90)',result.spatial.contactSurfaceP90===null?'—':result.spatial.contactSurfaceP90+'m'],
        ['사거리 밖 타격',result.spatial.contactBeyondPct+'%'],['보스 벽 근접(3m)',result.spatial.bossNearWallPct+'%'],['보스 이동 거리 / 분',result.spatial.bossPathPerMin+'m'],['사거리 밖 정지',result.spatial.neutralHoldPct+'%'],['사거리 밖 이동',result.spatial.positioningPct+'%'],
        ...Object.entries(result.spatial.modesPct).map(([k,v])=>[modeLabel[k]??k,v+'%']),
      ] as [string,string|number][]).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{typeof v==='number'?fmt(v):v}</dd></div>)}</dl></details>
    </aside></div></>:<section className="rl-panel rl-empty"><h2>48인 레이드 준비 완료</h2><p>개발용 로그인 상태에서 새 레이드를 시작하면 전투가 계산되고 재생됩니다.</p></section>}
  </main>;
}

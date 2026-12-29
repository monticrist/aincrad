import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Scan, ZoomIn, ZoomOut } from 'lucide-react';
import { ko, type BattleEventView, type BattleFrame, type BattleUnitView } from '@aincrad/shared';
import { buildMotionScript } from './motionScript.ts';
import { sampleStage, type StageActor } from './sampler.ts';
import { ACTOR_PX_PER_SCALE, actorScale, fitCamera, lodFor, SCREEN_UP, unproject, type Camera, type Lod, type Viewport } from './projection.ts';
import { headHeight, paintActors, paintGround, paintFinisher, feetOf, type StagePalette } from './painter.ts';
import { paintOverlayGround, paintOverlayTop, paintTelegraphOccluded, type StageOverlay } from './overlay.ts';
import { paintEffects } from './effects.ts';
import { paintLandings } from './landing.ts';
import { telegraphColors, telegraphsAt, telegraphSpans } from '../telegraph.ts';
import { illfangWeapon, indexIllfangTimeline } from './illfangPose.js';
import { loadIllfangStage, illfangLayer } from './illfangStage.ts';
import { paintHall } from './illfangHall.ts';
import { LAST_ATTACK, finisherFocus, lastAttackCameraWeight, smooth01, type LastAttackPlan } from './lastAttack.ts';
import { DEATH_CAPTURE, DeathShatter } from './deathShatter.ts';
import { paintVictory } from './victory.ts';
import type { IllfangRigRenderer } from './illfangRigRuntime.js';

const S = ko.stage;

export type CameraMode = { kind: 'raid' } | { kind: 'party'; id: string } | { kind: 'unit'; id: string };

interface StageProps {
  outfit?: import('../hunterRig.ts').Outfit;
  field: { w: number; h: number };
  scene: import('@aincrad/shared').FieldScene;
  units: BattleUnitView[];
  frames: BattleFrame[];
  events: BattleEventView[];
  /** fractional playback head (the same one the tactical map and timeline use) */
  tick: number;
  tickMs: number;
  highlight: string | null;
  onHover: (id: string | null) => void;
  myPartyId: string | null;
  parties: { id: string; name: string }[];
  overlay: StageOverlay | null;
  onPickPoint: ((p: { x: number; y: number }) => void) | null;
  /** px of the window's height taken by what stands around the stage, when it is to fit the window with it */
  around?: number;
  /** or the share of the window's height it may take at most, where a command stands under it */
  share?: number;
  /** more for the row over the stage */
  tools?: ReactNode;
  /** Raid laboratory only; opt-in, no change to ordinary battles. */
  riggedBoss?: boolean;
  /** Settled raid-lab replay only. tick can advance past the authoritative end for the visual tail. */
  lastAttack?: LastAttackPlan | null;
}

function palette(el: Element): StagePalette {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    night: v('--c-night'), plate: v('--c-plate'), rule: v('--c-rule'), ivory: v('--c-ivory'), ivory2: v('--c-ivory-2'), ivory3: v('--c-ivory-3'),
    steelBright: v('--c-steel-bright'), bronze: v('--c-bronze'), bronzeBright: v('--c-bronze-bright'), caution: v('--c-caution'),
    cautionWash: v('--c-caution-wash'), danger: v('--c-danger'), raised: v('--c-plate-raised'),
    hpHigh: v('--hp-high'), hpMid: v('--hp-mid'), hpLow: v('--hp-low'), font: v('--font-ui') || 'sans-serif',
    telegraph: telegraphColors(cs),
  };
}

/** Where the camera wants to be (presentation only; never feeds back into the battle). */
export function targetCamera(mode: CameraMode, vp: Viewport, field: { w: number; h: number }, actors: StageActor[]): Camera {
  const whole = fitCamera(vp, { x0: 0, y0: 0, x1: field.w, y1: field.h }, 0.8);
  if (mode.kind === 'party') {
    const m = actors.filter((a) => a.side === 'ally' && a.partyId === mode.id && !a.down);
    if (m.length) {
      const xs = m.map((a) => a.x), ys = m.map((a) => a.y);
      const c = fitCamera(vp, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, 3.5);
      return { ...c, s: Math.min(Math.max(c.s, Math.min(16, c.s * 1.6)), Math.max(whole.s * 3, 24)) };
    }
  }
  if (mode.kind === 'unit') {
    const a = actors.find((x) => x.id === mode.id);
    // following one character always shows it at full detail, whatever the screen size; the frame centres on the
    // middle of the figure (a towering boss sits lower than a person), moved along the screen's vertical
    if (a) {
      const up = (headHeight(a) * 0.5) / ACTOR_PX_PER_SCALE;
      return { cx: a.x + SCREEN_UP.x * up, cy: a.y + SCREEN_UP.y * up, s: Math.min(110, Math.max(28, whole.s * 2.8)) };
    }
  }
  return whole;
}


/** Track the attacker's rendered lunge and jump, independent of the boss's size and location. */
export function lastAttackCamera(base: Camera, vp: Viewport, actors: StageActor[], plan: LastAttackPlan | null, now: number): Camera {
  const w = lastAttackCameraWeight(plan, now);
  if (!plan || !w) return base;
  const attacker = actors.find(a => a.id === plan.attackerId);
  if (!attacker) return base;
  const foot = feetOf(attacker, base, vp);
  const lift = Math.max(attacker.hop, attacker.exchangeLift, attacker.pose?.lift ?? 0);
  const close = finisherFocus(plan, now);
  const up = (headHeight(attacker) * (.91 - .49 * close) + lift) / ACTOR_PX_PER_SCALE;
  const center = unproject(base, vp, foot.x, foot.y - up * base.s);
  const wide = Math.min(85, vp.h / 9);
  const tight = Math.min(vp.h * .235, vp.w * .21);
  // Pan first so a distant target enters the frame before the rapid push-in.
  const pan = 1 - (1 - w) ** 3;
  return { cx: base.cx + (center.x - base.cx) * pan, cy: base.cy + (center.y - base.cy) * pan,
    s: base.s + (wide - base.s) * w + (tight - wide) * close };
}

declare global {
  interface Window { __aincradStage?: { samples: number[]; drawn: number; culled: number; lod: Lod; actors: number } }
}

export function CombatStage(props: StageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(800);
  const [mode, setMode] = useState<CameraMode>({ kind: 'raid' });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [lod, setLod] = useState<Lod>('nearby');
  const tall = typeof window === 'undefined' ? 900 : window.innerHeight;
  const height = Math.round(props.share ? Math.min(width * (width < 560 ? 0.82 : 0.56), tall * props.share)
    : Math.min(Math.max(width * (width < 560 ? 0.82 : 0.56), 280), Math.max(320, props.around ? tall - props.around : tall * 0.72)));
  const script = useMemo(() => buildMotionScript(props.units, props.events, props.tickMs), [props.units, props.events, props.tickMs]);
  // each telegraph's authoritative life (its impact, or the event that ended its wind-up first)
  const spans = useMemo(() => telegraphSpans(props.events), [props.events]);
  const rigTimeline = useMemo(() => indexIllfangTimeline(props.riggedBoss ? spans : [], props.riggedBoss ? props.events : []), [spans, props.events, props.riggedBoss]);
  const [rigs,setRigs]=useState<Partial<Record<'axe'|'spear',IllfangRigRenderer|null>>>({});
  const bossId=props.units.find(u=>u.boss && u.side==='enemy')?.id;
  const weapon=illfangWeapon(bossId??'',rigTimeline,props.tick);
  const rig=props.riggedBoss?rigs[weapon]:undefined;
  const rigStatus=rig?'ready':rig===null?'fallback':'loading';

  const plan=props.lastAttack??null;
  const preTick=plan?Math.max(0,(plan.hitMs-.001)/props.tickMs):0;
  const deathSnapshot=useMemo(()=>{
    if(!plan)return null;
    const a=sampleStage(props.units,props.frames,script,preTick,{reduced:plan.reduced}).find(x=>x.id===plan.targetId);
    return a?{...a,down:false,downAge:null,flash:false,phase:'idle' as const, moving:false,
      prep:null,assault:null,pose:null,hop:0,windup:0,lunge:0,charge:false,reel:'major' as const,reelAge:LAST_ATTACK.shatterStartMs}:null;
  },[plan,props.units,props.frames,script,preTick]);
  const deathRenderer=useMemo(()=>new DeathShatter(),[props.events,plan?.key]);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  // the latest inputs for the paint loop (it reads, never writes, battle data)
  const live = useRef({ props, script, spans, rigTimeline, rig, rigs, mode, zoom, pan, width, height, deathSnapshot, deathRenderer, preTick, rigStatus });
  live.current = { props, script, spans, rigTimeline, rig, rigs, mode, zoom, pan, width, height, deathSnapshot, deathRenderer, preTick, rigStatus };
  const view = useRef<{ cam: Camera | null; actors: StageActor[]; lastKey: string }>({ cam: null, actors: [], lastKey: '' });

  useEffect(() => { view.current.lastKey = ''; }, [props.events, plan]);

  useEffect(() => {
    if (!props.riggedBoss) { setRigs({}); return; }
    const controller = new AbortController();
    const owned:IllfangRigRenderer[]=[];
    for(const key of ['axe','spear'] as const){
      void loadIllfangStage(controller.signal,key).then(model=>{
        if(controller.signal.aborted)return model.dispose();
        owned.push(model);
        setRigs(old=>({...old,[key]:model}));
      }).catch(()=>{if(!controller.signal.aborted)setRigs(old=>({...old,[key]:null}));});
    }
    return () => {
      controller.abort(); owned.forEach(r=>r.dispose()); view.current.lastKey = '';
    };
  }, [props.riggedBoss]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(280, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // trackpad pinch (ctrl + wheel) zooms; a plain wheel keeps scrolling the page
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const wheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      setZoom((z) => Math.min(6, Math.max(0.5, z * Math.exp(-ev.deltaY * 0.01))));
    };
    cv.addEventListener('wheel', wheel, { passive: false });
    return () => cv.removeEventListener('wheel', wheel);
  }, []);

  // a mode change starts from that mode's own framing
  useEffect(() => { setPan({ x: 0, y: 0 }); setZoom(1); }, [mode]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const P = palette(cv);
    let raf = 0;
    let prev = performance.now();
    const samples: number[] = [];
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, now - prev);
      prev = now;
      const L = live.current;
      const vp: Viewport = { w: L.width, h: L.height };
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(vp.w * dpr) || cv.height !== Math.round(vp.h * dpr)) {
        cv.width = Math.round(vp.w * dpr);
        cv.height = Math.round(vp.h * dpr);
        view.current.lastKey = '';
      }
      const plan=L.props.lastAttack??null, sceneMs=L.props.tick*L.props.tickMs;
      const tail=plan?Math.max(0,sceneMs-plan.endMs):0;
      const sampleTick=plan?Math.min(L.props.tick,plan.endMs/L.props.tickMs):L.props.tick;
      const actors = sampleStage(L.props.units, L.props.frames, L.script, sampleTick, { reduced });
      if (L.props.outfit) for (const a of actors) if (a.isMe) a.outfit = L.props.outfit;
      if(tail>0){
        // Never extrapolate an unfinished preparation into a new strike after the engine ended.
        const q=1-smooth01(tail/260);
        for(const a of actors){
          a.moving=false;
          if(a.downAge!==null)a.downAge+=tail;
          a.lunge*=q; a.windup*=q; a.recoil*=q; a.hop*=q; a.glow*=q; a.bind*=q; a.exchangeLift*=q;
          if(a.pose)a.pose=q>0?{reach:a.pose.reach*q,lift:a.pose.lift*q,swing:a.pose.swing*q,lean:a.pose.lean*q,squash:a.pose.squash*q,trail:a.pose.trail*q}:null;
          if(a.action)a.action={...a.action,weight:a.action.weight*q};
          a.charge=false;a.prep=null;a.assault=null;a.parryStance=false;a.guard=false;a.flash=false;a.hurt=false;
          if(q===0){a.callout=null;a.reel=null;}
        }
      }
      // Terminal frames can be sampled less frequently than events; the death event is authoritative.
      if(plan&&sceneMs>=plan.hitMs){
        const i=actors.findIndex(a=>a.id===plan.targetId), a=actors[i];
        if(a) actors[i]={...a,down:true,phase:'down',downAge:sceneMs-plan.hitMs,hpFrac:0,moving:false};
      }
      const base = targetCamera(L.mode, vp, L.props.field, actors);
      const target = lastAttackCamera({ cx: base.cx + L.pan.x, cy: base.cy + L.pan.y, s: base.s * L.zoom },vp,actors,plan,sceneMs);
      const cur = view.current.cam ?? target;
      const f = reduced || (plan && sceneMs>=plan.hitMs-LAST_ATTACK.leadMs) ? 1 : 1 - Math.exp(-dt / 140);
      const cam: Camera = { cx: cur.cx + (target.cx - cur.cx) * f, cy: cur.cy + (target.cy - cur.cy) * f, s: cur.s + (target.s - cur.s) * f };
      const settled = Math.abs(target.cx - cam.cx) < 0.01 && Math.abs(target.cy - cam.cy) < 0.01 && Math.abs(target.s - cam.s) < 0.01;
      const key = `${plan?.key??'off'}|${L.rigStatus}|${L.props.riggedBoss ?? false}|${L.props.tick}|${L.props.highlight}|${vp.w}x${vp.h}|${settled ? `${target.cx},${target.cy},${target.s}` : now}|${L.props.events.length}|${JSON.stringify(L.props.overlay?.picked ?? null)}|${L.props.overlay?.destinations.length ?? 0}`;
      view.current.cam = settled ? target : cam;
      view.current.actors = actors;
      const paintKey=key+'|'+L.props.outfit?.armor+'|'+L.props.outfit?.cape+'|'+L.props.outfit?.stance+'|'+(L.rig?.model.phase??'canvas');
      if (paintKey === view.current.lastKey) return;
      view.current.lastKey = paintKey;
      if(cv.dataset.bossClip)delete cv.dataset.bossClip;

      const t0 = performance.now();
      const g = cv.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const alive = actors.filter((a) => !a.down).length;
      const tier = plan&&lastAttackCameraWeight(plan,sceneMs)>0 ? 'primary' : lodFor(cam.s, alive);
      if (L.props.units.some(u=>u.side==='enemy' && u.boss && /^일(?:루)?팡 더 코볼트 로드$/.test(u.nameKo))) {
        paintHall(g, cam, vp, L.props.field);
      } else paintGround(g, cam, vp, L.props.field, L.props.scene);
      const tick = L.props.tick;
      paintLandings(g,L.script.landings,tick*L.props.tickMs,cam,vp,reduced);
      const telegraphs = tail>0?[]:telegraphsAt(L.spans, tick, L.props.tickMs, reduced);
      const overlayPaint = { cam, vp, field: L.props.field, P, overlay: L.props.overlay, telegraphs, actors, tick };
      paintOverlayGround(g, overlayPaint);
      const sourceWeapon=illfangWeapon(plan?.targetId??'',L.rigTimeline,L.preTick);
      const sourceRig=L.props.riggedBoss?L.rigs[sourceWeapon]:undefined;
      const stagger=plan&&!plan.reduced&&sceneMs>=plan.hitMs&&sceneMs<plan.hitMs+LAST_ATTACK.shatterStartMs;
      const frozenRig=sourceRig&&plan?illfangLayer(sourceRig,L.rigTimeline,L.preTick,L.props.tickMs,stagger?cam.s:DEATH_CAPTURE.scale,actors,L.props.frames,reduced,true):undefined;
      const sourceKey=JSON.stringify([plan?.key,sourceRig?.model.phase??'canvas']);
      const close = finisherFocus(plan, sceneMs);
      const hero = plan && close > 0 ? actors.find(a => a.id === plan.attackerId && !a.down) : undefined;
      const st = paintActors(g, {
        cam,vp,actors,now:sceneMs,lod:tier,P,highlight:L.props.highlight,myPartyId:L.props.myPartyId,
        focus:L.mode.kind==='unit'?L.mode.id:null,
        finisherId:hero?.id,
        rigged:L.rig?illfangLayer(L.rig,L.rigTimeline,tick,L.props.tickMs,cam.s,actors,L.props.frames,reduced):undefined,
        death:plan&&L.deathSnapshot?{plan,snapshot:L.deathSnapshot,renderer:L.deathRenderer,rigged:frozenRig,sourceKey}:undefined,
      });
      paintTelegraphOccluded(g, overlayPaint, st.feet);
      paintEffects(g, { cam, vp, actors, feet: st.feet, script: L.script, now: tick * L.props.tickMs, lod: tier, P, highlight: L.props.highlight, myPartyId: L.props.myPartyId, reduced });
      paintOverlayTop(g, overlayPaint);
      if (hero && plan) {
        maskRef.current ??= document.createElement('canvas');
        paintFinisher(g, maskRef.current, hero, cam, vp, P, plan, sceneMs, close, st.feet.get(plan.targetId));
      }
      if (plan && sceneMs >= plan.resultAtMs) paintVictory(g, vp, P.font, plan, sceneMs - plan.resultAtMs);
      const ms = performance.now() - t0;
      setLod((x) => (x === tier ? x : tier));
      if (import.meta.env.DEV) {
        samples.push(ms);
        if (samples.length > 600) samples.shift();
        window.__aincradStage = { samples, drawn: st.drawn, culled: st.culled, lod: tier, actors: actors.length };
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // pointer: drag pans, a click picks an order point (when allowed) or follows a character, hover highlights
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number }; moved: boolean; id: number } | null>(null);
  const local = (ev: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const actorAt = (p: { x: number; y: number }): StageActor | null => {
    const cam = view.current.cam;
    if (!cam) return null;
    const vp = { w: width, h: height };
    const k = actorScale(cam.s);
    let best: StageActor | null = null;
    let bd = Infinity;
    for (const a of view.current.actors) {
      const f = feetOf(a, cam, vp);
      const tall = (a.boss ? 110 : 60) * k;
      const cy = Math.min(f.y, Math.max(f.y - tall, p.y));
      const d = Math.hypot(p.x - f.x, p.y - cy);
      const reach = Math.max(12, (a.boss ? 30 : 16) * k);
      if (d < reach && d < bd) { bd = d; best = a; }
    }
    return best;
  };
  const onDown = (ev: React.PointerEvent) => {
    const p = local(ev);
    drag.current = { ...p, pan: { ...pan }, moved: false, id: ev.pointerId };
  };
  const onMove = (ev: React.PointerEvent) => {
    const p = local(ev);
    const d = drag.current;
    const cam = view.current.cam;
    if (d && cam && (d.moved || Math.hypot(p.x - d.x, p.y - d.y) > 5)) {
      if (!d.moved) canvasRef.current?.setPointerCapture(d.id);
      d.moved = true;
      const vp = { w: width, h: height };
      const a = unproject(cam, vp, d.x, d.y), b = unproject(cam, vp, p.x, p.y);
      setPan({ x: d.pan.x + (a.x - b.x), y: d.pan.y + (a.y - b.y) });
      return;
    }
    props.onHover(actorAt(p)?.id ?? null);
  };
  const onUp = (ev: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const p = local(ev);
    const cam = view.current.cam;
    if (!cam) return;
    if (props.onPickPoint) {
      const w = unproject(cam, { w: width, h: height }, p.x, p.y);
      const snap = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 2) / 2;
      props.onPickPoint({ x: snap(w.x, props.field.w), y: snap(w.y, props.field.h) });
      return;
    }
    const a = actorAt(p);
    if (a) setMode({ kind: 'unit', id: a.id });
  };

  const allies = props.units.filter((u) => u.side === 'ally');
  const modeValue = mode.kind === 'raid' ? 'raid' : `${mode.kind}:${mode.id}`;
  const setModeValue = (v: string) => {
    if (v === 'raid') return setMode({ kind: 'raid' });
    const [kind, id] = v.split(':') as ['party' | 'unit', string];
    setMode({ kind, id });
  };
  const me = allies.find((u) => u.isMe);
  const enemiesAlive = props.units.filter((u) => u.side === 'enemy').length;
  const summary = S.summary(allies.length, enemiesAlive)
    + (plan && finisherFocus(plan,props.tick*props.tickMs)>0 ? ` · LAST ATTACK · ${plan.attackerName} · ${plan.skillName}` : '')
    + (props.overlay ? ` · ${ko.operation.fieldMarkers(props.overlay.zones.length, props.overlay.destinations.length)}` : '')
    + (plan && props.tick*props.tickMs>=plan.resultAtMs ? ` · CONGRATULATIONS · BOSS DEFEATED · LAST ATTACK · ${plan.attackerName}` : '');

  return (
    <div className="stg">
      <div className="stg-bar">
        <label className="stg-cam">
          <span>{S.camera}</span>
          <select value={modeValue} onChange={(e) => setModeValue(e.target.value)}>
            <option value="raid">{S.cameraRaid}</option>
            {props.parties.length > 0 && (
              <optgroup label={S.groupParty}>
                {props.parties.map((p) => <option key={p.id} value={`party:${p.id}`}>{S.cameraParty(p.name)}</option>)}
              </optgroup>
            )}
            <optgroup label={S.groupUnit}>
              {[...(me ? [me] : []), ...allies.filter((u) => !u.isMe), ...props.units.filter((u) => u.side === 'enemy')].map((u) => (
                <option key={u.id} value={`unit:${u.id}`}>{S.cameraUnit(u.nameKo)}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <div className="stg-zoom" role="group" aria-label={S.zoomGroup}>
          <button type="button" className="chip-btn" aria-label={S.zoomOut} title={S.zoomOut} onClick={() => setZoom((z) => Math.max(0.5, z / 1.35))}>
            <ZoomOut aria-hidden="true" strokeWidth={1.75} />
          </button>
          <button type="button" className="chip-btn" aria-label={S.zoomIn} title={S.zoomIn} onClick={() => setZoom((z) => Math.min(6, z * 1.35))}>
            <ZoomIn aria-hidden="true" strokeWidth={1.75} />
          </button>
          <button type="button" className="chip-btn" aria-label={S.zoomFit} title={S.zoomFit} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>
            <Scan aria-hidden="true" strokeWidth={1.75} />
          </button>
        </div>
        <span className="stg-lod faint">{S.detail(S.lod[lod])}{props.riggedBoss ? ` · 3D ${rigStatus === 'ready' ? '준비됨' : rigStatus === 'fallback' ? 'Canvas 대체' : '로딩'}` : ''}</span>
        {props.tools}
      </div>
      <div ref={wrapRef} className="stg-wrap">
        <canvas
          ref={canvasRef} className="stg-canvas" style={{ width, height, cursor: props.onPickPoint ? 'crosshair' : 'grab' }}
          role="img" aria-label={summary} data-lod={lod}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => props.onHover(null)}
        />
      </div>
      <p className="stg-hint faint">{props.onPickPoint ? S.hintPick : S.hintWatch}</p>
    </div>
  );
}


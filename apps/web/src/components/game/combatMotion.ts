import { isEcho, type StageEventView } from '@aincrad/shared';
import { SWORD_SKILL_CATALOG } from '../../choreography/catalog.ts';
import { resolveSkillId } from './swordSkillPrep.ts';

/** Presentation only: times are the settled replay's milliseconds, never simulation time. */
export type Point = { x: number; y: number };
export type Strike = { at: number; start: number; dash: number; hold: number; end: number; skill: boolean; target: number; skillId?: string; contacts?: number[] };
export type Pose = { reach: number; lift: number; swing: number; lean: number; squash: number; trail: number };
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b-a)*t;
export const smooth = (v: number) => { const t=clamp01(v); return t*t*(3-2*t); };

// Both game modes resolve the whole combo in one event. Keep one dash and
// one retreat and fit the remaining blade movements into the available recovery.
export function withTechnique(s:Strike, id:string|undefined, contacts?:number[]):Strike {
  if (!s.skill || !id || !SWORD_SKILL_CATALOG[id]) return s;
  const extra=SWORD_SKILL_CATALOG[id]!.supportedHits-1;
  if(extra && contacts && contacts.length>1){
    const duration=contacts.at(-1)!-s.at;
    return {...s,skillId:id,contacts,hold:s.hold+duration,end:s.end+duration};
  }
  const duration=Math.min(540,extra*155);
  return {...s,skillId:id,hold:s.hold+duration,end:s.end+duration};
}

/** Joint timing, independent of the root dash. The edge crosses the aim line exactly at impact. */
export function attackCycle(s: Strike, now: number) {
  const age = now - s.at;
  const def=s.skillId ? SWORD_SKILL_CATALOG[s.skillId] : undefined;
  const count=def?.supportedHits ?? 1;
  let span=count>1 ? Math.min(540,(count-1)*155,Math.max(0,s.hold-s.at-50)) : 0;
  let beat=span>0 ? clamp01(age/span)*(count-1) : 0;
  if(s.contacts){
    span=s.contacts.at(-1)!-s.at;
    beat=0;
    for(let k=1;k<s.contacts.length;k++){
      const start=s.contacts[k-1]!, end=s.contacts[k]!;
      beat+=clamp01((now-start)/Math.max(1,end-start));
    }
  }
  const pull=Math.sin(Math.PI*beat)**2;
  const sweep=Math.sin(Math.PI*beat);
  const drive = Math.max(s.start, s.skill ? s.dash : s.dash-24);
  const load = smooth((now-s.start) / Math.max(1, drive-s.start));
  const cut = age>=0 ? 1 : smooth((now-drive) / Math.max(1, s.at-drive));
  const follow = smooth((age-span) / Math.max(1, s.hold-s.at-span+48));
  const recover = smooth((now-s.hold) / Math.max(1, s.end-s.hold));
  return { stroke:s, skill:s.skill, skillId:s.skillId, age, cut, follow, recover, beat, pull, sweep,
    glowColor:def?.prepPose.glowColor, weight:(age>=0 || now>=drive ? 1:load)*(1-recover) };
}
const out = (v: number) => 1-(1-clamp01(v))**3;
const idle: Pose = { reach:0, lift:0, swing:0, lean:0, squash:0, trail:0 };

export interface Exchange { from: number; to: number; start: number; end: number; declared: number; impact: number | null; cover: boolean }
export interface MotionPlan { hunters: Strike[][]; foes: Map<number, Strike[]>; exchanges: Exchange[]; initial: number[] }

/** Forward motion is short and linear; retreat is longer, airborne and eases into landing. */
export function strikePose(s: Strike | undefined, now: number): Pose {
  if (!s || now < s.start || now >= s.end) return idle;
  if (now < s.dash) {
    const p=smooth((now-s.start)/Math.max(1,s.dash-s.start));
    return { reach:-0.12*p, lift:0, swing:-0.65*p, lean:-0.35*p, squash:0.1*p, trail:0 };
  }
  if (now < s.at) {
    const p=clamp01((now-s.dash)/Math.max(1,s.at-s.dash));
    return { reach:mix(-0.12,1,p), lift:0, swing:mix(-0.65,1.0,p**2), lean:0.72*p-0.35*(1-p), squash:-0.07*p, trail:Math.sin(p*Math.PI)*0.85 };
  }
  if (now < s.hold) {
    const p=clamp01((now-s.at)/Math.max(1,s.hold-s.at));
    return { reach:1, lift:0, swing:1+0.22*out(p), lean:0.72-0.18*p, squash:-0.07+0.07*p, trail:0 };
  }
  const p=clamp01((now-s.hold)/Math.max(1,s.end-s.hold));
  const hop=4*p*(1-p);
  return { reach:1-smooth(p), lift:hop*(s.skill?22:17), swing:1.22*(1-out(p)), lean:0.54*(1-p)-0.65*hop, squash:0.10*Math.max(0,1-Math.abs(p-0.91)/0.09), trail:0 };
}

/** Latest authored stroke, not an animation restarted by an impact callback. */
export function activeStrike(track: Strike[] | undefined, now: number): Strike | undefined {
  if (!track) return undefined;
  let lo=0, hi=track.length;
  while(lo<hi) { const mid=(lo+hi)>>>1; if(track[mid]!.start<=now) lo=mid+1; else hi=mid; }
  const s=track[lo-1];
  return s && now<s.end ? s : undefined;
}

export function buildMotion(events: StageEventView[], times: number[], count: number, initial?: number[]): MotionPlan {
  const hunters: Strike[][]=Array.from({length:count},()=>[]);
  const foes=new Map<number,Strike[]>();
  const pending=new Map<number,{at:number;id?:string}>();
  // Older recordings may already contain individually timed contacts under
  // one action index. In that case their timestamps replace the visual spacing.
  const contacts=new Map<number,number[]>();
  events.forEach((e,i)=>{
    if(e.action===undefined || (e.k!=='hit' && e.k!=='miss' && e.k!=='ally'))return;
    const list=contacts.get(e.action)??[];
    if(list.at(-1)!==times[i])list.push(times[i]!);
    contacts.set(e.action,list);
  });
  let wind=0, enc=0;
  const add=(track:Strike[],at:number,skill:boolean,target:number,earliest:number,enemy=false,id?:string,beats?:number[])=>{
    const previous=track.at(-1);
    // Combo traces can contain two damage results on the same beat: retain the stronger stroke.
    if(previous?.at===at) { if(skill) previous.skill=true; return; }
    const afterPrevious=previous ? previous.at+Math.min(45,(at-previous.at)*0.25) : 0;
    // Field playback uses longer approach/hold windows so dash → contact → retreat reads as weight, not a teleport.
    const stroke=withTechnique(strokeAround(at,Math.max(earliest,afterPrevious),skill,target,enemy,FIELD_STROKE),id,beats);
    // End the preceding recovery before the next wind-up. No duplicate impacts.
    if(previous && previous.end>stroke.start) {
      previous.end=stroke.start;
      previous.hold=Math.min(previous.hold,previous.at+(stroke.start-previous.at)*0.55);
    }
    track.push(stroke);
  };
  events.forEach((e,i)=>{
    const at=times[i]!;
    if(e.k==='enc') { enc=at; wind=at; pending.clear(); return; }
    if(e.k==='act') {
      const actor=e.i??0;
      if(e.a==='skill') {
        const last=hunters[actor]?.at(-1);
        if(last && last.end>at && last.at<at) {
          last.end=at;
          last.hold=Math.min(last.hold,last.at+(at-last.at)*.7);
        }
        pending.set(actor,{at,id:resolveSkillId(e.skillId,e.skill)});
      } else pending.delete(actor);
      return;
    }
    if(e.k==='cut') { pending.delete(e.i??0); return; }
    if(e.k==='wind') { wind=at; return; }
    if(e.k==='break') { wind=at; return; }
    if(e.k==='hit'||e.k==='miss'||e.k==='ally') {
      const actor=e.k==='ally'?e.i:0;
      const track=hunters[actor];
      const start=isEcho(e)?undefined:pending.get(actor);
      const id=e.skillId ?? start?.id ?? (e.skill ? resolveSkillId(undefined,e.skill) : undefined);
      const beats=e.action===undefined ? undefined : contacts.get(e.action);
      if(beats && track?.at(-1)?.contacts===beats) return;
      if(track) add(track,at,!!e.skill || !!id,0,Math.max(enc,start?.at??enc),false,id,beats);
      if(!isEcho(e)) pending.delete(actor);
    } else if(e.k==='mon'||e.k==='flank') {
      const index=e.k==='flank'?e.side:0;
      const track=foes.get(index)??[];
      add(track,at,e.k==='mon'&&!!e.ability,e.tgt??0,e.k==='mon'?Math.max(enc,wind):enc,true);
      foes.set(index,track);
    }
  });
  let lastStart=0;
  const exchanges:Exchange[]=[];
  events.forEach((e,i)=>{
    if(e.k!=='switch'||e.from===e.to||!hunters[e.from]||!hunters[e.to]) return;
    const declared=times[i]!;
    // Cover is defensive: it must not create an attack that the trace never recorded.
    // A relay swaps ranks around the incoming hunter's actual next impact, if close enough.
    const linked = events.findIndex((x,j) => j>i && x.link===i && (x.k==='hit'||x.k==='ally'||x.k==='miss'));
    const next=e.cover ? undefined : hunters[e.to]!.find(s=>linked>=0 ? s.at===times[linked] : s.at>=declared&&s.at<=declared+650);
    const desired=next?next.at+55:declared+65;
    const start=Math.max(lastStart,desired);
    lastStart=start;
    exchanges.push({from:e.from,to:e.to,start,end:start+(e.cover?280:340),declared,impact:next?.at??null,cover:!!e.cover});
  });
  return {hunters,foes,exchanges,initial:initial??Array.from({length:count},(_,i)=>[0,3,1,4,2,5,6][i]??i)};
}

/** Formation slots are owned by identities. Exchanges persist until a new bout; no swapping HP/name/weapon. */
export function formationAt(plan: MotionPlan, now: number, slot: (i:number)=>Point, reduced=false): {at:Point; lift:number}[] {
  const owners=[...plan.initial];
  type Move={from:Point; to:Point; start:number; end:number; back:boolean};
  const moves=new Map<number,Move>();
  const get=(i:number,t:number):{at:Point;lift:number}=>{
    const m=moves.get(i);
    if(!m) return {at:slot(owners[i]??i),lift:0};
    const p=reduced?1:clamp01((t-m.start)/(m.end-m.start));
    if(p===1) return {at:m.to,lift:0};
    if(p===0) return {at:m.from,lift:0};
    const e=exchangeEase(p,m.back,reduced);
    return {at:{x:mix(m.from.x,m.to.x,e.k),y:mix(m.from.y,m.to.y,e.k)+e.side},lift:e.lift};
  };
  for(const e of plan.exchanges) {
    if(e.start>now) break;
    const from=get(e.from,e.start).at,to=get(e.to,e.start).at;
    const old=owners[e.from]!;
    owners[e.from]=owners[e.to]!; owners[e.to]=old;
    moves.set(e.from,{from,to:slot(owners[e.from]!),start:e.start,end:e.end,back:true});
    moves.set(e.to,{from:to,to:slot(owners[e.to]!),start:e.start,end:e.end,back:false});
  }
  return owners.map((_,i)=>get(i,now));
}

/** Impact recoil peaks immediately, then settles asymmetrically. */
export function recoil(age:number, duration=220):number {
  if(age<0||age>=duration) return 0;
  return (1-clamp01(age/duration))**2;
}

/** A hit-stop consumes only the actual overlapping part of this wall-clock frame. */
export function playbackDelta(previous:number, real:number, freezeUntil:number, slowUntil:number, reduced=false):number {
  const from=Math.max(previous,real-100,freezeUntil);
  if(from>=real) return 0;
  const slowed=reduced?0:Math.max(0,Math.min(real,slowUntil)-from);
  return real-from-slowed*0.52;
}

/* ---------------------------------------------------------------- shared choreography definitions
 * Used by the hunting stage (bout playback) and the raid stage (spatial battles) alike. */

/** Stroke timing (ms around the impact): lead-in from preparation, explosive dash, follow-through hold, recovery. */
export const STROKE = {
  skill: { lead: 205, dash: 105, hold: 105, recover: 345 },
  basic: { lead: 145, dash: 80, hold: 62, recover: 285 },
  enemyRecover: 260,
} as const;

/** The stroke whose impact lands at `at`; it never starts before `floor` (preparation start / previous stroke). */
/** Field (hunting) playback: slower than the shared stage so Sword Skill prep and impacts can be felt. */
export const FIELD_STROKE = {
  skill: { lead: 280, dash: 135, hold: 125, recover: 390 },
  basic: { lead: 190, dash: 95, hold: 72, recover: 320 },
  enemyRecover: 280,
} as const;

export function strokeAround(at: number, floor: number, skill: boolean, target = 0, enemy = false,
  table: { skill: typeof STROKE.skill | typeof FIELD_STROKE.skill; basic: typeof STROKE.basic | typeof FIELD_STROKE.basic; enemyRecover: number } = STROKE): Strike {
  const T = skill ? table.skill : table.basic;
  const start = Math.min(at, Math.max(floor, at - T.lead));
  const dash = Math.max(start, at - T.dash);
  const hold = at + T.hold;
  return { at, start, dash, hold, end: hold + (enemy ? table.enemyRecover : T.recover), skill, target };
}

/** Formation exchange (Switch) easing: the outgoing fighter eases back with a hop, the incoming one bursts in. */
export function exchangeEase(p: number, back: boolean, reduced = false): { k: number; side: number; lift: number } {
  const k = back ? smooth(p) : out(p);
  // A slight lateral separation prevents the two silhouettes crossing exactly.
  const side = reduced ? 0 : Math.sin(Math.PI * p) * (back ? 8 : -8);
  return { k, side, lift: reduced ? 0 : (back ? 18 : 4) * 4 * p * (1 - p) };
}

/** Evasion backstep arc (0 → 1 → 0 over 340 ms). */
export const DODGE_MS = 340;
/** Backstep of an evading fighter at renderer scale 1 (px back, px down) at the arc's peak. */
export const DODGE_STEP = { back: 28, down: 11 } as const;
export function dodgeArc(age: number, reduced = false): number {
  return reduced || age < 0 || age > DODGE_MS ? 0 : Math.sin(Math.PI * age / DODGE_MS);
}

/** Contact clearance of each weapon at renderer scale 1 (px): where the dash stops in front of the target. */
export const CONTACT_CLEARANCE: Record<string, number> = { spear: 48, dagger: 28, default: 36, monster: 39 };
export const clearanceFor = (weapon: string | null | undefined) => CONTACT_CLEARANCE[weapon ?? ''] ?? CONTACT_CLEARANCE.default!;

/** Point `reach` (0..1) of the way from `from` to contact with `to`, stopping `clearance × scale` short of it. */
export function contactPoint(from: Point, to: Point, reach: number, clearance: number, scale: number): Point {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  const k = d > 0 ? Math.max(0, d - clearance * scale) / d * reach : 0;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

/** A defeated monster fades over this long. */
export const DEATH_FADE_MS = 300;
/** Knockback of a struck monster at renderer scale 1 (px), by who struck it. */
export const KNOCK = { ally: { basic: 4, skill: 10 }, player: { basic: 6, skill: 16 }, break: 18 } as const;
/** Recoil of a struck fighter at renderer scale 1 (px back, px down) and its slash arc lifetime. */
export const HURT_RECOIL = { back: 12, down: 5 } as const;
/** A boss's blow that lands: the fighter lights up briefly (ms) and is lifted off its feet (px at scale 1, over ms). */
export const BOSS_BLOW = { glowMs: 280, hopMs: 300, hopPx: 10 } as const;
/** combat-1.9: a raid boss's bound: its arc's height (px at scale 1) per metre bounded, capped; the landing squash (ms) */
export const BOSS_BOUND = { pxPerM: 7, maxPx: 42, landMs: 180 } as const;
/**
 * combat-1.9: a fighter thrown by a blow is launched high (px at scale 1 per metre of the throw, at most maxPx, never
 * under minPx for a real throw), reaches the top early (at apexAt of the flight) and drops hard onto the ground; a throw
 * that crashes down raises a ring of dust for dustMs.
 */
export const THROW_ARC = { pxPerM: 10, minPx: 14, maxPx: 96, apexAt: 0.38, dustMs: 320 } as const;

/** Height (px at scale 1) of a throw `age` ms into a flight of `ms` over `lengthM` metres (0 outside it). */
export function throwArc(age: number, ms: number, lengthM: number, reduced = false): number {
  if (reduced || ms <= 0 || age < 0 || age >= ms) return 0;
  const top = Math.min(THROW_ARC.maxPx, Math.max(THROW_ARC.minPx, THROW_ARC.pxPerM * lengthM));
  const q = age / ms;
  // up fast and easing into the top, then falling ever faster (accelerating) to the ground
  if (q < THROW_ARC.apexAt) { const r = q / THROW_ARC.apexAt; return top * (1 - (1 - r) * (1 - r)); }
  const r = (q - THROW_ARC.apexAt) / (1 - THROW_ARC.apexAt);
  return top * (1 - r * r);
}

/**
 * combat-1.9: a raid boss's technique (every telegraphed attack) lights it: the light builds over its wind-up (a longer
 * wind-up builds a stronger light, full at fullMs), bursts with a gleam of its weapon at the strike and fades over
 * fadeMs. A wind-up broken off (staggered, cut) goes dark at once.
 */
export const BOSS_CAST = { fullMs: 1400, minPeak: 0.55, base: 0.2, fadeMs: 360, color: '#ff8a3d', core: '#fff0d2' } as const;

/** The boss's light 0..1 and its weapon's gleam 0..1, `now` against a cast from startMs to strikeMs. */
export function bossCastLight(now: number, startMs: number, strikeMs: number, brokenMs: number | null): { light: number; gleam: number } {
  if (now < startMs || (brokenMs !== null && now >= brokenMs)) return { light: 0, gleam: 0 };
  const wind = Math.max(1, strikeMs - startMs);
  const peak = BOSS_CAST.minPeak + (1 - BOSS_CAST.minPeak) * Math.min(1, wind / BOSS_CAST.fullMs);
  if (now < strikeMs) {
    const q = (now - startMs) / wind;
    return { light: peak * (BOSS_CAST.base + (1 - BOSS_CAST.base) * q * q), gleam: 0 };
  }
  const age = now - strikeMs;
  if (age >= BOSS_CAST.fadeMs) return { light: 0, gleam: 0 };
  const f = 1 - age / BOSS_CAST.fadeMs;
  return { light: Math.min(1, peak * 1.15) * f, gleam: f };
}
/** Height of a bound `age` ms after take-off (0 outside it); a half-sine arc whose peak grows with the bound's length. */
export function boundArc(age: number, ms: number, lengthM: number, reduced = false): number {
  if (reduced || ms <= 0 || age < 0 || age >= ms) return 0;
  return Math.min(BOSS_BOUND.maxPx, BOSS_BOUND.pxPerM * lengthM) * Math.sin((Math.PI * age) / ms);
}
/**
 * A blade meeting a boss's blow (clash, defensive clash, parry): the fighter leaps into the blow. It leaves the ground
 * when its technique is let go (at most leadMs, at least minLeadMs before the contact), is at the top of its leap when
 * the weapons meet, hangs there while they bind (holdMs) and comes down over backMs. It travels at least minM and at
 * most maxM toward the blow, never past contact; apexPx is the leap's height at scale 1 (a partial bind: × partial).
 */
export const BIND = { leadMs: 260, minLeadMs: 150, holdMs: 150, backMs: 330, minM: 0.6, maxM: 1.8, apexPx: 26, partial: 0.75 } as const;

/**
 * A bind's leap at `now`, for a take-off at `takeoffMs` and the contact at `atMs`: `drive` 0..1 toward the blow and
 * `rise` 0..1 of the leap's height (up to the contact, hanging, then down). Both 0 outside the leap.
 */
export function bindLeap(now: number, takeoffMs: number, atMs: number): { drive: number; rise: number } {
  if (now < takeoffMs) return { drive: 0, rise: 0 };
  if (now < atMs) {
    const q = (now - takeoffMs) / Math.max(1, atMs - takeoffMs);
    return { drive: out(q), rise: Math.sin((Math.PI / 2) * q) };
  }
  const after = now - atMs;
  if (after < BIND.holdMs) return { drive: 1, rise: 1 - 0.12 * (after / BIND.holdMs) };
  const back = (after - BIND.holdMs) / BIND.backMs;
  if (back >= 1) return { drive: 0, rise: 0 };
  return { drive: 1 - smooth(back), rise: 0.88 * (1 - back * back) };
}

/** Last instant of a bind's leap (ms) after its contact. */
export const BIND_AFTER_MS = BIND.holdMs + BIND.backMs;
export const SLASH_MS = 230;
export const FLOAT_MS = 1100;

import { useEffect, useRef, useState } from 'react';
import { drawDashTrail, drawFloater, drawFoe, drawLandmark, drawSlashArc, fieldLayout, landmarkSpot, makeLandscape, outlinedText } from './fieldScene.ts';
import { drawBuilt } from './workArt.ts';
import { headOf } from './foeArt.ts';
import { campFocus, campJobs, campLight, campSeat, type CampScene } from './campArt.ts';
import {
  activeStrike, attackCycle, clearanceFor, CONTACT_CLEARANCE, DODGE_STEP, KNOCK, contactPoint, DEATH_FADE_MS, dodgeArc, FLOAT_MS, formationAt, HURT_RECOIL, playbackDelta, recoil, SLASH_MS, smooth, strikePose,
} from './combatMotion.ts';
import { PlaybackBuffer, restRise, SPEED, scheduleBout, type Playing } from './playback.ts';
import { sampleHunterPrepVisual } from './swordSkillPrep.ts';
import { drawRig } from './hunterArt.ts';
import { axePose, isSentinel } from './sentinel.ts';
import { AIMLESS, foeAt, grownBy } from './foeMotion.ts';
import { drawFoeMove } from './foeTraces.ts';
import { defaultOutfit, lookFor, type Outfit } from './hunterRig.ts';
import { Crosshair } from 'lucide-react';
import { isEcho, ko, type HuntPhase, type MonsterSprite, type StageEventView, type StageView, type MomentId, type WeaponType } from '@aincrad/shared';
import { wayName } from '../../lib/ways.ts';
import { watched } from '../../lib/watched.ts';
import { positionFor, skillSpace } from '@aincrad/game-data/public';

/**
 * Oblique field playback of the server's recorded fights. It never decides anything: every hit, miss and outcome
 * comes from the server's trace. Because it is a replay, it may look ahead at already-settled events (to show a
 * Sword Skill charging before it lands, or a wind-up bar that ends exactly when the blow lands).
 *
 * Pacing: fights play faster than real time and long waits are compressed, so the scene reads like an action game;
 * between fights the character runs. Impact: hit-stop, screen shake, knockback, sparks and a shatter on kills
 * (reduced motion keeps the flashes and numbers, drops shake and particles).
 */

interface Palette {
  night: string; plate: string; raised: string; navy: string; rule: string; ruleStrong: string;
  steel: string; steelBright: string; ivory: string; ivory2: string; ivory3: string;
  bronze: string; bronzeBright: string; caution: string; danger: string; font: string;
  hpHigh: string; hpMid: string; hpLow: string; hpChip: string; hpRecess: string; hudText: string; hudSecondary: string; sun: string;
}

function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    night: v('--c-night'), plate: v('--c-plate'), raised: v('--c-plate-raised'), navy: v('--c-navy'), rule: v('--c-rule'),
    ruleStrong: v('--c-rule-strong'), steel: v('--c-steel'), steelBright: v('--c-steel-bright'), ivory: v('--c-ivory'),
    ivory2: v('--c-ivory-2'), ivory3: v('--c-ivory-3'), bronze: v('--c-bronze'), bronzeBright: v('--c-bronze-bright'),
    caution: v('--c-caution'), danger: v('--c-danger'), font: v('--font-ui') || 'sans-serif',
    hpHigh: v('--hp-high'), hpMid: v('--hp-mid'), hpLow: v('--hp-low'), hpChip: v('--hp-chip'), hpRecess: v('--hp-recess'),
    hudText: v('--hud-text'), hudSecondary: v('--hud-secondary'), sun: v('--sun'),
  };
}

interface Floater { text: string; color: string; x: number; y: number; born: number; size: number }
interface Particle { kind: 'spark' | 'shard' | 'dust'; x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; born: number; life: number; color: string }
const CHIEF_SIZE = 1.4, GREAT_SIZE = 1.7;
/** how much higher than over any other foe the name of a great beast stands: over what grows on its back */
const GREAT_TAG = 2.1;
interface Monster {
  pack: number; level: number; target: number;
  /** a mixed group: who stands behind the one in front, in that order */
  others: readonly { name: string; sprite: MonsterSprite }[];
  /** the leader of its kind stands taller than the rest (A63) */
  chief?: boolean;
  /** a great beast of the field (A76): it towers over everybody, and leaves when it is beaten */
  great?: boolean;
  variant?: 'flower' | 'fruit'; name: string; sprite: MonsterSprite; frac: number; chip: number; chipAt: number; enterAt: number; dieAt: number | null; leaveAt: number | null;
  lungeAt: number; flashAt: number; knockAt: number; knock: number;
}
/** the character's current action, in playback time */
interface Act { a: 'skill' | 'basic' | 'wait'; start: number; startup: number; dur: number; skillId?: string; skillName?: string }
interface Ally { weapon?: WeaponType; name: string; role: string; hp: number; maxHp: number; down: boolean; lungeAt: number; hurtAt: number }
/** the monster's current wind-up, in playback time */
interface Wind { start: number; ms: number; tgt: number; long: boolean }
interface Banner { text: string; at: number; color: string }
/** a rest being shown (A48): what the server said of the round, and when it is over */
interface Camp extends CampScene { why: 'rest' | 'stress'; until: number }
/** hunters around the fire: `in` how far they have come there from their ranks, `sit` how far they are down */
interface Seat { at: number; from: { in: number; sit: number }; to: { in: number; sit: number } }
const AFOOT = { in: 0, sit: 0 };
const SIT_MS = 460;
/** the name of a way of fighting is not said again over a blow within this */
const WAY_TOLD_MS = 5000;
/** HP rising while resting: per hunter, in playback time */
interface Rise { from: number; to: number; at: number; ms: number }
type Phase = 'ready' | 'charge' | 'stiff' | 'hold';
/** the name and health over one figure; `rank` says whose stays when two lie on one another, `front` how near it stands */
interface Tag { key: string; name: string; fraction: number; enemy: boolean; charged: boolean; alpha: number; front: number; rank: number; x: number; y: number }
const ME = 'me';
/** a name that was covered comes back when it has stood free this long */
const NAME_BACK_MS = 500;

/** the scene; the battle timeline lanes sit below it */

const LANE_H = 16;
const LANES_PAD = 8;
/** how much of the window's height the scene and its lanes take at most, so that what is said about the fight stays beside it */
const WINDOW_SHARE = 0.56;
/** the scene in a glance is never taller than this */
const GLANCE_H = 320;
/** what stands above and below a glance at most: in a low window the scene gives way, so that the order to come home stays in sight */
const GLANCE_AROUND = 400;
/** the scene is never lower than this, in a low window a glance */
const LEAST_H = 264, LEAST_GLANCE_H = 180;
/** battle timeline window around "now" (playback ms) */
const PAST_MS = 1600;
const AHEAD_MS = 3200;


/** What the figure is doing while nothing is met. */
const CAPTION: Record<HuntPhase, string> = {
  approach: ko.hunting.stage.approach, hunting: ko.hunting.stage.searching, returning: ko.hunting.stage.returning,
};

/** A group by kinds, each with its number: 프렌지 보어 2마리, 그린 웜 1마리 */
function groupNames(first: string, others: readonly { name: string }[] | undefined, count: number): string {
  const kinds = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const name = i ? others?.[i - 1]?.name ?? first : first;
    kinds.set(name, (kinds.get(name) ?? 0) + 1);
  }
  return [...kinds].map(([name, n]) => ko.hunting.packCount(name, n)).join(', ');
}

const easeOut = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export function HuntingStage({ stage, areaName, phase, trip = false, glance = false, companions, hp, maxHp, preview, outfit, onTell }: {
  /** for a look in passing: the scene alone, without the lanes, the hate and the log under it */
  glance?: boolean; outfit?: Outfit; preview?: { current: number }; companions: import('@aincrad/shared').CompanionView[]; hp: number; maxHp: number; stage: StageView; areaName: string; phase: HuntPhase;
  /** walking from town to town: nobody turned back, so the figure does not either */
  trip?: boolean;
  /**
   * One recorded fight, played once and then left standing (A62): it tells how far it has come, in fight time, to whatever
   * is said about it beside the stage. That takes the place of the caption.
   */
  onTell?: (t: number) => void }) {
  const idle = trip ? ko.hunting.walk.heading.trip : CAPTION[phase], returning = phase === 'returning' && !trip;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [caption, setCaption] = useState<string>(idle);
  const [log, setLog] = useState<string[]>([]);
  /** hate per hunter (index 0 = the character) and their names, in party fights only */
  const [hate, setHate] = useState<{ names: string[]; v: number[] } | null>(null);

  // mutable playback state (not React state: updated every frame)
  const st = useRef({
    queue: new PlaybackBuffer(),
    playing: null as Playing | null,
    monster: null as Monster | null,
    floaters: [] as Floater[],
    particles: [] as Particle[],
    hp, maxHp, chip: hp/maxHp, chipAt: 0,
    scroll: 0,
    charLungeAt: -1e9, charHurtAt: -1e9, slashAt: -1e9, slashSkill: false, dodgeAt: -1e9, knockAt: -1e9,
    dead: false, gone: false, crystalAt: -1e9,
    /** in the character's hand: the one it has now, until the playback comes to where it breaks (A58) */
    weapon: stage.weapon,
    wayToldAt: {} as Record<string, number>,
    /** when a name was last covered by another, by whose it is */
    crowdedAt: {} as Record<string, number>,
    camp: null as Camp | null, seat: { at: -1e9, from: AFOOT, to: AFOOT } as Seat, rises: [] as (Rise | undefined)[],
    flankAt: [] as number[], flankTargets: [] as number[],
    allies: companions.map((a) => ({ ...a, weapon: a.timeline?.weapon, down: a.hp<=0, lungeAt: -1e9, hurtAt: -1e9 })) as Ally[],
    /** battle-lane labels: me (with position), foe, then one per companion (position) */
    laneLabels: [] as string[],
    wind: null as Wind | null,
    banner: null as Banner | null,
    pop: null as Banner | null,
    combo: 0, comboAt: -1e9,
    act: null as Act | null,
    allyCharge: [] as number[],
    allyChargeStart: [] as number[],
    allySkillId: [] as (string | undefined)[],
    allySkillName: [] as (string | undefined)[],
    /** playback clock: stands still during hit-stop */
    clk: 0, freezeUntil: 0, slowUntil: 0,
    shakeAt: -1e9, shakeMag: 0,
    flashAt: -1e9,
    visible: true,
    returning, idle,
    lastFrame: 0,
  });
  st.current.returning = returning;
  st.current.idle = idle;
  // a hunt that is going on, not a recorded fight or a preview: what is counted beside it keeps step with it
  const counts = !preview && !onTell;
  useEffect(() => (counts ? watched.over : undefined), [counts]);
  const tell = useRef(onTell);
  tell.current = onTell;

  // Enqueue newly settled bouts. On first sight (and when catching up after time away) start from the most
  // recent bout that contained a fight, instead of replaying history or opening on an empty walk.
  useEffect(() => {
    const s = st.current;
    if (s.queue.append(stage)) {
      s.playing = null;
      s.monster = null;
      s.particles = [];
      s.floaters = [];
      s.freezeUntil = s.slowUntil = 0;
    }
  }, [stage]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pal = readPalette(wrap);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, SCENE_H = 360;
    let layout = fieldLayout(640,360);
    const terrain = makeLandscape(stage.scene);
    const lanes = () => 2 + st.current.allies.length;
    const lanesH = () => (glance ? 0 : LANES_PAD * 2 + LANE_H * lanes());
    let H = SCENE_H + lanesH();
    const resize = () => {
      W = wrap.clientWidth;
      const room = preview ? 480 : glance ? Math.min(GLANCE_H, window.innerHeight - GLANCE_AROUND) : window.innerHeight * WINDOW_SHARE - lanesH();
      const least = glance ? Math.max(LEAST_GLANCE_H, Math.min(LEAST_H, room)) : LEAST_H;
      SCENE_H = Math.round(Math.max(least, Math.min(480, W * 0.58, room)));
      layout = fieldLayout(W,SCENE_H);
      H = SCENE_H + lanesH();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width === Math.round(W*dpr) && canvas.height === Math.round(H*dpr)) return;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener('resize', resize);
    const s = st.current;
    // nothing is drawn while the stage is scrolled off screen (playback still advances)
    const io = new IntersectionObserver(([entry]) => { s.visible = Boolean(entry?.isIntersecting); });
    io.observe(wrap);

    const S = ko.hunting.stage;
    const pushLog = (line: string) => setLog((l) => [line, ...l].slice(0, 4));
    /** `y` up to 110 is a height over the fighters; `placed` says it is a point of the scene as it stands. */
    const float = (text: string, color: string, x: number, y: number, size = 13, placed = false) => {
      // stack labels that appear at nearly the same spot and time
      const near = s.floaters.filter((f) => Math.abs(f.x - x) < 36 && Math.abs(f.y - y) < 22 && s.clk - f.born < 500).length;
      s.floaters.push({ text, color, x: x + near * 10, y: (!placed && y<=110 ? (Math.abs(x-layout.enemy(0).x)<18 ? layout.enemy(0).y : layout.hunter(0).y) - 64*layout.scale + (y-65)*0.45 : y) - near * 20, born: s.clk, size });
      if (s.floaters.length > 16) s.floaters.shift();
    };
    /** what a blow did, under the name of the way of fighting it owes something to (A67); said again and again, the name is left out */
    const wayDmg = (way: MomentId | undefined, dmg: number, by = 0) => {
      if (!way) return String(dmg);
      const key = way + by, before = s.wayToldAt[key] ?? -Infinity;
      if (s.clk - before < WAY_TOLD_MS && s.clk >= before) return String(dmg);
      s.wayToldAt[key] = s.clk;
      return `${wayName(way)} ${dmg}`;
    };
    const burst = (kind: Particle['kind'], x: number, y: number, n: number, color: string, power = 1) => {
      if (reduced) return;
      for (let i = 0; i < n; i++) {
        const a = kind === 'dust' ? Math.PI + (Math.random() - 0.5) * 0.8 : Math.random() * Math.PI * 2;
        const v = (kind === 'shard' ? 0.12 + Math.random() * 0.22 : kind === 'spark' ? 0.18 + Math.random() * 0.3 : 0.03 + Math.random() * 0.04) * power;
        s.particles.push({
          kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'shard' ? 0.12 : 0), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.02,
          size: kind === 'shard' ? 4 + Math.random() * 6 : kind === 'spark' ? 6 + Math.random() * 8 : 2 + Math.random() * 3,
          born: s.clk, life: kind === 'shard' ? 750 : kind === 'spark' ? 260 : 420, color,
        });
      }
      if (s.particles.length > 90) s.particles.splice(0, s.particles.length - 90);
    };
    const hitStop = (ms: number) => {
      const real=performance.now(), old=Math.max(real,s.freezeUntil);
      s.freezeUntil=Math.max(s.freezeUntil,real+(reduced?Math.min(ms,35):ms));
      if(s.slowUntil>old) s.slowUntil+=Math.max(0,s.freezeUntil-old);
    };
    const slowBeat = (ms: number) => { if(!reduced) s.slowUntil=Math.max(s.slowUntil,Math.max(performance.now(),s.freezeUntil)+ms); };
    const shake = (mag: number) => {
      if (reduced) return;
      s.shakeAt = performance.now();
      s.shakeMag = Math.max(mag, s.shakeMag * 0.5);
    };
    const pop = (text: string, color: string) => { s.pop = { text, at: s.clk, color }; };

    /** how far everybody is into sitting around the fire at `now` */
    const seatAt = (now: number) => {
      const { at, from, to } = s.seat, k = reduced ? 1 : smooth((now - at) / SIT_MS);
      return { in: from.in + (to.in - from.in) * k, sit: from.sit + (to.sit - from.sit) * k };
    };
    const formation = (now: number) => s.playing ? formationAt(s.playing.motion,now-s.playing.start,layout.hunter,reduced) : [];
    /** a place in the ranks, or on the way from there to one's place in the camp */
    const seated = (at: { x: number; y: number }, i: number, into: number) => {
      if (!into) return at;
      const by = campSeat(layout, i, s.allies.length + 1);
      return { x: at.x + (by.x - at.x) * into, y: at.y + (by.y - at.y) * into };
    };
    const hunterAt = (i:number, now=s.clk) => seated(formation(now)[i]?.at ?? layout.hunter(i), i, seatAt(now).in);
    const charX = () => hunterAt(0).x;
    const monX = (_now: number) => layout.enemy(0).x;
    const allyX = (i: number) => hunterAt(i).x;
    const who = (i: number) => (i === 0 ? S.me : s.allies[i - 1]?.name ?? '');
    /** `settled`: opened in the middle of it, so nobody is seen sitting down */
    const setCamp = (camp: Camp | null, now: number, settled = false) => {
      const to = camp ? { in: 1, sit: camp.settling ? 0.42 : 1 } : AFOOT;
      if (to.in !== s.seat.to.in || to.sit !== s.seat.to.sit) s.seat = { at: now, from: settled ? to : seatAt(now), to };
      s.camp = camp;
    };
    const campLine = (c: Camp, cook?: string) => [
      c.settling ? (c.known ? S.camp.settling : S.camp.looking) : S.camp[c.why],
      ...(c.fishing ? [S.camp.fishing] : []), ...(cook ? [S.camp.cooking(cook)] : []),
    ].join(' · ');
    /** The round that begins is one of a rest: the scene is a camp from its first moment, not a hunter running about. */
    const openCamp = (bout: StageView['bouts'][number], now: number, first: boolean) => {
      const e = bout.ev.find((x) => x.k === 'camp' || x.k === 'rest');
      if (!e) {
        if (s.camp && !first) pushLog(S.camp.over);
        setCamp(null, now, first);
        return;
      }
      const before = s.camp, round = e.k === 'camp' ? e : null;
      const camp: Camp = {
        why: round?.why ?? 'rest', stress: round?.why === 'stress', known: !!round?.known, settling: !!round?.setup,
        fishing: !!round?.fish, cooking: !!round?.cookKo,
        until: round?.over && !bout.ev.some((x) => x.k === 'enc') ? now + restRise(bout, stage.boutMs) : Infinity,
      };
      setCamp(camp, now, first);
      setCaption(campLine(camp, round?.cookKo));
      if (first) return;
      if (!before) pushLog(S.camp.begins[camp.why]);
      if (round?.caughtKo) pushLog(S.camp.caught(round.caughtKo));
      if (round?.ateKo) pushLog(S.camp.ate(round.ateKo));
    };
    const setHp = (h: number) => {
      s.rises[0] = undefined;
      if (h < s.hp) s.chipAt = s.clk;
      else s.chip = h / Math.max(1, s.maxHp);
      s.hp = h;
    };
    const hpColor = (frac: number) => (frac <= 0.25 ? pal.hpLow : frac <= 0.5 ? pal.hpMid : pal.hpHigh);
    const comboHit = () => { s.combo += 1; s.comboAt = s.clk; };
    const comboBreak = () => { s.combo = 0; };

    const apply = (e: StageEventView, idx: number, now: number) => {
      const cx = hunterAt(0,now).x;
      const mx = monX(now);
      const relative=now-(s.playing?.start??now);
      const actor=e.k==='ally'?e.i:e.k==='hit'?0:-1;
      if(actor>=0 && s.playing?.motion.exchanges.some(x=>!x.cover&&x.to===actor&&x.impact!==null&&Math.abs(x.impact-relative)<0.001)) slowBeat(220);
      if ((e.k === 'hit' || e.k === 'ally') && e.swarm) {
        if (s.monster) {
          s.monster.pack += e.swarm;
          s.monster.variant = undefined;
        }
        pop('열매 파열', pal.hpLow);
        pushLog(`${who(e.k === 'ally' ? e.i : 0)} · 붉은 열매 파열 · 네펜데스 ${e.swarm}마리 합류`);
      }
      if ((e.k === 'hit' || e.k === 'ally') && (e.punish || e.relay)) {
        const bonus = (e.relay ? (e.punish ? '준비 공략 + 연계 ×' : '스위치 연계 ×') : '준비 중 적중 ×') + (e.relay ?? e.punish);
        float(bonus, pal.bronzeBright, mx, 32, 14);
        pushLog(who(e.k === 'ally' ? e.i : 0) + ' · ' + bonus);
      }
      // a blow that met what the foe holds up, and one the foe brought on itself (A86)
      if ((e.k === 'hit' || e.k === 'ally') && (e.shut || e.back)) {
        if (e.shut) burst('spark', mx - 10, layout.enemy(0).y - 30, 7, pal.steelBright);
        float(e.back ? S.sentBack : S.shut, e.back ? pal.bronzeBright : pal.ivory3, mx, 92, 13);
      }
      switch (e.k) {
        case 'clash': {
          const p = hunterAt(e.i, now);
          const x = (p.x + mx) / 2;
          hitStop(120);
          slowBeat(150);
          burst('spark', x, (p.y + layout.enemy(0).y) / 2 - 24, 16, pal.bronzeBright, 1.4);
          float(S.clash, pal.bronzeBright, x, 30, 16);
          pushLog(S.clashLog(who(e.i), e.durability));
          break;
        }
        case 'broke': {
          const p = hunterAt(0, now);
          s.weapon = e.weapon;
          hitStop(160);
          slowBeat(220);
          burst('spark', p.x, p.y - 26, 26, pal.bronzeBright, 1.7);
          pop(S.weaponBroke, pal.hpLow);
          pushLog(S.weaponBrokeLog(who(0), e.weaponKo, e.nextKo));
          break;
        }
        case 'flank': {
          s.flankAt[e.side] = now; s.flankTargets[e.side] = e.tgt ?? 0;
          const p = hunterAt(e.tgt ?? 0,now);
          if(e.tgt) {
            const a=s.allies[e.tgt-1];
            if(a) { a.hp=e.ah??a.hp; if(e.dmg) a.hurtAt=now; }
          } else { setHp(e.h); if(e.dmg) s.charHurtAt=now; }
          float(e.dmg ? '-'+e.dmg : S.evade,pal.hpLow,p.x,p.y-55,16);
          if(e.dmg) pushLog(ko.hunting.flank+' −'+e.dmg);
          break;
        }
        case 'enc': {
          const found = !!s.camp && !e.continuing;
          if (found) { setCamp(null, now); pushLog(S.camp.found); }
          if (!e.continuing) s.combo = 0;
          s.flankAt = e.continuing ? s.flankAt.slice(1) : [];
          s.flankTargets = e.continuing ? s.flankTargets.slice(1) : [];
          s.monster = { variant:e.variant, chief:!!e.chief, great:!!e.great, others:e.others ?? [], pack:e.pack ?? 1, level:e.level ?? 1, target:0, name: e.name, sprite: e.sprite, frac: e.m ?? 1, chip: e.m ?? 1, chipAt: 0, enterAt: e.continuing ? now - 340 : now, dieAt: null, leaveAt: null, lungeAt: -1e9, flashAt: -1e9, knockAt: -1e9, knock: 0 };
          if (e.continuing) {
            setCaption(ko.hunting.packLeft(e.name, e.pack ?? 1));
            break;
          }
          pop(found ? S.camp.foundPop : e.great ? S.greatPop : e.chief ? S.chiefPop : S.encounterPop, found || e.amb ? pal.hpMid : pal.ivory);
          burst('dust', cx - 8, layout.hunter(0).y, 6, pal.ivory3);
          setCaption((e.pack ?? 1) > 1 ? ko.hunting.packStart(groupNames(e.name, e.others, e.pack!)) : S.encounter(e.name, e.amb, e.scout));
          pushLog(S.encounter(e.name, e.amb, e.scout));
          break;
        }
        case 'act': {
          const k = s.playing?.k ?? 1 / SPEED;
          if (e.i) {
            if (e.a === 'skill') {
              s.allyChargeStart[e.i] = now;
              s.allyCharge[e.i] = now + (e.s ?? 0) * k;
              s.allySkillId[e.i] = e.skillId;
              s.allySkillName[e.i] = e.skill;
              // Brief savor of the ally's locked Pre-Motion before System Assist
              slowBeat(220);
            }
            break;
          }
          s.act = {
            a: e.a,
            start: now,
            startup: (e.s ?? 0) * k,
            dur: e.d * k,
            skillId: e.skillId,
            skillName: e.skill,
          };
          if (e.a === 'skill') {
            if (e.skill) s.banner = { text: e.skill, at: now, color: pal.bronzeBright };
            // Let the trigger stance and weapon glow register before the high-speed assist
            slowBeat(260);
          }
          if (e.a === 'wait') float(S.waitPop, pal.steelBright, cx, 30, 12);
          break;
        }
        case 'wind': {
          const p = s.playing;
          const foe = s.monster?.name ?? '';
          // some of it is no blow on its way, and what it is can be seen without knowing its name (A89)
          const seen = e.sprung ? S.sprung(foe) : e.how === 'topple' ? S.lies(foe) : e.how === 'bound' ? S.hops(foe) : null;
          s.wind = e.how === 'topple' ? null : { start: now, ms: p?.durs[idx] || e.w * (p?.k ?? 1 / SPEED), tgt: e.tgt ?? 0, long: e.w >= 700 };
          if (seen) { setCaption(seen); pushLog(seen); }
          else if (e.ability || e.w >= 700) setCaption(S.wind(foe, e.ability));
          break;
        }
        case 'gone': {
          const line = S.gone(s.monster?.name ?? '');
          s.wind = null;
          if (s.monster) s.monster.leaveAt = now;
          float(S.gonePop, pal.steelBright, mx, 52);
          setCaption(line);
          pushLog(line);
          break;
        }
        case 'break':
          s.wind = null;
          if (s.monster) { s.monster.flashAt = now; s.monster.knockAt = now; s.monster.knock = KNOCK.break; }
          pop(S.breakPop, pal.bronzeBright);
          hitStop(120);
          shake(5);
          burst('spark', mx, layout.enemy(0).y - 23, 12, pal.bronzeBright, 1.3);
          pushLog(S.breakLog(who(e.by ?? 0), s.monster?.name ?? ''));
          break;
        case 'ally': {
          const al = s.allies[e.i - 1];
          if (!al) break;
          al.lungeAt = now;
          if(e.dmg>0) { s.slashAt=now; s.slashSkill=Boolean(e.skill); }
          if (s.monster) {
            s.monster.frac = e.m;
            if (e.dmg > 0) { s.monster.flashAt = now; s.monster.knockAt = now; s.monster.knock = e.skill ? KNOCK.ally.skill : KNOCK.ally.basic; s.monster.chipAt = now; }
          }
          if (e.dmg>0 && !e.skill) { hitStop(45); burst('spark',mx,layout.enemy(0).y-23,5,pal.ivory); }
          if (e.skill) {
            s.banner = { text: S.allySkill(al.name, e.skill), at: now, color: pal.steelBright };
            burst('spark', mx, layout.enemy(0).y - 23, 8, pal.steelBright, 1.2);
            if(e.dmg>0) { hitStop(100); slowBeat(140); shake(3); }
          }
          if (e.fx) { float(ko.kit.fx[e.fx], pal.bronzeBright, mx + 10, 50, 12); pushLog(S.fxLog(al.name, ko.kit.fx[e.fx])); }
          float(e.dmg > 0 ? wayDmg(e.way, e.dmg, e.i) : S.miss, e.dmg > 0 ? pal.steelBright : pal.ivory3, mx + 34, 104, e.skill ? 16 : 13);
          break;
        }
        case 'down': {
          const al = s.allies[e.i - 1];
          if (al) { al.down = true; al.hp = 0; pushLog(S.allyDown(al.name)); }
          break;
        }
        case 'strain':
        case 'regen': {
          const ally = s.allies[e.i - 1];
          if (ally) ally.down = e.h <= 0;
          const now0 = ally ? ally.hp : s.hp;
          // whoever rests recovers over the whole round, not in one leap at its start
          if (s.camp && e.k === 'regen' && !reduced && s.playing) s.rises[e.i] = { from: now0, to: e.h, at: now, ms: restRise(s.playing.bout, stage.boutMs) };
          else if (ally) { s.rises[e.i] = undefined; ally.hp = e.h; }
          else if (!e.i) setHp(e.h);
          if (e.k === 'regen' && (e.t % 1000 === 0 || e.gain >= 6)) {
            const at = hunterAt(e.i,now);
            // clear of the name over the head, which is lower while its owner sits
            float((e.relieved ? '교대 ' : e.potion ? '포션 ' : '') + '+' + e.gain, pal.hpHigh, at.x, at.y - (s.camp ? 42 : 63) * layout.scale - 22, 12, true);
          }
          break;
        }
        case 'aid':
          setHp(e.h);
          float(S.potion, pal.hpHigh, allyX(e.tgt ?? 0), 48);
          pushLog(S.aid(who(e.i)) + ' → ' + who(e.tgt ?? 0));
          break;
        case 'switch':
          slowBeat(e.cover?120:175);
          if (s.wind?.tgt === e.from) s.wind.tgt = e.to;
          if (s.monster?.target === e.from) s.monster.target = e.to;
          s.flankTargets = s.flankTargets.map(i => i === e.from ? e.to : i);
          pop(S.switchPop, e.cover ? pal.caution : pal.hpHigh);
          float(S.switchCall, pal.bronzeBright, (allyX(e.from) + allyX(e.to)) / 2, 30, 15);
          pushLog(e.prepared ? S.relay(who(e.from), who(e.to)) : e.cover ? S.coverLog(who(e.from), who(e.to)) : S.switchLog(who(e.from), who(e.to)));
          break;
        case 'dot':
          if (s.monster) { s.monster.frac = e.m; s.monster.chipAt = now; }
          float(`-${e.dmg}`, pal.caution, mx + 16, 96, 11);
          break;
        case 'read':
          float(S.read(e.n), pal.hpMid, e.who === 0 ? cx : allyX(e.who), 104);
          if (e.n >= 2) pushLog(S.readLog(who(e.who), e.skill, e.n));
          break;
        case 'hate':
          setHate((h) => (h ? { ...h, v: e.v } : h));
          break;
        case 'hit':
          if (isEcho(e)) pushLog(wayName(e.way!) + ' · ' + e.dmg);
          else if (!e.skill && e.patternKo) pushLog('기본 공격 · ' + e.patternKo + ' ' + e.dmg + (e.way ? ' · ' + wayName(e.way) : ''));
          s.charLungeAt = now; s.slashAt = now; s.slashSkill = Boolean(e.skill);
          comboHit();
          if (s.monster) {
            s.monster.frac = e.m;
            s.monster.flashAt = now;
            s.monster.knockAt = now;
            s.monster.knock = e.skill ? KNOCK.player.skill : KNOCK.player.basic;
            s.monster.chipAt = now;
          }
          if (e.skill) {
            s.flashAt = now;
            hitStop(135);
            slowBeat(160);
            shake(Math.min(8, 4 + e.dmg / 25));
            burst('spark', mx - 4, layout.enemy(0).y - 23, 14, pal.bronzeBright, 1.4);
            pushLog(S.skill(e.skill, e.dmg) + (e.patternKo ? ' · ' + e.patternKo : '') + (e.way ? ' · ' + wayName(e.way) : ''));
          } else {
            hitStop(55);
            burst('spark', mx - 4, layout.enemy(0).y - 23, 5, pal.ivory);
          }
          float(wayDmg(e.way, e.dmg), e.skill || e.way ? pal.bronzeBright : pal.ivory, mx - 8, 70, e.skill ? 24 : 16);
          if (e.sw) float(S.switchIn, pal.hpHigh, cx, 34, 12);
          if (e.fx) { float(ko.kit.fx[e.fx], pal.bronzeBright, mx + 10, 50, 12); pushLog(S.fxLog(S.me, ko.kit.fx[e.fx])); }
          // only once this account knows the affinity: the label never reveals anything new
          if (e.aff && !isEcho(e)) float(e.aff > 0 ? S.weak : S.resist, e.aff > 0 ? pal.bronzeBright : pal.ivory3, mx, 92);
          break;
        case 'wing': {
          const at = layout.enemy(e.side);
          burst('spark', at.x, at.y - 23, 5, pal.ivory);
          float(wayDmg(e.way, e.dmg, e.i), e.i ? pal.steelBright : pal.bronzeBright, at.x, at.y - 58 * layout.scale, 13, true);
          break;
        }
        case 'cut':
          if (!e.i) s.act = null;
          float(S.cut, pal.hpMid, (e.i ? allyX(e.i) : cx) - 26, 104, 14);
          if (!e.i) comboBreak();
          else {
            s.allyCharge[e.i] = 0;
            s.allyChargeStart[e.i] = 0;
            s.allySkillId[e.i] = undefined;
            s.allySkillName[e.i] = undefined;
          }
          pushLog(who(e.i ?? 0) + ' · ' + S.cutLog(e.skill));
          break;
        case 'miss':
          s.charLungeAt = now;
          float(S.miss, pal.ivory3, mx, 72);
          break;
        case 'mon': {
          if (e.res === 'counter') pushLog(S.vulnerable(who(e.tgt ?? 0), !!e.startup, e.dmg));
          if (s.monster) s.monster.target = e.tgt ?? 0;
          if (s.monster) s.monster.lungeAt = now;
          // the next blow of a row is on its way already
          if (!s.wind || s.wind.start < now) s.wind = null;
          setHp(e.h);
          if (e.tgt) {
            // aimed at a companion
            const al = s.allies[e.tgt - 1];
            const ax = allyX(e.tgt);
            if (al) { al.hp = e.ah ?? al.hp; if (e.dmg > 0) al.hurtAt = now; }
            float(e.dmg > 0 ? `-${e.dmg}` : S[e.res === 'dodge' ? 'dodge' : e.res === 'parry' ? 'parry' : 'evade'], e.dmg > 0 ? pal.hpMid : pal.steelBright, ax, 60);
            if (e.dmg > 0) shake(2);
            if (e.ability) float(e.ability, pal.caution, mx, 46);
            break;
          }
          const label = { evade: S.evade, parry: S.parry, dodge: S.dodge } as const;
          if (e.res === 'hit' || e.res === 'guard' || e.res === 'counter') {
            s.charHurtAt = now;
            s.knockAt = now;
            const heavy = e.dmg >= s.maxHp * 0.15 || e.res === 'counter';
            if (e.res !== 'guard') comboBreak();
            shake(heavy ? 6 : 3);
            hitStop(heavy ? 90 : 40);
            float(`-${e.dmg}`, pal.hpLow, cx, 62, heavy ? 22 : 16);
            if (e.res === 'guard') {
              float(S.guard, pal.steelBright, cx - 28, 88);
              burst('spark', cx + 12, layout.enemy(0).y - 23, 6, pal.steelBright);
            }
            if (e.res === 'counter') {
              float(e.startup ? S.startupHit : S.counter, pal.hpMid, cx - 28, 88);
            }
          } else {
            s.dodgeAt = now;
            if (e.res === 'dodge') pop(S.dodgePop, pal.steelBright);
            float(e.way ? `${wayName(e.way)} · ${label[e.res]}` : label[e.res], pal.steelBright, cx, 62, 15);
          }
          if (e.ability) {
            float(e.ability, pal.caution, mx, 46, 15);
            pushLog(S.ability(s.monster?.name ?? '', e.ability, e.res));
          }
          break;
        }
        case 'chest':
          setCaption(S.chest[e.how](e.nameKo));
          pushLog(S.chest[e.how](e.nameKo));
          if (e.how === 'call') { float(S.alarm, pal.caution, cx, 46); shake(3); }
          break;
        case 'sight':
          setCaption(S.sight(e.nameKo));
          pushLog(S.sight(e.nameKo));
          break;
        case 'howl':
          s.wind = null;
          float(S.howl, pal.caution, mx, 64);
          shake(3);
          pushLog(S.howl);
          break;
        case 'potion':
          setHp(e.h);
          float(S.potion, pal.hpHigh, cx, 46);
          pushLog(S.potion);
          break;
        case 'heal':
          setHp(e.h);
          float(S.levelUp, pal.bronzeBright, cx, 38, 20);
          pushLog(S.levelUp);
          break;
        case 'flee':
          float(e.ok ? S.fled : S.fleeFail, e.ok ? pal.steelBright : pal.caution, cx, 46);
          pushLog(e.ok ? S.fled : S.fleeFail);
          if (e.ok && s.monster) s.monster.leaveAt = now;
          break;
        case 'crystal':
          if (e.done) { s.gone = true; s.crystalAt = now; if (s.monster) s.monster.leaveAt = now; }
          float(e.done ? S.teleported : S.crystal, pal.bronzeBright, cx, 42);
          pushLog(e.done ? S.teleported : S.crystal);
          break;
        case 'kill': {
          if (e.h != null) setHp(e.h);
          if (e.effort) pushLog(ko.hunting.exertion(e.effort));
          const left = s.monster?.great;
          if (s.monster) s.monster.frac = 0;
          // a great beast is not slain in one meeting: it turns and goes, with one more wound
          if (s.monster && left) s.monster.leaveAt = now;
          else if (s.monster) {
            s.monster.dieAt = now;
            // the body shatters into shards
            burst('shard', mx + 6, layout.enemy(0).y - 23, 18, pal.ivory, 1);
            burst('shard', mx + 6, layout.enemy(0).y - 23, 8, pal.bronzeBright, 1.2);
          }
          s.wind = null;
          hitStop(140);
          shake(4);
          pop(left ? ko.beast.left : S.killPop, pal.bronzeBright);
          const loot = [e.col > 0 ? S.col(e.col) : null, ...e.drops].filter(Boolean).join(' · ');
          if (loot) float(loot, pal.bronzeBright, mx, 52);
          const over = (left ? S.drivenOff : S.killed)(s.monster?.name ?? '');
          setCaption(over);
          pushLog(`${over}${loot ? ` — ${loot}` : ''}`);
          break;
        }
        case 'dead':
          s.dead = true;
          shake(8);
          float(S.dead, pal.hpLow, cx, 40, 22);
          setCaption(S.dead);
          pushLog(S.dead);
          break;
        case 'reset':
          if (s.monster) s.monster.leaveAt = now;
          pushLog(S.reset);
          break;
        case 'avoid':
          if (e.ok) {
            const line = (e.ring ? S.ringLog : S.avoidedLog)(s.monster?.name ?? '');
            if (s.monster) s.monster.leaveAt = now + 400;
            float(e.ring ? S.ring : S.avoided, pal.steelBright, cx, 46);
            setCaption(line);
            pushLog(line);
          } else {
            float(S.spotted, pal.caution, cx, 46);
            pushLog(S.spottedLog(s.monster?.name ?? ''));
          }
          break;
      }
    };

    /* ---------------------------------------------------------------- drawing */

    /** game-style outlined text: the outline is the scene's text colour, so coloured fills read on any backdrop */
    const outlined = (text: string, x: number, y: number, fill: string, width: number) => outlinedText(ctx, text, x, y, fill, width, pal);

    const drawField = (now: number, running: boolean, phase: Phase) => {
      const dir = s.returning && !s.monster ? -1 : 1;
      const crowded = s.allies.length >= 3 || (s.monster?.pack ?? 0) > 3;
      const scale = layout.scale * (crowded ? 0.72 : 1);
      const clock = reduced ? 0 : now;
      const seat = seatAt(now);
      terrain(ctx, layout, s.scroll, s.camp ? 0 : dir);
      const jobs: { y: number; draw: () => void }[] = [];
      if (stage.landmark) {
        // what a great beast left here is passed on the way, and camp is made beside it
        const spot = s.camp ? { at: layout.point(0.34,-0.62), size: 1.25*seat.in } : landmarkSpot(layout, s.scroll);
        if (spot.size > 0.02) jobs.push({ y: spot.at.y, draw: () => drawLandmark(ctx, stage.landmark!, spot.at, spot.size*layout.scale, clock) });
      }
      // and so is what the towns have built (A85): one after the other, and round the camp
      stage.works?.forEach((look, i) => {
        const spot = s.camp ? { at: layout.point(-0.62-0.3*i,-0.7), size: seat.in } : landmarkSpot(layout, s.scroll + 700 + 420*i);
        if (spot.size > 0.02) jobs.push({ y: spot.at.y, draw: () => drawBuilt(ctx, look, spot.at.x, spot.at.y, spot.size*0.8*layout.scale) });
      });
      if (s.camp) {
        campLight(ctx, layout, s.camp, seat.in, W, SCENE_H);
        jobs.push(...campJobs(ctx, layout, stage.scene, s.camp, campSeat(layout, 0, s.allies.length + 1), scale, clock));
      }
      // Names and health stand over the figures, not between them. Where they would lie on one another, whoever watches is
      // told first which one they are, then what is fought, then who stands in front; the others keep their bar alone.
      const tags: Tag[] = [];
      const label = (at: {x:number; y:number}, name: string, fraction: number, enemy: boolean, charged: boolean, key: string, alpha = 1, tall = 1) => {
        const margin = crowded ? 18 : 39;
        tags.push({ key, name, fraction, enemy, charged, alpha, front: at.y, rank: key === ME ? 0 : key === 'foe0' ? 1 : 2,
          x: Math.min(W-margin,Math.max(margin,at.x)), y: Math.max(18, at.y - (enemy ? 53*tall : 63 - 21*seat.sit)*scale) });
      };
      const drawTags = () => {
        const size = W < 460 ? 10 : 12, width = Math.round(43*scale), taken: { x: number; y: number; w: number }[] = [];
        ctx.save(); ctx.font = `700 ${size}px ${pal.font}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
        tags.sort((a,b) => a.rank-b.rank || b.front-a.front);
        for (const t of tags) {
          const w = Math.max(width, Math.min(t.enemy?122:84, ctx.measureText(t.name).width))+4;
          if (t.name && taken.some((o) => Math.abs(o.x-t.x) < (o.w+w)/2 && Math.abs(o.y-t.y) < size+8)) s.crowdedAt[t.key] = now;
          // a name that has just been covered does not come and go with every step
          const since = now-(s.crowdedAt[t.key] ?? -1e9);
          if (t.rank && since >= 0 && since < NAME_BACK_MS) t.name = '';
          if (t.name) taken.push({ x: t.x, y: t.y, w });
        }
        for (const t of tags.reverse()) {
          const mine = t.key === ME;
          ctx.globalAlpha = t.alpha;
          ctx.fillStyle='#1d2e40'; ctx.fillRect(t.x-width/2-1,t.y-1,width+2,6);
          ctx.fillStyle=t.enemy?'#ff7770':hpColor(t.fraction); ctx.fillRect(t.x-width/2,t.y,width*Math.max(0,t.fraction),4);
          if(t.charged) { ctx.fillStyle='#a3f4ff'; ctx.fillRect(t.x-width/2,t.y+6,width,2); }
          if (!t.name) continue;
          ctx.strokeStyle='#142635'; ctx.lineWidth=mine && crowded ? 4 : 3;
          ctx.strokeText(t.name,t.x,t.y-5,t.enemy?122:84); ctx.fillStyle = mine && crowded ? '#ffcc4b' : '#fffdf3'; ctx.fillText(t.name,t.x,t.y-5,t.enemy?122:84);
        }
        ctx.restore();
      };
      const arc = (age:number) => dodgeArc(age, reduced);
      const relative=now-(s.playing?.start??now);
      const ranks=formation(now);
      const ground=(i:number)=>seated(ranks[i]?.at??layout.hunter(i),i,seat.in);
      const contact=(a:{x:number;y:number}, b:{x:number;y:number}, reach:number, clearance:number)=>contactPoint(a,b,reach,clearance,scale);
      const ring = (p:{ x:number; y:number }, color:string, radius:number) => {
        ctx.beginPath(); ctx.ellipse(p.x,p.y, radius*scale,radius*scale*0.43,0,0,Math.PI*2);
        ctx.fillStyle=color+'35'; ctx.fill(); ctx.lineWidth=1.7; ctx.strokeStyle=color; ctx.stroke();
      };
      const m = s.monster;
      /** whom a grip has hold of: nobody is pushed out of it */
      let gripped = -1;
      /** where the hunters are, wherever their places may be */
      const standing: { x: number; y: number }[] = [];
      if (m) {
        const age = now-m.enterAt;
        const entering = reduced ? 0 : 1-easeOut(age/340);
        const leaving = m.leaveAt === null ? 0 : Math.max(0,(now-m.leaveAt)/400);
        const fade = m.dieAt === null ? leaving : (now-m.dieAt)/DEATH_FADE_MS;
        if (fade>=1) s.monster = null;
        else {
          for (let i=0;i<m.pack;i++) {
            const wind = i === 0 ? s.wind : null;
            const stroke=activeStrike(s.playing?.motion.foes.get(i),relative);
            const pose=strikePose(stroke,relative);
            // each of its moves has a way of its own (A86); great beasts and sentinels keep theirs
            const doing = i || m.great || isSentinel(m.name) ? null : foeAt(s.playing?.moves ?? [],relative,reduced);
            const target = ground(doing?.move.target ?? stroke?.target ?? (i ? s.flankTargets[i] ?? 0 : m.target));
            const lunge = doing ? doing.pose.reach : reduced?0:pose.reach;
            const at = contact(layout.enemy(i),target,Math.min(1,lunge),CONTACT_CLEARANCE.monster!);
            if (doing) {
              const from=layout.enemy(i), d=Math.hypot(target.x-from.x,target.y-from.y)||1, past=Math.max(0,lunge-1), side=doing.pose.side*scale;
              at.x += (target.x-at.x)*past + side*(target.y-from.y)/d;
              at.y += (target.y-at.y)*past - side*(target.x-from.x)/d*0.6;
            }
            if ((doing?.move.how === 'wrap' || doing?.move.how === 'cling') && doing.move.after !== undefined) gripped = doing.move.target;
            const high = reduced ? 0 : doing ? doing.pose.lift : pose.lift*0.45;
            if(!i&&!reduced) { const r=recoil(now-m.knockAt); at.x+=m.knock*r*scale; at.y-=m.knock*r*scale*0.45; }
            at.x += (entering+leaving)*layout.rx*0.31;
            at.y -= (entering+leaving)*layout.ry*0.31;
            // a call is aimed at nobody
            if (wind && !(doing && AIMLESS.has(doing.move.how))) {
              const t = ground(wind.tgt);
              const progress = Math.min(1,(now-wind.start)/Math.max(1,wind.ms));
              ctx.save(); ctx.globalAlpha=0.16+progress*0.24; ctx.strokeStyle='#ff4c21';
              ctx.lineWidth=32*scale; ctx.beginPath(); ctx.moveTo(at.x,at.y); ctx.lineTo(t.x,t.y); ctx.stroke();ctx.restore();
              ring(t,'#ff5c20',25);
            }
            const grown = i ? 0 : grownBy(s.playing?.moves ?? [],relative);

            jobs.push({ y:at.y, draw:() => {
              ctx.save(); ctx.globalAlpha = 1-Math.max(0,fade);
              ring(at, '#fe7455', 25);
              const look = i ? m.others[i-1]?.sprite ?? m.sprite : m.sprite, head = headOf(look,doing?.pose.tell);
              const tall = m.great && !i ? GREAT_TAG : head/53*(m.chief && !i && head>53 ? CHIEF_SIZE : 1);
              drawFoe(ctx, at,i ? scale : m.great ? scale*GREAT_SIZE : m.chief ? scale*CHIEF_SIZE : scale, look,clock,!i && now-m.flashAt<110, entering>0 || (doing ? doing.pose.run : lunge>0.15),
                high, reduced?0:!i?recoil(now-m.knockAt):0,undefined,
                isSentinel(m.name) ? axePose(wind ? (now-wind.start)/Math.max(1,wind.ms) : 0,
                  stroke ? relative-stroke.at : undefined,!!stroke?.skill || !!wind?.long,reduced) : undefined, i ? undefined : m.variant, doing?.pose, grown);
              label({x:at.x,y:at.y-high*scale},i ? (crowded ? '' : m.others[i-1]?.name ?? '◆') : m.name, i ? 1 : m.frac,true,false,`foe${i}`,1-Math.max(0,fade),tall);
              if(wind) {
                const k=Math.min(1,(now-wind.start)/Math.max(1,wind.ms));
                ctx.fillStyle='#ffcd43'; ctx.fillRect(at.x-22*scale, at.y-(53*tall-6+high)*scale,44*scale*k,3);
              }
              ctx.restore();
            }});
            // what leaves its body lies over both of them
            if (doing) jobs.push({ y:Math.max(at.y,target.y)+0.5, draw:() => drawFoeMove(ctx,doing.move,relative,at,standing[doing.move.target] ?? target,scale,m.sprite,reduced) });
          }
        }
      }
      for (let i = 0; i <= s.allies.length; i++) {
        const a = s.allies[i-1];
        const from = ground(i);
        const stroke=activeStrike(s.playing?.motion.hunters[i],relative);
        const pose=strikePose(stroke,relative);
        const charge = i ? (s.allyCharge[i] ?? 0)>now : phase==='charge';
        const weapon=a?a.weapon??stage.weapon:s.weapon;
        // Sword Skill Pre-Motion: skill-specific stance + Cardinal System weapon glow (presentation only)
        let prep = null as ReturnType<typeof sampleHunterPrepVisual>;
        if (charge && !reduced && !(a?.down ?? s.dead)) {
          if (i) {
            const start = s.allyChargeStart[i] ?? now;
            const until = s.allyCharge[i] ?? now;
            const progress = (now - start) / Math.max(1, until - start);
            prep = sampleHunterPrepVisual(s.allySkillId[i], s.allySkillName[i], weapon, progress, now);
          } else if (s.act && s.act.a === 'skill') {
            const startup = Math.max(1, s.act.startup);
            prep = sampleHunterPrepVisual(s.act.skillId, s.act.skillName, weapon, (now - s.act.start) / startup, now);
          } else {
            // charge flag without act payload — still show recognizable skill glow/stance for the weapon
            prep = sampleHunterPrepVisual(undefined, undefined, weapon, 0.65, now);
          }
        }
        // Pre-motion is planted; execution is the dash. The stance holds until the stroke's dash begins (the startup's
        // last beat), then the hunter drives in, rather than staying planted through the dash and arriving at contact.
        if (prep && stroke?.skill && relative >= stroke.dash) prep = null;
        // While locked in Pre-Motion, stay planted — do not blend strike dash lean into the trigger stance
        const lunge = prep || reduced || !m || a?.down || (!i && s.dead) ? 0 : pose.reach;
        const at = contact(from,layout.enemy(0),lunge,clearanceFor(weapon));
        const lift = prep || reduced || !m || a?.down || (!i && s.dead) ? 0 : Math.max(pose.lift, ranks[i]?.lift ?? 0);
        if(a&&!reduced&&gripped!==i) { const r=recoil(now-a.hurtAt); at.x-=HURT_RECOIL.back*r*scale; at.y+=HURT_RECOIL.down*r*scale; }
        if (!i) {
          at.x -= (arc(now-s.dodgeAt)*DODGE_STEP.back + (reduced||!gripped?0:recoil(now-s.knockAt))*17)*scale;
          at.y += arc(now-s.dodgeAt)*DODGE_STEP.down*scale;
        }
        standing[i] = at;
        const hp = a ? a.hp / Math.max(1,a.maxHp) : s.hp / Math.max(1,s.maxHp);
        const ringColor = prep && prep.glow > 0.05 ? prep.glowColor : charge ? '#8bf7ff' : i ? '#c6efff' : '#ffcc4b';
        jobs.push({ y:at.y, draw:() => {
          if (!i && s.gone) return;
          ring(at, ringColor, 19);
          const motion = reduced || a?.down || (!i&&s.dead)
            ? undefined
            : prep
              ? { reach: 0, lift: 0, swing: 0, lean: prep.lean, squash: 0.04 * prep.progress, trail: 0 }
              : { ...(m ? pose : { reach: 0, lift: 0, swing: 0, lean: 0, squash: 0, trail: 0 }), lift: m ? lift : 0 };
          // A short directional smear belongs to the dash, not the retreat.
          if(!reduced && !prep && pose.trail>0 && lunge>0) {
            const dx=layout.enemy(0).x-from.x,dy=layout.enemy(0).y-from.y;
            const d=Math.hypot(dx,dy)||1;
            drawDashTrail(ctx,at,dx/d,dy/d,pose.trail,Boolean(stroke?.skill),scale);
          }
          const look = a ? lookFor(a.name) : 0;
          const technique = stroke?.skillId ?? prep?.skillId;
          const target = m ? layout.enemy(0) : s.camp ? campFocus(layout,i,s.allies.length+1,s.camp) : null;
          const yaw = target ? Math.atan2(target.x-from.x,(target.y-from.y)/.6) : (dir===1?2.1:2.1-Math.PI);
          drawRig(ctx,at,scale,{ ...(a ? defaultOutfit(look) : outfit ?? defaultOutfit(0)), look, yaw, weapon: s.camp ? null : weapon,
            time:clock, running, hurt:now-(a?.hurtAt ?? s.charHurtAt)<130, charge, down:a?.down ?? s.dead,
            sit:a?.down ?? s.dead ? 0 : seat.sit, motion, prep, reduced, combat:!!m, phaseOffset:i*2.4,
            action:stroke && !reduced && !(a?.down ?? s.dead) ? attackCycle(stroke,relative) : undefined,
            style:(stroke?.skill || prep) && technique ? skillSpace(technique).motion : null });
          label({x:at.x,y:at.y-lift*scale},a?.name ?? S.me,hp,false,charge,i ? `ally${i}` : ME);
        }});
      }
      jobs.sort((a,b) => a.y-b.y).forEach((j)=>j.draw());
      drawTags();
      if (m) drawSlashArc(ctx, layout.enemy(0), now-s.slashAt, s.slashSkill, scale, SLASH_MS);
      ctx.save(); ctx.font=`600 12px ${pal.font}`;ctx.textAlign='left';
      // the sign in the corner: where they are going, or that they are not going anywhere
      const sign = s.camp ? S.camp.sign[s.camp.settling ? 'settling' : s.camp.why] : dir===1 ? ko.hunting.forward : ko.hunting.back;
      ctx.fillStyle='#183546cc'; ctx.fillRect(10,SCENE_H-33,s.camp?Math.ceil(ctx.measureText(sign).width)+41:101,23);
      ctx.fillStyle='#ffcb54';
      if (s.camp) {
        ctx.beginPath(); ctx.moveTo(18,SCENE_H-16); ctx.lineTo(25,SCENE_H-28); ctx.lineTo(32,SCENE_H-16); ctx.closePath(); ctx.fill();
      } else ctx.fillText(dir===1?'↗':'↙',18,SCENE_H-17);
      ctx.fillStyle='#fff';ctx.fillText(sign,39,SCENE_H-17);
      if (m) {
        ctx.textAlign='right'; ctx.fillStyle='#183546df';ctx.fillRect(W-136,SCENE_H-33,126,23);
        ctx.fillStyle='#fff'; ctx.fillText((m.pack>1 ? (s.allies.length ? ko.hunting.pack : ko.hunting.surrounded)+' ×'+m.pack+'  ' : '')+'Lv. '+m.level.toFixed(2), W-18, SCENE_H-17);
      }
      ctx.restore();
    };

    const drawParticles = (now: number) => {
      s.particles = s.particles.filter((p) => now - p.born < p.life);
      for (const p of s.particles) {
        const age = now - p.born;
        const k = age / p.life;
        const x = p.x + p.vx * age;
        const y = p.y + p.vy * age + (p.kind === 'shard' ? 0.0004 * age * age : 0);
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        if (p.kind === 'spark') {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - p.vx * p.size * 6, y - p.vy * p.size * 6);
          ctx.stroke();
        } else if (p.kind === 'shard') {
          ctx.translate(x, y);
          ctx.rotate(p.rot + p.vr * age);
          ctx.beginPath();
          ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.8, p.size * 0.6); ctx.lineTo(-p.size * 0.7, p.size * 0.5);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, p.size * (1 + k), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const drawFloaters = (now: number) => {
      s.floaters = s.floaters.filter((f) => now - f.born < FLOAT_MS);
      // numbers pop in large, settle, then rise and fade
      for (const f of s.floaters) drawFloater(ctx, f.text, f.x, f.y, now - f.born, f.color, f.size, pal.font, pal, reduced, FLOAT_MS);
    };

    /** HUD over the scene: Sword Skill name banner, callout pop, combo counter, low-HP edge */
    const drawHud = (now: number) => {
      const b = s.banner;
      if (b && now - b.at < 900) {
        const k = (now - b.at) / 900;
        const slide = reduced ? 0 : (1 - easeOut((now - b.at) / 160)) * -10;
        ctx.save();
        ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
        ctx.font = `800 20px ${pal.font}`;
        ctx.textAlign = 'left';
        outlined(b.text, 14 + slide, 30, b.color, 3);
        ctx.fillStyle = b.color;
        const tw = ctx.measureText(b.text).width;
        ctx.fillRect(14 + slide, 36, tw * easeOut((now - b.at) / 220), 3);
        ctx.restore();
      }
      const p = s.pop;
      if (p && now - p.at < 650) {
        const age = now - p.at;
        const scale = reduced ? 1 : 1 + 0.5 * Math.max(0, 1 - age / 120);
        ctx.save();
        ctx.globalAlpha = age > 450 ? (650 - age) / 200 : 1;
        ctx.font = `800 ${Math.round(24 * scale)}px ${pal.font}`;
        ctx.textAlign = 'center';
        outlined(p.text, W / 2, 64, p.color, 3.5);
        ctx.restore();
      }
      if (s.combo >= 2 && now - s.comboAt < 2200) {
        const age = now - s.comboAt;
        const scale = reduced ? 1 : 1 + 0.35 * Math.max(0, 1 - age / 140);
        ctx.save();
        ctx.globalAlpha = age > 1700 ? (2200 - age) / 500 : 1;
        ctx.font = `800 ${Math.round(22 * scale)}px ${pal.font}`;
        ctx.textAlign = 'right';
        outlined(S.combo(s.combo), W - 14, 32, s.combo >= 5 ? pal.bronzeBright : pal.ivory, 3);
        ctx.restore();
      }
      // danger edge at 25 % HP or less (pulses unless reduced motion)
      const frac = s.hp / Math.max(1, s.maxHp);
      if (!s.dead && frac <= 0.25 && (s.monster || s.playing)) {
        ctx.save();
        ctx.globalAlpha = reduced ? 0.7 : 0.45 + 0.35 * Math.sin(now / 160);
        ctx.strokeStyle = pal.hpLow;
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, W - 6, SCENE_H - 6);
        ctx.restore();
      }
      // Sword Skill impact flash (brief, light)
      if (!reduced && now - s.flashAt < 70) {
        ctx.save();
        ctx.globalAlpha = 0.18 * (1 - (now - s.flashAt) / 70);
        ctx.fillStyle = pal.ivory;
        ctx.fillRect(0, 0, W, SCENE_H);
        ctx.restore();
      }
    };

    /**
     * Battle timeline under the scene: one lane per side on a shared clock, from a moment ago to a few seconds ahead
     * (the replay already holds the settled future of this bout). Both sides act on their own cycles, so blocks overlap.
     */
    const drawLanes = (now: number) => {
      if (glance) return;
      const top = SCENE_H;
      const n = lanes();
      ctx.fillStyle = pal.hpRecess;
      ctx.fillRect(0, top, W, H - top);
      const labelW = s.allies.length ? 76 : 44;
      const x0 = labelW;
      const x1 = W - 8;
      const span = PAST_MS + AHEAD_MS;
      const X = (t: number) => x0 + ((x1 - x0) * (t - (now - PAST_MS))) / span;
      const rowY = (r: number) => top + LANES_PAD + r * LANE_H;
      const names = s.laneLabels.length === n ? s.laneLabels : [S.lanes.me, S.lanes.foe, ...s.allies.map((a) => a.name)];
      /** hunter index → lane: the character first, the monster second, then each companion */
      const rowOf = (i: number) => (i === 0 ? 0 : 1 + i);
      ctx.font = `600 11px ${pal.font}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      names.forEach((label, r) => {
        let text = label;
        while (text.length > 1 && ctx.measureText(text).width > labelW - 12) text = text.slice(0, -1);
        ctx.fillStyle = r === 1 ? pal.hudSecondary : pal.hudText;
        ctx.fillText(text === label ? label : `${text.slice(0, -1)}…`, 8, rowY(r) + LANE_H / 2);
        ctx.fillStyle = pal.hudText;
        ctx.globalAlpha = 0.08;
        ctx.fillRect(x0, rowY(r) + 1, x1 - x0, LANE_H - 2);
        ctx.globalAlpha = 1;
      });
      ctx.textBaseline = 'alphabetic';
      const box = (r: number, a: number, b: number, color: string, h = LANE_H - 4, alpha = 1) => {
        const xa = Math.max(x0, X(a));
        const xb = Math.min(x1, X(b));
        if (xb <= x0 || xa >= x1 || xb <= xa) return;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillRect(xa, rowY(r) + (LANE_H - h) / 2, Math.max(2, xb - xa), h);
        ctx.globalAlpha = 1;
      };
      const tick = (r: number, at: number, color: string, w = 2) => box(r, at, at + (w * span) / (x1 - x0), color, LANE_H - 2);
      const p = s.playing;
      if (p) {
        p.bout.ev.forEach((e, i) => {
          const at = p.start + p.times[i]!;
          if (at > now + AHEAD_MS || at < now - PAST_MS - 4000) return;
          const ally = 'i' in e && typeof e.i === 'number' && e.i > 0;
          switch (e.k) {
            case 'act': {
              const r = ally ? rowOf(e.i!) : 0;
              if (r >= n) break;
              const startup = (e.s ?? 0) * p.k;
              const dur = e.d * p.k;
              if (e.a === 'skill') {
                box(r, at, at + startup, pal.sun);
                box(r, at + startup, at + dur, pal.steel, LANE_H - 8);
              } else if (e.a === 'wait') box(r, at, at + dur, pal.steelBright, LANE_H - 6, 0.6);
              else {
                box(r, at, at + 90, pal.hudText);
                box(r, at + 90, at + dur, pal.hudSecondary, 2, 0.5);
              }
              break;
            }
            case 'hit':
              tick(0, at, e.skill ? pal.bronzeBright : pal.hpHigh, e.skill ? 4 : 2);
              if (e.fx) tick(1, at, pal.bronzeBright, 2);
              break;
            case 'dot': tick(1, at, pal.caution, 2); break;
            case 'switch': {
              // a connector between the two hunters' lanes at the moment of the hand-over
              const xa = X(at);
              if (xa < x0 || xa > x1) break;
              const ra = rowOf(e.from);
              const rb = rowOf(e.to);
              const y0 = rowY(Math.min(ra, rb)) + LANE_H / 2;
              const y1 = rowY(Math.max(ra, rb)) + LANE_H / 2;
              ctx.fillStyle = e.cover ? pal.caution : pal.hpHigh;
              ctx.fillRect(xa - 1, y0, 2, y1 - y0);
              ctx.fillRect(xa - 3, y0 - 3, 6, 6);
              ctx.fillRect(xa - 3, y1 - 3, 6, 6);
              break;
            }
            case 'miss': if (!ally) tick(0, at, pal.hudSecondary); break;
            case 'cut': tick(ally ? rowOf(e.i!) : 0, at, pal.hpMid, 4); break;
            case 'ally': if (rowOf(e.i) < n) tick(rowOf(e.i), at, e.dmg > 0 ? pal.hpHigh : pal.hudSecondary, e.skill ? 4 : 2); break;
            case 'wind': box(1, at, at + (p.durs[i] || e.w * p.k), e.w >= 700 ? pal.hpMid : pal.hudSecondary, LANE_H - 6, 0.85); break;
            case 'mon': {
              const bad = e.res === 'hit' || e.res === 'counter';
              tick(1, at, bad ? pal.hpLow : e.res === 'guard' ? pal.steel : pal.steelBright, 4);
              break;
            }
            case 'break': tick(1, at, pal.bronzeBright, 5); break;
          }
        });
      }
      // the past is dimmed; the now-line is the playback position
      const nowX = X(now);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = pal.hpRecess;
      ctx.fillRect(x0, top, nowX - x0, H - top);
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.sun;
      ctx.fillRect(nowX - 1, top + 2, 2, H - top - 4);
    };

    /* ---------------------------------------------------------------- loop */
    let raf = 0;
    const frame = (real: number) => {
      const previous=s.lastFrame||real-16;
      const dt=Math.min(100,real-previous);
      s.lastFrame=real;
      // The replay clock, lanes and poses share one timebase. Do not advance through a fresh impact.
      const before=s.clk;
      s.clk = preview ? preview.current : s.clk + playbackDelta(previous,real,s.freezeUntil,s.slowUntil,reduced);
      let now=s.clk;

      // Preview scrubbing (Combat Lab): when the clock jumps backward, rebuild the bout so charge/prep state matches `now`
      if (preview && s.playing && now + 1 < before) {
        const bout = s.playing.bout;
        s.playing = scheduleBout(bout, stage.boutMs, 0);
        s.monster = null;
        s.particles = [];
        s.floaters = [];
        s.rises = [];
        s.wind = null;
        s.banner = null;
        s.pop = null;
        s.act = null;
        s.allyCharge = [];
        s.allyChargeStart = [];
        s.allySkillId = [];
        s.allySkillName = [];
        s.slowUntil = 0;
        s.freezeUntil = 0;
        s.dead = false;
        s.gone = false;
        s.charHurtAt = s.knockAt = s.dodgeAt = s.slashAt = -1e9;
        s.hp = bout.h0;
        s.maxHp = bout.maxHp;
        s.chip = bout.h0 / Math.max(1, bout.maxHp);
        const party = bout.party ?? [];
        s.allies = party.map((c) => ({ weapon: c.weapon ?? c.timeline?.weapon, name: c.name, role: c.role, hp: c.hp, maxHp: c.maxHp, down: c.hp <= 0, lungeAt: -1e9, hurtAt: -1e9 }));
        openCamp(bout, 0, true);
      }

      // advance playback
      if (!s.playing || (now >= s.playing.end && s.queue.length > 0) || (s.playing.bout.ev.length === 0 && s.queue.length > 0)) {
        const next = s.queue.shift();
        if (next) {
          const first = !s.playing, mending = s.rises, wasHp = s.hp, wasAllies = s.allies;
          s.playing = scheduleBout(next, stage.boutMs, preview ? 0 : now);
          if (counts) watched.reach(next.at);
          s.rises = [];
          s.wind = null;
          s.act=null; s.allyCharge=[]; s.allyChargeStart=[]; s.allySkillId=[]; s.allySkillName=[]; s.slowUntil=0; s.freezeUntil=0;
          s.charHurtAt=s.knockAt=s.dodgeAt=s.slashAt=-1e9;
          s.maxHp = next.maxHp;
          if (!s.dead) { s.hp = next.h0; s.chip = next.h0 / Math.max(1, next.maxHp); }
          const party = next.party ?? [];
          const lanesBefore = lanes();
          s.allies = party.map((c) => ({ weapon: c.weapon ?? c.timeline?.weapon, name: c.name, role: c.role, hp: c.hp, maxHp: c.maxHp, down: c.hp <= 0, lungeAt: -1e9, hurtAt: -1e9 }));
          s.laneLabels = [
            next.me && party.length ? `${S.lanes.me}·${positionFor(next.me.position).nameKo}` : S.lanes.me,
            S.lanes.foe,
            ...party.map((c) => (c.position ? `${c.name}·${positionFor(c.position).nameKo}` : c.name)),
          ];
          openCamp(next, s.playing.start, first);
          // From one round of a rest into the next, HP goes on rising from where the bar stands.
          if (s.camp && !first && !reduced) {
            if (mending[0]) { s.hp = Math.min(wasHp, next.h0); s.chip = s.hp / Math.max(1, s.maxHp); }
            s.allies.forEach((al, i) => { if (mending[i + 1]) al.hp = Math.min(wasAllies[i]?.hp ?? al.hp, al.hp); });
          }
          if (lanes() !== lanesBefore) resize();
          setHate(party.length ? { names: [S.me, ...party.map((c) => c.name)], v: [0, ...party.map(() => 0)] } : null);
          if (next.ev.length === 0) setCaption(next.phase === 'returning' ? s.idle : CAPTION[next.phase]);
        }
      }
      const p = s.playing;
      if (p) {
        while (p.next < p.bout.ev.length && now - p.start >= p.times[p.next]!) {
          const at=p.start+p.times[p.next]!;
          const oldFreeze=s.freezeUntil,oldSlow=s.slowUntil;
          s.clk=at;
          // Process all simultaneous results together (hit, switch, death etc.), never a later beat.
          do {
            apply(p.bout.ev[p.next]!,p.next,at);
            if (counts && p.bout.ev[p.next]!.k === 'kill') watched.reach(p.bout.at, p.bout.ev[p.next]!.t);
            p.next++;
          } while(p.next<p.bout.ev.length && p.start+p.times[p.next]! === at);
          tell.current?.(p.bout.ev[p.next-1]!.t);
          if(!preview && (s.freezeUntil>oldFreeze||s.slowUntil>oldSlow)) { now=s.clk=Math.max(before,at); break; }
          s.clk=now;
        }
        if (s.camp && now >= s.camp.until) { pushLog(S.camp.over); setCamp(null, now); }
        if (p.next >= p.bout.ev.length && now >= p.end && !s.monster && !s.dead && !s.gone && !s.camp) {
          setCaption(s.idle);
        }
        s.rises.forEach((r, i) => {
          if (!r) return;
          const hp = r.from + (r.to - r.from) * Math.min(1, (now - r.at) / r.ms), al = s.allies[i - 1];
          if (al) al.hp = hp;
          else if (!i) { s.hp = hp; s.chip = hp / Math.max(1, s.maxHp); }
        });
      }

      // the character's current action phase: a technique's startup (charging) and post-motion (stiff), or a hold
      const act = s.act && now < s.act.start + s.act.dur ? s.act : null;
      const phase: Phase = !act ? 'ready' : act.a === 'wait' ? 'hold'
        : act.a === 'skill' ? (now < act.start + act.startup ? 'charge' : 'stiff') : 'ready';
      const running = !s.monster && !s.dead && !s.gone && !s.camp && !(tell.current && p && now >= p.end);
      if (running && !reduced && !preview) {
        s.scroll += dt * 0.14 * (s.returning ? -1 : 1);
        if (Math.random() < dt / 140) burst('dust', charX() - 8 * (s.returning ? -1 : 1), layout.hunter(0).y - 2, 1, pal.ruleStrong);
      }
      if (s.chip > s.hp / Math.max(1, s.maxHp) && now - s.chipAt > 800) s.chip = s.hp / Math.max(1, s.maxHp);

      if (s.visible || preview) {
        ctx.save();
        const shakeAge = real - s.shakeAt;
        if (!reduced && shakeAge < 200) {
          const m = s.shakeMag * (1 - shakeAge / 200);
          ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
        }
        drawField(now, running, phase);
        drawParticles(now);
        drawFloaters(now);
        ctx.restore();
        drawHud(now);
        drawLanes(now);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('resize', resize); };
  }, [stage.boutMs, stage.scene, stage.landmark, preview, glance, outfit?.armor, outfit?.cape, outfit?.stance]);

  return (
    <figure className="stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={`${ko.hunting.stage.label(areaName)} — ${caption}`} />
      {!onTell && <figcaption className="stage-caption">
        <span className="stage-now">{caption}</span>
        {!glance && <span className="faint stage-note">{ko.hunting.stage.replayNote}</span>}
      </figcaption>}
      {/* on the ground they stay between fights: what lies below, the recall too, must not move under the hand */}
      {!glance && hate && (phase === 'hunting' || hate.v.some((x) => x > 0)) && <HateBars names={hate.names} values={hate.v} />}
      {/* history below the caption; the newest line is already the caption, so it is not repeated */}
      {!glance && log.filter((l, i) => !(i === 0 && l === caption)).length > 0 && (
        <ol className="stage-log" aria-label={ko.hunting.stage.logLabel}>
          {log.filter((l, i) => !(i === 0 && l === caption)).slice(0, 3).map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
        </ol>
      )}
    </figure>
  );
}

/**
 * Hate per hunter in the fight being replayed. The monster aims its next attack at the top one (marked with an icon and
 * text, not colour alone).
 */
function HateBars({ names, values }: { names: string[]; values: number[] }) {
  const max = Math.max(1, ...values);
  const top = values.indexOf(Math.max(...values));
  return (
    <div className="hate" aria-label={ko.hunting.stage.hate}>
      <span className="hate-title">{ko.hunting.stage.hate}</span>
      <ul className="hate-list">
        {names.map((n, i) => (
          <li key={n + i} className="hate-row" data-top={i === top && values[i]! > 0 ? '' : undefined}>
            <span className="hate-name">{n}</span>
            <span className="hate-bar" aria-hidden="true"><span style={{ width: `${(values[i]! / max) * 100}%` }} /></span>
            <span className="hate-val num">{values[i]}</span>
            {i === top && values[i]! > 0 && (
              <span className="hate-top"><Crosshair aria-hidden="true" strokeWidth={1.75} />{ko.hunting.stage.hateTop}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

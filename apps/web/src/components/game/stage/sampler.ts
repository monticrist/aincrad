import type { BattleFrame, BattleFrameUnit, BattlePhase, BattleUnitView, WeaponType } from '@aincrad/shared';
import {
  attackCycle, BIND, bindLeap, BOSS_BLOW, bossCastLight, throwArc, boundArc, clearanceFor, CONTACT_CLEARANCE, contactPoint, dodgeArc, exchangeEase, KNOCK, recoil, strikePose, strokeAround, withTechnique, type Pose, type Strike,
} from '../combatMotion.ts';
import { latestAt, type MotionScript, type ScriptAction, type ScriptReaction } from './motionScript.ts';
import { defaultOutfit, lookFor, type Outfit } from '../hunterRig.ts';
import { ACTOR_PX_PER_SCALE } from './projection.ts';
import { skillSpace, type SkillMotionKind } from '@aincrad/game-data/public';
import { sampleHunterPrepVisual, type HunterPrepVisual } from '../swordSkillPrep.ts';
import { axePose, isSentinel } from '../sentinel.ts';

/**
 * Common rendering interface: one presentation record per combatant at a (fractional) tick.
 *
 * Position, facing, phase and HP are the authoritative frame values, interpolated between the 2-tick frames as the
 * tactical map does. Everything else is presentation derived from events at or before the sampled time, through the
 * hunting stage's own choreography definitions (`combatMotion`: stroke timing, strike curve, weapon contact
 * clearance, exchange easing, dodge arc, recoil, knockback). Sampling is pure: the same inputs give the same frame,
 * so scrubbing, replays and live playback agree.
 */
export interface StageActor {
  id: string;
  side: 'ally' | 'enemy';
  name: string;
  role: BattleUnitView['role'];
  partyId: string | null;
  isMe: boolean;
  weapon: WeaponType | null;
  sprite: NonNullable<BattleUnitView['sprite']>;
  boss: boolean;
  sentinel?: ReturnType<typeof axePose>;
  /** the body radius on the ground (m) when the server sends it: footprint and ground rings are drawn at this size */
  body: number | null;
  /** coat/hair index for the shared renderer (stable per party member) */
  look: number;
  outfit?: Outfit;
  reduced?: boolean;
  /** authoritative ground position (m) */
  x: number;
  y: number;
  /** authoritative facing (rad) */
  facing: number;
  phase: BattlePhase;
  hpFrac: number;
  /** shared strike curve, or null when not acting */
  pose: Pose | null;
  /** presentation dash toward `toward` (m): stops at the weapon's contact clearance, returns to zero after the stroke */
  lunge: number;
  toward: { x: number; y: number } | null;
  /** the current stroke is a Sword Skill */
  skillStroke: boolean;
  /** enemy wind-up 0..1 (grows from the visible wind-up start; its resolve time is not known) */
  windup: number;
  /** Sword Skill preparation: blade light */
  charge: boolean;
  /**
   * combat-1.8 held Sword Skill stage: pre-motion (stance forming), armed (held, waiting for its moment), committed
   * (lunge, execution, contact, post-motion), or a preparation just given up (disengaging); null on older rules
   */
  assault: 'pre' | 'armed' | 'committed' | 'release' | null;
  /** the technique's own Pre-Motion stance and glow while preparing or holding it */
  prep: HunterPrepVisual | null;
  /** how the current Sword Skill moves (its trail and slash): thrust, horizontal, vertical, diagonal, rotation, lunge */
  motionKind: SkillMotionKind | null;
  /** hit reaction 0..1 and where the blow came from */
  recoil: number;
  from: { x: number; y: number } | null;
  /** knockback of a struck monster at renderer scale 1 (px), shared `KNOCK` values */
  knock: number;
  hurt: boolean;
  guard: boolean;
  flash: boolean;
  /** evasion backstep arc 0..1 (shared `dodgeArc`), away from `from` */
  dodge: number;
  /** lift (px at scale 1) of a Switch-in burst (shared `exchangeEase`) */
  exchangeLift: number;
  /** combat-1.9: a boss's blow just landed on this fighter: its light 0..1 and its hop (px at scale 1) */
  glow: number;
  hop: number;
  /** its blade is meeting a boss's blow now (clash, defensive clash, parry): drive 0..1 and whether it held fully */
  bind: number;
  bindFull: boolean;
  /** combat-1.9: a boss's technique: its light 0..1 (wind-up to strike) and its weapon's gleam at the strike 0..1 */
  castLight: number;
  castGleam: number;
  moving: boolean;
  action?: ReturnType<typeof attackCycle>;
  travel?: number;
  direction?: {dx:number;dy:number};
  phaseOffset?: number;
  down: boolean;
  /** ms since the observable `down` event (null while standing) */
  downAge: number | null;
  /** visible name of the Sword Skill being prepared or just landed, for its short callout */
  callout: string | null;
  /** cancelled preparation (prep outcome C): pose collapses */
  cancelled: boolean;
  /** R1.7: blade held across, waiting to parry a boss blow (combat-1.0 parry stance) */
  parryStance: boolean;
  /** R1.7 boss state the viewer can see: reeling after a cooperative parry (counter window), a flinch or a major
   *  stagger, and ms since it began. It lasts until that boss is next seen to act; its true length is not sent. */
  reel: 'reeling' | 'flinch' | 'major' | 'broken' | null;
  reelAge: number;
}

/** A dash never covers more than this. */
export const MAX_LUNGE_M = 1.2;
/** Contact is only drawn when the engine resolved the blow within this distance (m, centre to centre); a support
 *  striking from its 6 m stand-off does not dash: nothing is invented. */
export const MELEE_DRAW_M = 2.9;
const WINDUP_MS = 420;
/** Extra half-width (px at renderer scale 1) of the boss body over an ordinary monster's at its drawn scale. */
export const BOSS_BODY_PX = 26;

type FrameState = { x: number; y: number; hp: number; ph: BattlePhase; facing: number; moving: boolean;
  travel?: number; direction?: {dx:number;dy:number} };

// Metres along the recorded path. Cached by frame sequence so seeking and slow motion
// give the same footfall. A switch or knockback must not turn into a flurry of steps.
const paths = new WeakMap<BattleFrame[], Map<string, number>[]>();
function distances(frames: BattleFrame[], index: number) {
  let path = paths.get(frames);
  if (!path) paths.set(frames, path = []);
  while (path.length <= index) {
    const i = path.length;
    const prior = new Map(frames[i-1]?.u.map(u=>[u[0],u]));
    const totals = new Map<string, number>();
    for (const [id,x,y] of frames[i]!.u) {
      const p = prior.get(id);
      const step = p ? Math.min(1.35, Math.hypot(x-p[1],y-p[2])/10) : 0;
      totals.set(id, (path[i-1]?.get(id) ?? 0) + step);
    }
    path.push(totals);
  }
  return path[index]!;
}

/**
 * Unit state at a fractional tick from frames sorted by t (binary search; frames every 2 ticks). `ease(id, t0, t1)`
 * may reshape the in-between path of one unit (a Switch-in burst); positions at frame ticks are never changed.
 */
export function frameStateAt(frames: BattleFrame[], tick: number, ease?: (id: string, t0: number, t1: number) => ((k: number) => number) | null): Map<string, FrameState> {
  const out = new Map<string, FrameState>();
  if (frames.length === 0) return out;
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (frames[mid]!.t <= tick) lo = mid + 1; else hi = mid; }
  const a = frames[Math.max(0, lo - 1)]!;
  const b = frames[Math.min(frames.length - 1, lo)]!;
  const k = b.t === a.t ? 0 : Math.min(1, Math.max(0, (tick - a.t) / (b.t - a.t)));
  const bm = new Map(b.u.map((u) => [u[0], u]));
  const distance = distances(frames, Math.max(0, lo-1));
  for (const ua of a.u) {
    const ub: BattleFrameUnit = bm.get(ua[0]) ?? ua;
    const moved = Math.abs(ub[1] - ua[1]) + Math.abs(ub[2] - ua[2]) > 0.5;
    const kk = ease?.(ua[0], a.t, b.t)?.(k) ?? k;
    out.set(ua[0], {
      x: (ua[1] + (ub[1] - ua[1]) * kk) / 10, y: (ua[2] + (ub[2] - ua[2]) * kk) / 10, hp: ua[3], ph: ua[4], facing: (ua[5] / 100) + kk * Math.atan2(Math.sin((ub[5]-ua[5])/100), Math.cos((ub[5]-ua[5])/100)),
      moving: moved,
      travel: (distance.get(ua[0]) ?? 0) + kk * Math.min(1.35, Math.hypot(ub[1]-ua[1],ub[2]-ua[2])/10),
      direction: moved ? {dx:ub[1]-ua[1],dy:ub[2]-ua[2]} : undefined,
    });
  }
  for (const ub of b.u) if (!out.has(ub[0])) out.set(ub[0], { x: ub[1] / 10, y: ub[2] / 10, hp: ub[3], ph: ub[4], facing: ub[5] / 100, moving: false });
  return out;
}

/** The shared stroke for an action, using only what is known at `now`. */
export function strokeFor(a: ScriptAction, now: number, nextStart: number | null): Strike | null {
  const skill = a.kind === 'skill';
  if (a.cancelledAtMs !== null && a.cancelledAtMs <= now) return null;
  if (a.side === 'enemy') {
    // no anticipation: an enemy's resolve time is not sent, so its swing exists from the hit/avoid itself
    if (a.impactMs === null || a.impactMs > now) return null;
    const s = strokeAround(a.impactMs, a.impactMs, skill, 0, true);
    if (nextStart !== null) s.end = Math.min(s.end, Math.max(s.hold, nextStart));
    return s;
  }
  // combat-1.8: a held preparation has no stroke until it commits; its stroke starts from the commitment
  const committed = a.held ? a.held.committedAtMs : null;
  if (a.held && (committed === null || committed > now)) return null;
  // an ally's resolve time is visible to the viewer (it is on their timeline); otherwise wait for the result
  const at = a.impactMs !== null && a.impactMs <= now ? a.impactMs : a.expectedImpactMs;
  if (at === null) return null;
  const contacts=a.strikes.length>1 ? [...new Set(a.strikes.map(x=>x.atMs))] : undefined;
  const s = withTechnique(strokeAround(at, committed ?? a.startMs, skill), a.skillId ?? undefined, contacts);
  if (s.skillId && !s.contacts && s.hold-at>150) {
    const stop=Math.min(nextStart ?? Infinity, a.committedEndMs ?? Infinity);
    if(stop>s.at && stop<s.end) {
      s.end=stop;
      s.hold=Math.min(s.hold,s.at+(stop-s.at)*.72);
    }
  }
  if (a.committedEndMs !== null) s.end = Math.max(s.hold + 60, Math.min(s.end, a.committedEndMs));
  if (nextStart !== null) s.end = Math.min(s.end, Math.max(s.hold, nextStart));
  return s;
}

export interface SampleOptions { reduced?: boolean }

const STRUCK = new Set<ScriptReaction['kind']>(['hit', 'counter', 'punish', 'clash', 'stagger', 'cut']);
const EVADED = new Set<ScriptReaction['kind']>(['dodge', 'evade', 'parry']);

export function sampleStage(
  units: BattleUnitView[], frames: BattleFrame[], script: MotionScript, tick: number, opts: SampleOptions = {},
): StageActor[] {
  const now = tick * script.tickMs;
  const reduced = Boolean(opts.reduced);
  // a Switch-in is an instant engine relocation: its in-between frames use the hunting exchange burst
  const switchIn = new Map<string, number[]>();
  for (const s of script.switches) { if (!s.strike) continue; const l = switchIn.get(s.to) ?? []; l.push(s.atMs / script.tickMs); switchIn.set(s.to, l); }
  const ease = (id: string, t0: number, t1: number) => {
    const l = switchIn.get(id);
    return l && l.some((t) => t > t0 && t <= t1) ? (k: number) => exchangeEase(k, false, reduced).k : null;
  };
  const state = frameStateAt(frames, tick, ease);
  const byId = new Map(units.map((u) => [u.id, u]));
  const out: StageActor[] = [];
  for (const u of units) {
    const p = state.get(u.id);
    if (!p || p.ph === 'withdrawn' || (script.crystals.get(u.id)?.escaped ?? Infinity) <= now) continue;
    const look = u.side === 'ally' ? lookFor(u.nameKo, u.isMe) : 0;
    const hpFrac = u.side === 'enemy' ? p.hp / 1000 : p.hp / Math.max(1, u.maxHp ?? 1);

    const list = script.actions.get(u.id);
    const a = latestAt(list, now, (x) => x.startMs);
    let pose: Pose | null = null;
    let action: StageActor['action'];
    let lunge = 0;
    let toward: { x: number; y: number } | null = null;
    let windup = 0;
    let charge = false;
    let callout: string | null = null;
    let cancelled = false;
    let skillStroke = false;
    let parryStance = false;
    let assault: StageActor['assault'] = null;
    let prep: HunterPrepVisual | null = null;
    const motionKind: SkillMotionKind | null = a?.kind === 'skill' && a.skillId ? skillSpace(a.skillId).motion : null;
    if (a && a.kind === 'parry' && p.ph !== 'down') {
      // held until the parry resolves (its result event), the next action, or the stance's visible end
      const next = list && a.seq + 1 < list.length ? list[a.seq + 1]!.startMs : null;
      const res = script.parries.find((x) => x.actorId === u.id && x.atMs >= a.startMs && (next === null || x.atMs <= next));
      const until = res?.atMs ?? next ?? (a.expectedImpactMs !== null ? a.expectedImpactMs + 200 : a.startMs + 1500);
      parryStance = now < until;
      if (a.targetId) { const tgt = state.get(a.targetId); if (tgt) toward = { x: tgt.x, y: tgt.y }; }
    }
    if (a && a.kind !== 'parry' && p.ph !== 'down') {
      const next = list && a.seq + 1 < list.length ? list[a.seq + 1]!.startMs : null;
      const tgt = a.targetId ? state.get(a.targetId) : undefined;
      if (tgt) toward = { x: tgt.x, y: tgt.y };
      cancelled = a.cancelledAtMs !== null && a.cancelledAtMs <= now && now - a.cancelledAtMs < 500;
      const resolved = a.impactMs !== null && a.impactMs <= now;
      if (a.kind === 'attack' || a.kind === 'skill' || a.kind === 'ability') {
        const s = strokeFor(a, now, next);
        if (s && now >= s.start && now < s.end) {
          pose = strikePose(s, now);
          if (!reduced && a.side==='ally') action = attackCycle(s, now);
          skillStroke = s.skill;
          if (!reduced && tgt && pose.reach > 0) {
            // the hunting dash: close in to the weapon's contact clearance in front of the target
            const d = Math.hypot(tgt.x - p.x, tgt.y - p.y);
            const targetUnit = a.targetId ? byId.get(a.targetId) : undefined;
            const clearancePx = (u.side === 'enemy' ? CONTACT_CLEARANCE.monster! : clearanceFor(u.weapon)) + (targetUnit?.boss ? BOSS_BODY_PX : 0);
            if (d <= MELEE_DRAW_M) {
              const c = contactPoint({ x: p.x, y: p.y }, tgt, pose.reach, clearancePx / ACTOR_PX_PER_SCALE, 1);
              lunge = Math.min(MAX_LUNGE_M, Math.hypot(c.x - p.x, c.y - p.y));
            }
          }
        }
        if (a.side === 'enemy' && !resolved && !cancelled && (next === null || now < next)) {
          windup = Math.min(1, (now - a.startMs) / WINDUP_MS);
        }
        const h = a.held;
        if (a.cancelledAtMs !== null && a.cancelledAtMs <= now) {
          // given up before it committed: the stance breaks off (disengaging), no strike is drawn
          if (h && now - a.cancelledAtMs < 500) assault = 'release';
        } else if (h && (h.committedAtMs === null || h.committedAtMs > now) && (next === null || now < next)) {
          const pre = now < h.preEndMs;
          assault = pre ? 'pre' : 'armed';
          charge = true;
          callout = a.skillName;
          // the stance forms over the pre-motion and is then held still (its glow steady) until it commits
          const k = pre ? (now - a.startMs) / Math.max(1, h.preEndMs - a.startMs) : 1;
          if (!reduced) prep = sampleHunterPrepVisual(a.skillId ?? undefined, a.skillName ?? undefined, u.weapon ?? null, k, pre ? now : h.preEndMs);
        } else if (h && h.committedAtMs !== null && h.committedAtMs <= now && (next === null || now < next)) {
          assault = 'committed';
          if (!resolved) charge = true;
        } else if (a.kind === 'skill' && !resolved && a.side === 'ally') {
          charge = true;
          callout = a.skillName;
        }
        if (a.kind === 'skill' && resolved && a.impactMs !== null && now - a.impactMs < 650) callout = a.skillName;
        // Commit can precede the dash by several ticks. Keep the loaded stance in that gap.
        if (charge && !prep && !reduced && a.side==='ally' && !cancelled && (!s || now < s.dash)) {
          const readyAt = h?.preEndMs ?? s?.dash ?? a.startMs+300;
          prep = sampleHunterPrepVisual(a.skillId ?? undefined,a.skillName ?? undefined,u.weapon,
            (now-a.startMs)/Math.max(1,readyAt-a.startMs), now);
        }
      }
    }
    // the burst's hop spans the frame interval in which the engine relocated the partner
    const swTick = switchIn.get(u.id)?.find((t) => tick > t - 2 && tick <= t);
    const exchangeLift = swTick !== undefined ? exchangeEase((tick - (swTick - 2)) / 2, false, reduced).lift : 0;

    // a boss's visible state ends when it is next seen acting (a new action start) or another state replaces it
    let reel: StageActor['reel'] = null;
    let reelAge = 0;
    const bs = latestAt(script.boss.get(u.id), now, (x) => x.atMs);
    if (bs && p.ph !== 'down') {
      const acted = list?.some((x) => x.startMs > bs.atMs && x.startMs <= now);
      const span = bs.kind === 'flinch' ? 450 : Infinity;
      if (!acted && now - bs.atMs < span && bs.kind !== 'steady') { reel = bs.kind; reelAge = now - bs.atMs; }
    }
    const r = latestAt(script.reactions.get(u.id), now, (x) => x.atMs);
    const age = r ? now - r.atMs : Infinity;
    const struck = Boolean(r && STRUCK.has(r.kind));
    const evaded = Boolean(r && EVADED.has(r.kind));
    const attacker = r?.byId ? state.get(r.byId) : undefined;

    // a blade meeting a boss's blow: the fighter leaps into it from its technique's execution, at the top of the leap
    // when the weapons meet, then comes down (from the result event itself)
    let bind = 0;
    let bindFull = false;
    let leapPx = 0;
    const bd = p.ph !== 'down' ? latestAt(script.binds.get(u.id), now, (x) => x.takeoffMs) : undefined;
    const foe = bd ? state.get(bd.enemyId) : undefined;
    const leap = bd ? bindLeap(now, bd.takeoffMs, bd.atMs) : { drive: 0, rise: 0 };
    if (bd && foe && leap.drive > 0) {
      bind = leap.drive;
      bindFull = bd.full;
      toward = { x: foe.x, y: foe.y };
      if (!reduced) leapPx = BIND.apexPx * (bd.full ? 1 : BIND.partial) * leap.rise;
      // the blade thrust out into the blow (its trail while it flies in and hangs at the bind)
      pose = { reach: 0.9 * bind, lift: 2 * bind, swing: 0.55, lean: 0.5 * bind, squash: 0, trail: now < bd.atMs + BIND.holdMs ? 0.8 : 0 };
      skillStroke = true;
      if (!reduced) {
        const clearancePx = clearanceFor(u.weapon) + (byId.get(bd.enemyId)?.boss ? BOSS_BODY_PX : 0);
        const c = contactPoint({ x: p.x, y: p.y }, foe, 1, clearancePx / ACTOR_PX_PER_SCALE, 1);
        const room = Math.hypot(c.x - p.x, c.y - p.y);
        lunge = Math.max(lunge, Math.min(BIND.maxM, Math.max(BIND.minM, room), Math.max(0, Math.hypot(foe.x - p.x, foe.y - p.y) - 0.6)) * bind);
      }
    }
    // a boss's blow that lands (not one its blade met at that instant): light and a small hop off its feet
    const bossBlow = u.side === 'ally' && struck && (r?.dmg ?? 0) > 0 && Boolean(r?.byId && byId.get(r.byId)?.boss)
      && !(bd && bd.atMs === r!.atMs);
    const glow = bossBlow ? Math.max(0, 1 - age / BOSS_BLOW.glowMs) : 0;
    const blowHop = bossBlow && !reduced && age < BOSS_BLOW.hopMs ? BOSS_BLOW.hopPx * Math.sin((Math.PI * age) / BOSS_BLOW.hopMs) : 0;
    // combat-1.9: a raid boss bounds rather than walks: its arc over the ground track the engine already moved it along
    const bd19 = u.boss ? latestAt(script.bounds?.get(u.id), now, (x) => x.atMs) : undefined;
    // combat-1.9: thrown by a blow: its arc over the ground track the engine flies it along
    const th = u.side === 'ally' ? latestAt(script.throws?.get(u.id), now, (x) => x.atMs) : undefined;
    const thrown = th ? throwArc(now - th.atMs, th.ms, th.m, reduced) : 0;
    const hop = Math.max(blowHop, leapPx, thrown, bd19 ? boundArc(now - bd19.atMs, bd19.ms, bd19.m, reduced) : 0);
    const armored=u.side==='enemy' && u.sprite==='humanoid' && isSentinel(u.nameKo);
    const cast = (u.boss||armored) ? latestAt(script.casts?.get(u.id), now, (x) => x.atMs) : undefined;
    const cleave=armored && cast && (cast.brokenMs===null || cast.brokenMs>now) && now<cast.strikeMs+535 ? cast : null;
    const sentinel=armored ? axePose(cleave ? (now-cleave.atMs)/Math.max(1,cleave.strikeMs-cleave.atMs) : windup,
      cleave ? now-cleave.strikeMs : a?.impactMs!=null && a.impactMs<=now ? now-a.impactMs : undefined,
      !!cleave,reduced || p.ph==='down') : undefined;
    const castL = cast && p.ph !== 'down' ? bossCastLight(now, cast.atMs, cast.strikeMs, cast.brokenMs) : { light: 0, gleam: 0 };
    out.push({
      id: u.id, side: u.side, name: u.nameKo, role: u.role, partyId: u.partyId, isMe: u.isMe,
      weapon: u.weapon ?? null, sprite: u.sprite ?? 'humanoid', boss: Boolean(u.boss), sentinel, body: u.body ?? null, look, reduced,
      outfit: u.side === 'ally' ? defaultOutfit(u.kind === 'npc' ? look : 0) : undefined,
      x: p.x, y: p.y, facing: p.facing, phase: p.ph, hpFrac: Math.max(0, Math.min(1, hpFrac)),
      pose, lunge, toward, skillStroke, windup, charge,
      recoil: struck && !reduced ? recoil(age) : 0,
      from: attacker ? { x: attacker.x, y: attacker.y } : null,
      knock: struck && u.side === 'enemy' && (r?.dmg ?? 0) > 0 ? (r?.skill ? KNOCK.ally.skill : KNOCK.ally.basic) : 0,
      hurt: struck && age < 130,
      guard: Boolean(r && (r.kind === 'guard' || r.kind === 'parry') && age < 260),
      flash: struck && age < 110,
      dodge: evaded ? dodgeArc(age, reduced) : 0,
      exchangeLift, glow, hop, bind, bindFull, castLight: castL.light, castGleam: reduced ? 0 : castL.gleam,
      moving: p.moving && p.ph !== 'down', travel:p.travel, direction:p.direction, action,
      phaseOffset: (u.partyId?.charCodeAt(0) ?? 0)*2.4 + look*1.71,
      down: p.ph === 'down',
      downAge: p.ph === 'down' ? now - (script.downAt.get(u.id) ?? now) : null,
      callout, cancelled, parryStance, reel, reelAge, assault, prep, motionKind,
    });
  }
  return out;
}

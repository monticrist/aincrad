import { WAY_ECHOES, type BattleEventView, type BattleUnitView } from '@aincrad/shared';
import { SWORD_SKILLS } from '@aincrad/game-data/public';
import { BIND } from '../combatMotion.ts';

/**
 * Compatibility adapter: authoritative, observable battle events → a per-actor motion script.
 *
 * The script's vocabulary deliberately mirrors the Combat Choreography integration contract
 * (`feature/combat-choreography-lab`, docs/choreography/INTEGRATION_CONTRACT.md: AdaptedSkillAction /
 * AdaptedActorHit / AdaptedSwitch, prep-hit outcomes continue · delay · cancel) so that the choreography system can
 * consume raid combat once its renderer is integrated, without another protocol. Until then the shared production
 * renderer (fieldScene + combatMotion) consumes the same script.
 *
 * Rules: times are the engine's (tick × tickMs), never shifted; nothing here decides an outcome; nothing here uses
 * information the viewer was not sent (enemy wind-ups carry no resolve time, so their impact is only known once the
 * `hit`/`avoid` event itself is reached during sampling).
 */

export type PrepOutcome = 'continue' | 'delay' | 'cancel';
export type ActionKind = 'attack' | 'skill' | 'heal' | 'potion' | 'ability' | 'taunt' | 'parry';

export interface ScriptStrike { atMs: number; targetId: string | null; dmg: number; res: string; missed: boolean }
export interface ScriptPrepHit { atMs: number; byId: string | null; res: string; outcome: PrepOutcome }

export interface ScriptAction {
  actorId: string;
  /** index in the actor's action list */
  seq: number;
  side: 'ally' | 'enemy';
  kind: ActionKind;
  skillId: string | null;
  /** display name the viewer was sent (Sword Skill, or a known ability) */
  skillName: string | null;
  targetId: string | null;
  startMs: number;
  /** allies only: the resolve time the viewer can see */
  expectedImpactMs: number | null;
  /** first strike result (hit or avoid), once it happened */
  impactMs: number | null;
  /** impactMs − startMs (the choreography contract's resolvedStartupMs) */
  resolvedStartupMs: number | null;
  /** post-motion delay end (allies only; enemy recovery length is not sent) */
  committedEndMs: number | null;
  recoverAtMs: number | null;
  cancelledAtMs: number | null;
  prepHits: ScriptPrepHit[];
  strikes: ScriptStrike[];
  /**
   * combat-1.8 held Sword Skill preparation (absent on older rules): its pre-motion ends at `preEndMs`, the armed stance
   * shows from `armedAtMs`, the lunge and execution from `committedAtMs` (then `expectedImpactMs` is known), and a
   * technique given up before it committed ends at `releasedAtMs` (`releaseWhy`).
   */
  held?: { preEndMs: number; armedAtMs: number | null; committedAtMs: number | null; releasedAtMs: number | null; releaseWhy: string | null };
}

export type ReactionKind = 'hit' | 'counter' | 'punish' | 'clash' | 'guard' | 'dodge' | 'parry' | 'evade' | 'miss' | 'stagger' | 'cut';
export interface ScriptReaction { actorId: string; atMs: number; kind: ReactionKind; byId: string | null; dmg: number; /** struck by a Sword Skill */ skill?: boolean; /** which one (its motion draws the slash) */ skillId?: string | null }
/** `strike`: the engine resolved the switch-in itself as a blow that relocated the partner (legacy Switch, dmg > 0);
 *  otherwise the event only marks a handover (the blow, if any, is its own hit event; a defensive rotation has none). */
export interface ScriptSwitch { atMs: number; from: string; to: string; targetId: string | null; strike: boolean }

/** R1.7 boss rules: a boss seen reeling after a cooperative parry (its length is not sent), a flinch or a major
 *  stagger. Each lasts until the next thing the viewer can see that boss do. */
export interface ScriptBossState { atMs: number; kind: 'reeling' | 'flinch' | 'major' | 'broken' | 'steady' }
/** A blow met together (combat-1.4): who took part, and whether it was deflected outright. */
export interface ScriptGuardClash { atMs: number; enemyId: string; members: string[]; res: string }
/** An ally's own parry result (combat-1.0). */
export interface ScriptParry { atMs: number; actorId: string; res: string }
/**
 * A fighter's blade met an enemy's blow (its own clash, a defensive clash it joined, or a successful parry): the
 * moment of contact, from the result event itself. The stage draws the fighter driving into the blow there.
 */
export interface ScriptBind {
  atMs: number; actorId: string; enemyId: string; full: boolean;
  /** when it leaves the ground to meet the blow: its technique's execution (BIND.leadMs at most before the contact) */
  takeoffMs: number;
}

export interface MotionScript {
  crystals: Map<string, {start:number; until:number; escaped?:number}>;
  tickMs: number;
  boss: Map<string, ScriptBossState[]>;
  guardClashes: ScriptGuardClash[];
  parries: ScriptParry[];
  /** per actor, sorted by atMs */
  binds: Map<string, ScriptBind[]>;
  /** per actor, sorted by startMs */
  actions: Map<string, ScriptAction[]>;
  /** per actor, sorted by atMs (what happened *to* the actor) */
  reactions: Map<string, ScriptReaction[]>;
  switches: ScriptSwitch[];
  downAt: Map<string, number>;
  /** every reaction of every actor, sorted by atMs (for effect windows) */
  timeline: ScriptReaction[];
  /** combat-1.9: a raid boss's bounds, per boss, sorted by atMs (take-off, ms in the air, metres; crash: allies landed among) */
  bounds: Map<string, { atMs: number; ms: number; m: number; crash: number }[]>;
  landings: {atMs:number; x:number; y:number; radius:number}[];
  /** combat-1.9: fighters thrown by a blow, per fighter, sorted by atMs (ms in the air, metres) */
  throws: Map<string, { atMs: number; ms: number; m: number }[]>;
  /** combat-1.9: an enemy's telegraphed attacks, per enemy, sorted by atMs (its strike at strikeMs; broken off at brokenMs) */
  casts: Map<string, { atMs: number; strikeMs: number; brokenMs: number | null }[]>;
}

const ACT_KINDS = new Set<ActionKind>(['attack', 'skill', 'heal', 'potion', 'ability', 'taunt', 'parry']);

/** The action that is open for `actorId` at `atMs` (started, not yet ended by a newer one). */
function openAction(list: ScriptAction[] | undefined, atMs: number): ScriptAction | undefined {
  if (!list) return undefined;
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i]!;
    if (a.startMs <= atMs) return a;
  }
  return undefined;
}

export function buildMotionScript(units: BattleUnitView[], events: BattleEventView[], tickMs: number): MotionScript {
  const side = new Map(units.map((u) => [u.id, u.side]));
  const actions = new Map<string, ScriptAction[]>();
  const reactions = new Map<string, ScriptReaction[]>();
  const switches: ScriptSwitch[] = [];
  const downAt = new Map<string, number>();
  const cuts = new Set<string>();
  const staggers = new Set<string>();
  const boss = new Map<string, ScriptBossState[]>();
  const crystals: MotionScript['crystals'] = new Map();
  const guardClashes: ScriptGuardClash[] = [];
  const parries: ScriptParry[] = [];
  const binds = new Map<string, ScriptBind[]>();
  const bounds = new Map<string, { atMs: number; ms: number; m: number; crash: number }[]>();
  const landings:MotionScript['landings']=[];
  const throws = new Map<string, { atMs: number; ms: number; m: number }[]>();
  const casts = new Map<string, { atMs: number; strikeMs: number; brokenMs: number | null }[]>();
  const bind = (b: Omit<ScriptBind, 'takeoffMs'>) => { const l = binds.get(b.actorId) ?? []; l.push({ ...b, takeoffMs: b.atMs }); binds.set(b.actorId, l); };
  const bossState = (id: string, s: ScriptBossState) => { const l = boss.get(id) ?? []; l.push(s); boss.set(id, l); };
  const react = (r: ScriptReaction) => {
    const l = reactions.get(r.actorId) ?? [];
    l.push(r);
    reactions.set(r.actorId, l);
  };

  for (const e of events) {
    const at = e.t * tickMs;
    const u = e.u;
    switch (e.k) {
      case 'crystal': {
        if (!u || e.until === undefined) break;
        crystals.set(u, {start:at, until:e.until*tickMs});
        const action = openAction(actions.get(u), at);
        if (action && action.impactMs === null) action.cancelledAtMs = at;
        break;
      }
      case 'teleport': {
        const cast = u && crystals.get(u);
        if (cast) cast.escaped = at;
        break;
      }
      case 'prep': {
        // R1.7: a parry stance is its own action (held blade, no swing); its result arrives as a `parry` event
        if (!u) break;
        const list = actions.get(u) ?? [];
        const kind = (ACT_KINDS.has(e.act as ActionKind) ? e.act : 'attack') as ActionKind;
        list.push({
          actorId: u, seq: list.length, side: side.get(u) ?? 'enemy', kind,
          // the Sword Skill's id where only its (public) name was sent: its motion draws its trail and slash
          skillId: e.skillId ?? (e.act === 'skill' && e.nameKo ? SWORD_SKILLS.find((x) => x.nameKo === e.nameKo)?.id ?? null : null), skillName: e.nameKo ?? null, targetId: e.target ?? null, startMs: at,
          // a held preparation's `until` ends its pre-motion: its impact is known only once it commits
          expectedImpactMs: e.until != null && !e.held ? e.until * tickMs : null, impactMs: null, resolvedStartupMs: null,
          committedEndMs: null, recoverAtMs: null, cancelledAtMs: null, prepHits: [], strikes: [],
          ...(e.held ? { held: { preEndMs: (e.until ?? e.t) * tickMs, armedAtMs: null, committedAtMs: null, releasedAtMs: null, releaseWhy: null } } : {}),
        });
        actions.set(u, list);
        break;
      }
      // combat-1.8: the stages of a held preparation
      case 'arm': {
        const a = u ? openAction(actions.get(u), at) : undefined;
        if (a?.held) a.held.armedAtMs = at;
        break;
      }
      case 'commit': {
        const a = u ? openAction(actions.get(u), at) : undefined;
        if (a?.held) { a.held.committedAtMs = at; if (e.until != null) a.expectedImpactMs = e.until * tickMs; }
        break;
      }
      case 'release': {
        const a = u ? openAction(actions.get(u), at) : undefined;
        if (a?.held && a.impactMs === null) { a.held.releasedAtMs = at; a.held.releaseWhy = e.reason ?? null; a.cancelledAtMs = at; }
        break;
      }
      case 'hit':
      case 'avoid': {
        if (!u) break;
        const missed = e.k === 'avoid';
        // a way's own blow, or the reach of one to the enemy beside (A67), is no part of the attack under way
        const a = e.way && (e.way === 'sweep' || WAY_ECHOES.includes(e.way)) ? undefined : openAction(actions.get(u), at);
        if (a && a.cancelledAtMs === null) {
          a.strikes.push({ atMs: at, targetId: e.target ?? null, dmg: e.dmg ?? 0, res: e.res ?? (missed ? 'miss' : 'hit'), missed });
          if (a.impactMs === null) { a.impactMs = at; a.resolvedStartupMs = at - a.startMs; }
        }
        if (e.target) {
          // combat-1.2: a strike stopped by a body on its line reads as a miss on stage
          const kind = (missed ? (e.res === 'blocked' ? 'miss' : e.res ?? 'miss') : e.res === 'guard' || e.res === 'counter' || e.res === 'punish' || e.res === 'clash' ? e.res : 'hit') as ReactionKind;
          react({ actorId: e.target, atMs: at, kind, byId: u, dmg: e.dmg ?? 0, skill: a?.kind === 'skill', skillId: a?.kind === 'skill' ? a.skillId : null });
          // a hit landing while the target is still preparing: the choreography contract's prep-hit
          const t = openAction(actions.get(e.target), at);
          if (!missed && t && t.cancelledAtMs === null && at >= t.startMs && (t.impactMs === null || at < t.impactMs)
            && (t.expectedImpactMs === null || at < t.expectedImpactMs)) {
            t.prepHits.push({ atMs: at, byId: u, res: e.res ?? 'hit', outcome: 'continue' });
          }
        }
        break;
      }
      case 'recover': {
        if (!u) break;
        const a = openAction(actions.get(u), at);
        if (a) { a.recoverAtMs = at; a.committedEndMs = e.until != null ? e.until * tickMs : null; }
        break;
      }
      case 'cut': {
        if (!u) break;
        const a = openAction(actions.get(u), at);
        if (a && a.impactMs === null) a.cancelledAtMs = at;
        cuts.add(`${u}@${at}`);
        react({ actorId: u, atMs: at, kind: 'cut', byId: null, dmg: 0 });
        break;
      }
      case 'stagger': {
        if (!u) break;
        staggers.add(`${u}@${at}`);
        react({ actorId: u, atMs: at, kind: 'stagger', byId: null, dmg: 0 });
        if (e.res === 'flinch' || e.res === 'major') bossState(u, { atMs: at, kind: e.res });
        break;
      }
      case 'counterWindow':
        if (u) bossState(u, { atMs: at, kind: 'reeling' });
        break;
      // combat-1.7: thrown off balance by a full clash (counter vulnerability) until it is seen to recover its stance
      case 'vulnerable':
        if (u && e.res === 'open') bossState(u, { atMs: at, kind: 'broken' });
        break;
      case 'steady':
        if (u) bossState(u, { atMs: at, kind: 'steady' });
        break;
      case 'parry':
        if (u && e.res) parries.push({ atMs: at, actorId: u, res: e.res });
        if (u && e.target && e.res === 'success') bind({ atMs: at, actorId: u, enemyId: e.target, full: true });
        break;
      case 'clash':
        // combat-1.7: a defender's own clash against a boss blow (a failed one never met it)
        if (u && e.target && (e.res === 'full' || e.res === 'partial')) bind({ atMs: at, actorId: u, enemyId: e.target, full: e.res === 'full' });
        break;
      case 'guardClash':
        if (u && e.participants?.length) guardClashes.push({ atMs: at, enemyId: u, members: e.participants, res: e.res ?? 'partial' });
        if (u && e.participants && e.res !== 'failed') for (const m of e.participants) bind({ atMs: at, actorId: m, enemyId: u, full: e.res === 'full' });
        break;
      case 'switch': {
        if (!u || !e.partner) break;
        const strike = (e.dmg ?? 0) > 0;
        switches.push({ atMs: at, from: u, to: e.partner, targetId: e.target ?? null, strike });
        // only the legacy Switch is itself a strike by the partner (relocated next to the target); never invent one
        if (!strike) break;
        const list = actions.get(e.partner) ?? [];
        list.push({
          actorId: e.partner, seq: list.length, side: 'ally', kind: 'attack', skillId: null, skillName: null, targetId: e.target ?? null,
          startMs: at, expectedImpactMs: at, impactMs: at, resolvedStartupMs: 0, committedEndMs: null, recoverAtMs: null, cancelledAtMs: null,
          prepHits: [], strikes: [{ atMs: at, targetId: e.target ?? null, dmg: e.dmg ?? 0, res: 'switch', missed: false }],
        });
        actions.set(e.partner, list);
        if (e.target) react({ actorId: e.target, atMs: at, kind: 'hit', byId: e.partner, dmg: e.dmg ?? 0 });
        break;
      }
      case 'down':
        if (u && !downAt.has(u)) downAt.set(u, at);
        break;
      case 'leap':
        if(e.impact) landings.push({atMs:at,...e.impact});
        break;
      case 'bound': {
        const b = e.bound;
        if (!u || !b) break;
        const l = bounds.get(u) ?? [];
        // a touch-down among fighters (ms 0) marks the landing of the bound before it
        if (b.ms === 0) {
          const last = l.at(-1);
          if (last) last.crash = b.crash ?? 0;
          landings.push({atMs:at,x:b.tx,y:b.ty,radius:b.radius ?? 2.4});
        }
        else l.push({ atMs: at, ms: b.ms, m: Math.hypot(b.tx - b.x, b.ty - b.y), crash: 0 });
        bounds.set(u, l);
        break;
      }
      case 'knock': {
        const b = e.bound;
        if (!u || !b || b.ms <= 0) break;
        const l = throws.get(u) ?? [];
        l.push({ atMs: at, ms: b.ms, m: Math.hypot(b.tx - b.x, b.ty - b.y) });
        throws.set(u, l);
        break;
      }
      // combat-1.9: a bound that tramples a fighter, a thrown fighter crashing down: blows that take HP like any other
      case 'shockwave':
      case 'trample':
        if (e.target && u) react({ actorId: e.target, atMs: at, kind: 'hit', byId: u, dmg: e.dmg ?? 0 });
        break;
      case 'fall':
        if (u) react({ actorId: u, atMs: at, kind: 'hit', byId: null, dmg: e.dmg ?? 0 });
        break;
      case 'telegraph': {
        if (!u || e.until == null) break;
        const l = casts.get(u) ?? [];
        l.push({ atMs: at, strikeMs: e.until * tickMs, brokenMs: null });
        casts.set(u, l);
        break;
      }
      default:
        break;
    }
  }

  // prep-hit outcomes from the authoritative events at the same instant
  for (const list of actions.values()) for (const a of list) for (const h of a.prepHits) {
    const key = `${a.actorId}@${h.atMs}`;
    h.outcome = cuts.has(key) ? 'cancel' : staggers.has(key) ? 'delay' : 'continue';
  }
  for (const l of reactions.values()) l.sort((x, y) => x.atMs - y.atMs);
  for (const l of actions.values()) { l.sort((x, y) => x.startMs - y.startMs); l.forEach((a, i) => { a.seq = i; }); }
  const timeline = [...reactions.values()].flat().sort((x, y) => x.atMs - y.atMs);
  // each bind leaps from its technique's execution (the committed lunge, else the action's start), never more than
  // leadMs before the contact and never less than minLeadMs (a guard with no technique of its own leaps that short)
  for (const [id, l] of binds) {
    const acts = actions.get(id) ?? [];
    for (const b of l) {
      const own = latestAt(acts, b.atMs, (a) => a.startMs);
      const live = own && (own.cancelledAtMs == null || own.cancelledAtMs >= b.atMs) ? own : undefined;
      const exec = live ? live.held?.committedAtMs ?? live.startMs : b.atMs;
      b.takeoffMs = Math.min(b.atMs - BIND.minLeadMs, Math.max(b.atMs - BIND.leadMs, exec));
    }
    l.sort((x, y) => x.takeoffMs - y.takeoffMs);
  }
  // a wind-up broken off before its strike (the boss staggered, its wind-up cut) goes dark there
  for (const [id, l] of casts) {
    const breaks = (reactions.get(id) ?? []).filter((r) => r.kind === 'stagger' || r.kind === 'cut').map((r) => r.atMs);
    for (const c of l) c.brokenMs = breaks.find((x) => x > c.atMs && x < c.strikeMs) ?? null;
  }
  return { tickMs, actions, reactions, switches, downAt, timeline, boss, guardClashes, parries, binds, bounds, landings, throws, casts, crystals };
}

/** Latest entry with `key(e) <= t` in a list sorted by key (binary search). */
export function latestAt<T>(list: readonly T[] | undefined, t: number, key: (e: T) => number): T | undefined {
  if (!list || list.length === 0) return undefined;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (key(list[mid]!) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? list[lo - 1] : undefined;
}

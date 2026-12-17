import { BALANCE } from '@aincrad/game-data';
import type { AttributeKey } from '@aincrad/shared';
import type { CombatInit, CombatState, Unit } from './combat.ts';
import { dist, type Vec } from './geometry.ts';
import { Rng, deriveSeed } from './rng.ts';

/**
 * combat-1.9: a raid does not move as one body.
 *
 * Before, every fighter's place at a boss was recomputed from the boss's true position each tick, with one deadband and
 * one walking speed: when the boss walked, the whole raid started and stopped walking on the same tick. Now each fighter
 * acts on its own picture of where the boss stands (`seen`), and that picture changes in two ways:
 *
 * - it notices for itself that the boss has moved beyond its own threshold, after its own reaction (spatial awareness
 *   and observation, the party's morale, and a random spread);
 * - its party leader notices, calls the reposition after its command delay (judgment, composure, cooperation), and the
 *   follower acts on the call, or not (its cooperation, the leader's command, morale, a roll), after its own delay.
 *
 * Whichever comes first. Each move is walked at its own pace (agility, morale, a random spread). An order relayed to a
 * party (raid operation) is likewise taken up member by member. Morale is per party and follows what the party can see:
 * its own members falling, the raid's losses, the boss's new phases, the breaks it opens.
 *
 * Deterministic: its own random stream (derived from the battle seed, kept in the state), so movement variation never
 * shifts the combat rolls. Nothing here reads hidden boss data: only its position, phase changes and visible breaks.
 */

const BASE = BALANCE.creation.baseAttribute;
const TICK = BALANCE.combat.tickMs;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const K = () => BALANCE.combat.calibration.cohesion;

export interface CohesionSim {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly t: number;
  allies(): Unit[];
  ev?(e: unknown): void;
}

export interface CohesionState {
  /** the cohesion random stream (uint32) */
  rng: number;
  /** party morale, 0 (broken) … 1 (high) */
  morale: Record<string, number>;
  /** what morale has already answered to */
  downs: Record<string, number>;
  /** who it already knows is down (so a new fall is told apart from an old one) */
  fell?: string[];
  raidDowns: number;
  phase: number;
  vulnFrom: number;
  /** a leader's reposition call, heard by its party at `at` */
  calls: Record<string, { at: number; leader: string }>;
}

/** A fighter's own movement state (in `Unit.flow`). */
export interface MemberCohesion {
  /** where it believes the boss stands (its places are relative to this) */
  seen?: Vec;
  /** it noticed the boss moved and will act on it at this tick */
  noticeAt?: number;
  /** it heard its leader's call and will act on it at this tick */
  heardAt?: number;
  /** pace of its current move (× its speed) */
  pace: number;
  /** the party mission it has taken up, and from when it acts on it */
  order?: string;
  orderAt?: number;
  /** after a teammate fell and its nerve gave (until this tick) */
  nerve?: { state: 'shaken' | 'panicked'; until: number };
  /** its own standard-normal draw for where it waits (redrawn at each reposition; rout.ts `distanceFactor`) */
  z?: number;
}

/** A standard normal draw (Box–Muller) from the cohesion stream. */
export function normal(rng: Rng): number {
  const a = Math.max(1e-9, rng.next());
  const b = rng.next();
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
}

const over = (u: Unit, k: AttributeKey) => (u.attributes?.[k] ?? BASE) - BASE;

/** Command ability (attribute points over the base): reading the field, keeping calm, getting through to people. */
export function commandOf(u: Unit): number {
  const C = K().command;
  return C.judgment * over(u, 'judgment') + C.composure * over(u, 'composure') + C.cooperation * over(u, 'cooperation');
}

/** The party's leader: its designated leader while standing, else the member best able to command (succession). */
export function leaderOf(sim: CohesionSim, partyId: string): Unit | undefined {
  const members = sim.allies().filter((u) => u.partyId === partyId);
  const named = sim.init.partyLeaders?.[partyId];
  return members.find((u) => u.id === named)
    ?? [...members].sort((a, b) => commandOf(b) - commandOf(a) || (a.id < b.id ? -1 : 1))[0];
}

/** Where a party's morale settles when nothing happens: its composure and its leader's command. */
function baseline(sim: CohesionSim, partyId: string): number {
  const M = K().morale;
  const members = sim.s.units.filter((u) => u.side === 'ally' && u.partyId === partyId);
  const composure = members.reduce((a, u) => a + over(u, 'composure'), 0) / Math.max(1, members.length);
  const lead = leaderOf(sim, partyId);
  return clamp(M.base + M.perComposure * composure + M.perCommand * (lead ? commandOf(lead) : 0), M.min, M.max);
}

export function moraleOf(sim: CohesionSim, partyId: string | null): number {
  return partyId ? sim.s.cohesion?.morale[partyId] ?? K().morale.base : K().morale.base;
}

function state(sim: CohesionSim, boss?: Unit): CohesionState {
  if (!sim.s.cohesion) {
    const parties = [...new Set(sim.s.units.filter((u) => u.side === 'ally' && u.partyId).map((u) => u.partyId!))].sort();
    sim.s.cohesion = {
      rng: deriveSeed(sim.init.seed, 0xc0e5),
      morale: Object.fromEntries(parties.map((p) => [p, baseline(sim, p)])),
      downs: Object.fromEntries(parties.map((p) => [p, 0])),
      raidDowns: 0, phase: boss?.phaseCount ?? 0, vulnFrom: -1, calls: {},
    };
  }
  return sim.s.cohesion;
}

/**
 * A teammate falls: every member of the party still standing makes its own check (a SAN check), by its composure and
 * judgment, the party's morale and its leader's steadiness, against a roll. Held: nothing. Failed: shaken for a while
 * (slower to notice and to follow, techniques only into a break); failed badly (a second roll, likelier at low
 * composure): panicked, it backs away from the fight for a few seconds. A member already rattled takes it harder.
 */
function nerveChecks(sim: CohesionSim & { ev?(e: unknown): void }, partyId: string, fallen: string[], morale: number, rng: Rng) {
  const N = K().nerve;
  const lead = leaderOf(sim, partyId);
  for (const u of sim.allies().filter((x) => x.partyId === partyId)) {
    const c = ((u.flow ??= {}).coh ??= { pace: 1 });
    const rattled = c.nerve && c.nerve.until > sim.t ? N.rattled : 0;
    const steady = lead && lead !== u ? N.perCommand * commandOf(lead) : 0;
    const hold = clamp(N.base + N.perComposure * over(u, 'composure') + N.perJudgment * over(u, 'judgment') + N.morale * (morale - 0.5) + steady - rattled, N.min, N.max);
    const roll = rng.next();
    if (roll < hold) {
      u.stats.nerveHeld = (u.stats.nerveHeld ?? 0) + 1;
      sim.ev?.({ t: sim.t, k: 'nerve', u: u.id, res: 'held', cause: fallen[0] });
      continue;
    }
    const panic = clamp(N.panicBase - N.panicPerComposure * over(u, 'composure') + rattled, 0, N.panicMax);
    const state: 'shaken' | 'panicked' = rng.next() < panic ? 'panicked' : 'shaken';
    const [lo, hi] = state === 'panicked' ? N.panicMs : N.shakenMs;
    c.nerve = { state, until: sim.t + ticks(lo + rng.next() * (hi - lo)) };
    u.stats.nerveBroke = (u.stats.nerveBroke ?? 0) + 1;
    sim.ev?.({ t: sim.t, k: 'nerve', u: u.id, res: state, cause: fallen[0] });
  }
}

/** This member's nerve now (after a teammate fell): shaken, panicked, or steady (null). */
export function nerveOf(u: Unit, t: number): 'shaken' | 'panicked' | null {
  const n = u.flow?.coh?.nerve;
  return n && n.until > t ? n.state : null;
}

/** The morale this member acts with: its party's, less what a failed nerve check took. */
function moraleFor(sim: CohesionSim, u: Unit, party: number): number {
  const n = nerveOf(u, sim.t);
  return clamp(party - (n === 'panicked' ? K().nerve.panickedMorale : n === 'shaken' ? K().nerve.shakenMorale : 0), 0, 1);
}

function updateMorale(sim: CohesionSim, st: CohesionState, boss: Unit, rng: Rng) {
  const M = K().morale;
  const allies = sim.s.units.filter((u) => u.side === 'ally');
  const raidDowns = allies.filter((u) => u.state === 'down').length;
  const raidNew = raidDowns - st.raidDowns;
  st.raidDowns = raidDowns;
  const phaseNew = boss.phaseCount - st.phase;
  st.phase = boss.phaseCount;
  const v = boss.boss?.vuln;
  const opened = v && v.from === sim.t && v.from !== st.vulnFrom ? v.openers : null;
  if (v) st.vulnFrom = v.from;
  for (const p of Object.keys(st.morale)) {
    const downs = allies.filter((u) => u.partyId === p && u.state === 'down').length;
    const partyNew = downs - (st.downs[p] ?? 0);
    st.downs[p] = downs;
    if (partyNew > 0) {
      const known = new Set(st.fell ?? []);
      const fallen = allies.filter((u) => u.partyId === p && u.state === 'down' && !known.has(u.id)).map((u) => u.id);
      st.fell = [...(st.fell ?? []), ...fallen];
      if (fallen.length) nerveChecks(sim, p, fallen, st.morale[p]!, rng);
    }
    let m = st.morale[p]!;
    m -= M.partyDown * partyNew + M.raidDown * Math.max(0, raidNew - partyNew) + M.phase * phaseNew;
    if (opened) {
      m += M.raidOpened;
      if (opened.some((id) => allies.find((u) => u.id === id)?.partyId === p)) m += M.opened;
    }
    // back towards where the party settles, slowly
    m += (baseline(sim, p) - m) * M.settlePerSec * TICK / 1000;
    st.morale[p] = clamp(m, 0, 1);
  }
}

function pace(u: Unit, morale: number, rng: Rng): number {
  const P = K().pace;
  return clamp(P.base + P.morale * (morale - 0.5) + P.perPoint * over(u, 'agility') + (rng.next() - 0.5) * P.spread, P.min, 1);
}

/** How long it takes this fighter to notice, by itself, that the boss is no longer where it was. */
function noticeMs(u: Unit, morale: number, rng: Rng): number {
  const N = K().notice;
  const eye = (over(u, 'spatialAwareness') + over(u, 'observation')) / 2;
  const own = clamp(N.baseMs - N.perPointMs * eye, N.minMs, N.maxMs);
  return own * (1 + K().morale.slows * (0.5 - morale)) + rng.next() * N.spreadMs;
}

/** How far the boss must have moved before this fighter notices (its own deadband). */
function noticeAtM(u: Unit): number {
  const N = K().notice;
  return clamp(N.driftM - N.perPointM * over(u, 'spatialAwareness'), N.minM, N.maxM);
}

/** The leader's delay between noticing and making the call heard. */
function commandMs(leader: Unit, morale: number, rng: Rng): number {
  const C = K().command;
  return clamp(C.baseMs - C.perPointMs * commandOf(leader), C.minMs, C.maxMs) * (1 + K().morale.slows * (0.5 - morale)) + rng.next() * C.spreadMs;
}

/** Whether a follower acts on its leader's call, and how soon. */
function heed(u: Unit, leader: Unit, morale: number, rng: Rng): number | null {
  const F = K().follow;
  const p = clamp(F.base + F.perPoint * over(u, 'cooperation') + F.perCommand * commandOf(leader) + F.morale * (morale - 0.5), F.min, F.max);
  if (rng.next() >= p) return null;
  return clamp(F.baseMs - F.perPointMs * over(u, 'cooperation'), F.minMs, F.maxMs) + rng.next() * F.spreadMs;
}

function update(u: Unit, c: MemberCohesion, boss: Unit, morale: number, rng: Rng) {
  c.seen = { ...boss.pos };
  c.noticeAt = undefined;
  c.heardAt = undefined;
  c.pace = pace(u, morale, rng);
  c.z = normal(rng);
}

/** Once per tick at a boss (combat-1.9): morale, noticing, calls. */
export function cohesionTick(sim: CohesionSim, boss: Unit) {
  const st = state(sim, boss);
  const rng = new Rng(st.rng);
  const t = sim.t;
  updateMorale(sim, st, boss, rng);
  const leaders = new Map<string, Unit | undefined>();
  const leader = (p: string) => (leaders.has(p) ? leaders.get(p) : (leaders.set(p, leaderOf(sim, p)), leaders.get(p)));
  for (const u of sim.allies()) {
    if (!u.partyId) continue;
    const f = (u.flow ??= {});
    const morale = moraleFor(sim, u, st.morale[u.partyId] ?? K().morale.base);
    const c = (f.coh ??= { pace: pace(u, morale, rng) });
    if (!c.seen) { c.seen = { ...boss.pos }; c.z = normal(rng); continue; }
    const drift = dist(boss.pos, c.seen);
    if (c.noticeAt === undefined && drift > noticeAtM(u)) c.noticeAt = t + ticks(noticeMs(u, morale, rng));
    const due = (c.noticeAt !== undefined && t >= c.noticeAt) || (c.heardAt !== undefined && t >= c.heardAt);
    if (!due) continue;
    const self = c.noticeAt !== undefined && t >= c.noticeAt;
    update(u, c, boss, morale, rng);
    // the leader who saw it for itself makes the call (once per move it notices)
    const lead = leader(u.partyId);
    if (self && lead === u && !st.calls[u.partyId]) st.calls[u.partyId] = { at: t + ticks(commandMs(u, morale, rng)), leader: u.id };
  }
  for (const p of Object.keys(st.calls).sort()) {
    const call = st.calls[p]!;
    if (t < call.at) continue;
    delete st.calls[p];
    const lead = sim.allies().find((u) => u.id === call.leader);
    if (!lead) continue;
    for (const u of sim.allies().filter((x) => x.partyId === p && x !== lead)) {
      const c = u.flow?.coh;
      // one who already looked again, or is already acting on the call, needs no telling
      if (!c?.seen || c.heardAt !== undefined || dist(boss.pos, c.seen) <= K().follow.alreadyM) continue;
      const ms = heed(u, lead, moraleFor(sim, u, st.morale[p] ?? K().morale.base), rng);
      if (ms === null) { u.stats.callsIgnored = (u.stats.callsIgnored ?? 0) + 1; continue; }
      c.heardAt = t + ticks(ms);
      u.stats.callsHeeded = (u.stats.callsHeeded ?? 0) + 1;
    }
  }
  st.rng = rng.state;
}

/** Where this fighter believes the boss stands (its places at the boss are relative to it). */
export function bossSeenBy(u: Unit, boss: Unit): Vec {
  return u.flow?.coh?.seen ?? boss.pos;
}

/** This fighter's pace for a repositioning walk (× its speed). */
export function paceOf(u: Unit): number {
  return u.flow?.coh?.pace ?? 1;
}

/**
 * A party order (raid operation) is taken up member by member: through the leader (its command delay) and then the
 * member's own uptake (its cooperation), with morale and a random spread. False while it has not acted on it yet.
 */
export function orderTaken(sim: CohesionSim & { s: CombatState }, u: Unit, missionId: string | null): boolean {
  if (!missionId || !u.partyId) return true;
  const f = (u.flow ??= {});
  const c = (f.coh ??= { pace: 1 });
  if (c.order === missionId) return sim.t >= (c.orderAt ?? 0);
  const st = state(sim);
  const rng = new Rng(st.rng);
  const morale = moraleOf(sim, u.partyId);
  const lead = leaderOf(sim, u.partyId);
  const O = K().order;
  const relay = lead && lead !== u ? clamp(O.relayMs - O.relayPerPointMs * commandOf(lead), O.minMs, O.maxMs) : 0;
  const own = clamp(O.baseMs - O.perPointMs * over(u, 'cooperation'), O.minMs, O.maxMs);
  c.order = missionId;
  c.orderAt = sim.t + ticks((relay + own) * (1 + K().morale.slows * (0.5 - morale)) + rng.next() * O.spreadMs);
  c.pace = pace(u, morale, rng);
  st.rng = rng.state;
  return sim.t >= c.orderAt;
}

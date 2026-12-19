import { BALANCE } from '@aincrad/game-data';
import type { LiveOrder } from '@aincrad/shared';
import type { CombatEvent, CombatInit, CombatState, Unit } from './combat.ts';
import { commandOf, leaderOf, moraleOf, type CohesionState } from './cohesion.ts';
import { applyOrder, hasOperation, type OperationHost } from './raidOperation.ts';
import { Rng } from './rng.ts';

/**
 * combat-1.9: a raid that can break.
 *
 * - Where a fighter waits is not one radius but a draw: the band's radius × N(1, σ) (redrawn at each reposition), and the
 *   median moves outward as its HP drops (`distanceFactor`).
 * - A wounded NPC may stop obeying and run (`desert`): its chance grows with the square of its lost HP, so it climbs
 *   steeply near the end; its party's morale and its leader's command (charisma on the field) hold it back.
 * - A party at the boss weighs its strain (members down or gone, wounds, lost morale). Its leader asks the raid
 *   commander to be relieved; the commander, after its own command delay, sends in a fresher party or refuses. A refused
 *   party far past breaking may defy the commander and leave the boss: a party rout, felt by every other party.
 *
 * Deterministic: draws come from the cohesion stream (cohesion.ts), never the combat stream. Reads only what the
 * fighters can see: their own HP, who is down or gone, morale, missions.
 */

const TICK = BALANCE.combat.tickMs;
const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const R = () => BALANCE.combat.calibration.rout;

export interface RoutSim extends OperationHost {
  readonly init: CombatInit;
  readonly s: CombatState;
  readonly t: number;
  allies(): Unit[];
  ev(e: CombatEvent): void;
  startWithdraw(u: Unit): void;
}

export interface ReliefState {
  /** when the commander answers the pending request */
  decideAt?: number;
  /** the strain the request was made at */
  strain?: number;
  /** no new request before this tick */
  quietUntil: number;
  /** the commander refused it (the defy roll is open) */
  refused?: boolean;
  routed?: boolean;
}

/** Lost HP, squared: reactions steepen as a fighter nears death. */
export const lossOf = (u: Unit) => (1 - clamp(u.hp / Math.max(1, u.maxHp), 0, 1)) ** 2;

/** This fighter's waiting distance factor: its own draw around 1, pushed out by its wounds. */
export function distanceFactor(u: Unit): number {
  const S = R().spread;
  const z = u.flow?.coh?.z ?? 0;
  return clamp(1 + S.sigma * z, S.min, S.max) * (1 + R().hpFar * lossOf(u));
}

/** How far a wounded fighter falling back runs clear of the nearest enemy (× the usual clearance). */
export function fleeFactor(u: Unit): number {
  return 1 + R().flee * lossOf(u);
}

const phaseOf = (id: string, n: number) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % n;
};

/** The party's strain at the boss, 0 (fresh) … 1+ (breaking): members down or gone, wounds, lost morale. */
export function strainOf(sim: RoutSim, partyId: string): number {
  const L = R().relief;
  const all = sim.s.units.filter((u) => u.side === 'ally' && u.partyId === partyId);
  if (!all.length) return 0;
  const gone = all.filter((u) => u.state !== 'active').length / all.length;
  const standing = all.filter((u) => u.state === 'active');
  const loss = standing.length ? standing.reduce((a, u) => a + lossOf(u), 0) / standing.length : 1;
  const base = BALANCE.combat.calibration.cohesion.morale.base;
  const lostMorale = clamp((base - moraleOf(sim as never, partyId)) / base, 0, 1);
  return L.wDown * gone + L.wLoss * loss + L.wMorale * lostMorale;
}

/** The raid commander: the leader of the first party (the raid leader's party) still standing. */
export function commanderOf(sim: RoutSim): Unit | undefined {
  const parties = [...new Set(sim.s.units.filter((u) => u.side === 'ally' && u.partyId).map((u) => u.partyId!))].sort();
  for (const p of parties) {
    const lead = leaderOf(sim as never, p);
    if (lead) return lead;
  }
  return undefined;
}

/** Once per tick at a boss (combat-1.9), after cohesion: desertions, relief requests and the commander's answers. */
export function routTick(sim: RoutSim) {
  const st = sim.s.cohesion as (CohesionState & { relief?: Record<string, ReliefState>; orderSeq?: number }) | undefined;
  if (!st) return;
  const rng = new Rng(st.rng);
  desertions(sim, st, rng);
  if (hasOperation(sim.init) && sim.s.op) relief(sim as RoutSim & { init: CombatInit & { operation: never } }, st, rng);
  st.rng = rng.state;
}

/**
 * The chance (per check) that a wounded NPC stops obeying and runs: the square of its lost HP (steep near the end),
 * its party's morale, less its leader's hold (its command: charisma on the field). Zero at `below` HP and above.
 */
export function desertChance(hpFrac: number, morale: number, leaderCommand: number): number {
  const D = R().desert;
  if (hpFrac >= D.below) return 0;
  const loss = (1 - clamp(hpFrac, 0, 1)) ** 2;
  return clamp(D.hpWeight * loss + D.morale * (0.5 - morale) - D.perCommand * leaderCommand, 0, D.max);
}

/**
 * An NPC whose wounds outweigh what holds it in place stops obeying and runs for the entrance. Checked once every
 * `checkMs` per member (staggered by id), so the chance is per check, not per tick.
 */
function desertions(sim: RoutSim, st: CohesionState, rng: Rng) {
  const D = R().desert;
  const every = ticks(D.checkMs);
  for (const u of sim.allies()) {
    if (u.kind !== 'npc' || !u.partyId || u.crystalUntil !== undefined || (sim.t + phaseOf(u.id, every)) % every) continue;
    // Equipped companions can wait out wounds on the field. Their emergency policy handles panic and broken morale.
    if (u.crystal && u.crystal.count > (u.stats.crystalsUsed ?? 0)) continue;
    const frac = u.hp / Math.max(1, u.maxHp);
    if (frac >= D.below) continue;
    const morale = st.morale[u.partyId] ?? BALANCE.combat.calibration.cohesion.morale.base;
    const lead = leaderOf(sim as never, u.partyId);
    if (rng.next() >= desertChance(frac, morale, lead && lead !== u ? commandOf(lead) : 0)) continue;
    u.stats.deserted = (u.stats.deserted ?? 0) + 1;
    sim.ev({ t: sim.t, k: 'desert', u: u.id, hp: Math.floor(frac * 100) / 100 });
    sim.startWithdraw(u);
  }
}

/** Missions of a party in reserve, sent in to relieve the boss front (null: no mission, free). */
const SPARE = new Set<string | null>([null, 'hold', 'move', 'regroup']);
/** Posts a party can trade with the strained one while they are quiet (not in their own fight). */
const POSTS = new Set<string>(['standbyAdds', 'clearAdds', 'reinforce']);

function mission(sim: RoutSim, partyId: string) {
  const op = sim.s.op!;
  const id = op.parties[partyId]?.active;
  return id ? op.missions.find((m) => m.id === id) ?? null : null;
}

function missionKind(sim: RoutSim, partyId: string): string | null {
  const op = sim.s.op!;
  const id = op.parties[partyId]?.active;
  return id ? op.missions.find((m) => m.id === id)?.kind ?? null : null;
}

function order(sim: RoutSim, st: { orderSeq?: number }, partyId: string, o: LiveOrder) {
  // internal orders get their own sequence, clear of the players' command numbers
  st.orderSeq = (st.orderSeq ?? 0) + 1;
  applyOrder(sim as never, partyId, o, 1_000_000 + st.orderSeq);
}

function relief(sim: RoutSim, st: CohesionState & { relief?: Record<string, ReliefState>; orderSeq?: number }, rng: Rng) {
  const L = R().relief;
  const every = ticks(L.checkMs);
  const rs = (st.relief ??= {});
  const parties = Object.keys(sim.s.op!.parties).sort();
  const zones = (sim.init as CombatInit & { operation?: { zones: { id: string }[] } }).operation?.zones ?? [];
  const regroup: LiveOrder = zones.some((z) => z.id === 'rally')
    ? { kind: 'hold', destination: { kind: 'zone', zoneId: 'rally' }, arrival: { quorum: 'majority' } }
    : { kind: 'regroup' };
  const commander = commanderOf(sim);
  for (const p of parties) {
    const r = (rs[p] ??= { quietUntil: 0 });
    if (r.routed) continue;
    // the commander's answer
    if (r.decideAt !== undefined && sim.t >= r.decideAt) {
      r.decideAt = undefined;
      const strain = strainOf(sim, p);
      // can the strained party still hold a post (enough of it on its feet and in the fight)?
      const mine = sim.s.units.filter((u) => u.side === 'ally' && u.partyId === p);
      const holds = mine.length > 0 && mine.filter((u) => u.state === 'active').length / mine.length >= L.postQuorum;
      // a party in reserve (holding, moving, regrouping, free) is sent in first; else one whose post is quiet right now
      // (standing by for a wave that has not come, adds cleared, reinforcing) changes places with it. A party in the
      // middle of its own fight (adds under way) is never pulled off
      const fresh = parties
        .filter((q) => q !== p && !rs[q]?.routed && rs[q]?.decideAt === undefined)
        .map((q) => ({ q, m: mission(sim, q) }))
        .filter((x) => SPARE.has(x.m?.kind ?? null) || (holds && x.m && POSTS.has(x.m.kind) && x.m.state !== 'executing'))
        .filter(({ q }) => {
          const all = sim.s.units.filter((u) => u.side === 'ally' && u.partyId === q);
          return all.length > 0 && all.filter((u) => u.state === 'active').length / all.length >= L.quorum;
        })
        .map((x) => ({ ...x, s: strainOf(sim, x.q), spare: SPARE.has(x.m?.kind ?? null) }))
        .filter((x) => x.s + L.margin < strain)
        .sort((a, b) => Number(b.spare) - Number(a.spare) || a.s - b.s || (a.q < b.q ? -1 : 1))[0];
      if (fresh) {
        // the strained party takes over the fresh one's post (unless that post was helping it: then it regroups)
        const step = fresh.m?.step;
        const post: LiveOrder | null = !fresh.spare && step && step.reinforce !== p ? {
          kind: step.kind, ...(step.destination ? { destination: step.destination } : {}), ...(step.reinforce ? { reinforce: step.reinforce } : {}),
          ...(step.arrival ? { arrival: step.arrival } : {}), ...(step.between ? { between: step.between } : {}),
        } : null;
        order(sim, st, fresh.q, { kind: 'engageBoss' });
        order(sim, st, p, post ?? regroup);
        r.refused = false;
        sim.ev({ t: sim.t, k: 'relief', party: p, res: 'granted', by: fresh.q, strain: Math.round(strain * 100) / 100 });
      } else {
        r.refused = true;
        sim.ev({ t: sim.t, k: 'relief', party: p, res: 'refused', strain: Math.round(strain * 100) / 100 });
      }
      r.quietUntil = sim.t + ticks(L.cooldownMs);
      continue;
    }
    if ((sim.t + phaseOf(p, every)) % every || missionKind(sim, p) !== 'engageBoss') continue;
    const strain = strainOf(sim, p);
    // refused and breaking: its leader may take the party out against the commander's word
    if (r.refused && strain >= L.breakAt) {
      const lead = leaderOf(sim as never, p);
      const hold = commander && commander !== lead ? L.defyPerCommand * commandOf(commander) : 0;
      const chance = clamp(L.defyBase + L.defyPerStrain * (strain - L.breakAt) - hold, 0, L.defyMax);
      if (rng.next() < chance) {
        r.routed = true;
        order(sim, st, p, { kind: 'withdraw' });
        sim.ev({ t: sim.t, k: 'rout', party: p });
        // a party leaving the boss is a hole in the line: every other party feels it
        for (const q of Object.keys(st.morale)) if (q !== p) st.morale[q] = clamp(st.morale[q]! - L.collapseMorale, 0, 1);
        continue;
      }
    }
    // one request at a time: a pending one waits for the commander's answer (asking again would only delay it)
    if (strain < L.requestAt || sim.t < r.quietUntil || r.decideAt !== undefined) continue;
    // the leader asks; the commander answers after its own delay (its command shortens it)
    const ms = commander ? clamp(L.decideMs - L.decidePerPointMs * commandOf(commander), L.decideMinMs, L.decideMs * 2) : L.decideMs;
    r.decideAt = sim.t + ticks(ms);
    r.strain = strain;
    sim.ev({ t: sim.t, k: 'relief', party: p, res: 'request', strain: Math.round(strain * 100) / 100 });
  }
}

import type { FoeMotion, StageEventView } from '@aincrad/shared';
import { clamp01, smooth } from './combatMotion.ts';

/**
 * How a foe's body goes through each of its moves (A86): a boar lowers its head and runs, a kite climbs and falls, a thrower stays
 * where it is. Presentation only, and nothing but numbers: what is drawn beside the body is in foeTraces.ts. What a foe does, when
 * and to whom is in the recorded fight, and a blow reaches its target at the very moment the recording says. Times are the
 * replay's milliseconds, measures the foe's own units.
 */
export interface FoePose {
  /** how far it has gone from its place to its target: 1 touches it, 2 is right over it, below 0 it draws back */
  reach: number;
  /** a step to the side of that line, and the height over the ground */
  side: number; lift: number;
  /** leaning, in radians: below 0 the head goes down, for it faces left */
  turn: number;
  /** drawn out (above 1) or drawn together (below 1) */
  long: number;
  /** 0 on its guard, 1 wound up for its own special move: the drawing of a kind knows what that looks like */
  tell: number;
  /** on its feet, going somewhere */
  run: boolean;
  /** -1 while it is turned round */
  face: 1 | -1;
  /** what it had in its hand is in the air */
  bare: boolean;
}
/** What of it the drawing of a kind has to know. `grown`: how often it has done what makes it harder, for the size of what it rolls. */
export type Bearing = Pick<FoePose, 'tell' | 'bare'> & { grown?: number };
export interface FoeMove {
  how: FoeMotion;
  /** a move with a name of its own; the others are its ordinary blows */
  own: boolean;
  target: number;
  /** it begins to wind up, it lands (or would have), it is back in its place */
  from: number; at: number; end: number;
  /** broken off before it landed */
  cut?: number;
  /** when the blow before this one of the same row landed: the foe is still at its target */
  after?: number;
  /** when what it had thrown came back to it */
  back?: number;
  /** how the move before has left it, if there was no time to go home */
  lead?: FoePose;
  /** whoever it was after was not there any more: what runs at them runs on (A89) */
  past?: true;
  /** how often it had done this before (A89), and when another one took its place, whose count begins anew */
  grown?: number; over?: number;
}

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const HOME: FoePose = { reach: 0, side: 0, lift: 0, turn: 0, long: 1, tell: 0, run: false, face: 1, bare: false };
/** the strike itself, how long the foe stays where it has struck, its way back */
export const TIMES: Record<FoeMotion, readonly [strike: number, stay: number, back: number]> = {
  rush: [210, 110, 420], thrust: [110, 50, 260], bite: [190, 90, 300], slash: [130, 110, 300], strike: [150, 110, 300],
  sweep: [200, 150, 330], slam: [170, 220, 360], spray: [150, 170, 200], call: [120, 420, 260], drum: [200, 130, 340],
  wrap: [160, 170, 360], hold: [90, 170, 320], plunge: [230, 640, 380], quills: [240, 380, 400], throw: [300, 160, 220], whirl: [240, 190, 360], snap: [120, 150, 300],
  runby: [230, 300, 640], pounce: [230, 130, 380], roll: [330, 120, 560], bound: [0, 0, 420], topple: [0, 0, 420], drop: [250, 980, 380], kick: [170, 90, 400],
  cling: [240, 170, 380], burst: [140, 260, 320], bide: [210, 110, 420],
};
/** how far it draws back before it strikes; who stays in its place has none */
const DRAW: Partial<Record<FoeMotion, number>> = { rush: 0.2, thrust: 0.13, bite: 0.08, slash: 0.05, strike: 0.07, sweep: 0.05, slam: 0.04, drum: 0.05, wrap: 0.06, snap: 0.05, runby: 0.2, roll: 0.08 };
/** how high a diver climbs and how far past its target, and the time it takes a body that is called off to be itself again */
const CLIMB = 64, BEYOND = 2.3, CALM_MS = 260, BLEND_MS = 170;
/** how far behind its target stands what has run past it; how near one comes with a ball before it, creeping, and sitting on a back */
const PAST = 3.6, ROLLED = 0.84, CREPT = 0.24, CREEP_MS = 1300, SEAT = 2.5;
/** one stiff-legged hop, and the time it takes to fall over */
export const HOP_MS = 420, FALL_MS = 260;
/** a recording that begins in the middle of a blow does not say when it was wound up */
const UNSEEN_MS = 340;
/** what it does with nobody in its eye: nobody is marked as its target */
export const AIMLESS: ReadonlySet<FoeMotion> = new Set(['call', 'bound', 'topple']);
/** what lies there dead goes on lying there while it breaks up; and how far from its end a blow is that was stopped in the last moment */
const LIES_MS = 900, SHORT_MS = 90;

/** Every move of the foe in front, from the events of one recorded piece of a fight and the moments they are played at. */
export function planMoves(events: readonly StageEventView[], times: readonly number[], k: number): FoeMove[] {
  const moves: FoeMove[] = [];
  let open: FoeMove[] = [], floor = 0;
  const close = (m: FoeMove) => {
    const last = moves.at(-1);
    if (last && last.how === m.how && m.own && last.target === m.target && m.from === last.at && !last.cut) m.after = last.at;
    else if (last && last.end > m.from) m.lead = poseOf(last, m.from);
    moves.push(m);
  };
  // the recording goes by quarters of a second: a blow may have been due a moment before whatever has stopped it, and still has not landed
  const call = (at: number) => { for (const m of open) if (m.from < at) close({ ...m, at: Math.max(m.at, at + SHORT_MS), cut: at, end: at + (m.how === 'topple' ? LIES_MS : CALM_MS) }); open = []; floor = at; };
  events.forEach((e, i) => {
    const at = times[i]!;
    if (e.k === 'enc') { call(at); const last = moves.at(-1); if (last) { last.over = at; last.end = Math.min(last.end, at); } }
    else if (e.k === 'wind') {
      // what it lay in wait for has come: the same move, only sooner (A89)
      const lain = e.sprung ? open.findLast((m) => m.how === e.how && m.target === (e.tgt ?? 0)) : undefined;
      if (lain) lain.at = at + e.w * k;
      else if (e.how) open.push({ how: e.how, own: !!e.ability, target: e.tgt ?? 0, from: at, at: at + e.w * k, end: 0, ...(e.grown && { grown: e.grown }) });
    } else if (e.k === 'gone') {
      const m = open.find((x) => x.how === 'bound' || x.how === 'topple');
      open = [];
      if (m) close({ ...m, at, end: at + TIMES[m.how][2] });
      floor = at;
    } else if ((e.k === 'mon' && e.how) || e.k === 'howl') {
      // the next of several blows is announced before this one is settled, so it is the wind-up that ends now which has landed
      const n = open.reduce((best, m, j) => (Math.abs(m.at - at) < Math.abs((open[best]?.at ?? Infinity) - at) ? j : best), 0);
      const m = open.splice(0, n + 1).at(-1)
        ?? (e.k === 'mon' ? { how: e.how!, own: !!e.ability, target: 0, from: Math.max(floor, at - UNSEEN_MS), at, end: 0 } : undefined);
      const past = e.k === 'mon' && (e.res === 'dodge' || e.res === 'evade');
      if (m) { const [, stay, back] = TIMES[m.how]; close({ ...m, at, end: at + stay + back, target: (e.k === 'mon' ? e.tgt : m.target) ?? 0, ...(past && { past }) }); }
    } else if ((e.k === 'hit' || e.k === 'ally') && e.back) {
      const m = moves.at(-1);
      if (m?.how === 'throw') m.back = at;
    } else if (e.k === 'break' || e.k === 'kill' || e.k === 'reset' || (e.k === 'flee' && e.ok)) call(at);
  });
  // the piece ends while the next blow is on its way
  for (const m of open) close({ ...m, end: m.at });
  return moves;
}

/** The pose of one move at a moment, if nothing came between. */
function curve(m: FoeMove, now: number): FoePose {
  const [strike, stay, back] = TIMES[m.how], own = m.own;
  if (m.after !== undefined && now < m.at) {
    // between two blows of a row: up and down again beside its target
    const beat = Math.sin(Math.PI * clamp01((now - m.after) / Math.max(1, m.at - m.after)));
    switch (m.how) {
      case 'drum': return { ...HOME, reach: 1 - 0.07 * beat, lift: 4 * beat, turn: 0.05 * beat - 0.05, tell: 0.4 + 0.6 * beat };
      // from where it stands, one stone after the other
      case 'kick': return { ...HOME, ...lash(m.at - strike, now) };
      case 'cling': return { ...HOME, reach: SEAT, lift: 25 + 2 * beat, turn: 0.16 - 0.1 * beat, long: 1 + 0.08 * beat, face: -1 };
      default: return { ...HOME, reach: 1, long: 1 + 0.1 * beat, turn: -0.04 * beat };
    }
  }
  const launch = Math.max(m.from, m.at - strike), g = clamp01((now - m.from) / Math.max(1, launch - m.from));
  const d = clamp01((now - launch) / Math.max(1, m.at - launch)), h = clamp01((now - m.at) / stay), b = clamp01((now - m.at - stay) / back);
  /** the posture of winding up, gone when it lands; that of the blow, there when it lands; what is left of it on the way back */
  const up = smooth(g) * (1 - d), away = 1 - smooth(b), hit = d * d * away, hop = 4 * b * (1 - b), leap = Math.sin(Math.PI * d);
  const draw = DRAW[m.how] ?? 0, go = now < launch ? -draw * smooth(g) : now < m.at ? mix(-draw, 1, d) : away;
  const ready = now < launch ? smooth(g / 0.8) : 1 - smooth(d);
  const pose: FoePose = { ...HOME, reach: go, tell: own ? ready : 0, run: (d > 0 && d < 1) || (b > 0 && b < 1) };
  switch (m.how) {
    // head down, it scrapes the ground, then runs
    case 'rush': return { ...pose, side: d ? 0 : Math.sin(now / 34) * 1.2 * g, turn: -0.1 * up - 0.14 * hit, long: 1 - 0.07 * up + 0.1 * hit };
    case 'thrust': return { ...pose, turn: -0.04 * up - 0.1 * hit, long: 1 - 0.09 * up + 0.14 * hit };
    // crouches and springs
    case 'bite': return { ...pose, lift: 12 * leap + 8 * hop, turn: -0.06 * up - 0.18 * hit, long: 1 - 0.09 * up + 0.06 * hit };
    // its feet stay on the ground: what it has stretched out does the biting, and stays out until it has bitten
    case 'snap': return { ...pose, reach: go * 0.46, turn: 0.05 * up - 0.08 * hit, long: 1 - 0.05 * up + 0.1 * hit, tell: now < launch ? smooth(g) : away };
    case 'slash': return { ...pose, side: 6 * up - 5 * hit, turn: 0.13 * up - 0.16 * hit, lift: 5 * hop };
    // whoever pushes stays bent into the push
    case 'strike': return { ...pose, lift: 3 * up + 5 * hop, turn: 0.07 * up - 0.13 * hit, tell: own ? (now < launch ? smooth(g / 0.8) : 1 - 0.4 * d) * away : 0 };
    case 'sweep': return { ...pose, reach: go * 0.94, side: 12 * up - 13 * hit, turn: 0.05 * up - 0.06 * hit, long: 1 - 0.05 * up + 0.07 * hit };
    // spins about, and what it has behind is in front when it lands
    case 'whirl': return { ...pose, reach: go * 0.94, side: 10 * up - 6 * hit, turn: 0.06 * leap, long: 1 - 0.3 * leap, face: (d > 0.5 || h > 0) && b < 0.4 ? -1 : 1, tell: now < launch ? smooth(g / 0.8) : 1 - smooth(d * 2) };
    case 'slam': return { ...pose, lift: 9 * up + 7 * leap, turn: 0.14 * up - 0.11 * hit, long: 1 - 0.09 * up + 0.14 * hit * (1 - h) };
    // keeps its distance: it fills itself and lets go
    case 'spray': return { ...pose, reach: 0.1 * hit, turn: 0.1 * up - 0.1 * hit, long: 1 - 0.08 * up + 0.1 * hit, run: false };
    // its head thrown back
    case 'call': return { ...pose, reach: 0, turn: 0.17 * up + 0.22 * hit, long: 1 - 0.05 * up - 0.05 * hit, run: false, tell: own ? (now < launch ? smooth(g / 0.6) : away) : 0 };
    // upright from the first beat to the last
    case 'drum': return { ...pose, lift: 10 * leap + 8 * hop, tell: now < launch ? smooth(g / 0.7) : mix(1, 0.4, d) * away };
    case 'wrap': return { ...pose, long: 1 - 0.07 * up + 0.16 * hit * (1 - h) };
    // at once in place, a twitch that makes the hasty move, then nothing at all for too long
    case 'hold': return { ...pose, reach: now < launch ? 0.1 * Math.max(0, 1 - Math.abs(g - 0.42) / 0.09) : mix(0, 1, d) * (now < m.at ? 1 : away), turn: -0.1 * hit, tell: now < launch ? smooth(g / 0.3) : 1 - smooth(d) };
    // climbs over the head of its target and beyond, falls on it from behind, and then sits there
    case 'plunge': return {
      ...pose, run: false, reach: now < launch ? BEYOND * smooth((g - 0.2) / 0.75) : mix(BEYOND, 1, d) * (now < m.at ? 1 : away),
      lift: now < launch ? CLIMB * smooth(g / 0.55) : CLIMB * (1 - d * d) + 14 * hop, turn: -0.5 * leap, face: now >= launch && now < m.at ? -1 : 1,
      tell: now < launch ? smooth(g / 0.3) : now < m.at ? 1 : mix(1, 0.3, smooth(h * 2)) * away,
    };
    // turns its back, rattles, and comes in backwards
    case 'quills': return { ...pose, side: d ? 0 : Math.sin(now / 26) * 0.9 * clamp01(g * 2 - 0.6), reach: now < launch ? -0.1 * smooth(g) : go, tell: now < launch ? smooth(g / 0.35) : away };
    // from its place; the arm comes over when the stone leaves
    case 'throw': return { ...pose, reach: 0, run: false, turn: now < launch ? 0.07 * smooth(g) : mix(0.07, -0.1, smooth(d * 2)) * away, tell: now < launch ? smooth(g / 0.8) : 1 - smooth(d * 2.4), bare: now >= launch };
    // runs like the others; where nobody is, it runs on, turns far behind and trots home round whoever has let it by
    case 'runby': {
      const run = { ...pose, side: d ? 0 : Math.sin(now / 34) * 1.2 * g, turn: -0.1 * up - 0.14 * hit, long: 1 - 0.07 * up + 0.1 * hit };
      return !m.past || now < m.at ? run : { ...HOME, run: true, reach: b > 0 ? mix(PAST, 0, smooth(b)) : mix(1, PAST, 1 - (1 - h) ** 2), side: 7 * smooth(h * 4) + 20 * Math.sin(Math.PI * b), turn: -0.1 * (1 - h), face: b > 0 ? -1 : 1 };
    }
    // flat on the ground it creeps nearer, its rump wriggles, and then it is there in one leap
    case 'pounce': {
      const crept = CREPT * smooth((Math.min(now, launch) - m.from) / CREEP_MS), near = clamp01((now - launch + 260) / 260);
      return { ...pose, run: d > 0 && b < 1 && !(h > 0 && b === 0), reach: now < launch ? crept : now < m.at ? mix(crept, 1, d) : away, side: d ? 0 : Math.sin(now / 24) * 0.9 * near,
        lift: 25 * leap + 9 * hop, turn: 0.1 * leap - 0.2 * hit, long: 1 + 0.06 * leap + 0.08 * hit * (1 - h), tell: now < launch ? smooth((now - m.from) / 280) : 1 - smooth(d * 1.5) };
    }
    // turns round, rocks what it rolls to and fro, comes in backwards behind it, and takes it home again
    case 'roll': return { ...pose, reach: now < launch ? -draw * smooth(g) + 0.035 * Math.sin((now - m.from) / 70) * clamp01(g * 3 - 1) : now < m.at ? mix(-draw, ROLLED, d) : ROLLED * away,
      turn: 0, tell: now < launch ? smooth((now - m.from) / 340) : 1 - smooth(b * 2.4 - 1.4) };
    // stiff-legged, straight up and down again and again; then it is off, and its back is the last that is seen of it
    case 'bound': {
      const hopping = Math.abs(Math.sin(Math.PI * (Math.min(now, m.at) - m.from) / HOP_MS)), off = smooth((now - m.at) / 140);
      const hops = { ...HOME, lift: 24 * hopping * (1 - off), turn: (0.05 - 0.09 * hopping) * (1 - off), long: mix(0.95 + 0.07 * hopping, 1, off), tell: smooth((now - m.from) / 200) * (1 - off) };
      return now < m.at ? hops : { ...hops, run: true, face: -1, lift: hops.lift + 7 * off * Math.abs(Math.sin(Math.PI * (now - m.at) / 210)) };
    }
    // over on its back, and quite still; then up and away
    case 'topple': {
      const fall = clamp01((now - m.from) / FALL_MS), off = clamp01((now - m.at) / 130);
      return now < m.at ? { ...HOME, lift: 9 * Math.sin(Math.PI * fall), turn: 0.16 * Math.sin(Math.PI * fall), tell: smooth(fall) }
        : { ...HOME, run: off === 1, face: off < 1 ? 1 : -1, lift: 8 * Math.sin(Math.PI * off), tell: 1 - smooth(off) };
    }
    // up with what it holds until it hangs right over its target; lets go; and comes down beside it to pick up what is left
    case 'drop': {
      const down = smooth(h / 0.3), pick = h > 0.34 && !b ? Math.abs(Math.sin(now / 150)) : 0;
      return { ...HOME, run: false, bare: now >= launch, reach: now < launch ? 2 * smooth((g - 0.15) / 0.65) : now < m.at ? 2 : mix(2, 1, down) * away,
        lift: now < launch ? CLIMB * 1.15 * smooth(g / 0.55) + 2.5 * Math.sin(now / 120) * g : CLIMB * 1.15 * (1 - down) + 15 * hop, turn: -0.16 * pick,
        tell: now < launch ? smooth(g / 0.25) : 1 - 0.95 * down + 0.5 * Math.sin(Math.PI * b) };
    }
    // its back to them, and from where it stands
    case 'kick': return { ...pose, reach: 0, run: false, ...lash(launch, now, now < launch ? smooth(g / 0.55) : away) };
    // round behind its target and on to its back; there it sits as long as it bites
    case 'cling': return { ...pose, run: false, reach: now < m.at ? mix(-0.05 * smooth(g), SEAT, d) : SEAT * away, side: -16 * leap - 14 * Math.sin(Math.PI * b), lift: now < m.at ? mix(10 * smooth(g), 25, d) + 16 * leap : 25 * away + 12 * hop,
      turn: 0.16 * hit, face: d > 0.55 && !b ? -1 : 1, tell: 0 };
    // it swells where it stands until it cannot hold any more
    case 'burst': return { ...pose, reach: 0, run: false, side: Math.sin(now / 21) * 1.1 * clamp01(g * 4 - 3) * (d ? 0 : 1), long: 1 + 0.1 * hit * (1 - h), tell: now < launch ? smooth(g) : 1 - smooth(d * 1.2) };
    // stands side-on and only looks, its head up, until there is something to run at
    case 'bide': {
      const near = clamp01((now - launch + 170) / 170);
      return { ...pose, reach: now < launch ? -0.06 * smooth(near) : now < m.at ? mix(-0.06, 1, d) : away, turn: 0.07 * smooth(g * 4) * (1 - near) - 0.1 * near * (1 - d) - 0.14 * hit, long: 1 - 0.07 * near * (1 - d) + 0.1 * hit };
    }
  }
}
/** Legs cocked under the body, then out: what they have hit flies from that moment on. `k`: how far it has turned its back. */
function lash(launch: number, now: number, k = 1): Pick<FoePose, 'tell' | 'turn'> {
  const out = smooth(1 - Math.abs(now - launch) / 120);
  return { tell: (0.6 + 0.4 * out) * k, turn: 0.05 * out };
}
const between = (a: FoePose, b: FoePose, k: number): FoePose => ({
  reach: mix(a.reach, b.reach, k), side: mix(a.side, b.side, k), lift: mix(a.lift, b.lift, k), turn: mix(a.turn, b.turn, k), long: mix(a.long, b.long, k), tell: mix(a.tell, b.tell, k), run: b.run, face: b.face, bare: b.bare,
});
export function poseOf(m: FoeMove, now: number): FoePose {
  // what is killed where it lies stays where it lies
  if (m.cut !== undefined && now >= m.cut) return between(poseOf({ ...m, cut: undefined }, m.cut), HOME, m.how === 'topple' ? 0 : smooth((now - m.cut) / CALM_MS));
  const pose = curve(m, now);
  return m.lead && now < m.from + BLEND_MS ? between(m.lead, pose, smooth((now - m.from) / BLEND_MS)) : pose;
}

/** How often the foe in front has done what makes it harder, as far as anybody has seen: what it rolls is that much bigger (A89). */
export function grownBy(moves: readonly FoeMove[], now: number): number {
  const last = moves.findLast((m) => m.how === 'roll' && m.from <= now);
  if (!last) return moves.find((m) => m.how === 'roll')?.grown ?? 0;
  if (moves.some((m) => m.from >= last.from && m.over !== undefined && m.over <= now) || (last.cut !== undefined && last.cut <= now)) return 0;
  return (last.grown ?? 0) + (now >= last.at ? 1 : 0);
}

/** What the foe in front is doing. Where nothing may move, it still shows what it is winding up for. */
export function foeAt(moves: readonly FoeMove[], now: number, still = false): { move: FoeMove; pose: FoePose } | null {
  for (let i = moves.length - 1; i >= 0; i--) {
    const move = moves[i]!;
    if (move.from > now) continue;
    if (now >= move.end) return null;
    return { move, pose: still ? { ...HOME, tell: move.own && now < Math.min(move.at, move.cut ?? Infinity) ? 1 : 0 } : poseOf(move, now) };
  }
  return null;
}

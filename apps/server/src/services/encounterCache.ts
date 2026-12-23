import { copyCombat, runCombat, stepCombat, type CombatInit, type Command } from '@aincrad/game-engine';

type Replay = ReturnType<typeof runCombat>;
interface Order { at: number; text: string }
/** A battle as it stood at one tick, and the orders it was worked out with. */
interface Moment { replay: Replay; orders: Order[] }
interface Entry { key: string; /** oldest first */ moments: Moment[]; /** over, and written down (replays.ts) */ kept?: boolean }

/** Ticks simulated at a time while catching up on a long battle, and how long it goes on (ms) before others get a turn. */
const CHUNK_TICKS = 2;
const STRETCH_MS = 25;
/** Behind by no more than this, a read works the rest out itself. */
const NEAR_TICKS = 10;
const FRAME_EVERY = 10;
/** What is kept of a running battle besides its newest moment: the last seconds closely, and a few older moments. */
const KEEP = { closely: 30, every: 3, older: 400, apart: 100 };

const ordersOf = (commands: Command[]): Order[] => commands.map((c) => ({ at: c.atTick, text: JSON.stringify(c) }));
/** Whether two lists of orders tell the same battle up to `tick`: they differ at most in orders that take effect later. */
const samePast = (a: Order[], b: Order[], tick: number) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.text !== b[i]?.text && Math.min(a[i]?.at ?? Infinity, b[i]?.at ?? Infinity) < tick) return false;
  }
  return true;
};
/** Whether whoever worked out `all` had heard of every order in `some`. */
const includes = (all: Order[], some: Order[]) => some.every((o, i) => o.text === all[i]?.text);
const tickOf = (m: Moment) => m.replay.state.tick;

/** Shared raw simulation only. The caller checks membership and redacts separately for each observer.
 * Advance a private copy so a concurrent older read suspended at await never sees a later tick.
 *
 * Several people watch one battle and give orders in it, so requests are answered a little out of order: one asks for the
 * tick before the newest, another brings an order that takes effect just before it. Moments of the last seconds are kept,
 * so that either goes on from there; without them the battle would be fought again from its first tick, which for a full
 * raid is many seconds of work. */
export class EncounterCache {
  private entries = new Map<string, Entry>();
  private catching = new Map<string, Promise<void>>();
  /** ticks fought so far, every repetition counted */
  worked = 0;
  /** `limit` battles in all, of which `finished` that are over (a full raid's replay weighs some ten megabytes). */
  constructor(private limit = 16, private finished = 4) {}

  /**
   * The latest moment already worked out that is still true and not later than `tick`. A reader held up for so long that
   * every moment before its tick is gone is shown the next one after it, rather than fighting the whole battle again.
   */
  private latest(id: string, init: CombatInit, orders: Order[], tick: number): Replay | undefined {
    const e = this.entries.get(id);
    if (e?.key !== keyOf(init)) return undefined;
    return (e.moments.findLast((m) => tickOf(m) <= tick && samePast(m.orders, orders, tickOf(m)))
      ?? e.moments.find((m) => tickOf(m) > tick && includes(m.orders, orders)))?.replay;
  }

  private extend(prior: Replay, init: CombatInit, commands: Command[], tick: number): Replay {
    const state = copyCombat(prior.state);
    const frames = prior.frames.slice();
    const events = prior.events.concat(stepCombat(init, state, commands, tick, frames, FRAME_EVERY));
    this.worked += state.tick - prior.state.tick;
    return { state, frames, events };
  }

  private fromTheStart(init: CombatInit, commands: Command[], tick: number): Replay {
    const replay = runCombat(init, commands, tick, FRAME_EVERY);
    this.worked += replay.state.tick;
    return replay;
  }

  private keep(id: string, init: CombatInit, orders: Order[], replay: Replay): Replay {
    const before = this.entries.get(id), key = keyOf(init), tick = replay.state.tick;
    const known = before?.key === key ? before.moments : [];
    this.entries.delete(id);
    // a reader that has not heard of the newest order yet gets its answer, but it is not what the battle went on from
    const outdated = known.some((m) => m.orders.length > orders.length && !samePast(m.orders, orders, tick));
    const moments = outdated ? known
      : [...known.filter((m) => tickOf(m) !== tick && samePast(m.orders, orders, tickOf(m))), { replay, orders }].sort((a, b) => tickOf(a) - tickOf(b));
    this.entries.set(id, { key, moments: thin(moments), kept: before?.key === key && before.kept });
    const over = [...this.entries].filter(([, e]) => isOver(e)).map(([other]) => other);
    for (const other of over.slice(0, Math.max(0, over.length - this.finished))) this.entries.delete(other);
    for (const other of this.entries.keys()) if (this.entries.size > this.limit && other !== id) this.entries.delete(other);
    return replay;
  }

  /** Battles that are over and still at hand, but not written down yet; `write` says whether it could be. */
  async writeDown(write: (id: string, replay: Replay) => Promise<boolean>): Promise<void> {
    for (const [id, entry] of [...this.entries]) {
      if (isOver(entry) && !entry.kept && await write(id, entry.moments.at(-1)!.replay)) entry.kept = true;
    }
  }

  read(id: string, init: CombatInit, commands: Command[], tick: number): Replay {
    const orders = ordersOf(commands), from = this.latest(id, init, orders, tick);
    if (!from) return this.keep(id, init, orders, this.fromTheStart(init, commands, tick));
    if (from.state.tick < tick && !from.state.outcome) return this.keep(id, init, orders, this.extend(from, init, commands, tick));
    // still being read: last in line to be dropped
    const entry = this.entries.get(id)!;
    this.entries.delete(id);
    this.entries.set(id, entry);
    return from;
  }

  /**
   * Brings a battle up to `tick` in small steps, letting other requests run in between: after a restart, or when an
   * old battle is opened, a full raid takes many seconds to replay. A `read` right after is then short. For a battle that
   * is over, `kept` looks up what was written down of it, which spares all the work.
   */
  async catchUp(id: string, init: CombatInit, commands: Command[], tick: number, kept?: () => Promise<Replay | null>): Promise<void> {
    for (let busy = this.catching.get(id); busy; busy = this.catching.get(id)) await busy;
    const orders = ordersOf(commands), start = this.latest(id, init, orders, tick);
    if (start && (start.state.outcome || start.state.tick + NEAR_TICKS >= tick)) return;
    const work = (async () => {
      const known = await kept?.();
      if (known) {
        this.keep(id, init, orders, known);
        this.entries.get(id)!.kept = true;
        return;
      }
      // its own copy, carried forward in place: nobody sees it before it is kept
      const r = start ? { state: copyCombat(start.state), frames: start.frames.slice(), events: start.events.slice() } : this.fromTheStart(init, commands, 0);
      const began0 = r.state.tick;
      let began = performance.now();
      while (!r.state.outcome && r.state.tick < tick) {
        if (performance.now() - began >= STRETCH_MS) {
          await new Promise<void>((next) => { setImmediate(next); });
          began = performance.now();
        }
        r.events.push(...stepCombat(init, r.state, commands, Math.min(tick, r.state.tick + CHUNK_TICKS), r.frames, FRAME_EVERY));
      }
      this.worked += r.state.tick - began0;
      this.keep(id, init, orders, r);
    })();
    this.catching.set(id, work);
    try { await work; } finally { this.catching.delete(id); }
  }
}

const isOver = (e: Entry) => Boolean(e.moments.at(-1)!.replay.state.outcome);
const keyOf = (init: CombatInit) => `${init.rulesVersion}:${init.seed}`;

/** Of a battle that is over only its end is kept; of a running one the last seconds, and a few moments before them. */
function thin(moments: Moment[]): Moment[] {
  const newest = moments.at(-1)!;
  if (newest.replay.state.outcome) return [newest];
  let last = -Infinity;
  return moments.filter((m) => {
    const age = tickOf(newest) - tickOf(m);
    if (m !== newest && (age > KEEP.older || tickOf(m) - last < (age > KEEP.closely ? KEEP.apart : KEEP.every))) return false;
    last = tickOf(m);
    return true;
  });
}

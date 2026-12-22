import { runCombat, stepCombat, type CombatInit, type Command } from '@aincrad/game-engine';

type Replay = ReturnType<typeof runCombat>;
interface Entry { key: string; commands: string[]; result: Replay }

/** Ticks simulated before the event loop gets a turn while catching up on a long battle. */
const CHUNK_TICKS = 10;
const FRAME_EVERY = 10;

/** Shared raw simulation only. The caller checks membership and redacts separately for each observer.
 * Advance a private copy so a concurrent older read suspended at await never sees a later tick. */
export class EncounterCache {
  private entries = new Map<string, Entry>();
  private catching = new Map<string, Promise<void>>();
  constructor(private limit = 16) {}

  /**
   * What is already simulated and still true: the same battle, and every order added since takes effect at a tick not
   * simulated yet (an order never changes the past, so it does not send the battle back to its first tick).
   */
  private prior(id: string, init: CombatInit, commands: Command[]): Replay | undefined {
    const e = this.entries.get(id);
    if (!e || e.key !== `${init.rulesVersion}:${init.seed}` || e.commands.length > commands.length) return undefined;
    if (e.commands.some((c, i) => c !== JSON.stringify(commands[i]))) return undefined;
    return commands.slice(e.commands.length).every((c) => c.atTick >= e.result.state.tick) ? e.result : undefined;
  }

  private extend(prior: Replay, init: CombatInit, commands: Command[], tick: number): Replay {
    const state = structuredClone(prior.state);
    const frames = prior.frames.slice();
    const events = prior.events.concat(stepCombat(init, state, commands, tick, frames, FRAME_EVERY));
    return { state, frames, events };
  }

  private keep(id: string, init: CombatInit, commands: Command[], result: Replay) {
    this.entries.delete(id);
    if (this.entries.size >= this.limit) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(id, { key: `${init.rulesVersion}:${init.seed}`, commands: commands.map((c) => JSON.stringify(c)), result });
    return result;
  }

  read(id: string, init: CombatInit, commands: Command[], tick: number): Replay {
    const prior = this.prior(id, init, commands);
    if (prior && prior.state.tick > tick) return runCombat(init, commands, tick, FRAME_EVERY);
    if (!prior) return this.keep(id, init, commands, runCombat(init, commands, tick, FRAME_EVERY));
    return this.keep(id, init, commands, prior.state.tick === tick || prior.state.outcome ? prior : this.extend(prior, init, commands, tick));
  }

  /**
   * Brings a battle up to `tick` in small steps, letting other requests run in between: after a restart, or when an
   * old battle is opened, a full raid takes many seconds to replay. A `read` right after is then short.
   */
  async catchUp(id: string, init: CombatInit, commands: Command[], tick: number): Promise<void> {
    for (let busy = this.catching.get(id); busy; busy = this.catching.get(id)) await busy;
    const start = this.prior(id, init, commands);
    if (start && (start.state.outcome || start.state.tick + CHUNK_TICKS >= tick)) return;
    const work = (async () => {
      let r = start ?? runCombat(init, commands, Math.min(tick, CHUNK_TICKS), FRAME_EVERY);
      while (!r.state.outcome && r.state.tick < tick) {
        await new Promise<void>((next) => { setImmediate(next); });
        r = this.extend(r, init, commands, Math.min(tick, r.state.tick + CHUNK_TICKS));
      }
      this.keep(id, init, commands, r);
    })();
    this.catching.set(id, work);
    try { await work; } finally { this.catching.delete(id); }
  }
}

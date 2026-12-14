import { runCombat, stepCombat, type CombatInit, type Command } from '@aincrad/game-engine';

type Replay = ReturnType<typeof runCombat>;
/** Shared raw simulation only. The caller checks membership and redacts separately for each observer.
 * Advance a private copy so a concurrent older read suspended at await never sees a later tick. */
export class EncounterCache {
  private entries = new Map<string, { revision: string; result: Replay }>();
  constructor(private limit = 16) {}
  read(id: string, init: CombatInit, commands: Command[], tick: number): Replay {
    const revision = JSON.stringify([init.rulesVersion, init.seed, commands]);
    const entry = this.entries.get(id);
    const prior = entry?.revision === revision ? entry.result : undefined;
    let result: Replay;
    if (!prior || prior.state.tick > tick) {
      result = runCombat(init, commands, tick, 10);
      if (prior) return result;
    } else if (prior.state.tick === tick || prior.state.outcome) {
      result = prior;
    } else {
      const state = structuredClone(prior.state);
      const frames = prior.frames.slice();
      const events = prior.events.concat(stepCombat(init, state, commands, tick, frames, 10));
      result = { state, frames, events };
    }
    this.entries.delete(id);
    if (this.entries.size >= this.limit) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(id, { revision, result });
    return result;
  }
}

/**
 * Long work in short stretches. The server is one thread: a night's hunting settled in one go would keep every other
 * player, and the host's health check, waiting until it is done. The work is a generator that pauses wherever it can;
 * between two stretches everyone else gets a turn. How it is cut up changes nothing in what it returns.
 */
export async function inTurns<T>(work: Generator<unknown, T, void>, stretchMs = 25): Promise<T> {
  let began = performance.now();
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - began < stretchMs) continue;
    await new Promise<void>((next) => setImmediate(next));
    began = performance.now();
  }
}

/** Lets so many in at a time. The others wait outside, first come first served, and must hold nothing while they do. */
export class Turnstile {
  private inside = 0;
  private readonly line: (() => void)[] = [];
  constructor(private readonly room: number) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.inside >= this.room) await new Promise<void>((next) => { this.line.push(next); });
    else this.inside++;
    try {
      return await work();
    } finally {
      const next = this.line.shift();
      // the place goes straight to the next in line, so nobody slips in between
      if (next) next();
      else this.inside--;
    }
  }
}

/** The same for each of them, one after the other. One that fails keeps none of the others waiting; what went wrong is told at the end. */
export async function eachInTurn<T>(all: readonly T[], act: (one: T) => Promise<unknown>): Promise<void> {
  const failures: unknown[] = [];
  for (const one of all) {
    try {
      await act(one);
    } catch (err) {
      failures.push(err);
    }
  }
  if (failures.length > 1) throw new AggregateError(failures, `${failures.length} of ${all.length} failed`);
  if (failures.length) throw failures[0];
}

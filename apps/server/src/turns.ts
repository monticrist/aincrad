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

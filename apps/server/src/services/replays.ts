import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { eq } from 'drizzle-orm';
import type { runCombat } from '@aincrad/game-engine';
import type { Db } from '../db/client.ts';
import { battleReplays } from '../db/schema.ts';
import { inTurns } from '../turns.ts';

/**
 * A fight that is over, kept as it went. It could be worked out again from its start and its orders, and is for battles
 * from before anything was kept. But a full raid takes many seconds of work, on a small server minutes, and that each time
 * somebody looks back at it after the server has slept.
 */
export type Replay = ReturnType<typeof runCombat>;

const pack = promisify(gzip), unpack = promisify(gunzip);
/** Ten megabytes of JSON would hold everybody up; line by line, others get their turn in between. */
const PER_LINE = { frames: 20, events: 500 } as const;

function* written({ state, ...rest }: Replay): Generator<void, string, void> {
  const lines = [JSON.stringify(state)];
  for (const part of ['frames', 'events'] as const) {
    for (let i = 0; i < rest[part].length; i += PER_LINE[part]) {
      yield;
      lines.push(JSON.stringify({ [part]: rest[part].slice(i, i + PER_LINE[part]) }));
    }
  }
  return lines.join('\n');
}

function* read(text: string): Generator<void, Replay, void> {
  const [state, ...lines] = text.split('\n');
  const replay: Replay = { state: JSON.parse(state!) as Replay['state'], frames: [], events: [] };
  for (const line of lines) {
    yield;
    const { frames = [], events = [] } = JSON.parse(line) as Partial<Replay>;
    replay.frames.push(...frames);
    replay.events.push(...events);
  }
  return replay;
}

export async function keepReplay(db: Db, battleId: string, replay: Replay): Promise<void> {
  await db.insert(battleReplays).values({ battleId, replay: await pack(await inTurns(written(replay))) }).onConflictDoNothing();
}

export async function keptReplay(db: Db, battleId: string): Promise<Replay | null> {
  const [row] = await db.select({ replay: battleReplays.replay }).from(battleReplays).where(eq(battleReplays.battleId, battleId));
  return row ? inTurns(read((await unpack(row.replay)).toString('utf8'))) : null;
}

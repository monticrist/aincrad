import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db/client.ts';
import { forgetOld } from './auth/sessions.ts';
import { settleOverdue, turnWorld } from './services/activity.ts';
import { settleDueAuctions } from './services/market.ts';
import { keepReplays, settleDueBattles } from './services/battle.ts';
import { settleNpcCareers } from './services/npcCareer.ts';
import { keepAppointments } from './services/raid.ts';
import { writeVisits } from './services/visits.ts';

/**
 * What has to happen whether or not anybody asks for it. What has its hour comes first: a fight that is over leaves the
 * boss room to the raid whose turn it is, and neither waits until everybody's hunting is worked out.
 */
const STEPS: [string, (db: Db, now: Date) => Promise<number | void>][] = [
  ['battles', settleDueBattles], ['appointments', keepAppointments], ['auctions', settleDueAuctions], ['replays', keepReplays],
  ['world', turnWorld], ['activities', settleOverdue], ['careers', settleNpcCareers],
  ['visits', writeVisits],
];

/** Once through everything. A step that fails is reported and holds up none of the others: a raid sets out all the same. */
export async function workerPass(db: Db, now: () => Date, failed: (step: string, err: unknown) => void): Promise<Record<string, number>> {
  const done: Record<string, number> = {};
  for (const [step, run] of STEPS) {
    try {
      done[step] = (await run(db, now())) ?? 0;
    } catch (err) {
      failed(step, err);
    }
  }
  return done;
}

/**
 * Persistent background worker (in-process for the modular monolith). It holds no state of its own:
 * everything is read from the DB, so a restart simply resumes with the overdue activities.
 */
export function startWorker(db: Db, intervalMs: number, log: FastifyBaseLogger, now: () => Date = () => new Date()) {
  let running = false;
  let ticks = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const { activities, auctions } = await workerPass(db, now, (step, err) => log.error({ err, step }, 'worker step failed'));
      if (activities) log.info({ settled: activities }, 'worker settled activities');
      if (auctions) log.info({ auctions }, 'worker settled auctions');
      // the first time at once: a server that sleeps when nobody comes may never be up for an hour
      if (ticks++ % 240 === 0) await forgetOld(db, now());
    } catch (err) {
      log.error({ err }, 'worker pass failed');
    } finally {
      running = false;
    }
  };
  void tick();
  const handle = setInterval(tick, intervalMs);
  return () => clearInterval(handle);
}

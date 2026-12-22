import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db/client.ts';
import { purgeExpiredSessions } from './auth/sessions.ts';
import { settleOverdue } from './services/activity.ts';
import { settleDueAuctions } from './services/market.ts';
import { settleDueBattles } from './services/battle.ts';
import { settleNpcCareers } from './services/npcCareer.ts';
import { keepAppointments } from './services/raid.ts';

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
      const n = await settleOverdue(db, now());
      if (n > 0) log.info({ settled: n }, 'worker settled activities');
      const sold = await settleDueAuctions(db, now());
      if (sold > 0) log.info({ auctions: sold }, 'worker settled auctions');
      await settleDueBattles(db, now());
      await keepAppointments(db, now());
      await settleNpcCareers(db, now());
      if (++ticks % 240 === 0) await purgeExpiredSessions(db, now());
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

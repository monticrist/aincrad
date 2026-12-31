import { loadConfig } from './config.ts';
import { openDb } from './db/client.ts';
import { seedWorld } from './db/seed.ts';
import { backfillStarterKits } from './services/inventory.ts';
import { buildApp } from './app.ts';
import { startWorker } from './worker.ts';
import { writeVisits } from './services/visits.ts';

const config = loadConfig();
const handle = await openDb(config.DATABASE_URL, { migrate: true });
await seedWorld(handle.db);
await backfillStarterKits(handle.db);
const app = await buildApp({ db: handle.db, config, now: () => new Date() }, { logger: true });
const stopWorker = startWorker(handle.db, config.WORKER_INTERVAL_MS, app.log);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  stopWorker();
  await app.close();
  await writeVisits(handle.db, new Date(), true).catch((err) => app.log.error({ err }, 'the visits of the last minute are lost'));
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.PORT, host: config.HOST });
app.log.info(`AINCRAD server (${handle.kind}) at ${config.PUBLIC_ORIGIN} password-login=${config.passwordLoginEnabled} google=${config.googleEnabled} dev-login=${config.devLoginEnabled}`);

import { loadConfig } from '../config.ts';
import { openDb } from './client.ts';
import { seedWorld } from './seed.ts';

const config = loadConfig();
const handle = await openDb(config.DATABASE_URL, { migrate: true });
await seedWorld(handle.db);
await handle.close();
console.log(`migrations applied (${handle.kind})`);

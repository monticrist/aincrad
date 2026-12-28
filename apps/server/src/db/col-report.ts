import { sql } from 'drizzle-orm';
import { loadConfig } from '../config.ts';
import { COL_CAUSES } from '../services/ledger.ts';
import { openDb } from './client.ts';
import { colLedger } from './schema.ts';

/**
 * What Col came from and went to in the last days, added up over everybody (docs/ECONOMY_REFERENCES.md): `npm run col -w apps/server [-- 7]`.
 * It names nobody. A local PGlite folder can only be read while the server is not running.
 */
const days = Math.max(1, Number(process.argv[2]) || 7);
const { db, close } = await openDb(loadConfig().DATABASE_URL);
const rows = await db.select({ cause: colLedger.cause, amount: sql<number>`sum(${colLedger.amount})::float8`, times: sql<number>`sum(${colLedger.times})::int`, who: sql<number>`count(distinct ${colLedger.characterId})::int` })
  .from(colLedger).where(sql`${colLedger.day} > (now() at time zone 'UTC')::date - ${days}::int`).groupBy(colLedger.cause);
const of = (causes: readonly string[]) => rows.filter((r) => causes.includes(r.cause)).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
const total = (causes: readonly string[]) => of(causes).reduce((n, r) => n + r.amount, 0);
// what the dead leave behind is told apart: nobody spends it, so it does not count as a use for Col
const spent = COL_CAUSES.gone.filter((c) => c !== 'death');
const made = total(COL_CAUSES.made), gone = -total(spent);
for (const [title, causes, all] of [['came in', COL_CAUSES.made, made], ['was spent for good', spent, gone], ['died with its owner', ['death'], 0], ['only moved', COL_CAUSES.moved, 0]] as const) {
  console.log(`\n${title}${all ? `: ${Math.round(all)}` : ''}`);
  for (const r of of(causes)) console.log(`  ${r.cause.padEnd(12)} ${String(Math.round(r.amount)).padStart(12)}  ${all ? `${Math.round(Math.abs(r.amount) / all * 100)} %`.padStart(6) : ''}  ${r.times} times, ${r.who} characters`);
}
console.log(`\nof ${days} days: ${made ? Math.round(gone / made * 100) : 0} % of what came in has been spent again (to aim for: 70 to 85 %)`);
await close();

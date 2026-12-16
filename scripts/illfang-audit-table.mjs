// Prints an illfang-audit JSON (or two, before/after) as one row per metric. Usage: node scripts/illfang-audit-table.mjs a.json [b.json]
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map((p) => JSON.parse(readFileSync(p, 'utf8')));
const keys = ['outcomes', 'seconds', 'bandsPct', 'surface', 'skillStart', 'skillLunge', 'skillContact', 'skillGapMs', 'disengage15s', 'byWeapon',
  'skillsPerAllyMin', 'basicsPerAllyMin', 'attackersMean', 'attackersMax', 'stationaryClosePct', 'oscillationsPerAllyMin', 'overlapBossTicks',
  'claimTicks', 'claimOnBodyPct', 'blockedTickPct', 'waitTickPct', 'rethinks', 'lunges', 'lungesBlocked', 'obstructed', 'lineBlocked',
  'recoveryWindows', 'recoveryWindowsUsedPct', 'waitingInRecovery', 'waitingFeasiblePct', 'telegraphs', 'telegraphsAbandoned', 'staleTelegraphMs',
  'supportHits', 'supportFarHitsPct', 'supportHitSurface', 'hitsOnAllies', 'hitInPostPct', 'cuts', 'switches', 'guard', 'parry', 'bossPatternHits', 'bossAvoided', 'dodges'];
const fmt = (v) => (v && typeof v === 'object' && 'median' in v ? `med ${v.median} mean ${v.mean} [p10 ${v.p10}, p90 ${v.p90}] n${v.n}` : JSON.stringify(v));
console.log(`rules: ${a.rules}${b ? ` → ${b.rules}` : ''}`);
for (const name of Object.keys(a.configs)) {
  console.log(`\n### ${name}`);
  for (const k of keys) console.log(`${k.padEnd(24)}${fmt(a.configs[name][k])}${b ? `\n${''.padEnd(22)}→ ${fmt(b.configs[name]?.[k])}` : ''}`);
}

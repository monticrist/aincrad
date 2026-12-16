// Illfang Stage 3: before/after tables from the audit matrix (docs/combat/stage3/<rules>_<field>_<loadout>_<small|raid>.json).
// Usage: node scripts/illfang-stage3-table.mjs [dir] > docs/combat/stage3/summary.txt
import { readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2] ?? 'docs/combat/stage3';
const runs = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const j = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  for (const [cfg, r] of Object.entries(j.configs)) runs[`${j.rules}|${j.field}|${j.loadout}|${cfg}`] = { ...r, seeds: f.includes('_raid') ? 2 : 3 };
}
const ROWS = [
  ['outcomes', (r) => Object.entries(r.outcomes ?? {}).map(([k, v]) => `${v} ${k}`).join(', ')],
  ['fight length (s, mean)', (r) => r.seconds],
  ['heading reversals / ally-min', (r) => r.headingReversalsPerAllyMin],
  ['radial reversals / ally-min (Stage 1 measure)', (r) => r.oscillationsPerAllyMin],
  ['claims on any body (Stage 1 measure) %', (r) => r.claimOnBodyPct],
  ['invalid claims (claimer reaching, body standing) %', (r) => r.claimOnStandingPct],
  ['doubly reserved attack places %', (r) => r.doubleClaimPct],
  ['blocked ticks %', (r) => r.blockedTickPct],
  ['  of which evading / front / other', (r) => { const b = r.blockedByPct ?? {}; const f = Object.entries(b).filter(([k]) => k.startsWith('front') || k.startsWith('boss')).reduce((n, [, v]) => n + v, 0); return `${b.evade ?? 0} / ${+f.toFixed(1)} / ${b['adds/other'] ?? 0}`; }],
  ['contact surface distance, median (m)', (r) => r.contactSurface?.median],
  ['contact surface distance, p90 (m)', (r) => r.contactSurface?.p90],
  ['blows beyond reach + tolerance %', (r) => r.contactBeyondPct],
  ['out of reach, standing % (neutral hold)', (r) => r.neutralHoldPct],
  ['out of reach, moving %', (r) => r.positioningPct],
  ['Sword Skills / basics per ally-min', (r) => `${r.skillsPerAllyMin} / ${r.basicsPerAllyMin}`],
  ['simultaneous attackers (mean)', (r) => r.attackersMean],
  ['boss within 3 m of a wall %', (r) => r.bossNearWallPct],
  ['boss path, m per minute', (r) => r.bossPathPerMin],
  ['front modes attack/ready/observe %', (r) => (r.modesPct && Object.keys(r.modesPct).length ? `${r.modesPct.attack ?? 0} / ${r.modesPct.ready ?? 0} / ${r.modesPct.observe ?? 0}` : '—')],
  ['replans / ally-min (all reasons)', (r) => (r.replansPerAllyMin ? +Object.values(r.replansPerAllyMin).reduce((n, v) => n + v, 0).toFixed(2) : '—')],
];
const fmt = (v) => (v === undefined || v === null || v === '' ? '—' : String(v));
const out = [];
for (const field of ['40x20', '60x40']) for (const loadout of ['default', 'novice', 'experienced']) {
  out.push(`\n### ${field.replace('x', ' × ')} m · loadout ${loadout}\n`);
  const cfgs = ['solo', 'duo', 'party6', 'raid48'];
  out.push(`| metric | ${cfgs.map((c) => `${c} 1.5 | ${c} 1.6`).join(' | ')} |`);
  out.push(`|---|${cfgs.map(() => '---:|---:').join('|')}|`);
  for (const [label, f] of ROWS) {
    const cells = cfgs.flatMap((c) => ['combat-1.5', 'combat-1.6'].map((rv) => { const r = runs[`${rv}|${field}|${loadout}|${c}`]; return r ? fmt(f(r)) : 'n/a'; }));
    out.push(`| ${label} | ${cells.join(' | ')} |`);
  }
}
console.log(`Illfang Stage 3 audit matrix: seeds 1-3 (solo, duo, party6) and 1-2 (raid48), identical for both rules.${out.join('\n')}`);

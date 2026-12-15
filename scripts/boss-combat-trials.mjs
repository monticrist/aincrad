// R1.6 boss combat trials (combat-1.0): compares raid sizes, positioning, knowledge, competency and prepared plans
// across seeds, and the identical rooms under combat-0.9 (stagger-lock baseline). Deterministic.
// Usage: node --import tsx scripts/boss-combat-trials.mjs [seeds=8] [out.json]
import { writeFileSync } from 'node:fs';
import { runCombat } from '@aincrad/game-engine';
import { bossMetrics, bossRaid, FULL_PARTY } from '../packages/game-engine/test/boss.helpers.ts';

const SEEDS = Number(process.argv[2] ?? 8);
const out = process.argv[3];
const ids = (parties, size) => 'ABCD'.slice(0, parties).split('').flatMap((p) => [`${p}-p1`, ...FULL_PARTY.slice(0, size - 1).map((_, i) => `${p}-n${i}`)]);
// prepared directives: sword and mace users meet the signature attack, strikers keep a Sword Skill for the counter
const PARRY_ROLES = (parties, size) => ids(parties, size).filter((id) => id.endsWith('p1') || /-n(0|3)$/.test(id));
const COUNTER = (parties, size) => ids(parties, size).filter((id) => /-n(1|4)$/.test(id) || id.endsWith('p1'));
const plan = (parties, size, extra = {}) => ({ parry: PARRY_ROLES(parties, size), counter: COUNTER(parties, size), evadeFallback: true, ...extra });

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');

function trial(name, cfg) {
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const init = bossRaid({ ...cfg, seed });
    const r = runCombat(init, [], init.maxTicks, 1);
    rows.push(bossMetrics(init, r));
  }
  const all = (k) => rows.map((x) => x[k]);
  const flat = (k) => rows.flatMap((x) => x[k]);
  const sig = (res) => rows.flatMap((x) => x.signatureDmg[res]);
  const s = {
    name, battles: rows.length,
    won: rows.filter((x) => x.outcome === 'won').length,
    outcomes: Object.fromEntries(['won', 'lost', 'withdrawn', 'timeout'].map((o) => [o, rows.filter((x) => x.outcome === o).length])),
    bossDmgShare: (() => { const t = { normal: 0, recovery: 0, major: 0 }; for (const x of rows) for (const k of Object.keys(t)) t[k] += x.dmgByState[k];
      const sum = t.normal + t.recovery + t.major || 1; return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / sum])); })(),
    attemptsPerSignature: mean(all('parryAttempts')) / mean(rows.map((x) => x.parryFull + x.parryPartial + x.parryFailed + x.parryNone)),
    ticks: mean(rows.filter((x) => x.outcome === 'won').map((x) => x.ticks)),
    staggers: mean(all('staggers')), flinch: mean(all('flinch')), major: mean(all('major')), staggerShare: mean(all('staggerShare')),
    telegraphs: mean(all('telegraphs')), bossHits: mean(all('bossHitsLanded')),
    wideVictims: mean(flat('wideVictims')), wideDmg: mean(all('wideDmg')),
    wideDmgPerKTick: mean(rows.map((x) => (x.wideDmg / (x.ticks ?? 3000)) * 1000)),
    sigFull: sig('full').length, sigPartial: sig('partial').length, sigFailed: sig('failed').length, sigNone: sig('none').length,
    sigDmgFull: mean(sig('full')), sigDmgPartial: mean(sig('partial')), sigDmgFailed: mean(sig('failed')), sigDmgNone: mean(sig('none')),
    parryAttempts: mean(all('parryAttempts')), parrySuccessRate: mean(all('parrySuccesses')) / mean(all('parryAttempts')),
    mistimed: mean(all('mistimed')), aborts: mean(all('aborts')), mitigated: mean(all('mitigated')),
    counterWindows: mean(all('counterWindows')), counterStagger: mean(all('counterStagger')), counterLate: mean(all('counterLate')),
    evades: mean(all('evades')), down: mean(all('down')), allies: rows[0].allies, dmgTaken: mean(all('dmgTaken')),
  };
  console.log([
    name.padEnd(34), `W/L/Wd/T ${s.outcomes.won}/${s.outcomes.lost}/${s.outcomes.withdrawn}/${s.outcomes.timeout}`, `t ${f(s.ticks, 0)}`, `stg ${f(s.staggers, 1)} (fl ${f(s.flinch, 1)} mj ${f(s.major, 1)}) share ${f(s.staggerShare * 100, 1)}%`,
    `tele ${f(s.telegraphs, 1)}`, `wideVict ${f(s.wideVictims)} wideDmg/kt ${f(s.wideDmgPerKTick, 0)}`, `sig full/part/fail/none ${s.sigFull}/${s.sigPartial}/${s.sigFailed}/${s.sigNone}`,
    `sigDmg ${f(s.sigDmgFull, 0)}/${f(s.sigDmgPartial, 0)}/${f(s.sigDmgFailed, 0)}/${f(s.sigDmgNone, 0)}`,
    `parry ${f(s.parryAttempts, 1)} ok ${f(s.parrySuccessRate * 100, 0)}% mist ${f(s.mistimed, 1)}`, `ctr ${f(s.counterStagger, 2)}/${f(s.counterWindows, 2)} late ${f(s.counterLate, 2)}`,
    `att/sig ${f(s.attemptsPerSignature)}`, `bossDmg n/r/m ${f(s.bossDmgShare.normal * 100, 0)}/${f(s.bossDmgShare.recovery * 100, 0)}/${f(s.bossDmgShare.major * 100, 0)}%`,
    `down ${f(s.down, 1)}/${s.allies}`, `dmg ${f(s.dmgTaken, 0)}`,
  ].join(' | '));
  return s;
}

const results = {};
const section = (t) => console.log(`\n## ${t}`);
section('rules: stagger lock (identical rooms)');
for (const [p, n] of [[1, 4], [2, 4], [4, 4], [4, 7]]) {
  results[`0.9 ${p}x${n}`] = trial(`combat-0.9 ${p}x${n}`, { parties: p, npcs: FULL_PARTY.slice(0, n - 1), rules: 'combat-0.9' });
  results[`1.0 ${p}x${n}`] = trial(`combat-1.0 ${p}x${n}`, { parties: p, npcs: FULL_PARTY.slice(0, n - 1) });
}
section('Sword Skill spam (offense aggressive, swordSkill aggressive)');
const spam = { offense: 'aggressive', swordSkill: 'aggressive' };
results['spam 0.9'] = trial('spam combat-0.9 4x7', { parties: 4, npcs: FULL_PARTY, rules: 'combat-0.9', tactics: spam });
results['spam 1.0'] = trial('spam combat-1.0 4x7', { parties: 4, npcs: FULL_PARTY, tactics: spam });
section('positioning (4x7, spacing plan)');
results['press'] = trial('press (crowd in)', { parties: 4, npcs: FULL_PARTY, bossPlan: { spacing: 'press' } });
results['auto'] = trial('own judgment', { parties: 4, npcs: FULL_PARTY });
results['spaced'] = trial('spaced', { parties: 4, npcs: FULL_PARTY, bossPlan: { spacing: 'spaced' } });
// exposure alone: nobody dodges (mechanic hold), so only where people stand decides who is struck
results['press hold'] = trial('press, no dodging', { parties: 4, npcs: FULL_PARTY, bossPlan: { spacing: 'press' }, tactics: { mechanic: 'hold' } });
results['spaced hold'] = trial('spaced, no dodging', { parties: 4, npcs: FULL_PARTY, bossPlan: { spacing: 'spaced' }, tactics: { mechanic: 'hold' } });
section('knowledge of the boss patterns (4x7, prepared plan)');
for (const k of ['none', 'observed', 'inferred', 'verified']) results[`know ${k}`] = trial(`knowledge ${k}`, { parties: 4, npcs: FULL_PARTY, knowledge: k, bossPlan: plan(4, 7) });
section('competency (all attributes ±, 4x7, verified, plan)');
for (const d of [-3, 0, 3]) results[`comp ${d}`] = trial(`competency ${d >= 0 ? '+' : ''}${d}`, { parties: 4, npcs: FULL_PARTY, knowledge: 'verified', competency: d, bossPlan: plan(4, 7) });
section('matched cohorts (4x7, identical equipment and room, no plan): attributes x knowledge');
for (const [label, d] of [['novice', -3], ['veteran', 3]]) for (const k of ['none', 'verified']) {
  results[`cohort ${label} ${k}`] = trial(`${label} (${d > 0 ? '+' : ''}${d}), knowledge ${k}`, { parties: 4, npcs: FULL_PARTY, competency: d, knowledge: k });
}
section('prepared plan vs none (4x7, verified)');
results['noplan'] = trial('no plan', { parties: 4, npcs: FULL_PARTY, knowledge: 'verified' });
results['plan'] = trial('parry + counter plan', { parties: 4, npcs: FULL_PARTY, knowledge: 'verified', bossPlan: plan(4, 7) });
results['noparry'] = trial('plan: nobody parries (evade only)', { parties: 4, npcs: FULL_PARTY, knowledge: 'verified', bossPlan: { parry: [], evadeFallback: true } });
results['solo'] = trial('plan: one parrier per raid', { parties: 4, npcs: FULL_PARTY, knowledge: 'verified', bossPlan: { parry: ['A-n0'] } });
section('four parties of four (4x4, verified, plan)');
results['4x4plan'] = trial('4x4 verified plan', { parties: 4, npcs: FULL_PARTY.slice(0, 3), knowledge: 'verified', bossPlan: plan(4, 4) });
section('small raid (1x4, verified, plan)');
results['small'] = trial('1x4 plan', { parties: 1, npcs: FULL_PARTY.slice(0, 3), knowledge: 'verified', bossPlan: plan(1, 4) });
if (out) writeFileSync(out, JSON.stringify({ seeds: SEEDS, results }, null, 2));

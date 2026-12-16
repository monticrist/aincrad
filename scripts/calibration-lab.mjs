// combat-1.9 damage calibration laboratory: first-contact damage of Illfang's heavy attacks by defence outcome, and
// the momentum / crowd experiments. Usage: node --import tsx scripts/calibration-lab.mjs [first|crowd|all] [seeds]
import { calibrationRoom, initCombat, packedPlaces, stepCombat } from '@aincrad/game-engine';

const which = process.argv[2] ?? 'all';
const SEEDS = Number(process.argv[3] ?? 40);
const pct = (x) => Math.round(x * 1000) / 10;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function run(spec) {
  const init = calibrationRoom(spec);
  const s = initCombat(init);
  stepCombat(init, s, [], init.maxTicks);
  return { s, contacts: s.contactLog ?? [] };
}

function summarize(rows) {
  const loss = rows.map((c) => c.dmg / c.maxHp);
  return {
    n: rows.length, lossPct: pct(mean(loss)), minPct: pct(Math.min(...loss)), maxPct: pct(Math.max(...loss)),
    base: Math.round(mean(rows.map((c) => c.base))), momentum: Math.round(mean(rows.map((c) => c.momentum)) * 100) / 100,
    mitig: Math.round(mean(rows.map((c) => c.mitig)) * 1000) / 1000, armor: Math.round(mean(rows.map((c) => c.armor)) * 10) / 10,
    dmg: Math.round(mean(rows.map((c) => c.dmg))), lethal: pct(rows.filter((c) => c.dmg >= c.hpBefore).length / rows.length),
  };
}

const out = {};
if (which === 'first' || which === 'all') {
  // §1/§7: the first full-momentum contact, by defence, profile, weapon, armour, phase, health
  const cases = {
    'defender unprotected': { profile: 'defender', mode: 'hold' },
    'defender guard': { profile: 'defender', mode: 'guard' },
    'defender clash': { profile: 'defender', mode: 'clash' },
    'defender exposed': { profile: 'defender', mode: 'exposed' },
    'striker unprotected': { profile: 'striker', mode: 'hold' },
    'striker guard': { profile: 'striker', mode: 'guard' },
    'striker clash': { profile: 'striker', mode: 'clash' },
    'defender mace guard': { profile: 'defender', mode: 'guard', weapon: 'mace' },
    'defender mace clash': { profile: 'defender', mode: 'clash', weapon: 'mace' },
    'defender spear clash': { profile: 'defender', mode: 'clash', weapon: 'spear' },
    'defender armour x2 guard': { profile: 'defender', mode: 'guard', armor: 2 },
    'defender endurance +6 guard': { profile: 'defender', mode: 'guard', endurance: 6 },
    'defender injured 50% guard': { profile: 'defender', mode: 'guard', hpFrac: 0.5 },
  };
  for (const pattern of ['lordCleave', 'lordSweep', 'lordOverhead']) for (const nodachi of [false, true]) {
    for (const [label, f] of Object.entries(cases)) {
      const rows = [];
      for (let seed = 1; seed <= SEEDS; seed++) rows.push(...run({ seed, pattern, nodachi, fighters: [{ id: 'd1', at: [0, 2.4], ...f }] }).contacts.filter((c) => c.order === 1));
      const by = {};
      for (const c of rows) (by[c.res] ??= []).push(c);
      out[`${pattern}${nodachi ? ' nodachi' : ''} | ${label}`] = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, summarize(v)]));
    }
  }
}
if (which === 'crowd' || which === 'all') {
  // addendum §7: uninterrupted sweeps through 1/5/10/20/48 unprotected fighters; dense and dispersed
  for (const [pattern, arc] of [['lordSweep', 360], ['lordCleave', 140]]) for (const n of [1, 5, 10, 20, 48]) for (const spread of ['dense', 'dispersed']) {
    if (pattern === 'lordCleave' && n > 20) continue;
    const places = spread === 'dense' ? packedPlaces(n, arc) : packedPlaces(n, arc, 2.2, 2.2, 2.2);
    const per = [];
    for (let seed = 1; seed <= Math.min(SEEDS, 10); seed++) {
      const { contacts } = run({ seed, pattern, maxTicks: 50, fighters: places.map((at, i) => ({ id: `f${i + 1}`, profile: i % 3 === 0 ? 'defender' : 'striker', mode: 'hold', at })) });
      const inst = contacts.filter((c) => c.inst === contacts[0]?.inst);
      per.push({ contacts: inst.length, minMomentum: Math.min(...inst.map((c) => c.momentum)), raidHp: inst.reduce((a, c) => a + c.dmg, 0),
        lastPct: inst.length ? pct(inst.at(-1).dmg / inst.at(-1).maxHp) : 0, downs: inst.filter((c) => c.dmg >= c.hpBefore).length });
    }
    out[`${pattern} ${n} ${spread}`] = {
      placed: n, contacts: mean(per.map((p) => p.contacts)), minMomentum: Math.min(...per.map((p) => p.minMomentum)),
      raidHp: Math.round(mean(per.map((p) => p.raidHp))), lastContactPct: mean(per.map((p) => p.lastPct)), downs: mean(per.map((p) => p.downs)),
    };
  }
}
if (which === 'variants' || which === 'all') {
  // addendum §7: the heavy sweep through five fighters on its path (the boss's right side first), by their answers
  const spots = [[60, 2.7], [30, 2.7], [0, 2.4], [-30, 2.7], [-60, 2.7]];
  const variants = {
    'all unprotected': ['hold', 'hold', 'hold', 'hold', 'hold'],
    'first evades': ['evade', 'hold', 'hold', 'hold', 'hold'],
    'several guard': ['guard', 'guard', 'guard', 'hold', 'hold'],
    'first clashes (defender)': ['clash', 'hold', 'hold', 'hold', 'hold'],
    'three defenders clash together': ['clash', 'clash', 'clash', 'hold', 'hold'],
  };
  for (const [label, modes] of Object.entries(variants)) {
    const per = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const fighters = spots.map((at, i) => ({ id: `f${i + 1}`, profile: modes[i] === 'clash' || modes[i] === 'guard' ? 'defender' : 'striker', mode: modes[i], at }));
      const { s, contacts } = run({ seed, pattern: 'lordCleave', fighters, maxTicks: 30 });
      const inst = contacts.filter((c) => c.inst === contacts[0]?.inst);
      per.push({ inst, stopped: s.units.find((u) => u.id === 'e1').act?.sweep?.stopped !== undefined || inst.length < contacts.length });
    }
    const all = per.flatMap((p) => p.inst);
    const byOrder = [1, 2, 3, 4, 5].map((o) => all.filter((c) => c.order === o));
    out[`variant: ${label}`] = {
      contacts: mean(per.map((p) => p.inst.length)), raidHp: Math.round(mean(per.map((p) => p.inst.reduce((a, c) => a + c.dmg, 0)))),
      byOrder: byOrder.map((xs) => (xs.length ? `${xs.length}× m${Math.round(mean(xs.map((c) => c.momentum)) * 100) / 100} ${pct(mean(xs.map((c) => c.dmg / c.maxHp)))}% ${[...new Set(xs.map((c) => c.res))].join('/')}` : '-')),
      interrupted: per.filter((p) => p.inst.length && p.inst.length < 5 && p.inst.some((c) => c.res === 'clashFull')).length,
    };
  }
}
console.log(JSON.stringify(out, null, 1));

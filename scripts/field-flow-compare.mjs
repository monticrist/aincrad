// Usage: RULES=combat-1.1,combat-1.2 node --import tsx scripts/field-flow-compare.mjs [seeds]
// R1.6b: ordinary field battles (solo, party of 4, party of 6) under the old spatial rules (combat-0.8) and the
// shared combat flow (combat-1.1), same rooms and seeds. Reports outcomes, Sword Skill use, lunges, chains, yields,
// same-party simultaneous impacts and run time. Usage: node --import tsx scripts/field-flow-compare.mjs [seeds]
import { ENCOUNTERS } from '@aincrad/game-data';
import { runCombat, FLOW_RULES_VERSION } from '@aincrad/game-engine';
import { party } from '../packages/game-engine/test/combat.helpers.ts';

const SEEDS = Number(process.argv[2] ?? 6);
const groups = { solo: [], 'party 4': ['npc-tank-1', 'npc-striker-1', 'npc-support-1'], 'party 6': ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2'] };
for (const [label, npcs] of Object.entries(groups)) {
  for (const rules of (process.env.RULES ?? 'combat-0.8,combat-1.1').split(',')) {
    const agg = { blockedStrikes: 0, overlap: 0, battles: 0, won: 0, withdrawn: 0, lost: 0, timeout: 0, downs: 0, ticks: 0, basic: 0, skill: 0, lunges: 0, chainHolds: 0, yields: 0, impacts: 0, together: 0, ms: 0 };
    for (const enc of ENCOUNTERS.filter((e) => !e.boss)) for (let seed = 1; seed <= SEEDS; seed++) {
      const init = { ...party(enc.id, { seed, npcs }), rulesVersion: rules };
      const t0 = performance.now();
      const r = runCombat(init, [], init.maxTicks, 1);
      agg.ms += performance.now() - t0;
      agg.battles++; agg[r.state.outcome ?? 'timeout']++; agg.ticks += r.state.tick;
      const allies = r.state.units.filter((u) => u.side === 'ally');
      agg.downs += allies.filter((u) => u.state === 'down').length;
      for (const u of allies) { agg.blockedStrikes += u.stats.obstructed ?? 0; agg.lunges += u.stats.lunges ?? 0; agg.chainHolds += u.stats.chainHolds ?? 0; agg.yields += u.stats.yields ?? 0; }
      for (const e of r.events) if (e.k === 'prep' && e.u in Object.fromEntries(allies.map((a) => [a.id, 1]))) e.act === 'skill' ? agg.skill++ : e.act === 'attack' && agg.basic++;
      const hits = [...new Map(r.events.filter((e) => e.k === 'hit' && e.skill && allies.some((a) => a.id === e.u)).map((e) => [`${e.u}@${e.t}`, e])).values()];
      for (const h of hits) { agg.impacts++; if (hits.some((o) => o.u !== h.u && o.target === h.target && Math.abs(o.t - h.t) <= 2)) agg.together++; }
    }
    const n = agg.battles;
    console.log(`${label.padEnd(8)} ${rules.padEnd(10)} won ${agg.won}/${n} withdrawn ${agg.withdrawn} lost ${agg.lost} | downs ${(agg.downs / n).toFixed(2)} | ticks ${(agg.ticks / n).toFixed(0)} | basic:skill ${(agg.basic / Math.max(1, agg.skill)).toFixed(2)} | lunges ${(agg.lunges / n).toFixed(1)} chain holds ${(agg.chainHolds / n).toFixed(1)} yields ${(agg.yields / n).toFixed(1)} | skill impacts together ${(100 * agg.together / Math.max(1, agg.impacts)).toFixed(1)}% | strikes blocked ${(agg.blockedStrikes / n).toFixed(1)} | ${(agg.ms / n).toFixed(0)} ms/battle`);
  }
}

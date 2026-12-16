// combat-1.8 experiment H: the 48-player Illfang raid on matched seeds, with ablations and variants.
// node --import tsx scripts/assault-audit.mjs [seeds=2] [out.json] [variants=all]
// Variants: 1.7 (existing), 1.8 (both systems), prepOnly (reservations off), reserveOnly (preparation ahead off),
// neither, thrust (player characters with rapier/spear), low/high competency (attributes −2/+2), verified knowledge,
// long (18 minutes, seed 1 only: duration, performance, event volume, determinism).
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { bossRaid, PARTY6, runIllfangLab, runCombat } from '@aincrad/game-engine';
const seeds = Number(process.argv[2] ?? 2);
const out = process.argv[3];
const only = process.argv[4]?.split(',');
const V = {
  '1.7': { rules: 'combat-1.7' },
  '1.8': { rules: 'combat-1.8' },
  prepOnly: { rules: 'combat-1.8', lab: { assault: { reserve: false } } },
  reserveOnly: { rules: 'combat-1.8', lab: { assault: { prepare: false } } },
  neither: { rules: 'combat-1.8', lab: { assault: { prepare: false, reserve: false } } },
  thrust: { rules: 'combat-1.8', playerWeapons: 'thrust' },
  low: { rules: 'combat-1.8', competency: -2 },
  high: { rules: 'combat-1.8', competency: 2 },
  verified: { rules: 'combat-1.8', knowledge: 'verified' },
  long: { rules: 'combat-1.8', maxTicks: 10800, seeds: [1] },
  // endurance (laboratory instrument only, not a balance change): the boss's HP ×4 so a 40-minute battle actually lasts,
  // to measure stability, event volume, performance and determinism over a long fight
  endurance: { rules: 'combat-1.8', maxTicks: 24000, seeds: [1], bossHpMult: 4 },
};
const rows = [];
for (const [name, v] of Object.entries(V)) {
  if (only && !only.includes(name)) continue;
  for (const seed of v.seeds ?? Array.from({ length: seeds }, (_, i) => i + 1)) {
    const init = bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: 'observed', ...v, seeds: undefined, bossHpMult: undefined });
    if (v.bossHpMult) for (const c of init.combatants) if (c.monsterId === 'koboldLord') { c.maxHp *= v.bossHpMult; c.hp = c.maxHp; }
    const t0 = Date.now();
    const r = runIllfangLab(init, name);
    const ms = Date.now() - t0;
    const row = { variant: name, seed, ms, ticks: r.ticks, outcome: r.outcome, dps: r.dps, bossHp: r.bossHp[0], bossMax: r.bossHp[1],
      down: r.ally.filter((a) => a.state === 'down').length, windows: r.windows.length, refused: r.refused,
      clashes: { full: r.clashes.filter((c) => c.res === 'full').length, partial: r.clashes.filter((c) => c.res === 'partial').length, failed: r.clashes.filter((c) => c.res === 'failed').length },
      ...r.assault };
    if (name === 'long' || name === 'endurance') {
      // determinism and replay size: a second run must produce the same events and final state
      const a = runCombat(init, [], init.maxTicks, 1);
      const h = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
      const b = runCombat(init, [], init.maxTicks, 1);
      row.events = a.events.length;
      row.eventBytes = JSON.stringify(a.events).length;
      row.deterministic = h({ e: a.events, u: a.state.units }) === h({ e: b.events, u: b.state.units });
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));

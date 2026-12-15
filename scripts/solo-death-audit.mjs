// R1.6b Phase E: why solo characters fall more often in ordinary field battles since the shared combat flow.
// Same encounters, seeds and character under each rules version; for every battle, what the player was doing when hit,
// when it withdrew, potions, how many enemies were on it, and (for losses) the last seconds before going down.
// Usage: RULES=combat-0.8,combat-1.0,combat-1.1,combat-1.4 node --import tsx scripts/solo-death-audit.mjs [seeds]
import { ENCOUNTERS } from '@aincrad/game-data';
import { runCombat } from '@aincrad/game-engine';
import { party } from '../packages/game-engine/test/combat.helpers.ts';

const SEEDS = Number(process.argv[2] ?? 20);
const RULES = (process.env.RULES ?? 'combat-0.8,combat-1.0,combat-1.1,combat-1.4').split(',');
const encs = ENCOUNTERS.filter((e) => !e.boss);
const deathOf = {};
for (const rules of RULES) {
  const a = { n: 0, won: 0, withdrawn: 0, lost: 0, timeout: 0, taken: 0, takenInPrep: 0, takenInRecover: 0, takenMoving: 0, takenIdle: 0, hits: 0, cuts: 0, potions: 0, withdrawStarts: 0, withdrawLate: 0, lastEngaged: 0, ticks: 0, lungeHit: 0, abilityTaken: 0, byEnc: {} };
  for (const enc of encs) for (let seed = 1; seed <= SEEDS; seed++) {
    const init = { ...party(enc.id, { seed, npcs: [] }), rulesVersion: rules };
    const r = runCombat(init, [], init.maxTicks, 1);
    const out = r.state.outcome ?? 'timeout';
    a.n++; a[out]++; a.ticks += r.state.tick;
    const be = (a.byEnc[enc.id] ??= { n: 0, lost: 0, withdrawn: 0 }); be.n++; if (out === 'lost') be.lost++; if (out === 'withdrawn') be.withdrawn++;
    if (out === 'lost') (deathOf[`${enc.id}#${seed}`] ??= []).push(rules);
    // the player's phase at each tick, from frames
    const phaseAt = new Map((r.frames ?? []).map((f) => [f.t, f.u.find((u) => u[0] === 'p1')?.[4]]));
    let withdrewAt = null;
    for (const e of r.events) {
      if (e.k === 'hit' && e.target === 'p1') {
        a.hits++; a.taken += e.dmg;
        const ph = phaseAt.get(e.t - 1) ?? phaseAt.get(e.t);
        if (ph === 'prep') a.takenInPrep += e.dmg; else if (ph === 'recover') a.takenInRecover += e.dmg; else if (ph === 'move') a.takenMoving += e.dmg; else a.takenIdle += e.dmg;
        if (e.ability) a.abilityTaken += e.dmg;
      }
      if (e.k === 'cut' && e.u === 'p1') a.cuts++;
      if (e.k === 'potion' && e.u === 'p1') a.potions++;
      if (e.k === 'withdraw' && e.u === 'p1' && withdrewAt === null) { withdrewAt = e.t; a.withdrawStarts++; }
    }
    if (out === 'lost' && withdrewAt !== null) a.withdrawLate++;
  }
  const n = a.n, pct = (x) => `${(100 * x / Math.max(1, a.taken)).toFixed(0)}%`;
  console.log(`\n## ${rules}: won ${a.won}/${n} withdrawn ${a.withdrawn} lost ${a.lost} timeout ${a.timeout} | ticks ${(a.ticks / n).toFixed(0)}`);
  console.log(`damage taken per battle ${(a.taken / n).toFixed(0)} (${(a.hits / n).toFixed(1)} hits) | while in a technique's startup ${pct(a.takenInPrep)}, in recovery ${pct(a.takenInRecover)}, moving ${pct(a.takenMoving)}, idle ${pct(a.takenIdle)} | from abilities ${pct(a.abilityTaken)}`);
  console.log(`techniques cut ${(a.cuts / n).toFixed(2)} | potions ${(a.potions / n).toFixed(2)} | withdrawals started ${a.withdrawStarts} (${a.withdrawLate} of them still fell)`);
  console.log(`by encounter: ${Object.entries(a.byEnc).map(([k, v]) => `${k} lost ${v.lost} withdrew ${v.withdrawn}/${v.n}`).join(' | ')}`);
}
const only = (r) => Object.entries(deathOf).filter(([, v]) => v.length === 1 && v[0] === r).length;
console.log(`\nlosses unique to a version: ${RULES.map((r) => `${r} ${only(r)}`).join(' | ')} | in all ${Object.values(deathOf).filter((v) => v.length === RULES.length).length}`);

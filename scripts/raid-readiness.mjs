// How much growth and boss knowledge change a small floor-1 raid under the rules the game uses (or RULES=combat-1.x).
// Usage: node --import tsx scripts/raid-readiness.mjs <parties> <level> <novice|experienced> <none|traces|observed|inferred|verified> [seeds=12]
import { bossRaid, initCombat, PARTY6, stepCombat, WITHDRAW_RULES_VERSION } from '@aincrad/game-engine';
const [parties, level, loadout, knowledge, seeds = '12', first = '1'] = process.argv.slice(2);
let won = 0, downs = 0, playerDown = 0, boss = 0, min = 0; const n = Number(seeds);
for (let seed = +first; seed < +first + n; seed++) {
  const init = bossRaid({ parties: +parties, npcs: PARTY6, seed, knowledge: knowledge === 'traces' ? 'none' : knowledge, rules: process.env.RULES ?? WITHDRAW_RULES_VERSION, level: +level, loadout });
  // the three moves a finished labyrinth survey teaches (A37)
  if (knowledge === 'traces') for (const m of ['lordSweep', 'lordCleave', 'lordOverhead']) init.knowledge[`monster:koboldLord:ability:${m}`] = 'inferred';
  const s = initCombat(init);
  while (s.tick < init.maxTicks && !s.outcome) stepCombat(init, s, [], s.tick + 200);
  const b = s.units.find((u) => u.monsterId === 'koboldLord');
  won += s.outcome === 'won'; downs += s.units.filter((u) => u.side === 'ally' && u.state === 'down').length;
  playerDown += s.units.filter((u) => u.kind === 'player' && u.state === 'down').length / +parties;
  boss += b.hp / b.maxHp; min += s.tick / 600;
}
console.log(`${parties}p Lv${level} ${loadout.padEnd(11)} ${knowledge.padEnd(8)} win ${won}/${n} downs ${(downs / n).toFixed(1)} player-death ${(100 * playerDown / n).toFixed(0)}% boss-left ${(100 * boss / n).toFixed(0)}% ${(min / n).toFixed(1)}min`);

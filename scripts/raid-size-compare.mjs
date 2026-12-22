// Boss raid outcomes by raid size under two rules versions. Usage:
// node --import tsx scripts/raid-size-compare.mjs <parties> <rules> [seeds=1,2,3] [knowledge=observed]
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
const [parties, rules, seeds = '1,2,3', knowledge = 'observed'] = process.argv.slice(2);
for (const seed of seeds.split(',').map(Number)) {
  const init = bossRaid({ parties: Number(parties), npcs: PARTY6, seed, knowledge, rules });
  const s = initCombat(init);
  while (s.tick < init.maxTicks && !s.outcome) stepCombat(init, s, [], s.tick + 200);
  const a = s.units.filter((u) => u.side === 'ally'), b = s.units.find((u) => u.monsterId === 'koboldLord');
  console.log(`${parties}p ${rules} ${knowledge} s${seed} ${s.outcome ?? 'timeout'} ${(s.tick / 600).toFixed(1)}min down ${a.filter((u) => u.state === 'down').length}/${a.length} boss ${Math.round(100 * b.hp / b.maxHp)}%`);
}

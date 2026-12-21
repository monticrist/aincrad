// Deterministic reward simulation, not a combat forecast. No travel, death or downtime.
import { BALANCE, getMonster } from '@aincrad/game-data';
import { statsAtFloor, proficiencyStat, applyFloorXp, fieldGrowthScale, fieldLimits, fieldXpScale, gainFieldProficiency,
  killXpMultiplier, maxHpFor, Rng, skillSlotsFor } from '../packages/game-engine/src/index.ts';

const H = BALANCE.hunting;
const opponent = floor => proficiencyStat(statsAtFloor(getMonster('frenzyBoar').stats, floor));
const sample = [1, 2, 10, 25, 50, 75, 99, 100];
const rows = [];
for (const [kills, weapons] of [[600, 1], [2000, 1], [2000, 5], [4000, 1], [14000, 1]]) {
  const rng = new Rng(20261220);
  let level = 1, xp = 0, current = 0, recent = {};
  for (let floor = 1; floor <= 100; floor++) {
    const { xpSlowdown: enemy, levelCap } = fieldLimits(floor);
    const stat = opponent(floor);
    // Three landed basic attacks per kill, focus weapon every Nth kill, one species per floor.
    for (let k = 0; k < kills; k++) {
      const challenge = fieldGrowthScale(floor, level);
      for (let i = 0; k % weapons === 0 && i < 3 && current < 1000; i++) {
        const g = gainFieldProficiency(stat, { current, recent, base: H.profPerHit,
          aptitude: 1, challenge, context: 'hunt:sample' + floor });
        current = g.proficiency;
        recent = g.recent;
      }
      const reward = 30 * H.xpScale * killXpMultiplier(floor, level, enemy) * fieldXpScale(floor, level);
      ({ level, xp } = applyFloorXp(floor, level, xp, Math.floor(reward + rng.next())));
    }
    if (sample.includes(floor)) rows.push({ kills, weapons, floor, enemy, levelCap, level,
      slots: skillSlotsFor(level), hp: maxHpFor(level, { endurance: 8 }), mastery: +current.toFixed(2) });
  }
}
console.table(rows);
for (const floor of [75, 99, 100]) {
  let current = 840, recent = {}, hits = 0;
  while (current < 990 && hits < 100000) {
    const g = gainFieldProficiency(opponent(floor), { current, recent, base: 0.9, aptitude: 1, challenge: 1, context: 'same' });
    current = g.proficiency;
    recent = g.recent;
    hits++;
  }
  if (current < 990) throw new Error('Mastery stalled');
  console.log({ floor, hits });
}

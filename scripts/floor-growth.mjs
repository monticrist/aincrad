// node --import tsx scripts/floor-growth.mjs [seeds]
// Compare identical starting characters and seed sets. Knowledge stays fixed in each run
// to isolate a guide's effect from the experience of learning during an expedition.
// Everybody fights by the server's rules (`liveState`), on the real west field with its mixed groups.
import { HUNTING_AREAS } from '@aincrad/game-data';
import { DEFAULT_POLICY, fieldLimits, maxHpFor, practiceBudget, simulateHunting } from '../packages/game-engine/src/index.ts';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const seeds = Number(process.argv[2] ?? 1000);
if (!Number.isSafeInteger(seeds) || seeds < 1) throw new RangeError('Expected a positive seed count');
const start = liveState({ level: fieldLimits(1).levelCap, weapon: 'ironSpear', prof: 80 });
const field = HUNTING_AREAS['f1-west-field'];
const bouts = 120;
const guide = {};
for (let seed = 1; seed <= 16; seed++) {
  const sample = simulateHunting(start, field, DEFAULT_POLICY, bouts, seed);
  for (const id of sample.fragments) guide[id] = 'verified';
}

console.table([1, 2, 10, 25, 50, 75, 99, 100].map(floor => {
  const limits = fieldLimits(floor);
  return {
    floor, levelCap: limits.levelCap,
    hpAtEndurance8: maxHpFor(limits.levelCap, { ...start.attributes, endurance: 8 }),
    practice: practiceBudget(start.familiarity, limits.levelCap).cap,
    proficiency: limits.proficiency.toFixed(2), familiarity: limits.familiarity.toFixed(2),
  };
}));

function compare(knowledge) {
  let damage = 0, kills = 0, xp = 0, practice = 0, deaths = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const r = simulateHunting({ ...start, knowledge }, field, DEFAULT_POLICY, bouts, seed);
    damage += r.damageTaken;
    kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    xp += r.xpGained;
    practice += r.state.weaponSkill.proficiency - start.weaponSkill.proficiency;
    if (r.outcome === 'dead') deaths++;
  }
  return {
    seeds, facts: Object.keys(knowledge).length, deaths, kills, xp,
    damagePerKill: kills ? (damage / kills).toFixed(2) : null,
    meanProficiencyGain: (practice / seeds).toFixed(3),
  };
}
console.table([compare({}), compare(guide)]);

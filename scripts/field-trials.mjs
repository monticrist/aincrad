// Simulate the first contacts of fresh level 1 characters, independent of existing saves.
import { BALANCE, getMonster } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { area, makeState, NO_POLICY } from '../packages/game-engine/test/hunting-helpers.ts';
const count = Number(process.argv[2] ?? 3000);
const [hp, atk, flankPower, escapeFactor, effortPerHp] = process.argv.slice(3).map(Number);
const boar = getMonster('frenzyBoar');
if (hp) boar.field = {hp, atk};
if (effortPerHp) BALANCE.hunting.field.effortPerHp = effortPerHp;
if (flankPower) BALANCE.hunting.field.flankPower = flankPower;
if (escapeFactor) BALANCE.hunting.field.escapeFactor = escapeFactor;
// Exclude follow-up contacts to measure exactly one common encounter and one triple ambush.
BALANCE.hunting.followUpMax = 0;
const west = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
const weapons = ['smallSword', 'thinRapier', 'shortDagger', 'woodenMace', 'shortSpear'];
const groups = {};
for (let i = 1; i <= count; i++) {
  const weapon = weapons[i % weapons.length];
  const attrs = startingAttributes(makeState({ weapon }).weapon.type, new Rng(i * 937));
  const fresh = makeState({ weapon, attrs });
  const seed = 15485863 * i;
  const single = simulateHunting(fresh, west, NO_POLICY, 1, seed);
  const pair = simulateHunting(fresh, west, NO_POLICY, 2, seed);
  const third = simulateHunting(fresh, west, NO_POLICY, 3, seed);
  const pack = simulateHunting(fresh, { ...west, surroundChance: 1 }, DEFAULT_POLICY, 1, seed);
  for (const id of [weapon, 'all']) {
    const x = groups[id] ??= { trials: 0, firstLoss: 0, pairHP: 0, pairDead: 0, thirdHP: 0, thirdDead: 0, survivors: 0, survivorHP: 0, packDead: 0, packEscaped: 0 };
    x.trials++;
    x.firstLoss += 1 - single.state.hp / fresh.maxHp;
    x.pairHP += pair.state.hp / fresh.maxHp;
    x.thirdHP += third.state.hp / fresh.maxHp;
    if (third.kills.frenzyBoar === 3 && third.state.hp > 0) {
      x.survivors++;
      x.survivorHP += third.state.hp / fresh.maxHp;
    }
    x.thirdDead += +(third.outcome === 'dead');
    x.pairDead += +(pair.outcome === 'dead');
    x.packDead += +(pack.outcome === 'dead');
    x.packEscaped += +(pack.state.phase === 'returning');
  }
}
for (const row of Object.values(groups)) for (const key of Object.keys(row)) if (!['trials', 'survivors'].includes(key)) {
  const denominator = key === 'survivorHP' ? row.survivors : row.trials;
  row[key] = +(100 * row[key] / Math.max(1, denominator)).toFixed(2);
}
console.table(groups);

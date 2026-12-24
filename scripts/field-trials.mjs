// Simulate the first contacts of fresh level 1 characters, independent of existing saves.
// By the server's rules (`liveState`), against Frenzy Boars alone: `area` is the west field with no other species.
import { BALANCE, getMonster } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { area, liveState, NO_POLICY } from '../packages/game-engine/test/hunting-helpers.ts';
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
// The ambush must happen in every trial. A lone hunter meets a ring at 0.4 of the ground's chance and, seeing nearly every one
// in time, keeps out of it (A48): neither may thin out the trials of what a ring does to whoever is caught in it.
const ring = { ...west, surroundChance: 1 / 0.4 };
BALANCE.hunting.notice.min = BALANCE.hunting.notice.max = 0;
const weapons = ['smallSword', 'thinRapier', 'shortDagger', 'woodenMace', 'shortSpear'];
const groups = {};
for (let i = 1; i <= count; i++) {
  const weapon = weapons[i % weapons.length];
  const attrs = startingAttributes(liveState({ weapon }).weapon.type, new Rng(i * 937));
  const fresh = liveState({ weapon, attrs });
  const seed = 15485863 * i;
  const single = simulateHunting(fresh, west, NO_POLICY, 1, seed);
  const pair = simulateHunting(fresh, west, NO_POLICY, 2, seed);
  const third = simulateHunting(fresh, west, NO_POLICY, 3, seed);
  const pack = simulateHunting(fresh, ring, DEFAULT_POLICY, 1, seed);
  if (pack.largestPack !== 3) throw new Error('The ambush of three did not happen: its trials would say nothing');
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
    // broke off with boars left: whoever does rests in the field and hunts on (A48)
    x.packEscaped += +(pack.outcome !== 'dead' && (pack.kills.frenzyBoar ?? 0) < 3);
  }
}
for (const row of Object.values(groups)) for (const key of Object.keys(row)) if (!['trials', 'survivors'].includes(key)) {
  const denominator = key === 'survivorHP' ? row.survivors : row.trials;
  row[key] = +(100 * row[key] / Math.max(1, denominator)).toFixed(2);
}
console.table(groups);

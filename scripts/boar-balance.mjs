// Run with node --experimental-transform-types scripts/boar-balance.mjs (Node 24).
// By the server's rules (`liveState`), against Frenzy Boars alone: `area` is the west field with no other species.
import { DEFAULT_POLICY, Rng, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { liveState, area } from '../packages/game-engine/test/hunting-helpers.ts';

const west = area('f1-west-field');
const samples = 128;
const minutes = 60;
const rows = [];
const vary = process.argv.includes('--starters');
const cases = vary ? [
  ...['smallSword', 'thinRapier', 'shortDagger', 'woodenMace', 'shortSpear'].map((w) => [5, 0, w, 1]),
  [5, 0, 'woodenMace', 1, 'balanced', undefined, 'mid'],
] : [
  [1, 0], [5, 0], [5, 100], [5, 300], [5, 1000],
  [5, 100, 'ironSword', 4], [5, 100, 'smallSword', 1, 'guard'], [5, 100, 'smallSword', 1, 'evade'],
  ...[0, 100, 300, 1000].map((p) => [5, p, 'smallSword', 1, 'balanced', 'slant']),
];
for (const [level, prof, weapon = 'smallSword', armorDef = 1, style = 'balanced', swordSkillId, rest] of cases) {
  const start = liveState({ level, prof, weapon, armorDef });
  let damage = 0, kills = 0, minHP = 0, potions = 0, returned = 0, dead = 0, bouts = 0;
  for (let i = 1; i <= samples; i++) {
    const state = vary ? liveState({ level, prof, weapon, armorDef, attrs: startingAttributes(start.weapon.type, new Rng(i * 937)) }) : start;
    const r = simulateHunting(state, west, { ...DEFAULT_POLICY, rest, defenseStyle: style, swordSkillId }, minutes * 4, 15485863 * i);
    damage += r.damageTaken;
    kills += r.kills.frenzyBoar ?? 0;
    minHP += r.minHpFraction;
    potions += r.potionsUsed;
    bouts += r.boutsUsed;
    returned += Number(r.outcome === 'withdrawn');
    dead += Number(r.outcome === 'dead');
  }
  rows.push({ level, prof, weapon, armorDef, style, skill: swordSkillId ?? 'auto', rest: rest ?? 'none', maxHP: vary ? 'varies' : start.maxHp,
    kills: +(kills / samples).toFixed(1), damagePerKill: +(damage / kills).toFixed(2), damagePerBout: +(damage / bouts).toFixed(2),
    meanLowestHP: +(minHP * 100 / samples).toFixed(1), potions: +(potions / samples).toFixed(2), returned, dead });
}
console.table(rows);

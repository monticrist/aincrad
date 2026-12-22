// Equipment by floor (A42): what a floor's own gear, last floor's and the first floor's come to in its fields.
// node --import tsx scripts/gear-trials.mjs [hours] [floor…]      hours of hunting per cell, default 60
// Trial strengths of a floor step for the hunter alone: WEAPON=0.25 ARMOR=3
import { BALANCE, HUNTING_AREAS, gearLevel, shopWeapon } from '@aincrad/game-data';
import { DEFAULT_POLICY, simulateHunting } from '@aincrad/game-engine';
import { area, makeState } from '../packages/game-engine/test/hunting-helpers.ts';

const hours = Number(process.argv[2] ?? 60);
const floors = process.argv.slice(3).map(Number);
const { WEAPON, ARMOR } = process.env;
const G = BALANCE.gear;
const weaponStep = Number(WEAPON ?? G.weaponPerFloor), armorStep = Number(ARMOR ?? G.armorPerFloor);
const iron = shopWeapon('oneHandedSword', 1);
const HOUR = 3600 / BALANCE.hunting.boutSeconds;

/** Hours of hunting: whoever comes home sets out again at once, rested, with three potions. */
function trial(zone, level, tier, prof = 200) {
  const fresh = tier === 0 ? makeState({ level, prof, potions: 3 })
    : { ...makeState({ level, weapon: iron.id, prof, armorDef: G.firstArmor + armorStep * (tier - 1), potions: 3 }),
      weapon: { ...iron.weapon, atk: Math.round(iron.weapon.atk * (1 + weaponStep * (tier - 1))) } };
  let dead = 0, home = 0, kills = 0, col = 0, state = fresh, rng = 1;
  for (let bout = 0; bout < hours * HOUR; bout++) {
    const r = simulateHunting(state, area(zone.id), DEFAULT_POLICY, 1, rng);
    rng = r.rngState;
    kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    col += r.col;
    if (r.outcome === 'dead') dead++; else if (r.outcome !== 'continue') home++;
    // the same hunter throughout: what is measured is the gear, not what a long hunt teaches
    state = r.outcome === 'continue' ? { ...r.state, level, xp: 0, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill, familiarity: { patterns: {}, weapons: {} } } : fresh;
  }
  return { kills: kills / hours, col: col / hours, dead: 100 * dead / hours, trips: home / hours };
}
const show = (r) => `${r.kills.toFixed(0)}/h · ${r.dead.toFixed(0)}†/100h · ${r.trips.toFixed(1)} home/h · ${r.col.toFixed(0)} Col`;
console.log(`weapon +${weaponStep}, armour +${armorStep} a floor; ${hours} h a cell`);
for (const z of Object.values(HUNTING_AREAS).filter((a) => !floors.length || floors.includes(a.floor))) {
  const f = z.floor, lv = gearLevel('weapon', f);
  console.log(`F${f} Lv${lv} ${z.nameKo}`);
  for (const [label, tier] of [['own', f], ['last', f - 1], ['two back', f - 2], ['first', 1]]) {
    if (tier < 1 || (label === 'first' && f < 4)) continue;
    console.log(`   ${label.padEnd(9)} ${show(trial(z, lv, tier))}`);
  }
  // before the first floor's own line: the starter sword and a cloth tunic
  if (f === 1) console.log(`   ${'starter'.padEnd(9)} ${show(trial(z, 3, 0, 60))}`);
}

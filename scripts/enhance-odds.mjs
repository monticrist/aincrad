// Enhancing a weapon (A51): what each level costs on average and how often a blade gets there, worked out exactly from the
// rules the server uses. A smith stops at the wanted level; a blade that can no longer reach it is given up.
// node --import tsx scripts/enhance-odds.mjs [floor…]
import { BALANCE, ITEMS, enhancePlan, enhanceResult, enhanceTries, enhanceable, enhanceStep, shopWeapon, weaponTier } from '@aincrad/game-data';

const floors = process.argv.slice(2).map(Number);
const pct = (x) => `${(x * 100).toFixed(0)} %`;

/** chance to stand at `goal` in the end, and the Col laid out on the way, whether it gets there or not */
function reach(line, floor, goal, prof, extra) {
  const tries = enhanceTries(line), memo = new Map();
  const at = (level, used) => {
    if (level >= goal) return { p: 1, col: 0, scrap: 0, n: 0 };
    const key = level * 100 + used;
    if (memo.has(key)) return memo.get(key);
    const none = { p: 0, col: 0, scrap: 0, n: 0 };
    const plan = goal - level > tries - used ? null : enhancePlan({ line, floor, level, used }, prof === 'town' ? null : prof ?? 0, extra);
    let out = none;
    if (plan) {
      const chance = prof === null ? BALANCE.enhance.chance[level] : plan.chance;
      const up = at(level + 1, used + 1), down = at(enhanceResult(level, plan, 1).level, used + 1);
      const mix = (k) => chance * up[k] + (1 - chance) * down[k];
      out = { p: mix('p'), col: plan.col + mix('col'), scrap: plan.inputs.koboldScrap + mix('scrap'), n: 1 + mix('n') };
    }
    memo.set(key, out);
    return out;
  };
  return at(0, 0);
}

for (const floor of floors.length ? floors : [1, 2, 3, 4, 5]) {
  const price = BALANCE.gear.price[floor].weapon;
  console.log(`\nfloor ${floor} (shop weapon ${price} Col)`);
  for (const line of floor === 1 ? ['starter', 'shop', 'crafted'] : ['shop', 'crafted']) {
    const def = Object.values(ITEMS).find((d) => { const e = enhanceable(d); return e?.line === line && e.floor === floor && d.weapon.type === 'oneHandedSword'; });
    const next = shopWeapon('oneHandedSword', floor + 1)?.weapon.atk ?? Math.round(16 * weaponTier(floor + 1));
    console.log(` ${line} ${def.nameKo} atk ${def.weapon.atk}, +${enhanceStep(def).toFixed(2)} a level, full ${(def.weapon.atk + enhanceStep(def) * enhanceTries(line)).toFixed(1)} against ${next} next floor`);
    for (let goal = 1; goal <= enhanceTries(line); goal++) {
      // prof: exactly what each level needs (null), and a smith 150 points above the goal's, with and without double material
      const bare = reach(line, floor, goal, null, false), good = reach(line, floor, goal, 1000, false), best = reach(line, floor, goal, 1000, true);
      const show = (r) => `${pct(r.p).padStart(5)} ${Math.round(r.col).toString().padStart(6)} Col, ${Math.round(r.col / r.p).toString().padStart(6)} a success`;
      console.log(`  +${goal}  bare ${show(bare)} | master ${show(good)} | and double ${show(best)}`);
    }
  }
}

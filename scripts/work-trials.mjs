// The works of the towns and the share of hired hands against what is earned (A84, A85). Two parts: what an hour of hunting makes
// for one, three and six, and what of it goes to the hands taken along; and how the works of a floor come along by how many are
// about and how much they give. The second part fights nothing: it goes by the engine's own rules for a work, step by step.
// node --import tsx scripts/work-trials.mjs [hours per cell] [floor]     default 24 1
//   COL=236,470,1100  leave the first part out and take these sums an hour (kills, drops sold, less the shares)
import { BALANCE, FLOORS, HUNTING_AREAS, NPC_ADVENTURERS, TOWN_WORKS, enhancedWeapon, gearLevel, getItem, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, npcShare, simulateHunting, townFragment, workMost, workNeed, workOwn } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const hours = Number(process.argv[2] ?? 24), floor = Number(process.argv[3] ?? 1), W = BALANCE.world.work, HOUR = 3600 / BALANCE.hunting.boutSeconds;
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => NPC_ADVENTURERS.find((n) => n.id === id));
const base = gearLevel('weapon', floor), KINDS = [[1, floor === 1 ? 5 : base], [3, floor === 1 ? 5 : base], [6, floor === 1 ? 8 : base + 3]];
const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor && a.roads.length && !a.id.includes('labyrinth')).slice(0, 6);
const num = (v, w = 6) => Math.round(v).toLocaleString('en').padStart(w), pct = (v) => `${Math.round(100 * v)} %`.padStart(5);

function hour(size, level, area) {
  const iron = enhancedWeapon(shopWeapon('oneHandedSword', floor), 0), fresh = {
    ...liveState({ level, prof: 200, potions: 5, weapon: shopWeapon('oneHandedSword', 1).id, armorDef: BALANCE.gear.firstArmor + BALANCE.gear.armorPerFloor * (floor - 1) }),
    told: Object.fromEntries(FLOORS[floor].towns.map((t) => [townFragment(t.id), 'verified'])),
    ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1).map((n) => ({ ...npcAlly(n), share: npcShare(n) })) } }),
  };
  fresh.weapon = { ...fresh.weapon, atk: iron.atk };
  const sum = { kills: 0, drops: 0, shares: 0, potions: 0 };
  let state = fresh, rng = 1;
  for (let used = 0; used < hours * HOUR;) {
    const r = simulateHunting(state, area, STARTING_POLICY, 20, rng);
    rng = r.rngState; used += r.boutsUsed;
    sum.kills += r.col; sum.potions += r.potionsUsed; sum.shares += (r.shares ?? 0) / 100;
    sum.drops += Object.entries(r.drops).reduce((a, [id, k]) => a + k * getItem(id).sell, 0);
    state = r.outcome !== 'continue' ? fresh : { ...r.state, level, xp: 0, maxHp: fresh.maxHp, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill, weaponDurability: 100, potions: 5,
      familiarity: { patterns: {}, weapons: {}, psyche: r.state.familiarity.psyche } };
  }
  return Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / hours]));
}

const makes = process.env.COL?.split(',').map((v) => ({ gross: Number(v), shares: 0 })) ?? KINDS.map(([size, level]) => {
  const all = grounds.map((a) => hour(size, level, a)), mean = (k) => all.reduce((s, h) => s + h[k], 0) / all.length;
  const gross = mean('kills') + mean('drops'), shares = mean('shares');
  console.log(`${size} at level ${level}: ${num(mean('kills'))} Col/h from kills, ${num(mean('drops'))} from what is left behind, ${num(shares)} to the hands (${pct(shares / gross)} of all), potions ${num(50 * mean('potions'), 4)}`);
  return { gross, shares, potions: 50 * mean('potions') };
});
const works = TOWN_WORKS.filter((w) => w.floor === floor), weeks = 12, HOURS = 56;

console.log(`\n${works.length} works on floor ${floor}: ${works.map((w) => num(workNeed(w, 1, 1), 1)).join(' + ')} Col each person to build, then ${works.map((w) => num(workNeed(w, 2, 1), 1)).join(' + ')} a week`);
/** who is about, how many of them give, and how much of what falls to one they give in a week */
for (const [about, givers, part] of [[1, 1, 1], [2, 1, 2], [2, 2, 1], [10, 3, 1], [10, 3, 3], [10, 5, 1], [10, 10, 1], [30, 10, 2], [60, 30, 1], [10, 0, 0]]) {
  let given = 0, stood = 0, first = [];
  for (const def of works) {
    let round = 1, since = 0, sum = 0, until = -1, paid = false, built = null;
    const mine = Array(givers).fill(0);
    for (let s = 0; s < weeks * 28; s++) {
      if (s < until) stood++;
      if (paid) { if (s < until - W.lasts) continue; round++; since = s; sum = 0; mine.fill(0); paid = false; }
      const need = workNeed(def, round, about), most = Math.min(workMost(need, about), part * need / about);
      // evenly over the week it is asked for
      for (let g = 0; g < givers; g++) { const give = Math.min(most / 24, most - mine[g], need - sum - workOwn(need, since, s)); if (give > 0) { mine[g] += give; sum += give; given += give; } }
      if (sum + workOwn(need, since, s) >= need - 0.01) { paid = true; until = Math.max(s + 1, until) + W.lasts; built ??= s; }
    }
    first.push(built === null ? '-' : (built / 4).toFixed(0));
  }
  const each = givers ? given / givers / weeks : 0;
  console.log(`${String(about).padStart(3)} about, ${String(givers).padStart(2)} give ×${part}: built after ${first.join(', ')} days · stand ${pct(stood / (weeks * 28 * works.length))} of the time · each gives ${num(each)} a week = ${makes.map((m) => pct(each / HOURS / m.gross)).join(' /')} of all that is made`);
}
if (!process.env.COL) console.log(`\nspent on potions, hands and one's own part of every work: ${makes.map((m, i) => { const w = works.reduce((s, d) => s + workNeed(d, 2, 1), 0) * (1 - 20 * W.own) / HOURS; return `${KINDS[i][0]}: ${pct(m.potions / m.gross + m.shares / m.gross + w / m.gross)}`; }).join(' · ')}`);

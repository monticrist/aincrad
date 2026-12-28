// Equipment by floor (A42): what a floor's own gear, last floor's and the first floor's come to in its fields, for one and
// the same hunter. It hunts as characters do now: by the server's rules (`liveState`) and a new character's policy, resting in the
// field, with HP and stress carried on from bout to bout (A48). Hardly anything sends it home, so after OUT=4 hours the player
// calls it back, and it sets out again rested with five potions, as in ground-trials.mjs. It does not know the monsters, keeps
// nothing of what it learns, has no innate traits, and its weapon stays sharp.
// node --import tsx scripts/gear-trials.mjs [hours per cell] [floor or ground id part…]      default 60; e.g. 1000 3 west-field
// GEAR=1,3   the gear of these floors instead (0: the starter kit)      LEVEL=11   not the level the ground's own gear takes
//            Gear of a floor above means this floor's boss has fallen: its XP counts half as much again (A26)
// SIZE=3     with hired companions, n in all, who tire along with the hunter. They keep the gear they come with; MATES=floor puts
//            them in what the floor's shop sells
// DROPS=1   count what is left behind at the shop's price as well
// ENHANCE=5 the weapon enhanced that far (A51)
// BLADE=1   the weapon alone from that floor, whatever the armour; MADE=1 what its smiths make instead of what its shop sells
// SETTLE=1   settle every bout by itself, as while the player watches, and not five minutes at a time, as while they are away
//            (it should make no difference)
// Trial strengths of a floor step for the hunter alone: WEAPON=0.25 ARMOR=3
import { BALANCE, FLOORS, FORGE_LINES, HUNTING_AREAS, NPC_ADVENTURERS, enhancedWeapon, gearLevel, getItem, shopStock, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, boutsToGround, npcAlly, setOut, simulateHunting, townFragment, townRoutes, turnTo } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const hours = Number(process.argv[2] ?? 60), wanted = process.argv.slice(3);
const { WEAPON, ARMOR, GEAR, LEVEL, MATES } = process.env, size = Number(process.env.SIZE ?? 1);
const G = BALANCE.gear, HOUR = 3600 / BALANCE.hunting.boutSeconds, longest = Number(process.env.OUT ?? 4) * HOUR;
const settle = Number(process.env.SETTLE ?? BALANCE.activity.workerMinSeconds / BALANCE.hunting.boutSeconds);
const enhance = Number(process.env.ENHANCE ?? 0), { BLADE, MADE } = process.env;
/** the blade itself, when one is asked for */
const made = (tier) => getItem(tier === 1 ? 'annealSword' : FORGE_LINES.find((l) => l.floor === tier).key + 'ironSword');
const blade = (tier) => enhancedWeapon(MADE ? made(Number(BLADE ?? tier)) : shopWeapon('oneHandedSword', Number(BLADE ?? tier)), enhance);
const weaponStep = Number(WEAPON ?? G.weaponPerFloor), armorStep = Number(ARMOR ?? G.armorPerFloor);
const iron = shopWeapon('oneHandedSword', 1);
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].slice(0, size - 1)
  .map((id) => NPC_ADVENTURERS.find((n) => n.id === id));

/** a rested hunter in the gear of floor `tier` (0: the starter sword and a cloth tunic), and whoever comes along */
function hunter(floor, level, tier) {
  const kit = { level, prof: tier ? 200 : 60, potions: 5 };
  const s = liveState(tier ? { ...kit, weapon: iron.id, armorDef: G.firstArmor + armorStep * (tier - 1) } : kit);
  const mates = TEAM.map((n) => npcAlly(MATES === 'floor' ? { ...n, item: shopWeapon(n.weapon, floor).id, armor: shopStock(floor).find((id) => getItem(id).armor) } : n));
  return { ...s, told: Object.fromEntries(FLOORS[floor].towns.map((t) => [townFragment(t.id), 'verified'])),
    ...(tier && { weapon: WEAPON ? { ...iron.weapon, atk: Math.round(iron.weapon.atk * (1 + weaponStep * (tier - 1))) } : { ...iron.weapon, atk: blade(tier).atk } }),
    ...(tier > floor && { xpMult: BALANCE.frontier.clearedFloorXpMult }),
    ...(mates.length && { party: { role: 'striker', leader: true, allies: mates } }) };
}

function trial(area, level, tier) {
  const fresh = hunter(area.floor, level, tier), home = area.roads.reduce((a, b) => (b.bouts < a.bouts ? b : a)).town;
  /** near grounds are hunted at once, a far one is walked to */
  const leave = (town) => {
    const bouts = boutsToGround(area, town, townRoutes(area.floor, town, () => true, () => true));
    return bouts > 0 ? { ...fresh, phase: 'approach', walk: setOut(town, bouts) } : fresh;
  };
  const sum = { kills: 0, col: 0, xp: 0, dead: 0, rest: 0 };
  let state = leave(home), rng = 1, out = 0;
  for (let used = 0; used < hours * HOUR;) {
    const r = simulateHunting(state, area, STARTING_POLICY, settle, rng);
    rng = r.rngState;
    used += r.boutsUsed; out += r.boutsUsed;
    sum.kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    sum.col += r.col + (process.env.DROPS ? Object.entries(r.drops).reduce((a, [id, k]) => a + k * getItem(id).sell, 0) : 0); sum.xp += r.xpGained; sum.rest += r.camp.settled + r.camp.rested;
    if (r.outcome !== 'continue') {
      sum.dead += +(r.outcome === 'dead');
      state = leave(r.arrivedAt ?? home);
      out = 0;
      continue;
    }
    const recalled = out >= longest && r.state.phase === 'hunting' ? { ...turnTo(area, home, r.state), camp: undefined } : {};
    // the same hunter throughout: what is measured is the gear, not what a long hunt teaches
    state = { ...r.state, ...recalled, level, xp: 0, maxHp: fresh.maxHp, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill, weaponDurability: 100,
      familiarity: { patterns: {}, weapons: {}, psyche: r.state.familiarity.psyche } };
  }
  return { kills: sum.kills / hours, col: sum.col / hours, xp: sum.xp / hours, dead: 100 * sum.dead / hours, rest: 100 * sum.rest / (hours * HOUR) };
}

const n = (v, d = 0) => v.toFixed(d).padStart(5);
const label = (tier, floor) => (tier ? { 0: 'own', 1: 'last', 2: 'two back' }[floor - tier] ?? `floor ${tier}` : 'starter');
console.log(`${hours} h a cell, at most ${longest / HOUR} h at a time; weapon +${weaponStep}, armour +${armorStep} a floor`
  + (size > 1 ? `; ${size} hunters, the companions in ${MATES === 'floor' ? "the floor's" : 'their own'} gear` : ''));
for (const area of Object.values(HUNTING_AREAS).filter((a) => !wanted.length || wanted.some((w) => (Number(w) ? Number(w) === a.floor : a.id.includes(w))))) {
  const f = area.floor;
  console.log(`F${f} ${area.nameKo}`);
  for (const tier of GEAR?.split(',').map(Number) ?? (f === 1 ? [1, 0] : [...new Set([f, f - 1, f - 2, 1])].filter((t) => t > 0))) {
    // before the first floor's own line there is only the starter kit
    const level = Number(LEVEL ?? (tier ? gearLevel('weapon', f) : 3)), r = trial(area, level, tier);
    console.log(`   Lv${String(level).padEnd(2)} ${label(tier, f).padEnd(8)} ${n(r.kills)}/h · ${n(r.dead, 1)}†/100h · ${n(r.col)} Col/h · ${n(r.xp)} XP/h · rest ${n(r.rest)}%`);
  }
}

// What a floor's hunting grounds come to for the same hunters (A44, A45): the walk out, the hunt with its mixed groups and
// its rests, and the way back to a known town, over and over. Everyone keeps the level, skill and gear they start with, so
// what differs between two rows is the ground. They hunt as a new character does, and rest in the field (A48), so nothing
// would ever send most of them home: after OUT=4 hours the player calls them back to stock up. They fight by the rules the
// server gives every new hunt (startActivity, combat-1.4): a state without them runs on older ones, by which floor 1's monsters
// strike less often and a Switch holds them still.
// Companions tire as they do on the server: their stress stays with them for the whole outing, and they set out rested again.
// Each bout is settled by itself, as while the player watches. The engine rounds companions' stress at every settlement, so a
// party whose player is away, settled five minutes at a time, gets over it sooner and earns up to 18 % more.
// node --import tsx scripts/ground-trials.mjs [floor] [hours per row] [ground id part…]      e.g. 1 60 marsh keep
// CASES=lv5,lv5:3   which hunters (see HUNTERS; `:n` = with companions, n in all)      TOWNS=gate   only the gate town known
// TRAITS=1   somebody else sets out each time, with two innate traits as every character has; without it nobody has any
import { BALANCE, FLOORS, HUNTING_AREAS, NPC_ADVENTURERS, shopWeapon } from '@aincrad/game-data';
import { GUARD_RULES_VERSION, STARTING_POLICY, boutsToGround, characterFeatures, gateTown, npcAlly, setOut, simulateHunting, townFragment, townRoutes, turnTo } from '@aincrad/game-engine';
import { makeState } from './packages/game-engine/test/hunting-helpers.ts';

const [floor = 1, hours = 60] = process.argv.slice(2, 4).map(Number);
const wanted = process.argv.slice(4);
const HOUR = 3600 / BALANCE.hunting.boutSeconds, longest = Number(process.env.OUT ?? 4) * HOUR;
const iron = shopWeapon('oneHandedSword', 1), G = BALANCE.gear;
const geared = (level, prof) => {
  const s = makeState({ level, weapon: iron.id, prof, armorDef: G.firstArmor + G.armorPerFloor * (floor - 1), potions: 5 });
  return { ...s, weapon: { ...s.weapon, atk: Math.round(s.weapon.atk * (1 + G.weaponPerFloor * (floor - 1))) } };
};
/** The first floor's stages, by level: the starter kit, then armour (3), then the iron sword (5). */
const HUNTERS = {
  lv1: () => makeState({ level: 1, potions: 3 }),
  lv2: () => makeState({ level: 2, prof: 30, potions: 5 }),
  lv3: () => makeState({ level: 3, prof: 60, armorDef: G.firstArmor, potions: 5 }),
  lv4: () => makeState({ level: 4, prof: 90, armorDef: G.firstArmor, potions: 5 }),
  lv5: () => geared(5, 120), lv6: () => geared(6, 150), lv8: () => geared(8, Number(process.env.PROF ?? 200)), lv10: () => geared(10, 260),
};
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2']
  .map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const cases = (process.env.CASES ?? 'lv1,lv3,lv5,lv8,lv5:3,lv8:6').split(',').map((c) => { const [hunter, size = '1'] = c.split(':'); return { hunter, size: Number(size) }; });

const gate = gateTown(floor), towns = FLOORS[floor].towns.map((t) => t.id);
const knows = (t) => t === gate || process.env.TOWNS !== 'gate';
const told = Object.fromEntries([...towns.filter(knows).map(townFragment), ...(process.env.TOLD ?? '').split(',').filter(Boolean)].map((f) => [f, 'verified']));

/**
 * The companions after a bout, carried on as the server does it (activity.ts): their HP and stress stay with them, and one past
 * its stress limit asks to rest and is not taken along again until the next outing.
 */
const after = (r, party) => {
  const allies = party.allies.map((a) => ({ ...a, hp: r.allyHp[a.key] ?? a.hp, mind: { ...a.mind, stress: r.allyStress[a.key] ?? a.mind.stress } }))
    .filter((a) => a.mind.stress <= BALANCE.psyche.npcRestAbove);
  return allies.length ? { ...party, allies } : undefined;
};

function trial(area, { hunter, size }) {
  const fresh = { ...HUNTERS[hunter](), combatRules: GUARD_RULES_VERSION, told, ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1) } }) };
  let born = 1000 * (Number(process.env.SEED ?? 1) - 1);
  /** a rested hunter leaving a town: near grounds at once, far ones on foot */
  const leave = (here) => {
    const bouts = boutsToGround(area, here, townRoutes(floor, here, knows, () => true));
    const who = process.env.TRAITS ? { ...fresh, features: characterFeatures(++born) } : fresh;
    return bouts > 0 ? { ...who, phase: 'approach', walk: setOut(here, bouts) } : who;
  };
  const best = area.roads.filter((r) => knows(r.town)).sort((a, b) => a.bouts - b.bouts)[0].town;
  const sum = { kills: 0, xp: 0, col: 0, dead: 0, deadOnRoad: 0, trips: 0, road: 0, rest: 0, packs: 0 };
  const outings = [];
  let state = leave(best), rng = Number(process.env.SEED ?? 1), out = 0;
  const settle = Number(process.env.SETTLE ?? 1), policy = { ...STARTING_POLICY, ...JSON.parse(process.env.POLICY ?? '{}') };
  for (let bout = 0; bout < hours * HOUR;) {
    const walking = state.phase !== 'hunting';
    const r = simulateHunting(state, area, policy, settle, rng); bout += r.boutsUsed;
    rng = r.rngState;
    out += r.boutsUsed;
    sum.road += +walking; sum.rest += r.camp.settled + r.camp.rested;
    sum.kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    sum.xp += r.xpGained; sum.col += r.col; sum.packs += r.packs;
    if (r.outcome === 'continue') {
      const recalled = out >= longest && r.state.phase === 'hunting' ? { ...turnTo(area, best, r.state), camp: undefined } : {};
      // the same hunter throughout: what is measured is the ground, not what a long hunt teaches
      state = { ...r.state, ...recalled, level: fresh.level, xp: 0, maxHp: fresh.maxHp, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill,
        weaponDurability: 100, familiarity: { patterns: {}, weapons: {}, psyche: r.state.familiarity.psyche }, ...(state.party && { party: after(r, state.party) }) };
      continue;
    }
    if (r.outcome === 'dead') { sum.dead++; sum.deadOnRoad += +walking; } else sum.trips++;
    outings.push(out); out = 0;
    state = leave(r.outcome === 'dead' ? best : r.arrivedAt);
  }
  const mid = outings.sort((a, b) => a - b)[Math.floor(outings.length / 2)];
  return { kills: sum.kills / hours, xp: sum.xp / hours, col: sum.col / hours, dead: 100 * sum.dead / hours, onRoad: 100 * sum.deadOnRoad / hours,
    outing: mid === undefined ? hours * 60 : mid / HOUR * 60, road: 100 * sum.road / (hours * HOUR), rest: 100 * sum.rest / (hours * HOUR), packs: sum.packs / hours };
}

const n = (v, d = 0) => v.toFixed(d).padStart(6);
console.log(`floor ${floor}, ${hours} h a row, ${process.env.TOWNS === 'gate' ? 'only the gate town known' : 'every town known'}; at most ${longest / HOUR} h at a time; deaths per 100 h (of them on the road), median outing in minutes`);
for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === floor && (!wanted.length || wanted.some((w) => a.id.includes(w))))) {
  console.log(`${area.id} ${area.nameKo}`);
  for (const c of cases) {
    const r = trial(area, c);
    console.log(`  ${`${c.hunter}${c.size > 1 ? ` ×${c.size}` : ''}`.padEnd(8)} kills/h${n(r.kills)}  xp/h${n(r.xp)}  col/h${n(r.col)}  dead${n(r.dead, 1)} (${r.onRoad.toFixed(1)})  outing${n(r.outing)}  road%${n(r.road)}  rest%${n(r.rest)}  groups/h${n(r.packs)}`);
  }
}

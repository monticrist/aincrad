// What a floor's hunting grounds come to for the same hunters (A44, A45): the walk out, the hunt with its mixed groups and
// its rests, and the way back to a known town, over and over. Everyone keeps the level, skill and gear they start with, so
// what differs between two rows is the ground. They hunt as a new character does, and rest in the field (A48), so nothing
// would ever send most of them home: after OUT=4 hours the player calls them back to stock up.
// Everybody fights by the server's rules (`liveState`). Companions tire for as long as an outing lasts and set out rested again.
// node --import tsx scripts/ground-trials.mjs [floor] [hours per row] [ground id part…]      e.g. 1 60 marsh keep
// CASES=lv5,lv5:3   which hunters (see HUNTERS; `:n` = with companions, n in all)      TOWNS=gate   only the gate town known
// CREW=file.json[:id,id…]   companions as career-trials.mjs saved them (OUT=…), in this order, instead of the first floor's six
// ATTITUDE=careful|normal|rough   how they go out (A63); left out: as a new character does      POTIONS=10   in the pack      SEED=2
// WAYS=riposte,sweep   the ways of fighting they have (A67); prints how often each had its moment, per hour, and the damage owed to it
// FISTS=150   martial arts in a slot at that proficiency (A69)      BARE=1   the weapon is gone already, and whoever knows them goes on without
// TRAITS=1   somebody else sets out each time, with two innate traits as every character has; without it nobody has any
import { readFileSync } from 'node:fs';
import { BALANCE, FLOORS, HUNTING_AREAS, NPC_ADVENTURERS, shopWeapon } from '@aincrad/game-data';
import { addWays, handsOf, STARTING_POLICY, withAttitude, boutsToGround, characterFeatures, gateTown, npcAlly, setOut, simulateHunting, townFragment, townRoutes, turnTo } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [floor = 1, hours = 60] = process.argv.slice(2, 4).map(Number);
const wanted = process.argv.slice(4);
const HOUR = 3600 / BALANCE.hunting.boutSeconds, longest = Number(process.env.OUT ?? 4) * HOUR;
const POLICY = process.env.ATTITUDE ? withAttitude(STARTING_POLICY, process.env.ATTITUDE) : STARTING_POLICY;
const iron = shopWeapon('oneHandedSword', 1), G = BALANCE.gear;
const geared = (level, prof) => {
  const s = liveState({ level, weapon: iron.id, prof, armorDef: G.firstArmor + G.armorPerFloor * (floor - 1), potions: 5 });
  return { ...s, weapon: { ...s.weapon, atk: Math.round(s.weapon.atk * (1 + G.weaponPerFloor * (floor - 1))) } };
};
/** The first floor's stages, by level: the starter kit, then armour (3), then the iron sword (5). */
const HUNTERS = {
  lv1: () => liveState({ level: 1, potions: 3 }),
  lv2: () => liveState({ level: 2, prof: 30, potions: 5 }),
  lv3: () => liveState({ level: 3, prof: 60, armorDef: G.firstArmor, potions: 5 }),
  lv4: () => liveState({ level: 4, prof: 90, armorDef: G.firstArmor, potions: 5 }),
  lv5: () => geared(5, 120), lv6: () => geared(6, 150), lv8: () => geared(8, 200), lv10: () => geared(10, 260),
};
const [crewFile, crewIds] = (process.env.CREW ?? '').split(/:(?=npc-)/);
const crew = crewFile && JSON.parse(readFileSync(crewFile, 'utf8'));
const TEAM = crew ? (crewIds?.split(',') ?? Object.keys(crew)).map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id), null, { ...crew[id], hunt: { ...crew[id].hunt, familiarity: { ...crew[id].hunt.familiarity, psyche: undefined }, weaponDurability: 100 } })) : ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2']
  .map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const cases = (process.env.CASES ?? 'lv1,lv3,lv5,lv8,lv5:3,lv8:6').split(',').map((c) => { const [hunter, size = '1'] = c.split(':'); return { hunter, size: Number(size) }; });

const gate = gateTown(floor), towns = FLOORS[floor].towns.map((t) => t.id);
const knows = (t) => t === gate || process.env.TOWNS !== 'gate';
const told = Object.fromEntries(towns.filter(knows).map((t) => [townFragment(t), 'verified']));

const FISTS = process.env.FISTS === undefined ? undefined : Number(process.env.FISTS);
const fists = (own) => ({ ...(FISTS !== undefined && { martialArts: { id: 'martialArts', proficiency: FISTS, recent: {} } }),
  ...(process.env.BARE && { bare: true, carried: undefined, weaponDurability: undefined, weaponSkill: null, weapon: { type: own.weapon.type, ...handsOf(FISTS) } }) });

function trial(area, { hunter, size }) {
  const own = HUNTERS[hunter](), ways = process.env.WAYS?.split(',').filter(Boolean), fresh = { ...own, ...(ways && { ways }), ...fists(own), potions: Number(process.env.POTIONS ?? own.potions), told, ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1) } }) };
  let born = 0;
  /** a rested hunter leaving a town: near grounds at once, far ones on foot */
  const leave = (here) => {
    const bouts = boutsToGround(area, here, townRoutes(floor, here, knows, () => true));
    const who = process.env.TRAITS ? { ...fresh, features: characterFeatures(++born) } : fresh;
    return bouts > 0 ? { ...who, phase: 'approach', walk: setOut(here, bouts) } : who;
  };
  const best = area.roads.filter((r) => knows(r.town)).sort((a, b) => a.bouts - b.bouts)[0].town;
  const sum = { kills: 0, xp: 0, col: 0, dead: 0, deadOnRoad: 0, trips: 0, road: 0, rest: 0, packs: 0, chiefs: 0 };
  const outings = [];
  let moments = {}, dealt = 0, hurt = 0;
  let state = leave(best), rng = Number(process.env.SEED ?? 1), out = 0;
  for (let bout = 0; bout < hours * HOUR; bout++) {
    const walking = state.phase !== 'hunting';
    const r = simulateHunting(state, area, POLICY, 1, rng);
    rng = r.rngState;
    out++;
    sum.road += +walking; sum.rest += r.camp.settled + r.camp.rested;
    sum.kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    moments = addWays(moments, r.ways); hurt += r.damageTaken; for (const s of Object.values(r.attackStats)) dealt += s.dmg;
    sum.xp += r.xpGained; sum.col += r.col; sum.packs += r.packs; sum.chiefs += Object.values(r.chiefs ?? {}).reduce((a, b) => a + b, 0);
    if (r.outcome === 'continue') {
      const recalled = out >= longest && r.state.phase === 'hunting' ? { ...turnTo(area, best, r.state), camp: undefined } : {};
      // the same hunter throughout: what is measured is the ground, not what a long hunt teaches
      state = { ...r.state, ...recalled, level: fresh.level, xp: 0, maxHp: fresh.maxHp, attributes: fresh.attributes, weaponSkill: fresh.weaponSkill, ...(fresh.martialArts && { martialArts: fresh.martialArts }),
        weaponDurability: fresh.bare ? undefined : 100, familiarity: { patterns: {}, weapons: {}, psyche: r.state.familiarity.psyche } };
      continue;
    }
    if (r.outcome === 'dead') { sum.dead++; sum.deadOnRoad += +walking; } else sum.trips++;
    outings.push(out); out = 0;
    state = leave(r.outcome === 'dead' ? best : r.arrivedAt);
  }
  const mid = outings.sort((a, b) => a - b)[Math.floor(outings.length / 2)];
  return { kills: sum.kills / hours, xp: sum.xp / hours, col: sum.col / hours, dead: 100 * sum.dead / hours, onRoad: 100 * sum.deadOnRoad / hours,
    outing: mid === undefined ? hours * 60 : mid / HOUR * 60, road: 100 * sum.road / (hours * HOUR), rest: 100 * sum.rest / (hours * HOUR), packs: sum.packs / hours, chiefs: sum.chiefs / hours, own: dealt / hours, hurt: hurt / hours,
    ways: Object.entries(moments).map(([id, m]) => `${id} ${(m.n / hours).toFixed(0)} (${(m.dmg / hours).toFixed(0)})`).join('  ') };
}

// own: damage this hunter dealt an hour; hurt: damage it took
const n = (v, d = 0) => v.toFixed(d).padStart(6);
console.log(`floor ${floor}, ${hours} h a row, ${process.env.TOWNS === 'gate' ? 'only the gate town known' : 'every town known'}; at most ${longest / HOUR} h at a time; deaths per 100 h (of them on the road), median outing in minutes`);
for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === floor && (!wanted.length || wanted.some((w) => a.id.includes(w))))) {
  console.log(`${area.id} ${area.nameKo}`);
  for (const c of cases) {
    const r = trial(area, c);
    console.log(`  ${`${c.hunter}${c.size > 1 ? ` ×${c.size}` : ''}`.padEnd(8)} kills/h${n(r.kills)}  xp/h${n(r.xp)}  col/h${n(r.col)}  dead${n(r.dead, 1)} (${r.onRoad.toFixed(1)})  outing${n(r.outing)}  road%${n(r.road)}  rest%${n(r.rest)}  own${n(r.own)}  hurt${n(r.hurt)}  groups/h${n(r.packs)}  leaders/h${n(r.chiefs, 2)}${r.ways && `  ${r.ways}`}`);
  }
}

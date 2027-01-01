// How many kinds of creature, and how many different fights, somebody really comes across on a floor (A86).
// First what lives on each ground and what each of them asks for, then new characters who grow up from level 1 on one ground,
// or on another of the grounds open from the start at every level: which kinds they met by which level, and how often each.
// Two kinds whose blows and special moves have the same shape, the same wind-up and the same effect are the same fight.
// node --import tsx scripts/variety-trials.mjs [floor] [characters] [up to level] [ground id part… | route | none]
import { BALANCE, HUNTING_AREAS, STARTER_KIT, getItem, getMonster } from '@aincrad/game-data';
import { STARTING_POLICY, simulateHunting } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [floor = 1, people = 3, until = 5] = process.argv.slice(2, 5).map(Number), wanted = process.argv.slice(5);
const HOUR = 3600 / BALANCE.hunting.boutSeconds, LONGEST = 60 * HOUR;
const length = (ms = 0) => (ms < BALANCE.hunting.readMinMs ? 'short' : ms < 800 ? 'medium' : 'long');
/** what this kind asks of whoever fights it, without its name, its numbers or its looks */
const fightOf = (m) => [`${m.attack.pattern}${m.attack.blows ? `×${m.attack.blows}` : ''}/${length(m.timing?.windupMs)}`,
  ...m.abilities.map((a) => [a.attack?.pattern ?? (a.kind === 'packHowl' ? 'call' : 'trick'), length(a.timing?.windupMs), a.fieldEffect, a.manner, a.calls && 'others', a.blows && `×${a.blows}`, a.unblockable && 'unblockable', a.timing?.breakable === false && 'steady', a.swordSkill && 'skill'].filter(Boolean).join('/')),
  ...(m.front ? ['front'] : []), ...(m.keen ? ['keen'] : [])].join(' + ');

const areas = Object.values(HUNTING_AREAS).filter((a) => a.floor === floor), homes = new Map();
for (const a of areas) for (const s of a.spawns) homes.set(s.monsterId, [...(homes.get(s.monsterId) ?? []), a.id]);
const kinds = [...homes.keys()].map(getMonster);
console.log(`floor ${floor}: ${kinds.length} kinds, ${new Set(kinds.map(fightOf)).size} different fights, ${areas.length} grounds`);
for (const a of areas) {
  const total = a.spawns.reduce((n, s) => n + s.weight, 0), own = a.spawns.filter((s) => homes.get(s.monsterId).length === 1);
  console.log(`${a.nameKo}${a.trail ? '' : ' (open)'}: ${a.spawns.map((s) => `${getMonster(s.monsterId).nameKo} ${Math.round(100 * s.weight / total)}`).join(', ')} | only here: ${own.map((s) => getMonster(s.monsterId).nameKo).join(', ') || 'none'}`);
}
const alike = Map.groupBy(kinds, fightOf);
for (const [fight, list] of alike) if (list.length > 1) console.log(`the same fight: ${list.map((m) => m.nameKo).join(', ')} [${fight}]`);

/** One character's life up to the wanted level. `route`: the ground for every level, the last one from there on. */
function grow(route, seed) {
  let state = liveState({ level: 1, potions: STARTER_KIT.potions, armorDef: getItem(STARTER_KIT.armor).armor.def }), rng = seed;
  const met = new Map(), by = {};
  let bout = 0, dead = 0;
  for (; bout < LONGEST && state.level < until; bout++) {
    const area = route[Math.min(state.level, route.length) - 1];
    const r = simulateHunting(state, area, STARTING_POLICY, 1, rng, { traceBouts: 1 });
    rng = r.rngState;
    for (const e of r.trace.flatMap((b) => b.ev)) if (e.k === 'enc' && !e.continuing) for (const id of [e.mon, ...(e.others ?? [])]) met.set(id, (met.get(id) ?? 0) + 1);
    state = r.state;
    by[state.level] = { hours: (bout + 1) / HOUR, kinds: met.size, fights: new Set([...met.keys()].map((id) => fightOf(getMonster(id)))).size };
    if (r.outcome === 'dead') dead++;
    if (r.outcome !== 'continue') state = { ...state, phase: 'hunting', returnLeft: 0, walk: undefined, camp: undefined, hp: state.maxHp, potions: STARTER_KIT.potions };
    else if (state.potions < 1) state = { ...state, potions: STARTER_KIT.potions };
    if (state.weaponDurability !== undefined) state = { ...state, weaponDurability: 100 };
  }
  return { met, by, dead, hours: bout / HOUR };
}

const open = areas.filter((a) => !a.trail);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const lines = wanted.length ? [...areas.filter((a) => wanted.some((w) => a.id.includes(w))).map((a) => [a.nameKo, [a]]), ...(wanted.includes('route') ? [['another ground at every level', open]] : [])]
  : [...open.map((a) => [a.nameKo, [a]]), ['another ground at every level', open]];
for (const [name, route] of lines) {
  const lives = Array.from({ length: people }, (_, i) => grow(route, 101 + 7919 * i));
  const met = new Map();
  for (const l of lives) for (const [id, n] of l.met) met.set(id, (met.get(id) ?? 0) + n);
  const total = [...met.values()].reduce((a, b) => a + b, 0);
  const at = [1, 2, 3, 4].filter((lv) => lv < until).map((lv) => `lv${lv} ${mean(lives.map((l) => l.by[lv]?.kinds ?? 0)).toFixed(1)}/${mean(lives.map((l) => l.by[lv]?.fights ?? 0)).toFixed(1)}`);
  console.log(`${name}: level ${until} after ${mean(lives.map((l) => l.hours)).toFixed(1)} h, fell ${lives.reduce((n, l) => n + l.dead, 0)} | kinds/fights met by the end of ${at.join(', ')} | ${[...met].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${getMonster(id).nameKo} ${Math.round(100 * n / total)}%`).join(', ')}`);
}

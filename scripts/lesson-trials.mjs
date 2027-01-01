// What each creature with a habit of its own teaches, and whether the answer pays (A86): the same hunter fights one kind over and
// over, once for every style of defence, without knowing it and knowing it well, alone and with somebody at its side.
// node --import tsx scripts/lesson-trials.mjs [fights per cell] [species id part…]      LEVEL=3
import { BALANCE, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, habitsOf, shopWeapon } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [fights = 600] = process.argv.slice(2, 3).map(Number), wanted = process.argv.slice(3);
const G = BALANCE.gear, iron = shopWeapon('oneHandedSword', 1);
const homes = {};
for (const a of Object.values(HUNTING_AREAS)) for (const s of a.spawns) homes[s.monsterId] ??= a;
const species = Object.values(MONSTERS).filter((m) => homes[m.id] && (m.front || m.abilities.some((a) => a.manner || a.limit)))
  .filter((m) => !wanted.length || wanted.some((w) => m.id.toLowerCase().includes(w.toLowerCase())));
const facts = (m) => Object.fromEntries(['sighted', 'attack', 'interval', 'defense', ...habitsOf(m).map((a) => `ability:${a.id}`)].map((f) => [`monster:${m.id}:${f}`, 'verified']));
const guardian = npcAlly(NPC_ADVENTURERS.find((n) => n.id === 'npc-tank-1')), striker = npcAlly(NPC_ADVENTURERS.find((n) => n.id === 'npc-striker-1'));
const n = (v, d = 0) => v.toFixed(d).padStart(5);
console.log(`${fights} fights a cell: HP lost per kill in % of the hunter's own, and seconds per kill`);
for (const m of species) {
  const level = Number(process.env.LEVEL ?? Math.max(1, m.level)), prof = level * 25;
  const own = { ...liveState(level < 5 ? { level, prof, potions: 0, ...(level >= 3 && { armorDef: G.firstArmor }) } : { level, prof, potions: 0, weapon: iron.id, armorDef: G.firstArmor }) };
  const field = { ...homes[m.id], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId: m.id, weight: 1 }] };
  const cell = (style, knows, allies = []) => {
    const s = { ...own, ...(knows && { knowledge: facts(m) }), ...(allies.length && { party: { role: 'striker', leader: true, allies } }) };
    let lost = 0, kills = 0, ms = 0;
    for (let i = 1; i <= fights; i++) {
      const r = simulateHunting(s, field, { ...DEFAULT_POLICY, potionAt: 0, defenseStyle: style }, 1, i * 15485863, { traceBouts: 1 });
      kills += Object.values(r.kills).reduce((a, b) => a + b, 0); lost += r.damageTaken; ms += r.trace[0]?.dur ?? 0;
    }
    return `${n(100 * lost / own.maxHp / Math.max(1, kills))}% ${n(ms / 1000 / Math.max(1, kills), 1)}s`;
  };
  console.log(`\n${m.nameKo} (${m.id}) L${m.level}, a hunter of level ${level}: ${habitsOf(m).map((a) => a.manner ?? (!('timing' in a) ? 'front' : a.kind === 'packHowl' ? 'call' : 'plain')).join(', ')}`);
  for (const [who, knows, allies] of [['alone, new to it', false], ['alone, knows it', true], ['with a guard in front, knows it', true, [guardian]], ['with a striker beside, knows it', true, [striker]]])
    console.log(`  ${who.padEnd(34)} ${['evade', 'balanced', 'guard', 'aggressive'].map((d) => `${d} ${cell(d, knows, allies)}`).join('   ')}`);
}

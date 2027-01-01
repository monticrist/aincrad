// What each creature with a habit of its own teaches, and whether the answer pays (A86): the same hunter fights one kind over and
// over, once for every style of defence, without knowing it and knowing it well, alone and with somebody at its side. Where the
// question is when a Sword Skill is used (A89), once for every way to use them instead (or BY=defence|skills), and it is told how
// many of them got away, and how much Col a minute of fighting brings. ONE=1: always the same technique; WONT=slant: and that is the
// one it has used most in its life.
// node --import tsx scripts/lesson-trials.mjs [bouts per cell] [species id part…]      LEVEL=3 FLOOR=2
import { BALANCE, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, habitsOf, shopWeapon } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [fights = 600] = process.argv.slice(2, 3).map(Number), wanted = process.argv.slice(3);
const G = BALANCE.gear, iron = shopWeapon('oneHandedSword', 1);
const homes = {};
for (const a of Object.values(HUNTING_AREAS)) for (const s of a.spawns) homes[s.monsterId] ??= a;
const species = Object.values(MONSTERS).filter((m) => homes[m.id] && (m.front || m.keen || m.abilities.some((a) => a.manner || a.limit)))
  .filter((m) => !process.env.FLOOR || homes[m.id].floor === Number(process.env.FLOOR))
  .filter((m) => !wanted.length || wanted.some((w) => m.id.toLowerCase().includes(w.toLowerCase())));
const ABOUT_SKILLS = ['lurk', 'grow', 'flight', 'feign'];
/** every technique it can have learned, as real characters have: these do not use the same one for ever */
const ROTATION = { swordSkillWeights: {} };
const facts = (m) => Object.fromEntries(['sighted', 'attack', 'interval', 'defense', ...habitsOf(m).map((a) => `ability:${a.id}`)].map((f) => [`monster:${m.id}:${f}`, 'verified']));
const guardian = npcAlly(NPC_ADVENTURERS.find((n) => n.id === 'npc-tank-1')), striker = npcAlly(NPC_ADVENTURERS.find((n) => n.id === 'npc-striker-1'));
const n = (v, d = 0) => v.toFixed(d).padStart(5);
console.log(`${fights} bouts a cell: HP lost per kill in % of the hunter's own, and seconds per kill`);
for (const m of species) {
  const upstairs = homes[m.id].floor > 1;
  const level = Number(process.env.LEVEL ?? (upstairs ? 8 : Math.max(1, m.level))), prof = level * 25;
  const own = { ...liveState(level < 5 ? { level, prof, potions: 0, ...(level >= 3 && { armorDef: G.firstArmor }) } : { level, prof, potions: 0, weapon: iron.id, armorDef: G.firstArmor }) };
  if (process.env.WONT) own.familiarity = { ...own.familiarity, swordSkills: { [process.env.WONT]: { value: 1, seen: 400 } } };
  const field = { ...homes[m.id], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId: m.id, weight: 1 }] };
  const bySkills = process.env.BY ? process.env.BY === 'skills' : !!m.keen || m.abilities.some((a) => ABOUT_SKILLS.includes(a.manner) || a.calls);
  const cell = (set, knows, allies = []) => {
    const s = { ...own, ...(knows && { knowledge: facts(m) }), ...(allies.length && { party: { role: 'striker', leader: true, allies } }) };
    let lost = 0, kills = 0, ms = 0, gone = 0, col = 0;
    for (let i = 1; i <= fights; i++) {
      const r = simulateHunting(s, field, { ...DEFAULT_POLICY, potionAt: 0, ...set }, 1, i * 15485863, { traceBouts: 1 });
      kills += Object.values(r.kills).reduce((a, b) => a + b, 0); lost += r.damageTaken; ms += r.trace[0]?.dur ?? 0; col += r.col;
      for (const e of r.trace[0]?.ev ?? []) if (e.k === 'gone') gone++;
    }
    return `${n(100 * lost / own.maxHp / Math.max(1, kills))}% ${n(ms / 1000 / Math.max(1, kills), 1)}s${bySkills ? ` ${(100 * gone / Math.max(1, kills + gone)).toFixed(0).padStart(3)}%gone ${(60000 * col / Math.max(1, ms)).toFixed(0).padStart(4)}c` : ''}`;
  };
  console.log(`\n${m.nameKo} (${m.id}) L${m.level}, a hunter of level ${level}: ${habitsOf(m).map((a) => a.manner ?? (a === m.front ? 'front' : a === m.keen ? 'keen' : a.kind === 'packHowl' ? 'call' : 'plain')).join(', ')}`);
  const ways = bySkills ? ['none', 'finisher', 'opportunistic', 'balanced', 'aggressive'].map((u) => [u, { swordSkills: u, ...(process.env.ONE ? { swordSkillId: process.env.WONT } : ROTATION) }])
    : ['evade', 'balanced', 'guard', 'aggressive'].map((d) => [d, { defenseStyle: d }]);
  for (const [who, knows, allies] of [['alone, new to it', false], ['alone, knows it', true], ['with a guard in front, knows it', true, [guardian]], ['with a striker beside, knows it', true, [striker]]])
    console.log(`  ${who.padEnd(34)} ${ways.map(([name, set]) => `${name} ${cell(set, knows, allies)}`).join('   ')}`);
}

// spare | avoid: how often a creature to be spared falls all the same, and what telling to avoid a species does to its kills
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, simulateHunting } from '@aincrad/game-engine';
import { makeState } from './packages/game-engine/test/hunting-helpers.ts';
const [what, ground, species, level, size, nights] = process.argv.slice(2), G = BALANCE.gear, L = Number(level), n = Number(size);
const PROF = [0, 0, 30, 60, 90, 120, 145, 170, 200], TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((x) => x.id === id)));
const area = Object.values(HUNTING_AREAS).find((a) => a.id.includes(ground)), rules = process.env.RULES ? { combatRules: process.env.RULES } : {};
const policy = { ...STARTING_POLICY, ...(what === 'avoid' && { monsterRules: [{ monsterId: species, mode: 'avoid' }] }) }, kills = {}; let hours = 0, dead = 0;
for (let night = 1; night <= Number(nights); night++) {
  const kit = () => ({ ...makeState({ level: L, prof: PROF[L], potions: 5, armorDef: G.firstArmor, ...(L >= 5 && { weapon: shopWeapon('oneHandedSword', 1).id }) }), ...rules, knowledge: what === 'spare' ? {} : { [`monster:${species}:sighted`]: 'observed' }, knowledgeCounts: {},
    ...(what === 'spare' && { spare: [species] }), ...(n > 1 && { party: { role: 'striker', leader: true, allies: structuredClone(TEAM.slice(0, n - 1)) } }) });
  let state = kit(), rng = night * 104729;
  for (let used = 0; used < 8 * 240;) {
    const r = simulateHunting(state, area, policy, 20, rng); rng = r.rngState; used += r.boutsUsed; hours += r.boutsUsed / 240;
    for (const [id, k] of Object.entries(r.kills)) kills[id] = (kills[id] ?? 0) + k;
    if (r.outcome !== 'continue') { dead += +(r.outcome === 'dead'); state = kit(); continue; }
    state = { ...r.state, ...(state.party && { party: { ...state.party, allies: state.party.allies.map((a) => ({ ...a, hp: r.allyHp[a.key] ?? a.hp, mind: { ...a.mind, stress: r.allyStress[a.key] ?? a.mind.stress } })) } }) };
  }
}
console.log(`${process.env.RULES ?? 'older'} ${what} ${ground} ${species} lv${L}x${n} ${hours.toFixed(0)} h, died ${dead}: ${Object.entries(kills).sort((a, b) => b[1] - a[1]).map(([id, k]) => `${id} ${(k / hours).toFixed(2)}`).join(' · ')}`);

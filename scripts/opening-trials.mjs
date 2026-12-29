// How the first minutes of a new character go (A61): real origins with the weapon recommended to them, the starter kit and the
// starting settings, out on the west plain after Luca from the very first minute, under the server's rules (`liveState`).
// node --import tsx scripts/opening-trials.mjs [characters] [hours afterwards]
// WITH=0,1,5   how many companions go along; with one or more the story is the one lived with somebody at one's side
// BY=npc-b-tabi   who asks one along (Mio unless told otherwise)
import { HUNTING_AREAS, OPENING_STORY, STARTER_KIT, STARTER_WEAPON, getItem, getNpc, getQuest } from '@aincrad/game-data';
import { STARTING_POLICY, beginQuest, besideOf, goalOf, leadsTo, maxHpFor, npcAlly, openStep, originProfile, simulateHunting, throughHunt, townFragment, weaponRecommendations } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const n = Number(process.argv[2] ?? 60), after = Number(process.argv[3] ?? 0), crews = (process.env.WITH ?? '0,1').split(',').map(Number);
const by = process.env.BY ?? 'npc-support-1', ordinary = getQuest(OPENING_STORY);
const TEAM = [by, 'npc-tank-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(getNpc(id)));
const BOUT = 15_000, MIN = 60_000, west = HUNTING_AREAS['f1-west-field'];
const mid = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; }, worst = (xs) => Math.max(...xs);
const show = (xs) => `${mid(xs).toFixed(1)} (${worst(xs).toFixed(1)})`;

function fresh(seed, crew) {
  const { attributes, features } = originProfile(seed), weapon = weaponRecommendations(attributes, features)[0].weapon, maxHp = maxHpFor(1, attributes);
  return { ...liveState({ weapon: STARTER_WEAPON[weapon], potions: STARTER_KIT.potions, armorDef: getItem(STARTER_KIT.armor).armor.def }), attributes, features, hp: maxHp, maxHp,
    knowledge: { [townFragment('f1-town-of-beginnings')]: 'verified' }, knowledgeCounts: {},
    ...(crew && { party: { role: 'striker', leader: true, allies: structuredClone(TEAM.slice(0, crew)) } }) };
}

for (const crew of crews) {
  const q = crew ? besideOf(ordinary, by) : ordinary;
  const at = {}, xpAt = {}, level2 = [], fork = []; let dead = 0, deadLater = 0, kills = 0, homes = 0;
  const later = { xp: 0, col: 0, hours: 0, level: [] };
  for (let i = 1; i <= n; i++) {
    let state = fresh(i * 7919, crew), rng = i * 104729, run = beginQuest(q, 0), xp = 0, now = 0, up = null, died = false;
    const quest = () => goalOf(q, run);
    for (let b = 0; b < 240 && quest(); b++) {
      const r = simulateHunting(state, west, STARTING_POLICY, 1, rng, { deeds: true });
      rng = r.rngState; now += BOUT; xp += r.xpGained; state = r.state; kills += Object.values(r.kills).reduce((a, k) => a + k, 0);
      if (up === null && state.level > 1) up = now / MIN;
      const was = run.step;
      run = throughHunt(q, run, { areaId: west.id, deeds: r.deeds, from: now - BOUT, boutMs: BOUT, until: now, scouting: false, cells: {} });
      if (run.step !== was) { (at[was] ??= []).push(now / MIN); (xpAt[was] ??= []).push(xp); }
      if (r.outcome === 'dead') { died = true; break; }
      if (r.outcome !== 'continue') { homes++; state = { ...state, phase: 'hunting', returnLeft: 0, walk: undefined, hp: state.maxHp, camp: undefined }; now += 8 * BOUT; }
    }
    if (died) { dead++; continue; }
    if (!quest()) fork.push(now / MIN);
    if (up !== null) level2.push(up);
    if (after) {
      const r = simulateHunting(state, west, STARTING_POLICY, after * 240, rng, {});
      later.xp += r.xpGained; later.col += r.col; later.hours += r.boutsUsed / 240; later.level.push(r.state.level); if (r.outcome === 'dead') deadLater++;
    }
  }
  console.log(`with ${crew}${crew ? ` (${getNpc(by).nameKo})` : ''}: dead ${dead}/${n}, turned home ${homes}, kills ${(kills / n).toFixed(1)} | minutes, middle (longest): `
    + Object.entries(at).map(([id, xs]) => `${id} ${show(xs)} xp ${mid(xpAt[id])}`).join(' | ') + ` | the fork ${show(fork)} | level 2 on the way: ${level2.length}/${n}`);
  if (after) console.log(`   then ${after} h: xp/h ${(later.xp / later.hours).toFixed(1)}, col/h ${(later.col / later.hours).toFixed(0)}, dead ${deadLater}, level ${mid(later.level)}`);
}

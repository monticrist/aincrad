// node --import tsx scripts/archetype-audit.mjs [seeds]
// Single forced encounter by the server's rules (`liveState`), same build and seeds across species. No travel or resting.
import { DEFAULT_POLICY, simulateHunting } from '@aincrad/game-engine';
import { HUNTING_AREAS, getMonster } from '@aincrad/game-data';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const prepared = process.argv.includes('--prepared');
const n = Number(process.argv[2] ?? 500);
for (const monsterId of ['frenzyBoar','littleNepenthes','forestWolf','ruinKoboldTrooper','ruinKoboldSentinel']) {
  const field = { ...HUNTING_AREAS['f1-west-field'], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId, weight: 1 }] };
  let kills = 0, duration = 0, loss = 0, deaths = 0;
  for (let seed = 1; seed <= n; seed++) {
    const s = liveState({ level: 6, weapon: 'ironSword', prof: 200, armorDef: 4, potions: prepared ? 3 : 0 });
    if (prepared) {
      const m = getMonster(monsterId);
      const keys = ['attack', 'defense', 'interval', ...m.abilities.map(a => 'ability:' + a.id),
        ...Object.keys(m.affinity ?? {}).map(p => 'affinity:' + p)];
      s.knowledge = Object.fromEntries(keys.map(key => ['monster:' + monsterId + ':' + key, 'verified']));
    }
    const r = simulateHunting(s, field, DEFAULT_POLICY, 1, seed * 15485863, { traceBouts: 1 });
    if (r.kills[monsterId]) kills++;
    duration += r.trace[0]?.dur ?? 0;
    loss += 1 - r.state.hp / s.maxHp;
    if (r.outcome === 'dead') deaths++;
  }
  console.log(monsterId, { n, kills, deaths, meanMs: Math.round(duration / n), netHpLossPct: +(loss * 100 / n).toFixed(2) });
}

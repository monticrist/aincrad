// Run with node --import tsx scripts/rotation-trials.mjs 500
// Everybody fights by the server's rules (`liveState`). The lone hunter times its first technique by the Frenzy Boar's rhythm, so
// it meets nothing else (`area` is the west field with no other species); the parties hunt the real grounds.
import { HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, npcAlly, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { area, liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const count = Number(process.argv[2] ?? 500);
const recruits = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2', 'npc-support-2']
  .map(id => npcAlly(NPC_ADVENTURERS.find(n => n.id === id)));

function sample(size, groupSearch, mode, chain) {
  const field = size === 1 ? area('f1-west-field') : HUNTING_AREAS[size === 3 ? 'f1-horunka-forest' : 'f1-west-field'];
  const policy = { ...DEFAULT_POLICY, groupSearch, switch: mode, chain };
  const stats = {};
  const add = (k, n) => { stats[k] = (stats[k] ?? 0) + n / count; };
  for (let i = 1; i <= count; i++) {
    const attrs = startingAttributes('oneHandedSword', new Rng(i * 937));
    const s = liveState({ attrs });
    if (size > 1) s.party = { role: 'striker', allies: recruits.slice(0, size - 1) };
    const firstOnly = size === 1;
    const r = simulateHunting(s, firstOnly ? { ...field, encounterChance: 1, surroundChance: 0 } : field,
      policy, firstOnly ? 1 : 8, i * 15485863, { traceBouts: firstOnly ? 1 : 8 });
    const ev = r.trace.flatMap(b => b.ev);
    if (firstOnly) {
      const first = ev.find(e => e.k === 'hit' || e.k === 'miss' || e.k === 'cut');
      add('oneShotPct', first?.k === 'hit' && first.ss && first.m === 0 ? 100 : 0);
      const kill = ev.findIndex(e => e.k === 'kill');
      add('firstContactDamage', ev.slice(0, kill < 0 ? ev.length : kill).reduce((a, e) => a + (e.k === 'mon' ? e.dmg : 0), 0));
      continue;
    }
    add('kills', Object.values(r.kills).reduce((a,b) => a+b, 0));
    // each meeting begins with one 'enc'; `continuing` is the next enemy of the same group stepping up
    const met = ev.filter(e => e.k === 'enc' && !e.continuing);
    add('encounters', met.length);
    add('enemiesMet', met.reduce((a, e) => a + (e.pack ?? 1), 0));
    add('playerDamage', r.damageTaken);
    add('allyDamage', r.allyDamageTaken);
    add('hpRecovered', r.regeneration + r.allyRegeneration);
    add('swaps', r.switches);
    add('alliesDown', ev.filter(e => e.k === 'down').length);
    add('deadPct', r.outcome === 'dead' ? 100 : 0);
    add('leftPct', r.outcome !== 'continue' || r.state.phase === 'returning' ? 100 : 0);
  }
  console.log({ size, groupSearch, mode, chain, ...Object.fromEntries(Object.entries(stats).map(([k,v]) => [k,+v.toFixed(2)])) });
}

console.log('West solo first contact, forest trio and west seven for 2 min, fresh one-handed sword, trials per case', count);
for (const waits of [0, 1, 2, 3]) sample(1, 'normal', 'off', [...Array(waits).fill('wait'), 'slant', 'basic']);
for (const mode of ['off', 'mutual']) sample(3, 'normal', mode);
for (const approach of ['cautious', 'normal', 'packs']) sample(7, approach, 'mutual');

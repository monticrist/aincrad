// Fresh hunters on the west field. One guaranteed encounter per trial, no follow-up.
// Everybody fights by the server's rules (`liveState`), on the real ground with its mixed groups.
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, npcAlly, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const count = Number(process.argv[2] ?? 1000);
const field = { ...HUNTING_AREAS['f1-west-field'], encounterChance: 1 };
const team = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2', 'npc-support-2']
  .map(id => npcAlly(NPC_ADVENTURERS.find(n => n.id === id)));
BALANCE.hunting.followUpMax = 0;

function trials(size, oneEnemy = false) {
  let packs = 0, enemies = 0, kills = 0, col = 0, xp = 0, dead = 0, time = 0;
  const histogram = {};
  for (let i = 1; i <= count; i++) {
    const attrs = startingAttributes('oneHandedSword', new Rng(i * 937));
    const s = liveState({ attrs });
    if (size > 1) s.party = { role: 'striker', allies: team.slice(0, size - 1) };
    const r = simulateHunting(s, oneEnemy ? { ...field, surroundChance: 0 } : field,
      DEFAULT_POLICY, 1, i * 15485863, { traceBouts: 1 });
    const first = r.trace[0].ev.find(e => e.k === 'enc');
    histogram[first.pack] = (histogram[first.pack] ?? 0) + 1;
    packs += r.packs;
    enemies += first.pack;
    kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    xp += r.xpGained;
    col += r.col;
    dead += +(r.outcome === 'dead');
    time += r.trace[0].dur;
  }
  const mean = x => +(x / count).toFixed(3);
  return { size, oneEnemy, enemies: mean(enemies), packs: mean(packs), kills: mean(kills),
    col: mean(col), xp: mean(xp), dead: mean(dead), seconds: mean(time / 1000), histogram };
}
console.log('West field, fresh level 1, default policy, trials per group', count);
for (const n of [1, 2, 3, 4, 5, 6, 7]) console.log(JSON.stringify(trials(n)));
console.log(JSON.stringify(trials(7, true)));

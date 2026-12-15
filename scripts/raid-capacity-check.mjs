import { runCombat } from '../packages/game-engine/src/index.ts';
import { bossRaid, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
for (const seed of [1, 2, 3]) {
  const init = bossRaid({ parties: 8, npcs: PARTY6, seed });
  const allies = init.combatants.filter((c) => c.side === 'ally');
  let minGap = 9;
  for (let i = 0; i < allies.length; i++) for (let j = i + 1; j < allies.length; j++) minGap = Math.min(minGap, Math.hypot(allies[i].pos.x - allies[j].pos.x, allies[i].pos.y - allies[j].pos.y));
  const t0 = performance.now();
  const r = runCombat(init, [], init.maxTicks, 1);
  const ms = performance.now() - t0;
  const end = r.events.find((e) => e.k === 'end');
  console.log(`seed ${seed}: allies ${allies.length}, min start gap ${minGap.toFixed(2)} m, ${end?.outcome} at tick ${end?.t}, sim ${ms.toFixed(0)} ms (${(ms / (end?.t ?? 1)).toFixed(2)} ms/tick), events ${r.events.length}`);
}

// tick-by-tick trace of an Illfang/assault lab scenario: node --import tsx scripts/assault-trace.mjs <scenario> [ticks] [seed]
import { illfangScenario, initCombat, stepCombat } from '@aincrad/game-engine';
const id = process.argv[2]; const T = Number(process.argv[3] ?? 60);
const init = illfangScenario(id, Number(process.argv[4] ?? 1));
const s = initCombat(init);
for (let t = 0; t < T; t++) {
  const ev = stepCombat(init, s, [], s.tick + 1);
  const boss = s.units.find((u) => u.monsterId === 'koboldLord');
  const row = s.units.filter((u) => u.side === 'ally').map((u) => `${u.id}:${u.act ? u.act.kind[0] + (u.act.assault?.stage?.slice(0, 3) ?? u.act.phase.slice(0, 3)) : '-'}${u.sweepDefense ? '[' + u.sweepDefense.mode + (u.sweepDefense.started ? '*' : '') + ']' : ''}${u.flow?.assaultSeen !== undefined ? 'S' + u.flow.assaultSeen : ''}@${u.pos.x.toFixed(1)},${u.pos.y.toFixed(1)}`).join(' ');
  const evs = ev.filter((e) => ['arm', 'commit', 'release', 'hit', 'clash', 'vulnerable', 'telegraph', 'avoid'].includes(e.k)).map((e) => `${e.k}:${e.u}${e.skill ? '/' + e.skill : ''}${e.res ? '/' + e.res : ''}${e.why ? '/' + e.why : ''}`).join(' ');
  console.log(s.tick, boss.act ? boss.act.kind + boss.act.phase : '-', row, '|', evs);
}

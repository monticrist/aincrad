// R1.6b Phase A: stationary basic-attack crowding against Sword Skill exchanges with position rotation, matched
// characters and rooms, under combat-1.1 (bodies pass through each other) and combat-1.2 (bodies take room).
//   crowd:    Sword Skills only as finishers, no timing, tight formation (everyone presses in and swings)
//   exchange: the default doctrine (opportunistic techniques, chain timing, line formation)
// Usage: node --import tsx scripts/crowd-vs-exchange.mjs [seeds]
import { ENCOUNTERS } from '@aincrad/game-data';
import { runCombat } from '@aincrad/game-engine';
import { bossRaid, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
import { party } from '../packages/game-engine/test/combat.helpers.ts';

const SEEDS = Number(process.argv[2] ?? 6);
const doctrine = {
  crowd: { swordSkill: 'finisher', timing: 'independent', formation: 'tight' },
  exchange: {},
};
const rooms = {
  'boss 4x6': (seed, rules, tactics) => bossRaid({ parties: 4, npcs: PARTY6, seed, rules, tactics }),
  'boss 8x6': (seed, rules, tactics) => bossRaid({ parties: 8, npcs: PARTY6, seed, rules, tactics }),
  'field party 6': null,
};
const run = (init) => {
  const r = runCombat(init, [], init.maxTicks, 1);
  const allies = r.state.units.filter((u) => u.side === 'ally');
  const s = (k) => allies.reduce((a, u) => a + (u.stats[k] ?? 0), 0);
  return { won: r.state.outcome === 'won', ticks: r.state.tick, dealt: s('dmgDealt'), taken: s('dmgTaken'), downs: allies.filter((u) => u.state === 'down').length,
    blocked: s('obstructed') + s('lungesBlocked'), wait: s('waitTicks'), skills: s('skillsUsed'), allyTicks: allies.length * r.state.tick };
};
for (const room of Object.keys(rooms)) for (const rules of (process.env.RULES ?? 'combat-1.1,combat-1.2').split(',')) for (const [name, tactics] of Object.entries(doctrine)) {
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    if (rooms[room]) rows.push(run(rooms[room](seed, rules, tactics)));
    else for (const enc of ENCOUNTERS.filter((e) => !e.boss)) {
      rows.push(run({ ...party(enc.id, { seed, tactics, npcs: PARTY6 }), rulesVersion: rules }));
    }
  }
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  const n = rows.length;
  console.log(`${room.padEnd(14)} ${rules} ${name.padEnd(8)} won ${sum('won')}/${n} | ticks ${(sum('ticks') / n).toFixed(0)} | damage per second ${(sum('dealt') / (sum('ticks') / 10)).toFixed(1)} | damage taken ${(sum('taken') / n).toFixed(0)} | downs ${(sum('downs') / n).toFixed(2)} | strikes/lunges blocked ${(sum('blocked') / n).toFixed(1)} | waiting ${(100 * sum('wait') / sum('allyTicks')).toFixed(1)}% | skills ${(sum('skills') / n).toFixed(0)}`);
}

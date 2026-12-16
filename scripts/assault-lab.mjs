// combat-1.8 assault experiments: node --import tsx scripts/assault-lab.mjs [scenario|all] [seeds] [out.json]
import { writeFileSync } from 'node:fs';
import { illfangScenario, runIllfangLab } from '@aincrad/game-engine';
const which = process.argv[2] ?? 'all';
const seeds = Number(process.argv[3] ?? 3);
const out = process.argv[4];
const ids = which === 'all' ? ['assaultA', 'assaultB', 'assaultC', 'assaultD', 'assaultE', 'assaultF', 'assaultG'] : which.split(',');
const rows = [];
for (const id of ids) for (let seed = 1; seed <= seeds; seed++) {
  const init = illfangScenario(id, seed);
  const r = runIllfangLab(init, id);
  const a = r.assault;
  rows.push({ id, seed, ticks: r.ticks, clashes: r.clashes.map((c) => c.res).join(','), windows: r.windows.length, ...a });
  console.log(`${id} s${seed} t${r.ticks} clash[${r.clashes.map((c) => c.res).join(',')}] win${r.windows.length} prep${a.prepared} ant${a.anticipated} pbw${a.preparedBeforeWindow} commit${a.commits} cancel${a.cancels} lapse${a.lapses} cut${a.cuts} pre${a.preMotionMs}ms armed${a.armedMs}ms wait${a.spaceWaitTicks} conf${JSON.stringify(a.conflicts)} alt${a.altSkills} interf${a.interference} simul${a.simultaneousTicks}/max${a.maxSimultaneous} skills${JSON.stringify(a.bySkill)} amp${a.amplifiedDmg} bins${a.impactBins.join('/')} taken${a.takenPrep}/${a.takenExec}/${a.takenPost}`);
}
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));

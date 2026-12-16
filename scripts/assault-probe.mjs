// quick probe: one raid48 run under a rules version, printing assault metrics
import { bossRaid, PARTY6, runIllfangLab } from '@aincrad/game-engine';
const rules = process.argv[2] ?? 'combat-1.8';
const seed = Number(process.argv[3] ?? 1);
const init = bossRaid({ parties: 8, npcs: PARTY6, seed, rules, knowledge: 'observed' });
const t0 = Date.now();
const r = runIllfangLab(init, 'raid48');
console.log(rules, 'seed', seed, 'ticks', r.ticks, r.outcome, 'dps', r.dps, 'bossHp', r.bossHp.join('/'), 'down', r.ally.filter((a) => a.state === 'down').length, 'windows', r.windows.length, 'ms', Date.now() - t0);
console.log(JSON.stringify(r.assault));

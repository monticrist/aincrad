/**
 * How the companions' own lives go (A53): every adventurer lives DAYS days, alone, minute by minute, as the worker moves them.
 *   DAYS=30 node --import tsx scripts/career-trials.mjs [id ...]
 * REACH=9   everybody grows on to this level and stops, as all of them did before A53      OUT=file.json   keep who they became
 */
import { writeFileSync } from 'node:fs';
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { advanceNpcCareer, createNpcCareer } from '@aincrad/game-engine';

const became = {};
const days = Number(process.env.DAYS ?? 7), ids = process.argv.slice(2);
for (const def of NPC_ADVENTURERS.filter((x) => !ids.length || ids.includes(x.id))) {
  const n = process.env.REACH ? { ...def, reach: Number(process.env.REACH), way: 'front' } : def;
  let c = createNpcCareer(n);
  const line = [];
  for (let day = 1; day <= days; day++) {
    while (c.activity !== 'dead' && c.steps < day * 1440) c = advanceNpcCareer(c, n);
    if ([1, 3, 7, 14, 30].includes(day)) line.push(`d${day} Lv${c.hunt.level} p${Math.round(c.hunt.weaponSkill.proficiency)}${c.activity === 'dead' ? ' DEAD' : ''}`);
    if (c.activity === 'dead') { line.push(`dead on day ${day} at step ${c.steps}`); break; }
  }
  became[n.id] = c;
  console.log(n.nameKo, n.home, n.way, `Lv${n.level}→${n.reach}`, line.join(' | '), `scares ${c.scares ?? 0} crystals ${c.hunt.crystals} kills ${c.kills} col ${c.col}`, Object.entries(c.visits).map(([k, v]) => `${k}:${v}`).join(','));
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(became));

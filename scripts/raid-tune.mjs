// Full-size floor-1 raids under combat-1.9 with balance overrides, for tuning. Starts from the lab raid with the
// production flags (landing shockwave revision, crystals for players). One line per setting.
// Usage: node --import tsx scripts/raid-tune.mjs '<label>' '<overrides JSON: {"rout.desert.below":0.5}>' <level> <novice|experienced|captured.json> <knowledge> <seeds e.g. 1,2>
import { BALANCE } from '@aincrad/game-data';
import { readFileSync } from 'node:fs';
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
const [label, over, level, loadout, knowledge, seeds, crystals = '1'] = process.argv.slice(2);
if (!['none', 'traces', 'observed', 'inferred', 'verified'].includes(knowledge)) throw new Error(`knowledge: ${knowledge}`);
const hpWas = BALANCE.combat.calibration.pacing.bossHp;
for (const [path, v] of Object.entries(JSON.parse(over))) {
  const keys = path.split('.'), last = keys.pop();
  const at = keys.reduce((o, k) => o[k], BALANCE.combat.calibration);
  if (!(last in at)) throw new Error(`no such number: ${path}`);
  at[last] = v;
}
for (const seed of seeds.split(',').map(Number)) {
  // a .json loadout is a battle captured from the real server (raid-live-init.mts); boss health follows an override
  const live = loadout.endsWith('.json');
  const init = live ? { ...JSON.parse(readFileSync(loadout, 'utf8')), seed }
    : bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: knowledge === 'traces' ? 'none' : knowledge, rules: 'combat-1.9', level: +level, loadout });
  init.floorOneRevision = 2;
  if (live && hpWas !== BALANCE.combat.calibration.pacing.bossHp) for (const c of init.combatants) if (c.monsterId === 'koboldLord') c.hp = c.maxHp = Math.round(c.maxHp * BALANCE.combat.calibration.pacing.bossHp / hpWas);
  // what exploring the labyrinth teaches (A37)
  if (knowledge === 'traces') for (const m of ['lordSweep', 'lordCleave', 'lordOverhead']) init.knowledge[`monster:koboldLord:ability:${m}`] = 'inferred';
  for (const c of init.combatants) if (c.kind === 'player' && +crystals && !live) c.crystal = { at: 0.15, count: +crystals };
  const s = initCombat(init);
  const n = {}, last = new Map(), deaths = [];
  while (s.tick < init.maxTicks && !s.outcome) {
    const doing = new Map(s.units.map((u) => [u.id, u.act ? `${u.act.kind}/${u.act.phase}` : u.state === 'withdrawing' ? 'leaving' : u.flow?.resting !== undefined ? 'resting' : `free/${u.flow?.intent?.mode ?? '-'}`]));
    for (const e of stepCombat(init, s, [], s.tick + (process.env.DEATHS ? 1 : 200))) {
      n[e.k] = (n[e.k] ?? 0) + 1;
      if (!process.env.DEATHS) continue;
      if (e.k === 'hit' && s.units.find((u) => u.id === e.target)?.kind === 'player') last.set(e.target, e.ability ?? 'basic');
      if (e.k === 'down' && s.units.find((u) => u.id === e.u)?.kind === 'player') deaths.push(`${last.get(e.u)}<${doing.get(e.u)}`);
    }
  }
  const a = s.units.filter((u) => u.side === 'ally'), b = s.units.find((u) => u.monsterId === 'koboldLord');
  const down = a.filter((u) => u.state === 'down');
  console.log([label, `Lv${level}`, knowledge, `s${seed}`, s.outcome ?? 'timeout', (s.tick / 600).toFixed(1), `downs ${down.length} players ${down.filter((u) => u.kind === 'player').length}/8`,
    `left ${a.filter((u) => u.state === 'withdrawn').length}`, `desert ${n.desert ?? 0} rout ${n.rout ?? 0}`, `boss ${Math.round(100 * b.hp / b.maxHp)}%`, deaths.join(' ')].join(' '));
}

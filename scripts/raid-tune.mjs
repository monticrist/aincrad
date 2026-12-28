// Full-size floor-1 raids under combat-1.9 with balance overrides, for tuning. Starts from the lab raid with the
// production flags (landing shockwave revision, crystals for players). One line per setting.
// Usage: node --import tsx scripts/raid-tune.mjs '<label>' '<overrides JSON: {"rout.desert.below":0.5}>' <level> <novice|experienced|captured.json> <knowledge> <seeds e.g. 1,2>
import { BALANCE, getItem } from '@aincrad/game-data';
import { readFileSync } from 'node:fs';
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
const [label, over, level, loadout, knowledge, seeds, crystals = '1'] = process.argv.slice(2);
if (!['none', 'traces', 'observed', 'inferred', 'verified'].includes(knowledge)) throw new Error(`knowledge: ${knowledge}`);
for (const [path, v] of Object.entries(JSON.parse(over))) {
  const keys = path.split('.'), last = keys.pop();
  const at = keys.reduce((o, k) => o[k], BALANCE.combat.calibration);
  if (!(last in at)) throw new Error(`no such number: ${path}`);
  at[last] = v;
}
for (const seed of seeds.split(',').map(Number)) {
  // a .json loadout is a battle captured from the real server (raid-live-init.mts); boss health follows an override
  const live = loadout.endsWith('.json');
  const captured = live ? JSON.parse(readFileSync(loadout, 'utf8')) : null;
  if (live && !captured.bossHp) throw new Error(`${loadout}: made by an older raid-live-init; make it again`);
  const init = live ? { ...captured.init, seed }
    : bossRaid({ parties: 8, npcs: PARTY6, seed, knowledge: knowledge === 'traces' ? 'none' : knowledge, rules: 'combat-1.9', level: +level, loadout });
  init.floorOneRevision = 2;
  init.crystalRevision = 2;
  if (live) for (const c of init.combatants) if (c.monsterId === 'koboldLord') c.hp = c.maxHp = Math.round(c.maxHp * BALANCE.combat.calibration.pacing.bossHp / captured.bossHp);
  // what exploring the labyrinth teaches (A37)
  if (knowledge === 'traces') for (const m of ['lordSweep', 'lordCleave', 'lordOverhead']) init.knowledge[`monster:koboldLord:ability:${m}`] = 'inferred';
  for (const c of init.combatants) if (c.kind === 'player' && +crystals && !live) c.crystal = { at: 0.15, count: +crystals };
  // ATK=23.2 the players' weapons as if of that attack, enhanced ones (A51), in a battle captured with iron swords; MATES=23.2 the companions' to the same degree
  const iron = getItem('ironSword').weapon.atk + BALANCE.hunting.baseAtk, asIf = (atk) => (atk ? (Number(atk) + BALANCE.hunting.baseAtk) / iron : 1);
  for (const c of init.combatants) if (c.side === 'ally') c.atk *= asIf(c.kind === 'player' ? process.env.ATK : process.env.MATES);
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
  // the player's own part: damage against a companion's, places among everyone, and who landed the last blow
  const mean = (kind) => { const xs = a.filter((u) => u.kind === kind); return xs.reduce((n2, u) => n2 + u.stats.dmgDealt, 0) / Math.max(1, xs.length); };
  const order = [...a].sort((x, y) => y.stats.dmgDealt - x.stats.dmgDealt);
  const places = order.flatMap((u, i) => (u.kind === 'player' ? [i + 1] : []));
  const finisher = s.outcome === 'won' ? a.find((u) => u.id === b.lastHitBy)?.kind : '-';
  console.log([label, `Lv${level}`, knowledge, `s${seed}`, s.outcome ?? 'timeout', (s.tick / 600).toFixed(1), `downs ${down.length} players ${down.filter((u) => u.kind === 'player').length}/8 still in ${a.filter((u) => u.kind === 'player' && u.state === 'active').length}`,
    `left ${a.filter((u) => u.state === 'withdrawn').length}`, `desert ${n.desert ?? 0} rout ${n.rout ?? 0}`, `boss ${Math.round(100 * b.hp / b.maxHp)}%`, `share ${(mean('player') / mean('npc')).toFixed(1)}x places ${places.join(',')} LA ${finisher}`, deaths.join(' ')].join(' '));
}

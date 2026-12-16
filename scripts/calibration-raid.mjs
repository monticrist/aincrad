// combat-1.9 raid experiments: the 48-player Illfang raid on matched seeds, damage calibration and rotation.
// node --import tsx scripts/calibration-raid.mjs [seeds=2] [out.json] [variants=all]
// Variants: 1.8 (control), 1.9 (calibrated: raid regeneration 0.8 %/s, 45 % potions over 30 s), regen profiles
// 0.6/0.9/1.0 %/s and the hunting regeneration (control, with its relieved bonus), one tank per party, thrust weapons,
// and the 18-minute encounters (boss HP ×3, laboratory instrument only) with two and one tanks per party.
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { bossRaid, initCombat, PARTY6, stepCombat } from '@aincrad/game-engine';
import { BALANCE } from '@aincrad/game-data';

const seeds = Number(process.argv[2] ?? 2);
const out = process.argv[3];
const only = process.argv[4]?.split(',');
const ONE_TANK = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-support-2'];
const H = BALANCE.hunting.regen;
const reg = (pct) => ({ regen: { free: pct / 100, relieved: pct / 100 } });
const V = {
  '1.8': { rules: 'combat-1.8' },
  '1.9': { rules: 'combat-1.9' },
  'regen 0.6': { rules: 'combat-1.9', lab: reg(0.6) },
  'regen 0.9': { rules: 'combat-1.9', lab: reg(0.9) },
  'regen 1.0': { rules: 'combat-1.9', lab: reg(1.0) },
  'regen hunting': { rules: 'combat-1.9', lab: { regen: { free: H.free, relieved: H.relieved } } },
  'one tank': { rules: 'combat-1.9', npcs: ONE_TANK },
  'no exposure': { rules: 'combat-1.9', lab: { exposure: false } },
  thrust: { rules: 'combat-1.9', playerWeapons: 'thrust' },
  '18min': { rules: 'combat-1.9', maxTicks: 10800, bossHpMult: 3, seeds: [1, 2] },
  '18min one tank': { rules: 'combat-1.9', maxTicks: 10800, bossHpMult: 3, npcs: ONE_TANK, seeds: [1, 2] },
  '18min regen hunting': { rules: 'combat-1.9', maxTicks: 10800, bossHpMult: 3, seeds: [1, 2], lab: { regen: { free: H.free, relieved: H.relieved } } },
  '18min 1.8': { rules: 'combat-1.8', maxTicks: 10800, bossHpMult: 3, seeds: [1] },
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r1 = (x) => Math.round(x * 10) / 10;
const rows = [];
for (const [name, v] of Object.entries(V)) {
  if (only && !only.includes(name)) continue;
  for (const seed of v.seeds ?? Array.from({ length: seeds }, (_, i) => i + 1)) {
    const init = bossRaid({ parties: 8, npcs: v.npcs ?? PARTY6, seed, knowledge: 'observed', rules: v.rules, ...(v.playerWeapons ? { playerWeapons: v.playerWeapons } : {}),
      ...(v.maxTicks ? { maxTicks: v.maxTicks } : {}), lab: { ...(v.lab ?? {}), contacts: true } });
    if (v.bossHpMult) for (const c of init.combatants) if (c.monsterId === 'koboldLord') { c.maxHp *= v.bossHpMult; c.hp = c.maxHp; }
    const t0 = Date.now();
    const s = initCombat(init);
    const events = [];
    while (s.tick < init.maxTicks && !s.outcome) events.push(...stepCombat(init, s, [], Math.min(init.maxTicks, s.tick + 50)));
    const ms = Date.now() - t0;
    const boss = s.units.find((u) => u.monsterId === 'koboldLord');
    const allies = s.units.filter((u) => u.side === 'ally');
    const log = s.contactLog ?? [];
    const heavy = log.filter((c) => c.heavy);
    // per outcome on a defender (tank) at a heavy attack: measured rates and mean loss → expected loss per heavy attack
    const dh = heavy.filter((c) => c.role === 'tank');
    const outcomes = {};
    for (const c of dh) (outcomes[c.res] ??= []).push(c.dmg / c.maxHp);
    const rates = Object.fromEntries(Object.entries(outcomes).map(([k, xs]) => [k, { p: r1((100 * xs.length) / dh.length), loss: r1(100 * mean(xs)) }]));
    const expected = Object.values(outcomes).reduce((a, xs) => a + (xs.length / dh.length) * mean(xs), 0);
    const first = heavy.filter((c) => c.order === 1);
    const row = {
      variant: name, seed, ms, minutes: r1((s.tick * 0.1) / 60), outcome: s.outcome?.result ?? s.outcome ?? 'timeout', bossLeftPct: r1((100 * boss.hp) / boss.maxHp),
      down: allies.filter((a) => a.state === 'down').length, downTanks: allies.filter((a) => a.state === 'down' && a.role === 'tank').length,
      withdrawn: allies.filter((a) => a.state === 'withdrawn').length,
      maxCaught: Math.max(0, ...Object.values(log.reduce((a, c) => ({ ...a, [c.inst]: (a[c.inst] ?? 0) + 1 }), {}))),
      heavyAttacks: new Set(heavy.map((c) => c.inst)).size, heavyContacts: heavy.length, perHeavy: r1(heavy.length / Math.max(1, new Set(heavy.map((c) => c.inst)).size)),
      firstContactLossPct: r1(100 * mean(first.map((c) => c.dmg / c.maxHp))),
      tankOutcomes: rates, tankExpectedLossPct: r1(100 * expected),
      tankHeavyUnder40: r1((100 * dh.filter((c) => c.hpBefore / c.maxHp < 0.4).length) / Math.max(1, dh.length)),
      killedByHeavy: heavy.filter((c) => c.dmg >= c.hpBefore).length,
      minMomentum: heavy.length ? Math.min(...heavy.map((c) => c.momentum)) : null,
      raidHpToAll: log.reduce((a, c) => a + c.dmg, 0),
      rotations: allies.reduce((a, u) => a + (u.stats.rotations ?? 0), 0),
      potions: allies.reduce((a, u) => a + u.stats.potionsUsed, 0), potionsLeft: allies.reduce((a, u) => a + u.potions, 0),
      windows: events.filter((e) => e.k === 'vulnerable').length, stopped: events.filter((e) => e.k === 'sweepStop').length,
    };
    if (v.maxTicks) {
      const h = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
      const s2 = initCombat(init);
      const ev2 = [];
      while (s2.tick < init.maxTicks && !s2.outcome) ev2.push(...stepCombat(init, s2, [], Math.min(init.maxTicks, s2.tick + 37)));
      row.events = events.length;
      row.deterministic = h({ e: events, u: s.units }) === h({ e: ev2, u: s2.units });
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));

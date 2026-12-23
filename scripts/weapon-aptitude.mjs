// Measures how each attribute changes early-game results with each starting weapon, in the real engine by the server's rules
// (`liveState`).
// Central differences (base ± delta) on paired seeds; only cross-weapon contrasts justify a weapon recommendation.
// Usage: node --import tsx scripts/weapon-aptitude.mjs [seeds=128] [output.json]
import { writeFileSync } from 'node:fs';
import { ATTRIBUTE_KEYS, WEAPON_TYPES } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, STARTER_WEAPON } from '@aincrad/game-data';
import { deriveSeed, simulateHunting, DEFAULT_POLICY } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const seeds = Number(process.argv[2] ?? 128);
const output = process.argv[3];
const delta = 3;
const base = BALANCE.creation.baseAttribute;
const keys = ATTRIBUTE_KEYS.filter((k) => k !== 'positioning');
const scenarios = [
  { id: 'west-L1', areaId: 'f1-west-field', level: 1, prof: 0, armorDef: 2, bouts: 24 },
  { id: 'forest-L3', areaId: 'f1-horunka-forest', level: 3, prof: 60, armorDef: 3, bouts: 24 },
];
function run(weapon, attrs, sc) {
  const m = { xp: 0, dmg: 0, death: 0, bouts: 0 };
  for (let i = 0; i < seeds; i++) {
    const s = liveState({ ...sc, weapon: STARTER_WEAPON[weapon], attrs, potions: 3, crystals: 0 });
    const r = simulateHunting(s, HUNTING_AREAS[sc.areaId], DEFAULT_POLICY, sc.bouts, deriveSeed(7341, i));
    m.xp += r.xpGained; m.dmg += r.damageTaken; m.death += +(r.outcome === 'dead'); m.bouts += r.boutsUsed;
  }
  return { xpPerBout: m.xp / m.bouts, dmgPerBout: m.dmg / m.bouts, death: m.death / seeds };
}
const flat = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, base]));
const out = {};
const t0 = Date.now();
for (const sc of scenarios) {
  out[sc.id] = {};
  for (const w of WEAPON_TYPES) {
    const b = run(w, flat, sc);
    const sens = {};
    for (const k of keys) {
      const hi = run(w, { ...flat, [k]: base + delta }, sc), lo = run(w, { ...flat, [k]: base - delta }, sc);
      sens[k] = { xp: (hi.xpPerBout - lo.xpPerBout) / (2 * delta) / b.xpPerBout, dmg: (hi.dmgPerBout - lo.dmgPerBout) / (2 * delta) / b.dmgPerBout, death: (hi.death - lo.death) / (2 * delta) };
    }
    out[sc.id][w] = { base: b, sens };
    console.error(sc.id, w, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
}
if (output) writeFileSync(output, JSON.stringify(out, null, 1));
for (const sc of scenarios) {
  console.log(`\n## ${sc.id}: relative XP/bout change per +1 (contrast = weapon minus mean of weapons)`);
  console.log('| attr | ' + WEAPON_TYPES.join(' | ') + ' |');
  for (const k of keys) {
    const v = WEAPON_TYPES.map((w) => out[sc.id][w].sens[k].xp), mean = v.reduce((a, b) => a + b, 0) / v.length;
    console.log(`| ${k} | ` + v.map((x) => `${(100 * x).toFixed(2)}% (${(100 * (x - mean)) >= 0 ? '+' : ''}${(100 * (x - mean)).toFixed(2)})`).join(' | ') + ' |');
  }
  console.log('| base xp/bout, dmg/bout, death | ' + WEAPON_TYPES.map((w) => { const b = out[sc.id][w].base; return `${b.xpPerBout.toFixed(2)}, ${b.dmgPerBout.toFixed(1)}, ${b.death.toFixed(3)}`; }).join(' | ') + ' |');
}

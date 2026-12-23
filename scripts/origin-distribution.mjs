// Starting-status distribution benchmark for character origins.
// For candidate (spread, min, max): attribute spread, bound hits, and early-hunt outcome spread per profile in the real
// engine by the server's rules (`liveState`), compared with the legacy weapon-biased start. Also feature and
// weapon-recommendation frequencies (v1).
// Usage: node --import tsx scripts/origin-distribution.mjs [profiles=400] [output.json]
// ORIGIN_CANDIDATES='[[0.3,4,14],[0.45,4,14]]' overrides the candidates.
import { writeFileSync } from 'node:fs';
import { WEAPON_TYPES } from '@aincrad/shared';
import { BALANCE, HUNTING_AREAS, STARTER_WEAPON } from '@aincrad/game-data';
import * as E from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const { Rng, deriveSeed, simulateHunting, DEFAULT_POLICY, startingAttributes, originAttributes, ORIGIN_KEYS, originProfile } = E;
const profiles = Number(process.argv[2] ?? 400);
const output = process.argv[3];
const trials = 12;
const candidates = process.env.ORIGIN_CANDIDATES ? JSON.parse(process.env.ORIGIN_CANDIDATES)
  : [[0.25, 4, 14], [0.35, 4, 14], [0.45, 4, 14], [0.6, 4, 14], [0.45, 5, 13], [0.45, 3, 15]];
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r3 = (x) => Number(x.toFixed(3));
const sc = { areaId: 'f1-west-field', level: 1, prof: 0, armorDef: 2, bouts: 24 };
const sc2 = { areaId: 'f1-horunka-forest', level: 3, prof: 60, armorDef: 3, bouts: 24 };

function outcome(attrs, weapon, s, i) {
  let xp = 0, bouts = 0, death = 0, dmg = 0;
  for (let t = 0; t < trials; t++) {
    const st = liveState({ ...s, weapon: STARTER_WEAPON[weapon], attrs, potions: 3 });
    const r = simulateHunting(st, HUNTING_AREAS[s.areaId], DEFAULT_POLICY, s.bouts, deriveSeed(deriveSeed(9001, i), t));
    xp += r.xpGained; bouts += r.boutsUsed; death += +(r.outcome === 'dead'); dmg += r.damageTaken;
  }
  return { xpPerBout: xp / bouts, death: death / trials, dmgPerBout: dmg / bouts };
}
function study(label, gen) {
  const attrStats = { sd: [], max: [], min: [], atMin: 0, atMax: 0, gap: [] };
  const res = { west: [], forest: [] };
  for (let i = 0; i < profiles; i++) {
    const weapon = WEAPON_TYPES[i % WEAPON_TYPES.length];
    const a = gen(i, weapon);
    const v = ORIGIN_KEYS.map((k) => a[k]);
    const mean = v.reduce((x, y) => x + y, 0) / v.length;
    attrStats.sd.push(Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length));
    attrStats.max.push(Math.max(...v)); attrStats.min.push(Math.min(...v));
    const sorted = [...v].sort((x, y) => y - x);
    attrStats.gap.push((sorted[0] + sorted[1] + sorted[2] - sorted.at(-1) - sorted.at(-2) - sorted.at(-3)) / 3);
    res.west.push(outcome(a, weapon, sc, i)); res.forest.push(outcome(a, weapon, sc2, i));
  }
  const sum = (xs) => ({
    xpP10: r3(q(xs.map((x) => x.xpPerBout), 0.1)), xpP50: r3(q(xs.map((x) => x.xpPerBout), 0.5)), xpP90: r3(q(xs.map((x) => x.xpPerBout), 0.9)),
    deathMean: r3(xs.reduce((s, x) => s + x.death, 0) / xs.length), deathP90: r3(q(xs.map((x) => x.death), 0.9)),
  });
  return {
    label, sd: r3(q(attrStats.sd, 0.5)), maxP50: q(attrStats.max, 0.5), minP50: q(attrStats.min, 0.5), gapP50: r3(q(attrStats.gap, 0.5)),
    west: sum(res.west), forest: sum(res.forest),
  };
}

const rows = [study('legacy (weapon bias)', (i, w) => startingAttributes(w, new Rng(deriveSeed(i, 0xc4ea7e))))];
for (const [spread, min, max] of candidates) {
  const cfg = { ...BALANCE.creation.origin, spread, min, max };
  rows.push(study(`σ ${spread}, ${min}–${max}`, (i) => originAttributes(new Rng(deriveSeed(i, 0x0a1c4ad)), cfg)));
  console.error(rows.at(-1).label);
}
console.log('| Profile model | Attr SD (median) | Max / min (median) | Top-3 − bottom-3 | West L1 XP/bout p10 / p50 / p90 | West death mean / p90 | Forest L3 XP/bout p10 / p50 / p90 | Forest death mean / p90 |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.label} | ${r.sd} | ${r.maxP50} / ${r.minP50} | ${r.gapP50} | ${r.west.xpP10} / ${r.west.xpP50} / ${r.west.xpP90} | ${r.west.deathMean} / ${r.west.deathP90} | ${r.forest.xpP10} / ${r.forest.xpP50} / ${r.forest.xpP90} | ${r.forest.deathMean} / ${r.forest.deathP90} |`);

// Features and recommendations of the chosen model (v1) over many seeds.
const N = 20000, feat = {}, rec = {}, top = {};
for (let i = 0; i < N; i++) {
  const p = originProfile(deriveSeed(4242, i));
  for (const f of p.features) feat[f] = (feat[f] ?? 0) + 1;
  if (E.weaponRecommendations) {
    const recs = E.weaponRecommendations(p.attributes, p.features);
    top[recs[0].weapon] = (top[recs[0].weapon] ?? 0) + 1;
    for (const r of recs) (rec[r.weapon] ??= {})[r.band] = (rec[r.weapon][r.band] ?? 0) + 1;
  }
}
console.log('\nTop recommendation share:', Object.fromEntries(Object.entries(top).map(([k, v]) => [k, r3(v / N)])));
console.log('Bands per weapon:', JSON.stringify(rec));
console.log('Feature share (of profiles):', Object.fromEntries(Object.entries(feat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r3(v / N)])));
if (output) writeFileSync(output, JSON.stringify({ rows, feat, rec, top }, null, 1));

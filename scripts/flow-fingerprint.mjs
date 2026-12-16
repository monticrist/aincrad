// Replay fingerprint for a spatial rules version from combat-1.0 on (boss raids of several sizes and party
// encounters), chunked and one-shot. Identical hashes before and after a change mean battles stored under that
// version replay byte-for-byte. Usage: node --import tsx scripts/flow-fingerprint.mjs <rulesVersion>
// `--check` runs every pinned version and fails on a difference (run it before committing an engine change).
import { createHash } from 'node:crypto';
import { ENCOUNTERS } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat } from '@aincrad/game-engine';
import { bossRaid, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
import { party } from '../packages/game-engine/test/combat.helpers.ts';

/** Released rules versions: their battles must replay unchanged. Pin a new version once its tuning is committed. */
const PINNED = { 'combat-1.0': '1d495e4dcbf3d702', 'combat-1.1': 'cbc91a53581eaea2', 'combat-1.2': 'eb998e347a695776', 'combat-1.3': '20335be0c2a2680c', 'combat-1.4': 'ce1f78178bb9ea06', 'combat-1.5': '4e43f9f412e1bdb1', 'combat-1.6': 'ba72da8e712e87a5', 'combat-1.7': 'ee49b5eb3dfc3f7f', 'combat-1.8': 'ddcb7c56490b90b3' };
if (process.argv[2] === '--check') {
  const { execFileSync } = await import('node:child_process');
  let bad = 0;
  for (const [v, pin] of Object.entries(PINNED)) {
    const out = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', import.meta.filename, v], { encoding: 'utf8' }));
    const ok = out.fingerprint === pin;
    bad += ok ? 0 : 1;
    console.log(`${v} ${out.fingerprint} ${ok ? 'unchanged' : `CHANGED (pinned ${pin})`}`);
  }
  process.exit(bad ? 1 : 0);
}
const rules = process.argv[2] ?? 'combat-1.1';
// authored pattern fields added for a later rules version (combat-1.7 `trajectory`) ride along in the unit snapshot;
// rules before it never read them, so they are left out of the hash: the battle itself must still be identical
// (combat-1.8 `weaponMastery`: the frozen weapon proficiency, read only by the 1.8 assault rules; combat-1.9
// `calibratedPower`: a heavy attack's calibrated first-contact power, read only by the 1.9 calibration)
const LATER = { trajectory: 'combat-1.7', weaponMastery: 'combat-1.8', calibratedPower: 'combat-1.9' };
const hash = (v) => createHash('sha256').update(JSON.stringify(v, (k, x) => (Object.hasOwn(LATER, k) && rules < LATER[k] ? undefined : x))).digest('hex').slice(0, 16);
const rows = {};
const record = (key, init) => {
  const r = runCombat(init, [], init.maxTicks, 1);
  const s = initCombat(init);
  const ev = [];
  for (let t = 0; t < init.maxTicks && !s.outcome; t += 37) ev.push(...stepCombat(init, s, [], Math.min(init.maxTicks, t + 37)));
  const oneShot = hash({ events: r.events, units: r.state.units, tick: r.state.tick, outcome: r.state.outcome });
  if (hash({ events: ev, units: s.units, tick: s.tick, outcome: s.outcome }) !== oneShot) throw new Error(`chunked replay differs for ${key}`);
  rows[key] = { outcome: r.state.outcome, endTick: r.state.tick, result: oneShot };
};
for (const [p, seeds] of [[1, [1, 2]], [4, [1, 2, 3]], [8, [1]]]) for (const seed of seeds) record(`raid:${p}x6:s${seed}`, bossRaid({ parties: p, npcs: PARTY6, seed, rules }));
for (const enc of ENCOUNTERS.filter((e) => !e.boss)) for (const seed of [1, 2]) for (const [label, npcs] of [['solo', []], ['p4', undefined]]) {
  record(`party:${enc.id}:${label}:s${seed}`, { ...party(enc.id, { seed, ...(npcs ? { npcs } : {}) }), rulesVersion: rules });
}
const outcomes = Object.values(rows).reduce((a, r) => ({ ...a, [r.outcome ?? 'timeout']: (a[r.outcome ?? 'timeout'] ?? 0) + 1 }), {});
console.log(JSON.stringify({ rulesVersion: rules, battles: Object.keys(rows).length, outcomes, fingerprint: hash(rows) }));

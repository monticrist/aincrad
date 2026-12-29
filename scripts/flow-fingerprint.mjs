// Replay fingerprint for a spatial rules version from combat-1.0 on (boss raids of several sizes and party
// encounters), chunked and one-shot. Identical hashes before and after a change mean battles stored under that
// version replay byte-for-byte. Usage: node --import tsx scripts/flow-fingerprint.mjs <rulesVersion>
// The battles are frozen inputs (scripts/fixtures/flow-inits.json.gz), as a stored battle is: monster data, growth and
// other live tuning change new battles, not stored ones. `--freeze <file>` writes today's inputs for a newly pinned
// version's fixture; it must run on the code that version was pinned with.
// `--check` runs every pinned version and fails on a difference (run it before committing an engine change).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ENCOUNTERS } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat } from '@aincrad/game-engine';
import { bossRaid, PARTY6 } from '../packages/game-engine/test/boss.helpers.ts';
import { party } from '../packages/game-engine/test/combat.helpers.ts';
import { canonical } from './canonical.mjs';

/**
 * Released rules versions: their battles must replay unchanged. Pin a new version once its tuning is committed.
 * The order in which the engine writes a record's fields is not part of a battle and not of these values (canonical.mjs).
 */
const PINNED = { 'combat-1.0': '93644931c1cb3b49', 'combat-1.1': 'affc9f33033369d4', 'combat-1.2': '69535fa0de7fc561', 'combat-1.3': 'b4bd0980cc07b21b', 'combat-1.4': '5e966703eb9f56b8', 'combat-1.5': '82246b1b5959e3aa', 'combat-1.6': '6e0612286bff9cc5', 'combat-1.7': '73b866435529aa43', 'combat-1.8': 'e2b87e38ca874f87', 'combat-1.9': 'fbe2a7639029b6e7' };
if (process.argv[2] === '--check') {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  let bad = 0;
  const runs = Object.entries(PINNED).map(async ([v, pin]) => [v, pin, (await promisify(execFile)(process.execPath, ['--import', 'tsx', import.meta.filename, v], { encoding: 'utf8' })).stdout]);
  for (const [v, pin, stdout] of await Promise.all(runs)) {
    const out = JSON.parse(stdout);
    const ok = out.fingerprint === pin;
    bad += ok ? 0 : 1;
    console.log(`${v} ${out.fingerprint} ${ok ? 'unchanged' : `CHANGED (pinned ${pin})`}`);
  }
  process.exit(bad ? 1 : 0);
}
const PINNED_PLAYER_HP = 254;
const FIXTURE = new URL('./fixtures/flow-inits.json.gz', import.meta.url);
const freezeTo = process.argv[2] === '--freeze' ? process.argv[3] : null;
const rules = freezeTo ? 'combat-1.8' : process.argv[2] ?? 'combat-1.1';
// authored pattern fields added for a later rules version (combat-1.7 `trajectory`) ride along in the unit snapshot;
// rules before it never read them, so they are left out of the hash: the battle itself must still be identical
// (combat-1.8 `weaponMastery`: the frozen weapon proficiency, read only by the 1.8 assault rules; combat-1.9
// `calibratedPower`: a heavy attack's calibrated first-contact power, read only by the 1.9 calibration)
const LATER = { trajectory: 'combat-1.7', weaponMastery: 'combat-1.8', calibratedPower: 'combat-1.9' };
// display names (`nameKo`) are left out: renaming a technique does not change the battle
// and so is a leap's `impact`, the landing circle added to the event for the renderer, and `hpAtFall`, kept for the record only
const hash = (v) => createHash('sha256').update(canonical(v, function (k, x) { return (k === 'nameKo' || k === 'hpAtFall' || (k === 'impact' && this.k === 'leap') || (Object.hasOwn(LATER, k) && rules < LATER[k]) ? undefined : x); })).digest('hex').slice(0, 16);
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
function* liveInputs(v) {
  for (const [p, seeds] of [[1, [1, 2]], [4, [1, 2, 3]], [8, [1]]]) for (const seed of seeds) yield [`raid:${p}x6:s${seed}`, bossRaid({ parties: p, npcs: PARTY6, seed, rules: v })];
  for (const enc of ENCOUNTERS.filter((e) => !e.boss)) for (const seed of [1, 2]) for (const [label, npcs] of [['solo', []], ['p4', undefined]]) {
    const init = party(enc.id, { seed, ...(npcs ? { npcs } : {}) });
    // the health these battles were pinned with (200 + 6 x endurance), whatever today's level curve gives
    for (const c of init.combatants) if (c.kind === 'player') c.hp = c.maxHp = PINNED_PLAYER_HP;
    yield [`party:${enc.id}:${label}:s${seed}`, { ...init, rulesVersion: v }];
  }
}
if (freezeTo) {
  writeFileSync(freezeTo, gzipSync(JSON.stringify(Object.fromEntries(Object.keys(PINNED).map((v) => [v, Object.fromEntries(liveInputs(v))]))), { level: 9 }));
  process.exit(0);
}
const frozen = JSON.parse(gunzipSync(readFileSync(FIXTURE)).toString('utf8'))[rules];
for (const [key, init] of frozen ? Object.entries(frozen) : liveInputs(rules)) record(key, init);
const outcomes = Object.values(rows).reduce((a, r) => ({ ...a, [r.outcome ?? 'timeout']: (a[r.outcome ?? 'timeout'] ?? 0) + 1 }), {});
console.log(JSON.stringify({ rulesVersion: rules, battles: Object.keys(rows).length, outcomes, fingerprint: hash(rows) }));

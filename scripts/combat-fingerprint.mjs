// Replay fingerprint for the spatial party/raid engine (Raid Operation R0 baseline).
// Runs a fixed matrix of deterministic battles (boss raids and party encounters, with and without live commands)
// and hashes the authoritative result: event stream, final units/state and frames. Identical hashes before and
// after a change mean legacy battles replay byte-for-byte.
// Usage: node --import tsx scripts/combat-fingerprint.mjs [output.json]
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { ENCOUNTERS } from '@aincrad/game-data';
import { runCombat, initCombat, stepCombat, COMBAT_RULES_VERSION } from '@aincrad/game-engine';
import { party, raid } from '../packages/game-engine/test/combat.helpers.ts';
import { canonical } from './canonical.mjs';

const out = process.argv[2];
const hash = (v) => createHash('sha256').update(canonical(v)).digest('hex').slice(0, 16);

const commands = [
  { atTick: 40, seq: 1, issuerAccountId: 'acc', scope: { kind: 'raid' }, category: 'offense', directiveId: 'focus' },
  { atTick: 90, seq: 2, issuerAccountId: 'acc', scope: { kind: 'party', partyId: 'A' }, category: 'defense', directiveId: 'guard' },
];
const partyCommands = commands.map((c) => ({ ...c, scope: { kind: 'party', partyId: 'A' } }));

const rows = {};
const summary = { won: 0, lost: 0, withdrawn: 0, timeout: 0 };
const record = (key, init, cmds) => {
  const r = runCombat(init, cmds);
  // chunked replay must equal one-shot replay
  const s = initCombat(init);
  const ev = [];
  for (let t = 0; t < init.maxTicks && !s.outcome; t += 37) ev.push(...stepCombat(init, s, cmds, Math.min(init.maxTicks, t + 37)));
  const chunked = hash({ events: ev, units: s.units, tick: s.tick, outcome: s.outcome });
  const oneShot = hash({ events: r.events, units: r.state.units, tick: r.state.tick, outcome: r.state.outcome });
  if (chunked !== oneShot) throw new Error(`chunked replay differs for ${key}`);
  summary[r.state.outcome ?? 'timeout']++;
  rows[key] = {
    outcome: r.state.outcome, endTick: r.state.tick, events: r.events.length,
    result: oneShot, frames: hash(r.frames), observations: hash(r.state.observations),
  };
};

for (const parties of [1, 2, 3]) for (let seed = 1; seed <= 6; seed++) {
  for (const [ck, cmds] of [['none', []], ['live', commands]]) {
    record(`raid:f1-boss:${parties}p:s${seed}:${ck}`, raid('f1-boss', parties, { seed, level: 9 }), cmds);
  }
}
for (const enc of ENCOUNTERS.filter((e) => !e.boss)) for (let seed = 1; seed <= 4; seed++) {
  for (const [ck, cmds] of [['none', []], ['live', partyCommands]]) record(`party:${enc.id}:s${seed}:${ck}`, party(enc.id, { seed }), cmds);
}

const all = hash(rows);
const report = { rulesVersion: COMBAT_RULES_VERSION, battles: Object.keys(rows).length, outcomes: summary, fingerprint: all, rows };
if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ rulesVersion: COMBAT_RULES_VERSION, battles: report.battles, outcomes: summary, fingerprint: all }));

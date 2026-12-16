// Representative Floor 1 operation trace (R1): A engages the boss, B clears the guards then joins at the south
// flank, C holds the rally point and reinforces A once B has cleared the guards.
// Usage: node --import tsx scripts/raid-operation-trace.mjs [seed] [parties]
import { FLOOR1_ZONES, floor1Template } from '@aincrad/shared';
import { OPERATION_RULES_VERSION, runCombat } from '@aincrad/game-engine';
import { raid } from '../packages/game-engine/test/combat.helpers.ts';

const seed = Number(process.argv[2] ?? 1);
const n = Number(process.argv[3] ?? 3);
const base = raid('f1-boss', n, { seed, level: 9 });
// lay the room out like the server's launch(): boss in the back centre, guards in a column in front of it
let k = 0;
for (const c of base.combatants) {
  if (c.side !== 'enemy') continue;
  k++;
  c.pos = c.monsterId === 'koboldLord' ? { x: 34, y: base.field.h / 2 } : { x: 29, y: 3 + ((k - 2) * 7) % (base.field.h - 4) };
}
const ids = Object.keys(base.tactics);
const init = { ...base, rulesVersion: OPERATION_RULES_VERSION,
  operation: { plan: floor1Template(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss', ruinKoboldSentinel: 'add' } } };
const orders = process.argv[4] === 'order'
  ? [{ kind: 'order', atTick: 300, seq: 1, issuerAccountId: 'trace', issuerRole: 'raid', partyId: ids[2] ?? ids[1], order: { kind: 'reinforce', reinforce: ids[1] }, requestId: 'trace-order-1' }]
  : [];
const r = runCombat(init, orders);
const name = (id) => r.state.units.find((u) => u.id === id)?.nameKo ?? id;
for (const e of r.events) {
  if (e.k === 'mission' || e.k === 'order') console.log(`t=${String(e.t).padStart(4)} ${e.k.padEnd(7)} ${e.party} ${e.mission} ${e.kind} ${e.state ?? ''} ${e.reason ?? ''}`);
  if (e.k === 'down' || e.k === 'phase' || e.k === 'summon' || e.k === 'end') console.log(`t=${String(e.t).padStart(4)} ${e.k.padEnd(7)} ${e.u ?? ''} ${e.phase ?? e.unit ?? ''} ${e.by ? 'by ' + e.by : ''} ${e.outcome ?? ''}`);
}
console.log('missions:', JSON.stringify(r.state.op.missions.map((m) => ({ id: m.id, state: m.state, act: m.activatedAt, exp: m.expectedAt, contact: m.contactAt, arr: m.arrivedAt, end: m.endedAt, reason: m.reason }))));
console.log('outcome', r.state.outcome, 'tick', r.state.tick);
const again = runCombat(init, orders);
console.log('replay identical:', JSON.stringify(again.events) === JSON.stringify(r.events));

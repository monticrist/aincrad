// R1.6b Phase D: the hunting bout timeline on its own rules against the shared combat foundations (combat-1.4:
// impact and poise, Switch without a stun, engagement room, cooperative defensive clashes). Same hunters, areas,
// seeds; one bout each. Usage: node --import tsx scripts/hunt-shared-compare.mjs [trials]
import { NPC_ADVENTURERS } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, npcAlly, simulateHunting, startingAttributes } from '@aincrad/game-engine';
import { area, makeState } from '../packages/game-engine/test/hunting-helpers.ts';

const count = Number(process.argv[2] ?? 300);
const team = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
for (const areaId of ['f1-west-field', 'f1-horunka-forest', 'f1-labyrinth-outskirts']) for (const size of [1, 4, 6]) for (const rules of [undefined, 'combat-1.4', 'hunt-2', 'hunt-3']) {
  const a = { n: 0, dead: 0, withdrawn: 0, kills: 0, taken: 0, allyTaken: 0, breaks: 0, poise: 0, switches: 0, linked: 0, gc: 0, gm: 0, mit: 0, waits: 0, ms: 0, fightMs: 0, clashes: 0, hits: 0, skills: 0 };
  for (let i = 1; i <= count; i++) {
    const attrs = startingAttributes('oneHandedSword', new Rng(i * 937));
    const s = makeState({ attrs, level: areaId === 'f1-west-field' ? 2 : areaId === 'f1-horunka-forest' ? 5 : 8 });
    if (size > 1) s.party = { role: 'striker', allies: team.slice(0, size - 1) };
    if (rules) s.combatRules = rules;
    const t0 = performance.now();
    const r = simulateHunting(s, { ...area(areaId), encounterChance: 1 }, DEFAULT_POLICY, 1, i * 15485863, { traceBouts: 1 });
    a.ms += performance.now() - t0;
    a.n++; a.dead += +(r.outcome === 'dead'); a.withdrawn += +(r.outcome === 'withdrawn' || r.stopReason === 'disengage');
    a.kills += Object.values(r.kills).reduce((x, y) => x + y, 0);
    a.taken += r.damageTaken; a.allyTaken += r.allyDamageTaken; a.breaks += r.breaks; a.poise += r.poiseBreaks ?? 0;
    a.switches += r.switches; a.linked += r.linkedHits; a.gc += r.guardClashes ?? 0; a.gm += r.guardMembers ?? 0; a.mit += r.guardMitigated ?? 0; a.waits += r.roomWaits ?? 0;
    a.fightMs += r.trace[0]?.dur ?? 0;
    for (const e of r.trace[0]?.ev ?? []) { if (e.k === 'clash') a.clashes++; if ((e.k === 'hit' || e.k === 'ally') && e.ss) a.skills++; if (e.k === 'hit' || e.k === 'ally') a.hits++; }
  }
  const m = (x) => (x / a.n).toFixed(2);
  console.log(`${areaId.padEnd(22)} ${String(size).padStart(1)} ${(rules ?? 'own rules').padEnd(10)} dead ${m(a.dead)} | kills ${m(a.kills)} | fight s ${(a.fightMs / a.n / 1000).toFixed(1)} | taken ${m(a.taken)} allies ${m(a.allyTaken)} | breaks ${m(a.breaks)} poise breaks ${m(a.poise)} | switches ${m(a.switches)} linked ${m(a.linked)} | clashes ${m(a.clashes)} | met together ${m(a.gc)} (${(a.gm / Math.max(1, a.gc)).toFixed(2)} each, mitigated ${m(a.mit)}) | room waits ${m(a.waits)} | skill hits ${(100 * a.skills / Math.max(1, a.hits)).toFixed(0)}% | ${(a.ms / a.n).toFixed(1)} ms`);
}

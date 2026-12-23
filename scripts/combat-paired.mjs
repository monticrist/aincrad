// Paired-seed field combat metrics for comparing two engine versions or doctrines.
// Same starting stats, party and seed per trial; run once per code version and diff the JSON.
// Each version fights by the rules its own server gives a new hunt (`liveState`), so a change to those rules shows in the diff.
// Usage: node --import tsx scripts/combat-paired.mjs [seeds=256] [output.json]
// DOCTRINES='{"name":{policy overrides}}' adds policy variants; PAIR_GROUPS=solo,partyStriker limits groups; LEARN=1 grows knowledge.
// PSYCHE=off disables Phase 12 stress and shock; PARTY_PSYCHE=off disables Phase 13 party decisions; STATUS_PIPELINE=off disables Phase 14 perception; STRESS=n starts every trial at that stress.
import { writeFileSync } from 'node:fs';
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import { Rng, deriveSeed, startingAttributes, simulateHunting, DEFAULT_POLICY, npcAlly, mergeInterruptReport } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

if (process.env.PSYCHE === 'off') BALANCE.psyche.enabled = false;
if (process.env.PARTY_PSYCHE === 'off') BALANCE.partyPsyche.enabled = false;
if (process.env.STATUS_PIPELINE === 'off') BALANCE.statusPipeline.enabled = false;
const seeds = Number(process.argv[2] ?? 256);
const output = process.argv[3];
const r4 = (x) => Number(x.toFixed(4));
function wilson(k, n) {
  const p = k / n, z = 1.96, den = 1 + z * z / n, c = (p + z * z / (2 * n)) / den, h = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / den;
  return [r4(Math.max(0, c - h)), r4(Math.min(1, c + h))];
}
const scenarios = [
  { id: 'west-novice', areaId: 'f1-west-field', level: 1, prof: 50, weapon: 'smallSword', armorDef: 2, bouts: 24 },
  { id: 'forest-mid', areaId: 'f1-horunka-forest', level: 3, prof: 100, weapon: 'smallSword', armorDef: 3, bouts: 48 },
  { id: 'ruins-mid', areaId: 'f1-labyrinth-outskirts', level: 5, prof: 180, weapon: 'ironSword', armorDef: 4, bouts: 48 },
];
const groups = {
  solo: null,
  // An attacker with a tank and a support companion; and the character as the tank.
  partyStriker: { role: 'striker', allies: ['npc-tank-1', 'npc-support-1'] },
  partyTank: { role: 'tank', allies: ['npc-striker-1', 'npc-support-1'] },
};
const doctrines = process.env.DOCTRINES ? JSON.parse(process.env.DOCTRINES) : { default: {} };
const groupFilter = process.env.PAIR_GROUPS?.split(',');

const rows = [];
for (const sc of scenarios) for (const [gid, group] of Object.entries(groups)) for (const [did, extra] of Object.entries(doctrines)) {
  if (groupFilter && !groupFilter.includes(gid)) continue;
  const m = { ir: null, dev: 0, prot: 0, declRisk: 0, declPanic: 0, declUnw: 0, allyPanic: 0, rallied: 0, shaken: 0, panicked: 0, panicEsc: 0, rational: 0, lethalPotion: 0, stressEnd: 0, death: 0, ret: 0, kills: 0, xp: 0, dmg: 0, allyDmg: 0, potions: 0, bouts: 0, ss: 0, ssCountered: 0, ssCut: 0, switches: 0, breaks: 0, minHp: 0 };
  for (let i = 0; i < seeds; i++) {
    const seed = deriveSeed(311, i);
    const s = liveState({ ...sc, potions: 6, crystals: 1 });
    s.attributes = startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 4)));
    s.hp = s.maxHp = liveState({ ...sc, attrs: s.attributes }).maxHp;
    // LEARN=1: knowledge accumulates during the trial, as it does for a real character.
    if (process.env.LEARN) { s.knowledge = {}; s.knowledgeCounts = {}; }
    if (process.env.STRESS) s.familiarity = { ...s.familiarity, psyche: { stress: Number(process.env.STRESS) } };
    const state = group ? {
      ...s, party: { role: group.role, leader: true, allies: group.allies.map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id))) },
    } : s;
    const r = simulateHunting(state, HUNTING_AREAS[sc.areaId], { ...DEFAULT_POLICY, ...extra }, sc.bouts, seed);
    m.death += +(r.outcome === 'dead'); m.ret += +(r.outcome === 'withdrawn' || r.state.phase === 'returning');
    m.kills += Object.values(r.kills).reduce((a, b) => a + b, 0); m.xp += r.xpGained; m.dmg += r.damageTaken; m.allyDmg += r.allyDamageTaken;
    m.dev += Object.entries(r.decisions.bySource).filter(([k]) => k.startsWith('deviation:')).reduce((a, [, v]) => a + v, 0);
    m.shaken += r.psyche.shocks.shaken; m.panicked += r.psyche.shocks.panicked; m.panicEsc += r.psyche.panicEscapes;
    const pp = r.partyPsyche; m.prot += pp.protections; m.declRisk += pp.declined.excessiveRisk; m.declPanic += pp.declined.panicked;
    m.declUnw += pp.declined.unwilling; m.allyPanic += pp.allyPanics; m.rallied += pp.rallied;
    m.ir = mergeInterruptReport(m.ir ?? undefined, r.interrupts);
    m.rational += r.psyche.rationalWithdrawals; m.lethalPotion += r.decisions.byReason.lethalRisk ?? 0;
    m.stressEnd += r.state.familiarity.psyche?.stress ?? 0;
    m.potions += r.potionsUsed; m.bouts += r.boutsUsed; m.switches += r.switches; m.breaks += r.breaks; m.minHp += r.minHpFraction;
    for (const [id, st] of Object.entries(r.attackStats)) if (id) { m.ss += st.uses; m.ssCountered += st.countered; m.ssCut += st.cut; }
  }
  rows.push({
    scenario: sc.id, group: gid, doctrine: did, seeds, deathRate: r4(m.death / seeds), death95CI: wilson(m.death, seeds),
    returnRate: r4(m.ret / seeds), killsPerBout: r4(m.kills / m.bouts), xpPerBout: r4(m.xp / m.bouts), damagePerBout: r4(m.dmg / m.bouts),
    allyDamagePerBout: r4(m.allyDmg / m.bouts), potionsPerTrial: r4(m.potions / seeds), meanMinHp: r4(m.minHp / seeds),
    swordSkillsPerBout: r4(m.ss / m.bouts), exposedShare: r4(m.ssCountered / Math.max(1, m.ss)), cutShare: r4(m.ssCut / Math.max(1, m.ss)),
    switchesPerBout: r4(m.switches / m.bouts), breaksPerTrial: r4(m.breaks / seeds), deviationsPerBout: r4(m.dev / m.bouts),
    shakenPerTrial: r4(m.shaken / seeds), panicPerTrial: r4(m.panicked / seeds), panicEscapesPerTrial: r4(m.panicEsc / seeds),
    rationalPerTrial: r4(m.rational / seeds),
    interrupts: m.ir,
    protectionsPerBout: r4(m.prot / m.bouts), declinedRiskPerTrial: r4(m.declRisk / seeds), declinedPanicPerTrial: r4(m.declPanic / seeds),
    declinedUnwillingPerTrial: r4(m.declUnw / seeds), allyPanicsPerTrial: r4(m.allyPanic / seeds), ralliedPerTrial: r4(m.rallied / seeds), lethalPotionsPerTrial: r4(m.lethalPotion / seeds), stressEnd: r4(m.stressEnd / seeds),
  });
}
console.table(rows.map(({ death95CI: _c, seeds: _s, ...r }) => r));
if (output) writeFileSync(output, JSON.stringify({ version: 1, seeds, rows }, null, 1) + '\n');

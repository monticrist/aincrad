// Behaviour-preservation fingerprint for decision-layer refactors.
// Runs a fixed matrix of deterministic field hunts and NPC careers and hashes every authoritative result.
// Usage: node --import tsx scripts/decision-fingerprint.mjs [output.json]
// Compare two outputs: identical hashes mean identical outcomes, RNG streams, traces and practice.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import { Rng, deriveSeed, startingAttributes, simulateHunting, DEFAULT_POLICY, createNpcCareer, advanceNpcCareer, npcAlly } from '@aincrad/game-engine';
import { makeState } from '../packages/game-engine/test/hunting-helpers.ts';

const out = process.argv[2];
// Fields that describe decisions rather than outcomes are excluded so that adding
// explanation data never masks or fakes an outcome change.
// `mind` is a companion's input projection (Phase 13), not an outcome.
const EXCLUDED = new Set(['decisions', 'psyche', 'partyPsyche', 'allyStress', 'mind', 'interrupts']);
const hash = (v) => createHash('sha256').update(JSON.stringify(v, (k, x) => EXCLUDED.has(k) ? undefined : x)).digest('hex').slice(0, 16);

const features = { none: [], counter: ['counterattacker', 'analyst'], hold: ['cautious', 'observer'], heavy: ['heavyHitter', 'rival'], cautious: ['survivalist', 'cautious'], parry: ['deflector', 'pragmatist'] };
const policies = {
  default: DEFAULT_POLICY,
  chain: { ...DEFAULT_POLICY, chain: ['slant', 'basic', 'wait', 'basic'] },
  interrupt: { ...DEFAULT_POLICY, interrupt: true, swordSkills: 'opportunistic' },
  noInterrupt: { ...DEFAULT_POLICY, interrupt: false },
  aggressive: { ...DEFAULT_POLICY, swordSkills: 'aggressive', potionAt: 30, retreatAt: 20, crystalAt: 10 },
  scout: { ...DEFAULT_POLICY, engage: 'scout', scoutFocus: 'monster' },
};
const areas = ['f1-west-field', 'f1-horunka-forest', 'f1-labyrinth-outskirts'];
const party = (state) => {
  const npcs = NPC_ADVENTURERS.slice(0, 2);
  return { ...state, party: { role: 'striker', leader: true, allies: npcs.map((n) => npcAlly(n)) } };
};

const rows = {};
for (const areaId of areas) for (const [fid, feats] of Object.entries(features)) for (const [pid, policy] of Object.entries(policies)) {
  for (const group of ['solo', 'party']) {
    const hashes = [];
    for (let i = 0; i < 6; i++) {
      const seed = deriveSeed(4242, i);
      const s = makeState({ level: 3, prof: 160, potions: 4, crystals: 1, weapon: 'smallSword', armorDef: 3 });
      s.attributes = startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 9)));
      s.features = [...feats];
      const state = group === 'party' ? party(s) : s;
      const pol = group === 'party' && pid === 'chain' ? { ...policy, tempo: 'disciplined', partyOrder: 'adaptive' } : policy;
      const r = simulateHunting(state, HUNTING_AREAS[areaId], pol, 24, seed, { traceBouts: 2 });
      hashes.push(hash(r));
    }
    rows[`${areaId}|${fid}|${pid}|${group}`] = hash(hashes);
  }
}
// Reactive interrupts and recognition holds: a trained, informed hunter against telegraphed Sword Skills,
// alone and with a support companion (aid), with and without the explicit interrupt order.
{
  const field = HUNTING_AREAS['f1-labyrinth-outskirts'];
  const arcField = { ...field, spawns: [{ monsterId: 'ruinKoboldTrooper', weight: 1 }] };
  const support = NPC_ADVENTURERS.filter((n) => n.id.startsWith('npc-support'));
  for (const interrupt of [true, false, undefined]) for (const group of ['solo', 'support']) {
    const hashes = [];
    for (let i = 0; i < 48; i++) {
      const trained = makeState({ prof: 90, armorDef: 4, weapon: 'ironSword', potions: 2, attrs: { reaction: 25, judgment: 25, endurance: 25 } });
      trained.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'verified' };
      trained.features = interrupt === undefined ? ['counterattacker'] : [];
      const state = group === 'support' ? { ...trained, party: { role: 'striker', leader: true, allies: support.map((n) => npcAlly(n)) } } : trained;
      const policy = { ...DEFAULT_POLICY, swordSkills: 'opportunistic', ...(interrupt !== undefined && { interrupt }) };
      hashes.push(hash(simulateHunting(state, arcField, policy, 4, i + 1, { traceBouts: 2 })));
    }
    rows[`reactive|${interrupt}|${group}`] = hash(hashes);
  }
}
for (const npc of NPC_ADVENTURERS) {
  const hashes = [];
  for (let i = 0; i < 3; i++) {
    let c = createNpcCareer(npc);
    c.rngState = deriveSeed(npc.seed, 77, i);
    for (let t = 0; t < 120 && c.activity !== 'dead'; t++) c = advanceNpcCareer(c, npc);
    hashes.push(hash(c));
  }
  rows[`career|${npc.id}`] = hash(hashes);
}
const all = hash(rows);
console.log(`${Object.keys(rows).length} rows, fingerprint ${all}`);
if (out) writeFileSync(out, JSON.stringify({ all, rows }, null, 1) + '\n');

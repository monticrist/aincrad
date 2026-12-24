// node --import tsx docs/handoff/2026-12-24/tools/aptitude-part.mjs <weapon> <seeds> <out.json>
// weapon-aptitude for one weapon, keeping every seed, so that the noise can be measured.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
const W = new URL('../../../../packages/', import.meta.url).href;
const { ATTRIBUTE_KEYS } = await import(W + 'shared/src/index.ts');
const { BALANCE, HUNTING_AREAS, STARTER_WEAPON } = await import(W + 'game-data/src/index.ts');
const { deriveSeed, simulateHunting, DEFAULT_POLICY } = await import(W + 'game-engine/src/index.ts');
const { liveState } = await import(W + 'game-engine/test/hunting-helpers.ts');
const [weapon, count, out] = [process.argv[2], Number(process.argv[3]), process.argv[4]];
const base = BALANCE.creation.baseAttribute, delta = 3, flat = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, base]));
const scenarios = [
  { id: 'west-L1', areaId: 'f1-west-field', level: 1, prof: 0, armorDef: 2, bouts: 24 },
  { id: 'forest-L3', areaId: 'f1-horunka-forest', level: 3, prof: 60, armorDef: 3, bouts: 24 },
];
const run = (attrs, sc) => Array.from({ length: count }, (_, i) => {
  const r = simulateHunting(liveState({ ...sc, weapon: STARTER_WEAPON[weapon], attrs, potions: 3, crystals: 0 }), HUNTING_AREAS[sc.areaId], DEFAULT_POLICY, sc.bouts, deriveSeed(7341, i));
  return [r.xpGained, r.boutsUsed];
});
const res = {};
for (const sc of scenarios) {
  res[sc.id] = { base: run(flat, sc), keys: {} };
  for (const k of ATTRIBUTE_KEYS.filter((x) => x !== 'positioning')) res[sc.id].keys[k] = { hi: run({ ...flat, [k]: base + delta }, sc), lo: run({ ...flat, [k]: base - delta }, sc) };
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(res));

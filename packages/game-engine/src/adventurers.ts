import { CHAIN_BASIC, type GrowthPackage, type NpcPlan, type RoleId } from '@aincrad/shared';
import { getItem, weaponSkillFor, type NpcAdventurerDef } from '@aincrad/game-data';
import { startingAttributes, maxHpFor } from './character.ts';
import { generateGrowthOptions, applyGrowth } from './growth.ts';
import { unlockedSwordSkills } from './proficiency.ts';
import { Rng } from './rng.ts';

/** One deterministic, legal player career. The same build feeds recruitment, field combat and raids. */
export function adventurer(n: NpcAdventurerDef) {
  const rng = new Rng(n.seed);
  let attributes = startingAttributes(n.weapon, rng);
  const score = (pkg: GrowthPackage) => n.focus.reduce((sum, key, i) => sum + (pkg.deltas[key] ?? 0) * (n.focus.length - i), 0);
  for (let level = 2; level <= n.level; level++) {
    const [choice] = generateGrowthOptions(rng).sort((a, b) => score(b) - score(a));
    attributes = applyGrowth(attributes, choice!);
  }
  const item = getItem(n.item)!;
  const armor = getItem(n.armor)!;
  const skills = unlockedSwordSkills(weaponSkillFor(n.weapon), n.proficiency);
  // Internal AI responsibilities are inferred from equipment and attributes, never an NPC class.
  const role: RoleId = n.supplies > 0 ? 'support'
    : attributes.guarding + attributes.endurance > attributes.agility + attributes.accuracy ? 'tank' : 'striker';
  const first = skills[0]?.id ?? CHAIN_BASIC;
  const last = skills.at(-1)?.id ?? CHAIN_BASIC;
  const plan: NpcPlan = {
    delayMs: 0,
    steps: role === 'tank' ? [CHAIN_BASIC, first, CHAIN_BASIC] : role === 'support' ? [CHAIN_BASIC, CHAIN_BASIC, first] : [last, CHAIN_BASIC, first],
  };
  return { attributes, role, plan, skills, hp: maxHpFor(n.level, attributes), weapon: item.weapon!,
    armorDef: armor.armor!.def, equipment: [item.nameKo, armor.nameKo].join(' · ') };
}

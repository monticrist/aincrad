import { CHAIN_BASIC, type NpcPlan, type RoleId, type FeatureId } from '@aincrad/shared';
import { getItem, weaponSkillFor, type NpcAdventurerDef } from '@aincrad/game-data';
import { startingAttributes, maxHpFor } from './character.ts';
import { generateGrowthOptions, applyGrowth } from './growth.ts';
import { unlockedSwordSkills } from './proficiency.ts';
import { Rng } from './rng.ts';
import { characterFeatures, chooseFeatureGrowth, preferredTechnique, featurePreference } from './features.ts';

const NPC_FEATURES: Record<string, readonly FeatureId[]> = {
  'npc-tank-1': ['ironWall','protector'], 'npc-tank-2': ['heavyHitter','prepared'],
  'npc-striker-1': ['dancer','firstStrike'], 'npc-striker-2': ['comboLover','switchLover'],
  'npc-support-1': ['helper','survivalist'], 'npc-support-2': ['counterattacker','protector'],
};

/** One deterministic, legal player career. The same build feeds recruitment, field combat and raids. */
export function adventurer(n: NpcAdventurerDef) {
  const rng = new Rng(n.seed);
  let attributes = startingAttributes(n.weapon, rng);
  const features = [...(NPC_FEATURES[n.id] ?? characterFeatures(n.seed))];
  for (let level = 2; level <= n.level; level++) {
    const choice = chooseFeatureGrowth(generateGrowthOptions(rng), features, n.focus);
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
  const preferred = preferredTechnique(skills, features, last)?.id ?? CHAIN_BASIC;
  const defensive = featurePreference(features,'guard') + featurePreference(features,'hold') + featurePreference(features,'cover');
  const offensive = featurePreference(features,'short') + featurePreference(features,'heavy');
  const plan: NpcPlan = {
    delayMs: 0,
    steps: defensive > offensive || role === 'support' ? [CHAIN_BASIC, preferred, CHAIN_BASIC]
      : [preferred, CHAIN_BASIC, featurePreference(features,'variety') > 0 ? first : preferred],
  };
  return { attributes, features, role, plan, skills, hp: maxHpFor(n.level, attributes), weapon: item.weapon!,
    armorDef: armor.armor!.def, equipment: [item.nameKo, armor.nameKo].join(' · ') };
}

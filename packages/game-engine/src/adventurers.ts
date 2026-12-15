import { CHAIN_BASIC, type NpcPlan, type RoleId, type FeatureId } from '@aincrad/shared';
import { getItem, weaponSkillFor, type NpcAdventurerDef } from '@aincrad/game-data';
import { startingAttributes, maxHpFor } from './character.ts';
import { generateGrowthOptions, applyGrowth } from './growth.ts';
import { unlockedSwordSkills } from './proficiency.ts';
import { Rng } from './rng.ts';
import { characterFeatures, chooseFeatureGrowth, preferredTechnique, featurePreference } from './features.ts';
import type { NpcCareer } from './npcCareer.ts';
import { swordSkillEffect } from './familiarity.ts';

const NPC_FEATURES: Record<string, readonly FeatureId[]> = {
  'npc-tank-1': ['ironWall','protector'], 'npc-tank-2': ['heavyHitter','prepared'],
  'npc-striker-1': ['dancer','firstStrike'], 'npc-striker-2': ['comboLover','switchLover'],
  'npc-support-1': ['helper','survivalist'], 'npc-support-2': ['counterattacker','protector'],
};

/** One deterministic, legal player career. The same build feeds recruitment, field combat and raids. */
export function adventurer(n: NpcAdventurerDef, career?: NpcCareer) {
  const rng = new Rng(n.seed);
  let attributes = startingAttributes(n.weapon, rng);
  const features = [...(career?.hunt.features ?? NPC_FEATURES[n.id] ?? characterFeatures(n.seed))];
  for (let level = 2; level <= n.level; level++) {
    const choice = chooseFeatureGrowth(generateGrowthOptions(rng), features, n.focus);
    attributes = applyGrowth(attributes, choice!);
  }
  if(career) attributes={...career.hunt.attributes};
  const level=career?.hunt.level??n.level;
  const proficiency=career?.hunt.weaponSkill?.proficiency??n.proficiency;
  const item = getItem(n.item)!;
  const armor = getItem(n.armor)!;
  const skills = unlockedSwordSkills(weaponSkillFor(n.weapon), proficiency).map(s=>{
    if(!career)return s;
    const timing=swordSkillEffect(career.hunt.familiarity,s);
    return {...s,startupMs:timing.startupMs,postMotionDelayMs:timing.postMotionDelayMs};
  });
  // Recruitment describes a preferred party responsibility, not a character class.
  // A growth package or a new trait may change combat capabilities without silently
  // changing the advertised job. Use the authored development focus first, then
  // the current capacities when the focus does not distinguish the two roles.
  const defensiveFocus = n.focus.reduce((sum, k, i) => sum +
    (k === 'guarding' || k === 'endurance' || k === 'parrying' ? n.focus.length - i : 0), 0);
  const offensiveFocus = n.focus.reduce((sum, k, i) => sum +
    (k === 'agility' || k === 'accuracy' || k === 'evasion' || k === 'strength' ||
      k === 'skillExecution' || k === 'combination' ? n.focus.length - i : 0), 0);
  const role: RoleId = n.supplies > 0 ? 'support'
    : defensiveFocus !== offensiveFocus ? (defensiveFocus > offensiveFocus ? 'tank' : 'striker')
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
  return { attributes, features, role, plan, skills, level, proficiency, hp: maxHpFor(level, attributes), weapon: item.weapon!,
    armorDef: armor.armor!.def, equipment: [item.nameKo, armor.nameKo].join(' · ') };
}

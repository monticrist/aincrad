import { CHAIN_BASIC, type NpcPlan, type RoleId, type FeatureId } from '@aincrad/shared';
import { BALANCE, getItem, weaponSkillFor, type NpcAdventurerDef } from '@aincrad/game-data';
import { startingAttributes, maxHpFor } from './character.ts';
import { generateGrowthOptions, applyGrowth } from './growth.ts';
import { unlockedSwordSkills } from './proficiency.ts';
import { deriveSeed, Rng } from './rng.ts';
import { chooseFeatureGrowth, preferredTechnique, featurePreference } from './features.ts';
import type { NpcCareer } from './npcCareer.ts';
import { swordSkillEffect } from './familiarity.ts';
import type { FieldSuggestion } from '@aincrad/shared';
import { abilityRating } from './abilityPractice.ts';

export function npcLeadership(npc: NpcAdventurerDef, career?: NpcCareer) {
  return Math.max(npc.command, abilityRating(career?.hunt.familiarity.abilityPractice?.leadership));
}
export function fieldSuggestion(npc: NpcAdventurerDef, role: RoleId, career?: NpcCareer): FieldSuggestion {
  const lead = adventurer(npc, career);
  const order = lead.role === 'tank' ? 'coverHealthy' : lead.role === 'striker' ? 'relayReady' : 'adaptive';
  return {
    npcId: npc.id, name: npc.nameKo, leadership: npcLeadership(npc, career), order,
    position: role === 'support' ? 'rear' : role === 'tank' ? 'anchor' : lead.role === 'tank' ? 'pivot' : 'flank',
    tempo: lead.role === 'striker' ? 'efficient' : 'disciplined', reply: null,
  };
}

const B = BALANCE.npc;
/**
 * What a companion asks to go along on a raid (A53): it follows what it can do now, and what it makes of that. Agreed on
 * when it is hired; a companion that grows afterwards asks more of the next party.
 */
export function npcFee(level: number, proficiency: number, features: readonly FeatureId[]): number {
  const f = B.fee;
  return Math.max(f.step, Math.round((f.perLevel * level + f.perLevelSquared * level * level + f.perProficiency * proficiency) * asksFor(features) / f.step) * f.step);
}
/** What somebody of this character makes of an ordinary price. */
function asksFor(features: readonly FeatureId[]): number {
  const f = B.fee, has = (id: FeatureId) => features.includes(id);
  return (has('profitSeeker') ? f.profitSeeker : has('frugal') ? f.frugal : 1) * (has('helper') ? f.helper : has('selfless') ? f.selfless : 1);
}
/** What a companion keeps of the Col from every kill it hunts along for, in % (A84). It goes by who they are, so it never changes on the way. */
export const npcShare = (n: Pick<NpcAdventurerDef, 'features'>): number => Math.round(B.share * asksFor(n.features ?? []));
/** Nobody risks their life under somebody far below them. The leader's level decides whom they can win over, never how strong that one is. */
export const followsLeader = (npcLevel: number, leaderLevel: number) => npcLevel <= leaderLevel + B.followMargin;
/** What one can tell of a stranger's level: a range that holds it, the same for everybody who asks. */
export function guessedLevel(n: NpcAdventurerDef, level: number): { from: number; to: number } {
  const from = Math.max(1, level - deriveSeed(n.seed, 0x6c76) % (B.guessWidth + 1));
  return { from, to: from + B.guessWidth };
}

/** One deterministic, legal player career. The same build feeds recruitment, field combat and raids. */
export function adventurer(n: NpcAdventurerDef, career?: NpcCareer) {
  const rng = new Rng(n.seed);
  let attributes = startingAttributes(n.weapon, rng);
  const features = [...(career?.hunt.features ?? n.features)];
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

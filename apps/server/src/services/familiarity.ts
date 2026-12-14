import { WEAPON_TYPES, ko, type FamiliarityRowView, type FamiliarityView, type WeaponType } from '@aincrad/shared';
import { BASIC_PATTERNS, MONSTER_WEAPON_NAMES, PATTERN_NAMES, type AttackPattern } from '@aincrad/game-data';
import { regenerationEffect, familiarityEffect, type AttackFamiliarity, type FamiliarityAxis, type FamiliarityStat } from '@aincrad/game-engine';

const publicPatterns = new Set(Object.values(BASIC_PATTERNS));
const trainingPatterns = Object.fromEntries(
  WEAPON_TYPES.map((id) => [id, PATTERN_NAMES[BASIC_PATTERNS[id]]]),
) as Record<WeaponType, string>;

/** Town training categories are public. No unseen monster categories or affiliations leave the server. */
export function familiarityView(learned: AttackFamiliarity, anticipation: number): FamiliarityView {
  function row(axis: FamiliarityAxis, id: string, nameKo: string, stat?: FamiliarityStat): FamiliarityRowView {
    const { rating, hit, evade } = familiarityEffect(axis, stat, anticipation);
    return {
      id, nameKo, rating, seen: stat?.seen ?? 0,
      hitBonus: Math.round(hit * 10000) / 100, evadeBonus: Math.round(evade * 10000) / 100,
    };
  }
  const use = WEAPON_TYPES.map((id) => row('use', id, ko.weapons[id], learned.weapons[id]?.use));
  const face = WEAPON_TYPES.map((id) => row('face', id, ko.weapons[id], learned.weapons[id]?.face));
  for (const id of Object.keys(MONSTER_WEAPON_NAMES) as (keyof typeof MONSTER_WEAPON_NAMES)[]) {
    const stat = learned.weapons[id]?.face;
    if (stat) face.push(row('face', id, MONSTER_WEAPON_NAMES[id], stat));
  }
  const pattern = (Object.keys(PATTERN_NAMES) as AttackPattern[])
    .filter((id) => publicPatterns.has(id) || learned.patterns[id])
    .map((id) => ({ ...row('pattern', id, PATTERN_NAMES[id], learned.patterns[id]), sources: learned.sources?.[id] }));
  return { trainingPatterns, use, face, pattern, regen: regenerationEffect(learned.regeneration) };
}

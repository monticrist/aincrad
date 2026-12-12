import type { WeaponType } from '@aincrad/shared';

/** Original simulation categories independent of weapon proficiency and monster facts. */
export const PATTERN_NAMES = {
  thrust: '찌르기', slash: '베기', strike: '타격', sweep: '휩쓸기',
  charge: '돌진', spray: '분사', bite: '물기', slam: '내려찍기',
} as const;
export const MONSTER_WEAPON_NAMES = { fangs: '이빨', vine: '덩굴', axe: '도끼' } as const;
export type AttackPattern = keyof typeof PATTERN_NAMES;
export type OpposingWeapon = WeaponType | keyof typeof MONSTER_WEAPON_NAMES;
export interface AttackProfile {
  pattern: AttackPattern;
  weapon: OpposingWeapon | null;
}

export const BASIC_PATTERNS: Record<WeaponType, AttackPattern> = {
  oneHandedSword: 'slash', rapier: 'thrust', dagger: 'thrust', mace: 'strike', spear: 'thrust',
};

/** Sword Skills inherit the basic pattern unless the move changes it. */
const SKILL_PATTERNS: Record<string, AttackPattern> = {
  rageSpike: 'thrust', vorpalStrike: 'thrust', daggerShadowCut: 'slash',
  maceDownswing: 'slam', spearSweep: 'sweep', spearCharge: 'charge',
};

export function playerAttack(weapon: WeaponType, swordSkillId?: string) {
  const override = swordSkillId ? SKILL_PATTERNS[swordSkillId] : undefined;
  return { weapon, pattern: override ?? BASIC_PATTERNS[weapon] };
}

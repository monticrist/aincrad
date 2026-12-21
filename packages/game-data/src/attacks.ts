import { TECHNIQUES } from './techniques.ts';
import type { WeaponType } from '@aincrad/shared';

/** Original simulation categories independent of weapon proficiency and monster facts. */
export const PATTERN_NAMES = {
  thrust: '찌르기', slash: '베기', strike: '타격', sweep: '휩쓸기',
  charge: '돌진', spray: '분사', bite: '물기', slam: '내려찍기',
} as const;
export const MONSTER_WEAPON_NAMES = { fangs: '이빨', vine: '덩굴', axe: '도끼', blade: '긴 칼' } as const;
export type AttackPattern = keyof typeof PATTERN_NAMES;
export type OpposingWeapon = WeaponType | keyof typeof MONSTER_WEAPON_NAMES;
export interface AttackProfile {
  pattern: AttackPattern;
  weapon: OpposingWeapon | null;
}

export const BASIC_PATTERNS: Record<WeaponType, AttackPattern> = {
  oneHandedSword: 'slash', rapier: 'thrust', dagger: 'thrust', mace: 'strike', spear: 'thrust',
  greatsword: 'slash',
  scythe: 'sweep',
  battleAxe: 'slam',
  curvedSword: 'slash',
  katana: 'slash',
};

/** Percentages for ordinary swings only. Training drills keep the weapon's primary pattern. */
export const BASIC_MIX: Record<WeaponType, readonly (readonly [AttackPattern, number])[]> = {
  oneHandedSword: [['slash', 65], ['thrust', 25], ['sweep', 10]],
  rapier: [['thrust', 90], ['slash', 10]],
  dagger: [['thrust', 55], ['slash', 45]],
  mace: [['strike', 70], ['slam', 30]],
  spear: [['thrust', 70], ['sweep', 20], ['charge', 10]],
  greatsword: [['slash', 60], ['slam', 25], ['sweep', 15]],
  scythe: [['sweep', 60], ['slash', 25], ['strike', 15]],
  battleAxe: [['slam', 60], ['strike', 25], ['sweep', 15]],
  curvedSword: [['slash', 60], ['sweep', 25], ['charge', 15]],
  katana: [['slash', 60], ['thrust', 25], ['slam', 15]],
};

export function basicAttack(weapon: WeaponType, roll: number) {
  let threshold = 0;
  for (const [pattern, weight] of BASIC_MIX[weapon]) {
    threshold += weight;
    if (roll * 100 < threshold) return { weapon, pattern };
  }
  return playerAttack(weapon);
}

export function basicMixLabel(weapon: WeaponType) {
  return BASIC_MIX[weapon].map(([pattern, weight]) => PATTERN_NAMES[pattern] + ' ' + weight + '%').join(' · ');
}

/** Sword Skills inherit the basic pattern unless the move changes it. */
const SKILL_PATTERNS: Record<string, AttackPattern> = {
  ...Object.fromEntries(TECHNIQUES.map(s => [s.id, s.pattern])),
  horizontal: 'sweep', horizontalSquare: 'sweep', rageSpike: 'thrust', sonicLeap: 'charge', vorpalStrike: 'thrust',
  daggerTwinFang: 'slash', daggerShadowCut: 'slash',
  maceDownswing: 'slam', maceQuake: 'slam', spearSweep: 'sweep', spearCharge: 'charge',
};

/** The pattern a technique (or, without one, the weapon's basic attack) delivers. */
export function swordSkillPattern(weapon: WeaponType, swordSkillId?: string): AttackPattern {
  return playerAttack(weapon, swordSkillId).pattern;
}

/** Labels for a monster's damage affinity (multiplier on damage it takes from a pattern). */
export function affinityBand(mult: number): 'resist' | 'normal' | 'weak' {
  return mult < 0.95 ? 'resist' : mult > 1.05 ? 'weak' : 'normal';
}

export function playerAttack(weapon: WeaponType, swordSkillId?: string) {
  const override = swordSkillId ? SKILL_PATTERNS[swordSkillId] : undefined;
  return { weapon, pattern: override ?? BASIC_PATTERNS[weapon] };
}

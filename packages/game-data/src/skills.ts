import { WEAPON_TYPES, type WeaponType } from '@aincrad/shared';

/** Equipment types point to slottable weapon skills. Keep the saved skill IDs stable. */
export const WEAPON_SKILLS = {
  oneHandedSword: { id: 'oneHandedSword', nameKo: '한손검', canon: true, canonRef: ['C11'] },
  rapier: { id: 'rapier', nameKo: '세검', canon: true, canonRef: ['C11'] },
  dagger: { id: 'dagger', nameKo: '단검', canon: false },
  mace: { id: 'mace', nameKo: '한손 둔기', canon: false },
  spear: { id: 'spear', nameKo: '양손창', canon: false },
} as const satisfies Record<WeaponType, { id: string; nameKo: string; canon: boolean; canonRef?: readonly string[] }>;

export type WeaponSkillId = (typeof WEAPON_SKILLS)[WeaponType]['id'];

export function weaponSkillFor(weapon: WeaponType): WeaponSkillId {
  return WEAPON_SKILLS[weapon].id;
}

export interface SwordSkillDef {
  weaponSkillId: WeaponSkillId;
  id: string;
  nameKo: string;
  nameEn: string;
  /** proficiency required (adaptation A08) */
  unlockAt: number;
  /** behavioural parameters used by hunting and future raid combat */
  hits: number;
  startupMs: number;
  postMotionDelayMs: number;
  reach: number;
  canonRef?: readonly string[];
  canon: boolean;
}

export interface SkillDef {
  id: string;
  nameKo: string;
  kind: 'weapon' | 'utility';
  weapon?: WeaponType;
  swordSkills: SwordSkillDef[];
  canonRef?: readonly string[];
  canon: boolean;
}

const ss = (
  weaponSkillId: WeaponSkillId, id: string, nameKo: string, nameEn: string, unlockAt: number,
  hits: number, startupMs: number, postMotionDelayMs: number, reach: number, canon: boolean, canonRef?: string[],
): SwordSkillDef => ({ weaponSkillId, id, nameKo, nameEn, unlockAt, hits, startupMs, postMotionDelayMs, reach, canon, ...(canonRef ? { canonRef } : {}) });

/** Individual techniques unlock under one weapon skill and never occupy a slot. */
export const SWORD_SKILLS: readonly SwordSkillDef[] = [
  // oneHandedSword
  ss('oneHandedSword', 'slant', '슬랜트', 'Slant', 0, 1, 350, 700, 1.6, true, ['C21']),
  ss('oneHandedSword', 'vertical', '버티컬', 'Vertical', 40, 1, 380, 750, 1.6, true, ['C21']),
  ss('oneHandedSword', 'horizontal', '호리즌탈', 'Horizontal', 80, 1, 380, 750, 1.8, true, ['C21']),
  ss('oneHandedSword', 'rageSpike', '레이지 스파이크', 'Rage Spike', 150, 1, 300, 900, 3.0, true, ['C21']),
  ss('oneHandedSword', 'sonicLeap', '소닉 리프', 'Sonic Leap', 220, 1, 420, 1000, 4.0, true, ['C21']),
  ss('oneHandedSword', 'verticalArc', '버티컬 아크', 'Vertical Arc', 320, 2, 450, 1100, 1.7, true, ['C21']),
  ss('oneHandedSword', 'horizontalSquare', '호리즌탈 스퀘어', 'Horizontal Square', 450, 4, 550, 1500, 1.9, true, ['C21']),
  ss('oneHandedSword', 'vorpalStrike', '보팔 스트라이크', 'Vorpal Strike', 600, 1, 700, 1800, 3.2, true, ['C21']),
  // rapier
  ss('rapier', 'linear', '리니어', 'Linear', 0, 1, 250, 550, 1.9, true, ['C22']),
  ss('rapier', 'rapierTwinThrust', '쌍섬', 'Twin Thrust', 60, 2, 320, 700, 1.9, false),
  ss('rapier', 'rapierRisingPierce', '상승 찌르기', 'Rising Pierce', 160, 1, 300, 800, 2.1, false),
  ss('rapier', 'rapierStarSplash', '스타 스플래시', 'Star Splash', 400, 8, 600, 1600, 2.0, true, ['C22']),
  // dagger
  ss('dagger', 'daggerVitalThrust', '급소 찌르기', 'Vital Thrust', 0, 1, 200, 450, 1.1, false),
  ss('dagger', 'daggerTwinFang', '쌍아 연격', 'Twin Fang', 70, 2, 260, 600, 1.1, false),
  ss('dagger', 'daggerShadowCut', '그림자 베기', 'Shadow Cut', 180, 1, 220, 700, 1.4, false),
  // mace
  ss('mace', 'maceDownswing', '내려치기', 'Downswing', 0, 1, 450, 850, 1.5, false),
  ss('mace', 'maceShatter', '파쇄 일격', 'Shatter', 90, 1, 550, 1000, 1.5, false),
  ss('mace', 'maceQuake', '지축 강타', 'Quake', 240, 1, 800, 1500, 2.4, false),
  // spear
  ss('spear', 'spearLineThrust', '일직선 찌르기', 'Line Thrust', 0, 1, 380, 750, 3.0, false),
  ss('spear', 'spearSweep', '회전 쓸기', 'Sweep', 80, 1, 500, 900, 2.6, false),
  ss('spear', 'spearCharge', '돌진창', 'Charge', 200, 1, 650, 1300, 5.0, false),
];

export function getSwordSkill(id: string): SwordSkillDef | undefined {
  return SWORD_SKILLS.find((s) => s.id === id);
}

/** Group techniques once for the proficiency engine and skill menus. */
export const SKILLS: Record<string, SkillDef> = {
  ...Object.fromEntries(WEAPON_TYPES.map((weapon) => {
    const skill = WEAPON_SKILLS[weapon];
    return [skill.id, {
      ...skill, kind: 'weapon', weapon,
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === skill.id).sort((a, b) => a.unlockAt - b.unlockAt),
    } satisfies SkillDef];
  })),
  searching: { id: 'searching', nameKo: '색적', kind: 'utility', swordSkills: [], canon: true, canonRef: ['C11'] },
  hiding: { id: 'hiding', nameKo: '은폐', kind: 'utility', swordSkills: [], canon: true, canonRef: ['C11'] },
};

export function getSkill(id: string): SkillDef | undefined {
  return Object.prototype.hasOwnProperty.call(SKILLS, id) ? SKILLS[id] : undefined;
}

export const STARTING_UTILITY_SKILLS = ['searching', 'hiding'] as const;

import type { WeaponType } from '@aincrad/shared';

export interface SwordSkillDef {
  id: string;
  nameKo: string;
  nameEn: string;
  /** proficiency required (adaptation A08) */
  unlockAt: number;
  /** behavioural parameters consumed by the combat engine (M4); not damage multipliers only */
  hits: number;
  startupMs: number;
  postMotionDelayMs: number;
  reach: number;
  canonRef?: string[];
  canon: boolean;
}

export interface SkillDef {
  id: string;
  nameKo: string;
  kind: 'weapon' | 'utility';
  weapon?: WeaponType;
  swordSkills: SwordSkillDef[];
  canonRef?: string[];
  canon: boolean;
}

const ss = (
  id: string, nameKo: string, nameEn: string, unlockAt: number,
  hits: number, startupMs: number, postMotionDelayMs: number, reach: number, canon: boolean, canonRef?: string[],
): SwordSkillDef => ({ id, nameKo, nameEn, unlockAt, hits, startupMs, postMotionDelayMs, reach, canon, ...(canonRef ? { canonRef } : {}) });

export const SKILLS: Record<string, SkillDef> = {
  oneHandedSword: {
    id: 'oneHandedSword', nameKo: '한손 직검', kind: 'weapon', weapon: 'oneHandedSword', canon: true, canonRef: ['C11'],
    swordSkills: [
      ss('slant', '슬랜트', 'Slant', 0, 1, 350, 700, 1.6, true, ['C21']),
      ss('vertical', '버티컬', 'Vertical', 40, 1, 380, 750, 1.6, true, ['C21']),
      ss('horizontal', '호리즌탈', 'Horizontal', 80, 1, 380, 750, 1.8, true, ['C21']),
      ss('rageSpike', '레이지 스파이크', 'Rage Spike', 150, 1, 300, 900, 3.0, true, ['C21']),
      ss('sonicLeap', '소닉 리프', 'Sonic Leap', 220, 1, 420, 1000, 4.0, true, ['C21']),
      ss('verticalArc', '버티컬 아크', 'Vertical Arc', 320, 2, 450, 1100, 1.7, true, ['C21']),
      ss('horizontalSquare', '호리즌탈 스퀘어', 'Horizontal Square', 450, 4, 550, 1500, 1.9, true, ['C21']),
      ss('vorpalStrike', '보팔 스트라이크', 'Vorpal Strike', 600, 1, 700, 1800, 3.2, true, ['C21']),
    ],
  },
  rapier: {
    id: 'rapier', nameKo: '세검', kind: 'weapon', weapon: 'rapier', canon: true, canonRef: ['C11'],
    swordSkills: [
      ss('linear', '리니어', 'Linear', 0, 1, 250, 550, 1.9, true, ['C22']),
      ss('rapierTwinThrust', '쌍섬', 'Twin Thrust', 60, 2, 320, 700, 1.9, false),
      ss('rapierRisingPierce', '상승 찌르기', 'Rising Pierce', 160, 1, 300, 800, 2.1, false),
      ss('rapierStarSplash', '스타 스플래시', 'Star Splash', 400, 8, 600, 1600, 2.0, true, ['C22']),
    ],
  },
  dagger: {
    id: 'dagger', nameKo: '단검', kind: 'weapon', weapon: 'dagger', canon: false,
    swordSkills: [
      ss('daggerVitalThrust', '급소 찌르기', 'Vital Thrust', 0, 1, 200, 450, 1.1, false),
      ss('daggerTwinFang', '쌍아 연격', 'Twin Fang', 70, 2, 260, 600, 1.1, false),
      ss('daggerShadowCut', '그림자 베기', 'Shadow Cut', 180, 1, 220, 700, 1.4, false),
    ],
  },
  mace: {
    id: 'mace', nameKo: '둔기', kind: 'weapon', weapon: 'mace', canon: false,
    swordSkills: [
      ss('maceDownswing', '내려치기', 'Downswing', 0, 1, 450, 850, 1.5, false),
      ss('maceShatter', '파쇄 일격', 'Shatter', 90, 1, 550, 1000, 1.5, false),
      ss('maceQuake', '지축 강타', 'Quake', 240, 1, 800, 1500, 2.4, false),
    ],
  },
  spear: {
    id: 'spear', nameKo: '양손창', kind: 'weapon', weapon: 'spear', canon: false,
    swordSkills: [
      ss('spearLineThrust', '일직선 찌르기', 'Line Thrust', 0, 1, 380, 750, 3.0, false),
      ss('spearSweep', '회전 쓸기', 'Sweep', 80, 1, 500, 900, 2.6, false),
      ss('spearCharge', '돌진창', 'Charge', 200, 1, 650, 1300, 5.0, false),
    ],
  },
  searching: { id: 'searching', nameKo: '색적', kind: 'utility', swordSkills: [], canon: true, canonRef: ['C11'] },
  hiding: { id: 'hiding', nameKo: '은폐', kind: 'utility', swordSkills: [], canon: true, canonRef: ['C11'] },
};

export function getSkill(id: string): SkillDef | undefined {
  return Object.prototype.hasOwnProperty.call(SKILLS, id) ? SKILLS[id] : undefined;
}

export const STARTING_UTILITY_SKILLS = ['searching', 'hiding'] as const;

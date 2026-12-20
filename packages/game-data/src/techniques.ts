import type { AttackPattern } from './attacks.ts';
import type { SwordSkillDef, SwordSkillEffect, WeaponSkillId } from './skills.ts';

/** Original techniques. Times are final milliseconds. The template supplies the
 * movement corridor, independent of the pattern used for damage and learning. */
export interface Technique extends SwordSkillDef {
  pattern: AttackPattern;
  template: string;
}

const move = (weaponSkillId: WeaponSkillId, id: string, nameKo: string, nameEn: string,
  unlockAt: number, hits: number, power: number, startupMs: number, postMotionDelayMs: number,
  reach: number, pattern: AttackPattern, template: string, effect: SwordSkillEffect): Technique =>
  ({ weaponSkillId, id, nameKo, nameEn, unlockAt, hits, power, startupMs, postMotionDelayMs, reach,
    pattern, template, effect, canon: false });

export const TECHNIQUES: readonly Technique[] = [
  // oneHandedSword
  move('oneHandedSword', 'swordBind', '칼등 받기', 'Spine Catch', 275, 1, 1.85, 375, 740, 1.55,
    'strike', 'vertical', { kind: 'guardStance', pct: 0.55 }),
  move('oneHandedSword', 'swordCrosswind', '바람 가르기', 'Crosswind', 715, 3, 3.8, 530, 1210, 2.1,
    'sweep', 'horizontalSquare', { kind: 'quickSwitch', ms: 600 }),
  move('oneHandedSword', 'swordBeacon', '봉화 올리기', 'Beacon Rise', 855, 2, 3.35, 470, 1100, 2.8,
    'charge', 'sonicLeap', { kind: 'taunt', hate: 44 }),
  move('oneHandedSword', 'swordHorizon', '낙조 육연참', 'Duskfall Six', 990, 6, 6.65, 860, 2110, 2.1,
    'slash', 'slant', { kind: 'armorBreak', pct: 0.32, ms: 4800 }),
  // rapier
  move('rapier', 'rapierFeint', '흘림 찌르기', 'Slip Point', 265, 1, 1.65, 240, 525, 1.8,
    'thrust', 'linear', { kind: 'evade', pct: 0.16, ms: 1600 }),
  move('rapier', 'rapierThread', '실 꿰기', 'Thread the Eye', 350, 1, 2.95, 520, 1100, 2.5,
    'thrust', 'vorpalStrike', { kind: 'pierce', pct: 0.58 }),
  move('rapier', 'rapierRake', '손목 긋기', 'Wrist Rake', 505, 2, 2.5, 355, 760, 1.6,
    'slash', 'daggerTwinFang', { kind: 'bleed', pct: 0.3, ms: 3000 }),
  move('rapier', 'rapierRelay', '잔광 교차', 'Afterglow Relay', 605, 3, 3.25, 410, 1070, 2.0,
    'thrust', 'rapierTwinThrust', { kind: 'quickSwitch', ms: 520 }),
  move('rapier', 'rapierArrow', '은빛 쇄도', 'Silver Rush', 705, 1, 3.25, 420, 1360, 4.1,
    'charge', 'rageSpike', { kind: 'opener', pct: 0.55 }),
  move('rapier', 'rapierRosette', '장미 궤적', 'Rosette', 805, 5, 4.45, 585, 1530, 1.9,
    'sweep', 'horizontalSquare', { kind: 'vanish', pct: 0.45 }),
  move('rapier', 'rapierBore', '나선 관통', 'Helix Bore', 905, 2, 4.25, 720, 1540, 2.6,
    'thrust', 'rapierTwinThrust', { kind: 'pierce', pct: 0.72 }),
  move('rapier', 'rapierRain', '소나기 십연격', 'Needle Rain', 990, 10, 7.5, 930, 2460, 2.25,
    'thrust', 'rapierStarSplash', { kind: 'evade', pct: 0.18, ms: 3200 }),
  // dagger
  move('dagger', 'daggerSlip', '비껴 베기', 'Slip Cut', 260, 1, 1.45, 200, 430, 1.2,
    'slash', 'daggerShadowCut', { kind: 'evade', pct: 0.15, ms: 1300 }),
  move('dagger', 'daggerLatch', '갈고리 찌르기', 'Hook Point', 345, 1, 1.95, 295, 625, 1.25,
    'thrust', 'daggerVitalThrust', { kind: 'armorBreak', pct: 0.18, ms: 3000 }),
  move('dagger', 'daggerPounce', '살쾡이 도약', 'Lynx Pounce', 425, 2, 2.65, 365, 890, 2.9,
    'charge', 'sonicLeap', { kind: 'opener', pct: 0.48 }),
  move('dagger', 'daggerHandoff', '엇갈린 발끝', 'Passing Step', 525, 2, 2.25, 245, 780, 1.3,
    'slash', 'daggerTwinFang', { kind: 'quickSwitch', ms: 440 }),
  move('dagger', 'daggerSeam', '이음새 파고들기', 'Seam Splitter', 620, 1, 2.8, 410, 910, 1.1,
    'thrust', 'daggerVitalThrust', { kind: 'pierce', pct: 0.65 }),
  move('dagger', 'daggerBriar', '가시 삼연격', 'Briar Knot', 710, 3, 3.15, 390, 1060, 1.3,
    'slash', 'daggerTwinFang', { kind: 'bleed', pct: 0.52, ms: 4800 }),
  move('dagger', 'daggerVeil', '안개 회전베기', 'Mist Wheel', 810, 3, 3.35, 480, 990, 1.65,
    'sweep', 'horizontal', { kind: 'vanish', pct: 0.68 }),
  move('dagger', 'daggerKnell', '침묵의 자루치기', 'Silent Knell', 910, 1, 2.25, 310, 840, 1.05,
    'strike', 'maceShatter', { kind: 'crush' }),
  move('dagger', 'daggerEclipse', '월식 칠연격', 'Eclipse Seven', 990, 7, 5.35, 610, 1750, 1.35,
    'thrust', 'rapierStarSplash', { kind: 'bleed', pct: 0.45, ms: 5200 }),
  // mace
  move('mace', 'maceKnock', '방패 두드리기', 'Shield Knock', 280, 1, 1.95, 395, 810, 1.45,
    'strike', 'maceShatter', { kind: 'taunt', hate: 32 }),
  move('mace', 'maceBrace', '버팀 내려치기', 'Braced Hammer', 370, 1, 2.25, 465, 900, 1.55,
    'slam', 'maceDownswing', { kind: 'guardStance', pct: 0.58 }),
  move('mace', 'maceWheel', '바퀴 휘두르기', 'Wheel Swing', 460, 1, 3.25, 645, 1310, 2.25,
    'sweep', 'horizontal', { kind: 'stagger', ms: 660 }),
  move('mace', 'maceRivet', '쐐기 두들기기', 'Rivet Driver', 545, 2, 3.45, 635, 1350, 1.6,
    'strike', 'maceShatter', { kind: 'armorBreak', pct: 0.36, ms: 5000 }),
  move('mace', 'maceRam', '성문 돌파', 'Gate Ram', 635, 1, 3.65, 710, 1490, 3.45,
    'charge', 'rageSpike', { kind: 'opener', pct: 0.45 }),
  move('mace', 'maceBell', '종탑 반동', 'Bell Rebound', 725, 2, 3.35, 540, 1260, 1.7,
    'slam', 'maceDownswing', { kind: 'quickSwitch', ms: 670 }),
  move('mace', 'maceFault', '단층 분쇄', 'Fault Splitter', 815, 1, 4.45, 955, 1810, 1.85,
    'slam', 'maceQuake', { kind: 'crush' }),
  move('mace', 'maceAnchor', '닻 휘돌리기', 'Anchor Turn', 910, 2, 4.65, 830, 1850, 2.5,
    'sweep', 'spearSweep', { kind: 'taunt', hate: 65 }),
  move('mace', 'maceAvalanche', '산사태 삼연타', 'Avalanche', 990, 3, 6.25, 1140, 2370, 2.0,
    'slam', 'maceQuake', { kind: 'armorBreak', pct: 0.45, ms: 6000 }),
  // spear
  move('spear', 'spearButt', '창미 올려치기', 'Haft Lift', 270, 1, 1.85, 335, 720, 1.6,
    'strike', 'maceDownswing', { kind: 'stagger', ms: 420 }),
  move('spear', 'spearFork', '갈래 찌르기', 'Forked Point', 355, 2, 2.95, 470, 960, 3.1,
    'thrust', 'spearLineThrust', { kind: 'pierce', pct: 0.38 }),
  move('spear', 'spearWall', '방진 버티기', 'Pike Wall', 440, 1, 2.25, 410, 1160, 3.35,
    'thrust', 'spearLineThrust', { kind: 'guardStance', pct: 0.72 }),
  move('spear', 'spearHook', '갈고리 걷기', 'Hook Sweep', 530, 1, 2.7, 560, 1150, 2.8,
    'sweep', 'horizontal', { kind: 'armorBreak', pct: 0.28, ms: 4400 }),
  move('spear', 'spearRelay', '교대 찌르기', 'Passing Lance', 625, 2, 3.3, 490, 1260, 3.45,
    'thrust', 'spearLineThrust', { kind: 'quickSwitch', ms: 690 }),
  move('spear', 'spearVault', '장대 뛰어찍기', 'Vaulting Drop', 715, 1, 3.85, 775, 1640, 4.25,
    'slam', 'sonicLeap', { kind: 'crush' }),
  move('spear', 'spearVortex', '소용돌이 삼연격', 'Vortex Three', 805, 3, 4.65, 820, 1610, 3.1,
    'sweep', 'spearSweep', { kind: 'taunt', hate: 52 }),
  move('spear', 'spearComet', '유성 돌파', 'Comet Rush', 905, 1, 4.75, 845, 2130, 5.65,
    'charge', 'spearCharge', { kind: 'opener', pct: 0.56 }),
  move('spear', 'spearTorrent', '격류 오연창', 'Torrent Five', 990, 5, 6.2, 870, 2130, 3.6,
    'thrust', 'spearLineThrust', { kind: 'pierce', pct: 0.5 }),
];

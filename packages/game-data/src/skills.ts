import { LIFE, RECIPES } from './life.ts';
import { TECHNIQUES } from './techniques.ts';
import { ACTIVE_ABILITY_IDS, WEAPON_TYPES, type WeaponType } from '@aincrad/shared';

/** Equipment types point to slottable weapon skills. Keep the saved skill IDs stable. */
export const WEAPON_SKILLS = {
  oneHandedSword: { id: 'oneHandedSword', nameKo: '한손검', canon: true, canonRef: ['C11'] },
  rapier: { id: 'rapier', nameKo: '세검', canon: true, canonRef: ['C11'] },
  dagger: { id: 'dagger', nameKo: '단검', canon: false },
  mace: { id: 'mace', nameKo: '한손 둔기', canon: false },
  spear: { id: 'spear', nameKo: '양손창', canon: false },
  greatsword: { id: 'greatsword', nameKo: '양손검', canon: false },
  scythe: { id: 'scythe', nameKo: '대낫', canon: false },
  battleAxe: { id: 'battleAxe', nameKo: '양손도끼', canon: false },
  curvedSword: { id: 'curvedSword', nameKo: '한손곡도', canon: false },
  katana: { id: 'katana', nameKo: '카타나', canon: false },
} as const satisfies Record<WeaponType, { id: string; nameKo: string; canon: boolean; canonRef?: readonly string[] }>;

export type WeaponSkillId = (typeof WEAPON_SKILLS)[WeaponType]['id'];

export function weaponSkillFor(weapon: WeaponType): WeaponSkillId {
  return WEAPON_SKILLS[weapon].id;
}

/**
 * What a technique does besides damage (adaptation A32, original): each weapon's techniques lean one way — swords
 * control the fight and hand over cleanly, rapiers find weak points, daggers bleed and slip away, maces break guards
 * and stun, spears strike first and from afar. Fractions: 0.3 = 30 %.
 */
export type SwordSkillEffect =
  /** the monster's next blow comes this much later (pushed back mid-wind-up) */
  | { kind: 'stagger'; ms: number }
  /** the monster's defence is lowered for everyone for a while */
  | { kind: 'armorBreak'; pct: number; ms: number }
  /** a share of the technique's damage again, spread over `ms` */
  | { kind: 'bleed'; pct: number; ms: number }
  /** ignores part of the monster's defence */
  | { kind: 'pierce'; pct: number }
  /** better evasion for a while after it lands */
  | { kind: 'evade'; pct: number; ms: number }
  /** draws extra hate */
  | { kind: 'taunt'; hate: number }
  /** sheds a share of the user's hate */
  | { kind: 'vanish'; pct: number }
  /** breaks off even a heavy wind-up that cannot normally be broken */
  | { kind: 'crush' }
  /** a Switch called by it shortens the user's post-motion by `ms` */
  | { kind: 'quickSwitch'; ms: number }
  /** more damage as the user's first attack of a fight */
  | { kind: 'opener'; pct: number }
  /** counter-hits taken during its post-motion are reduced */
  | { kind: 'guardStance'; pct: number };

export interface SwordSkillDef {
  weaponSkillId: WeaponSkillId;
  id: string;
  nameKo: string;
  nameEn: string;
  /** proficiency required (adaptation A08) */
  unlockAt: number;
  /** behavioural parameters used by hunting and raid combat */
  hits: number;
  /**
   * Total damage of the whole technique as a multiple of one basic attack, split evenly over its hits (each hit is
   * reduced by the target's defence separately, so many light hits suit soft targets and one heavy hit suits armour).
   * Longer commitments are more efficient per second but leave the user exposed longer (adaptation A28).
   */
  power: number;
  startupMs: number;
  postMotionDelayMs: number;
  reach: number;
  effect: SwordSkillEffect;
  canonRef?: readonly string[];
  canon: boolean;
}

export interface SkillDef {
  id: string;
  nameKo: string;
  kind: 'weapon' | 'utility' | 'life';
  slotCost: 0 | 1;
  weapon?: WeaponType;
  swordSkills: SwordSkillDef[];
  canonRef?: readonly string[];
  canon: boolean;
}

const ss = (
  weaponSkillId: WeaponSkillId, id: string, nameKo: string, nameEn: string, unlockAt: number,
  hits: number, power: number, startupMs: number, postMotionDelayMs: number, reach: number, canon: boolean, canonRef?: string[],
): SwordSkillDef => ({
  weaponSkillId, id, nameKo, nameEn, unlockAt, hits, power,
  // All consumers (training, planners, field and tactical snapshots) see the same base timing.
  startupMs: Math.round(startupMs * 1.5 / 10) * 10,
  postMotionDelayMs: Math.round(postMotionDelayMs * 1.35 / 10) * 10,
  reach, effect: EFFECTS[id]!, canon, ...(canonRef ? { canonRef } : {}),
});

const EFFECTS: Record<string, SwordSkillEffect> = {
  slant: { kind: 'stagger', ms: 250 },
  vertical: { kind: 'quickSwitch', ms: 300 },
  horizontal: { kind: 'taunt', hate: 16 },
  rageSpike: { kind: 'opener', pct: 0.4 },
  sonicLeap: { kind: 'stagger', ms: 450 },
  verticalArc: { kind: 'quickSwitch', ms: 450 },
  horizontalSquare: { kind: 'armorBreak', pct: 0.2, ms: 4000 },
  vorpalStrike: { kind: 'pierce', pct: 0.5 },
  linear: { kind: 'pierce', pct: 0.3 },
  rapierTwinThrust: { kind: 'evade', pct: 0.1, ms: 1500 },
  rapierRisingPierce: { kind: 'stagger', ms: 300 },
  rapierStarSplash: { kind: 'pierce', pct: 0.4 },
  daggerVitalThrust: { kind: 'bleed', pct: 0.3, ms: 3000 },
  daggerTwinFang: { kind: 'bleed', pct: 0.4, ms: 3000 },
  daggerShadowCut: { kind: 'vanish', pct: 0.4 },
  maceDownswing: { kind: 'armorBreak', pct: 0.25, ms: 4000 },
  maceShatter: { kind: 'crush' },
  maceQuake: { kind: 'stagger', ms: 800 },
  spearLineThrust: { kind: 'guardStance', pct: 0.5 },
  spearSweep: { kind: 'stagger', ms: 400 },
  spearCharge: { kind: 'opener', pct: 0.5 },
};

/** Individual techniques unlock under one weapon skill and never occupy a slot. */
export const SWORD_SKILLS: readonly SwordSkillDef[] = [
  // oneHandedSword
  ss('oneHandedSword', 'slant', '슬랜트', 'Slant', 0, 1, 1.9, 350, 700, 1.6, true, ['C21']),
  ss('oneHandedSword', 'vertical', '버티컬', 'Vertical', 40, 1, 2.1, 380, 750, 1.6, true, ['C21']),
  ss('oneHandedSword', 'horizontal', '호리즌탈', 'Horizontal', 80, 1, 2.0, 380, 750, 1.8, true, ['C21']),
  ss('oneHandedSword', 'rageSpike', '레이지 스파이크', 'Rage Spike', 150, 1, 2.0, 300, 900, 3.0, true, ['C21']),
  ss('oneHandedSword', 'sonicLeap', '소닉 리프', 'Sonic Leap', 220, 1, 2.4, 420, 1000, 4.0, true, ['C21']),
  ss('oneHandedSword', 'verticalArc', '버티컬 아크', 'Vertical Arc', 320, 2, 3.0, 450, 1100, 1.7, true, ['C21']),
  ss('oneHandedSword', 'horizontalSquare', '호리즌탈 스퀘어', 'Horizontal Square', 450, 4, 4.2, 550, 1500, 1.9, true, ['C21']),
  ss('oneHandedSword', 'vorpalStrike', '보팔 스트라이크', 'Vorpal Strike', 600, 1, 4.6, 700, 1800, 3.2, true, ['C21']),
  // rapier
  ss('rapier', 'linear', '리니어', 'Linear', 0, 1, 1.8, 250, 550, 1.9, true, ['C22']),
  ss('rapier', 'rapierTwinThrust', '듀엣', 'Duet', 60, 2, 2.6, 320, 700, 1.9, false),
  ss('rapier', 'rapierRisingPierce', '업비트', 'Upbeat', 160, 1, 2.4, 300, 800, 2.1, false),
  ss('rapier', 'rapierStarSplash', '스타 스플래시', 'Star Splash', 400, 8, 6.0, 600, 1600, 2.0, true, ['C22']),
  // dagger
  ss('dagger', 'daggerVitalThrust', '스팅', 'Sting', 0, 1, 1.6, 200, 450, 1.1, false),
  ss('dagger', 'daggerTwinFang', '바이퍼 키스', 'Viper Kiss', 70, 2, 2.3, 260, 600, 1.1, false),
  ss('dagger', 'daggerShadowCut', '페이드 아웃', 'Fade Out', 180, 1, 2.0, 220, 700, 1.4, false),
  // mace
  ss('mace', 'maceDownswing', '퍼스트 넬', 'First Knell', 0, 1, 2.1, 450, 850, 1.5, false),
  ss('mace', 'maceShatter', '브리치', 'Breach', 90, 1, 2.6, 550, 1000, 1.5, false),
  ss('mace', 'maceQuake', '애프터쇼크', 'Aftershock', 240, 1, 3.6, 800, 1500, 2.4, false),
  // spear
  ss('spear', 'spearLineThrust', '폴라리스', 'Polaris', 0, 1, 2.0, 380, 750, 3.0, false),
  ss('spear', 'spearSweep', '오비트', 'Orbit', 80, 1, 2.2, 500, 900, 2.6, false),
  ss('spear', 'spearCharge', '코멧', 'Comet', 200, 1, 3.0, 650, 1300, 5.0, false),
  ...TECHNIQUES,
];

export function getSwordSkill(id: string): SwordSkillDef | undefined {
  return SWORD_SKILLS.find((s) => s.id === id);
}

/** Group techniques once for the proficiency engine and skill menus. */
export const SKILLS: Record<string, SkillDef> = {
  ...Object.fromEntries(WEAPON_TYPES.map((weapon) => {
    const skill = WEAPON_SKILLS[weapon];
    return [skill.id, {
      ...skill, kind: 'weapon', slotCost: 1, weapon,
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === skill.id).sort((a, b) => a.unlockAt - b.unlockAt),
    } satisfies SkillDef];
  })),
  ...Object.fromEntries(LIFE.map(({ id, name }) => [id, {
    id, nameKo: name, kind: 'life', slotCost: 1, canon: false, swordSkills: [],
  } satisfies SkillDef])),
  searching: { id: 'searching', nameKo: '색적', kind: 'utility', slotCost: 1, swordSkills: [], canon: true, canonRef: ['C11'] },
  hiding: { id: 'hiding', nameKo: '은폐', kind: 'utility', slotCost: 1, swordSkills: [], canon: true, canonRef: ['C11'] },
  /** taught by nobody in a town (A69) */
  martialArts: { id: 'martialArts', nameKo: '체술', kind: 'utility', slotCost: 1, swordSkills: [], canon: true, canonRef: ['C42'] },
};

export function getSkill(id: string): SkillDef | undefined {
  return Object.prototype.hasOwnProperty.call(SKILLS, id) ? SKILLS[id] : undefined;
}

export const STARTING_UTILITY_SKILLS = ['searching', 'hiding'] as const;

/** Only learned root skills can occupy a slot. Children inherit access, not a second slot.
 * Automatic practice abilities live in familiarity, never in character_skills. */
export type SkillSlotRule =
  | { mode: 'equipped'; cost: 1 }
  | { mode: 'automatic'; cost: 0 }
  | { mode: 'inherited'; cost: 0; parent: string; unlockAt: number };

const rules = new Map<string, SkillSlotRule>();
function register(id: string, rule: SkillSlotRule) {
  if (rules.has(id)) throw new Error('Ambiguous skill id: ' + id);
  if (rule.mode === 'inherited' && !getSkill(rule.parent)) throw new Error('Missing parent: ' + rule.parent);
  rules.set(id, rule);
}
for (const s of Object.values(SKILLS)) {
  register(s.id, s.slotCost === 1 ? { mode: 'equipped', cost: 1 } : { mode: 'automatic', cost: 0 });
}
for (const s of SWORD_SKILLS) register(s.id, { mode: 'inherited', cost: 0, parent: s.weaponSkillId, unlockAt: s.unlockAt });
for (const r of RECIPES) register(r.id, { mode: 'inherited', cost: 0, parent: r.skill, unlockAt: r.need });
for (const id of ACTIVE_ABILITY_IDS) register(id, { mode: 'automatic', cost: 0 });

export function skillSlotRule(id: string): Readonly<SkillSlotRule> | undefined {
  return rules.get(id);
}

type LearnedSkill = { skillId: string; slot: number | null; proficiency: number };

export function occupiesSlot(row: LearnedSkill): boolean {
  return skillSlotRule(row.skillId)?.mode === 'equipped' && row.slot !== null && Number.isInteger(row.slot) && row.slot >= 0;
}

export function usedSkillSlots(rows: readonly LearnedSkill[]): Set<number> {
  return new Set(rows.filter(occupiesSlot).map(row => row.slot!));
}

/** The caller supplies a learned skill row, never a client-provided child or mastery value. */
export function activeSkill(row: LearnedSkill): boolean {
  return !!getSkill(row.skillId) && (skillSlotRule(row.skillId)?.mode === 'automatic' || occupiesSlot(row));
}

export function canUseChild(row: LearnedSkill, childId: string): boolean {
  const rule = skillSlotRule(childId);
  return rule?.mode === 'inherited' && rule.parent === row.skillId && activeSkill(row) && row.proficiency >= rule.unlockAt;
}

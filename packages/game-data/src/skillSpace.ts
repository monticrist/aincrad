import { TECHNIQUES } from './techniques.ts';
/**
 * combat-1.8: the space a Sword Skill needs to be performed, per technique. Game design hypotheses for review, not SAO canon or measured motion: they are starting values to
 * be checked against the rendered motion and the raid lab (docs/combat/SWORD_SKILL_ASSAULT.md).
 *
 * The space needed to perform a technique is not its damage hitbox:
 *   - `lateral`: half-width (m, per side) of the corridor the weapon and arms sweep between the body and the target.
 *     A thrust needs little, a horizontal slash much, a rotation the whole circle.
 *   - `rear`: room behind the body for the draw-back of the pre-motion (m from the body centre).
 *   - `blade`: half-width of the blade's own path (weapon-to-weapon interference). A thrust's blade travels a thin line;
 *     a slash's blade crosses its whole corridor.
 *   - `arcDeg`: angle the blade crosses (slashes; 360 = a rotation). 0 for a straight motion.
 *   - `preFrac`: share of the authored startup spent in the pre-motion (the visible preparation); the rest is the
 *     committed execution, lunge included, up to the first impact. Startup totals stay the authored ones.
 *   - `armedMs`: how long the prepared stance can be held before it lapses.
 * The lunge distance is not redefined here: it stays the authored one (skill reach beyond weapon contact, combatFlow).
 */
export type SkillMotionKind =
  | 'thrust' | 'horizontal' | 'vertical' | 'diagonal' | 'rotation'
  | 'lungeThrust' | 'lungeSlash';

export interface SkillSpaceDef {
  motion: SkillMotionKind;
  /** several hits or stages (the corridor is held until the last one) */
  multi?: boolean;
  lateral: number;
  rear: number;
  blade: number;
  arcDeg: number;
  preFrac: number;
  armedMs: number;
}

const sp = (motion: SkillMotionKind, lateral: number, rear: number, blade: number, arcDeg: number, preFrac: number, armedMs: number, multi = false): SkillSpaceDef =>
  ({ motion, lateral, rear, blade, arcDeg, preFrac, armedMs, ...(multi ? { multi } : {}) });

const BASE_SPACE: Readonly<Record<string, SkillSpaceDef>> = {
  // one-handed sword
  slant: sp('diagonal', 0.9, 0.45, 0.9, 90, 0.55, 1800),
  vertical: sp('vertical', 0.5, 0.45, 0.5, 0, 0.55, 1800),
  horizontal: sp('horizontal', 1.3, 0.45, 1.3, 140, 0.55, 1600),
  rageSpike: sp('lungeThrust', 0.8, 0.5, 0.12, 0, 0.5, 1500),
  sonicLeap: sp('lungeSlash', 0.9, 0.55, 0.9, 70, 0.5, 1400),
  verticalArc: sp('vertical', 0.6, 0.5, 0.6, 0, 0.55, 1500, true),
  horizontalSquare: sp('horizontal', 1.8, 0.55, 1.8, 160, 0.55, 1300, true),
  vorpalStrike: sp('lungeThrust', 0.55, 0.6, 0.12, 0, 0.5, 1300),
  // rapier
  linear: sp('thrust', 0.3, 0.45, 0.06, 0, 0.5, 2000),
  rapierTwinThrust: sp('thrust', 0.3, 0.45, 0.06, 0, 0.5, 1800, true),
  rapierRisingPierce: sp('thrust', 0.35, 0.45, 0.08, 0, 0.5, 1800),
  rapierStarSplash: sp('thrust', 0.55, 0.5, 0.2, 0, 0.55, 1400, true),
  // dagger
  daggerVitalThrust: sp('thrust', 0.3, 0.35, 0.05, 0, 0.5, 2000),
  daggerTwinFang: sp('diagonal', 0.6, 0.35, 0.6, 80, 0.5, 1800, true),
  daggerShadowCut: sp('diagonal', 0.7, 0.35, 0.7, 90, 0.5, 1800),
  // mace
  maceDownswing: sp('vertical', 0.6, 0.6, 0.6, 0, 0.6, 1600),
  maceShatter: sp('vertical', 0.65, 0.65, 0.65, 0, 0.6, 1500),
  maceQuake: sp('vertical', 1.2, 0.7, 1.2, 0, 0.6, 1300),
  // spear
  spearLineThrust: sp('thrust', 0.4, 1.15, 0.08, 0, 0.5, 1800),
  spearSweep: sp('rotation', 2.0, 1.4, 2.0, 360, 0.55, 1300),
  spearCharge: sp('lungeThrust', 0.45, 1.15, 0.1, 0, 0.5, 1400),
};

const SWING_SCALE: Partial<Record<typeof TECHNIQUES[number]['weaponSkillId'], number>> = {
  dagger: 0.85, mace: 1.12, greatsword: 1.32, scythe: 1.48, battleAxe: 1.24, curvedSword: 1.08, katana: 1.05,
};

export const SKILL_SPACE: Readonly<Record<string, SkillSpaceDef>> = {
  ...BASE_SPACE,
  ...Object.fromEntries(TECHNIQUES.map(s => {
    const base = BASE_SPACE[s.template]!;
    const scale = SWING_SCALE[s.weaponSkillId] ?? 1;
    const rear = s.weaponSkillId === 'spear' ? Math.max(1.05, base.rear) : base.rear * scale;
    return [s.id, { ...base, lateral: base.lateral * scale, blade: base.blade * scale, rear, multi: s.hits > 1 }];
  })),
};

/** The space of an existing technique (a neutral cut for an unknown id). */
export function skillSpace(id: string): SkillSpaceDef {
  return SKILL_SPACE[id] ?? sp('diagonal', 0.9, 0.45, 0.9, 90, 0.55, 1500);
}

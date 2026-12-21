import { TECHNIQUES, skillSpace } from '@aincrad/game-data';

/**
 * R1.7 follow-up: provisional combat-measure data, NOT active in any rules version.
 * Distances are metres from the actor centre to the target's body surface.
 * Width is FULL lateral width, not a radius; rear is measured from actor centre.
 * All values are design hypotheses, not SAO canon or measured fencing dimensions.
 * Move these into the canonical game-data balance/skill definitions when integrating.
 */
export type MeasureWeapon = import('@aincrad/shared').WeaponType;
export type MeasureStyle = 'cut' | 'thrust' | 'overhead' | 'sweep' | 'leap' | 'charge';
export interface Band { min: number; max: number }
export interface MeasureProfile {
  direct: Band;
  ready: Band;
  exit: Band;
  minWidth: number;
  noviceWidth: number;
  minRear: number;
  noviceRear: number;
  style: MeasureStyle;
}
export const MEASURE_PROFILES: Readonly<Record<MeasureWeapon, MeasureProfile>> = {
  dagger: { direct: {min: .6, max: 1}, ready: {min: 1.8, max: 2.8}, exit: {min: 1.2, max: 1.8}, minWidth: .85, noviceWidth: 1.5, minRear: .35, noviceRear: .65, style: 'cut' },
  oneHandedSword: { direct: {min: 1, max: 1.6}, ready: {min: 2.5, max: 3.5}, exit: {min: 1, max: 1.6}, minWidth: 1.35, noviceWidth: 2.5, minRear: .45, noviceRear: .9, style: 'cut' },
  rapier: { direct: {min: 1.2, max: 1.9}, ready: {min: 2.5, max: 3.8}, exit: {min: 1.2, max: 1.8}, minWidth: .95, noviceWidth: 1.7, minRear: .45, noviceRear: .8, style: 'thrust' },
  mace: { direct: {min: .9, max: 1.5}, ready: {min: 2.2, max: 3.2}, exit: {min: .8, max: 1.4}, minWidth: 1.45, noviceWidth: 2.6, minRear: .6, noviceRear: 1, style: 'overhead' },
  spear: { direct: {min: 1.8, max: 2.8}, ready: {min: 3.5, max: 4.8}, exit: {min: .8, max: 1.5}, minWidth: 1.05, noviceWidth: 1.8, minRear: 1.15, noviceRear: 1.7, style: 'thrust' },
  greatsword: { direct: {min: 1.16, max: 2.1}, ready: {min: 3.1, max: 4.1}, exit: {min: 1, max: 1.6}, minWidth: 1.9, noviceWidth: 3.04, minRear: 0.85, noviceRear: 1.36, style: 'cut' },
  scythe: { direct: {min: 1.32, max: 2.4}, ready: {min: 3.4, max: 4.4}, exit: {min: 1, max: 1.6}, minWidth: 2.6, noviceWidth: 4.16, minRear: 1, noviceRear: 1.6, style: 'sweep' },
  battleAxe: { direct: {min: 1.07, max: 1.95}, ready: {min: 2.95, max: 3.95}, exit: {min: 1, max: 1.6}, minWidth: 1.7, noviceWidth: 2.72, minRear: 0.8, noviceRear: 1.28, style: 'overhead' },
  curvedSword: { direct: {min: 0.91, max: 1.65}, ready: {min: 2.65, max: 3.65}, exit: {min: 1, max: 1.6}, minWidth: 1.5, noviceWidth: 2.4, minRear: 0.48, noviceRear: 0.77, style: 'cut' },
  katana: { direct: {min: 0.99, max: 1.8}, ready: {min: 2.8, max: 3.8}, exit: {min: 1, max: 1.6}, minWidth: 1.4, noviceWidth: 2.24, minRear: 0.5, noviceRear: 0.8, style: 'cut' },
};
type SkillOverride = Partial<Pick<MeasureProfile,'style'|'minWidth'|'noviceWidth'|'minRear'|'noviceRear'>> & { weapon: MeasureWeapon };
function techniqueMeasure(s: typeof TECHNIQUES[number]): SkillOverride {
  const { lateral, rear } = skillSpace(s.id);
  const style = { slash: 'cut', thrust: 'thrust', slam: 'overhead', strike: 'cut', charge: 'charge',
    sweep: 'sweep', bite: 'cut', spray: 'sweep' } as const;
  const minWidth = Math.max(0.85, lateral * 2);
  return { weapon: s.weaponSkillId, style: style[s.pattern], minWidth, noviceWidth: minWidth * 1.6,
    minRear: rear, noviceRear: rear * 1.5 };
}
export const MEASURE_SKILLS: Readonly<Record<string, SkillOverride>> = {
  ...Object.fromEntries(TECHNIQUES.map(s => [s.id, techniqueMeasure(s)])),
  slant: {weapon:'oneHandedSword',style:'cut'},
  vertical: {weapon:'oneHandedSword',style:'overhead',minWidth:1.05,noviceWidth:1.9},
  horizontal: {weapon:'oneHandedSword',style:'sweep',minWidth:1.8,noviceWidth:2.9},
  rageSpike: {weapon:'oneHandedSword',style:'charge',minWidth:1.05,noviceWidth:1.8},
  sonicLeap: {weapon:'oneHandedSword',style:'leap',minWidth:1.2,noviceWidth:2},
  verticalArc: {weapon:'oneHandedSword',style:'overhead',minWidth:1.2,noviceWidth:2.1},
  horizontalSquare: {weapon:'oneHandedSword',style:'sweep',minWidth:2,noviceWidth:3.2},
  vorpalStrike: {weapon:'oneHandedSword',style:'thrust',minWidth:1.1,noviceWidth:1.9},
  linear: {weapon:'rapier',style:'thrust'},
  rapierTwinThrust: {weapon:'rapier',style:'thrust'},
  rapierRisingPierce: {weapon:'rapier',style:'thrust'},
  rapierStarSplash: {weapon:'rapier',style:'thrust',minWidth:1.15,noviceWidth:2},
  daggerVitalThrust: {weapon:'dagger',style:'thrust'},
  daggerTwinFang: {weapon:'dagger',style:'cut'},
  daggerShadowCut: {weapon:'dagger',style:'cut'},
  maceDownswing: {weapon:'mace',style:'overhead'},
  maceShatter: {weapon:'mace',style:'overhead'},
  maceQuake: {weapon:'mace',style:'overhead',minWidth:1.7,noviceWidth:3},
  spearLineThrust: {weapon:'spear',style:'thrust'},
  spearSweep: {weapon:'spear',style:'sweep',minWidth:2.8,noviceWidth:4.2,minRear:1.4,noviceRear:2},
  spearCharge: {weapon:'spear',style:'charge'},
};
export interface EffectiveMeasure extends MeasureProfile {
  width: number;
  rear: number;
  mastery: number;
}
/** Caller normalises actual weapon proficiency using the authoritative progression scale. */
export function effectiveMeasure(weapon: MeasureWeapon, mastery01: number, skillId?: string): EffectiveMeasure {
  if (!Number.isFinite(mastery01)) throw new RangeError('non-finite weapon mastery');
  const base = MEASURE_PROFILES[weapon];
  const skill = skillId === undefined ? undefined : MEASURE_SKILLS[skillId];
  if (!base || (skillId !== undefined && (!skill || skill.weapon !== weapon))) throw new RangeError('unknown weapon/skill pair');
  const p: MeasureProfile = {...base,...skill};
  const mastery = Math.max(0,Math.min(1,mastery01));
  const extra = Math.pow(1-mastery,1.35);
  return {...p,width:p.minWidth+(p.noviceWidth-p.minWidth)*extra,rear:p.minRear+(p.noviceRear-p.minRear)*extra,mastery};
}

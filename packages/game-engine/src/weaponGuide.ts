import { FEATURES, WEAPON_TYPES, type AttributeKey, type FeatureId, type WeaponType } from '@aincrad/shared';
import { BALANCE, ITEMS, STARTER_WEAPON, SWORD_SKILLS, weaponSkillFor } from '@aincrad/game-data';
import { innateFeaturePairs } from './features.ts';
import { weaponImpactOf } from './impact.ts';
import { weaponParry } from './parryRules.ts';
import { handlingProfile, type HandlingTrait } from './weaponFit.ts';

/**
 * What a weapon does in a fight and which statuses help with it, for the creation screen. Read off the rules that are
 * in force, never authored: change a number in the balance or the item table and the guide follows. It describes the
 * weapon only; what suits this character is `weaponFit.ts`.
 *
 * Levers, the ways a status works through the weapon in hand:
 * - swing: attack interval. Agility shortens every weapon's by the same ratio (`swingMs`), strength a heavy one's more
 *   (`handlingMultiplier`). The larger of the two leads; the other helps.
 * - stance: a blow's impact breaks the enemy's stance (`impactHit`): strength, balance and execution behind it.
 * - meet: several hunters meet one blow together (`meetTogether`): strength, balance and distance sense behind it.
 * - follow: a connected Sword Skill may be followed by one more swing (timing sense). The lighter the technique, the
 *   larger that swing's share.
 * - hit: dynamic vision, distance sense and body control land any weapon alike (`hitRating`).
 * - learn: execution learns any weapon faster.
 *
 * A status is core to a weapon if it leads a lever this weapon gets more out of than the average starting weapon.
 */
export type WeaponLever = 'swing' | 'stance' | 'meet' | 'follow' | 'hit' | 'learn';
export type WeaponGrade = 'none' | 'low' | 'mid' | 'high';
export type WeaponTrait = 'speed' | 'power' | 'stance' | 'meet' | 'reach';
export interface WeaponStatus {
  key: AttributeKey;
  core: boolean;
  by: WeaponLever[];
  /** % shorter attack interval per point, where the status works through the swing */
  swingPct?: number;
}
export interface WeaponGuide {
  /** against the other starting weapons */
  traits: Record<WeaponTrait, WeaponGrade>;
  /** core statuses first, each group in the order of the attribute table's rules above */
  statuses: WeaponStatus[];
  /** innate dispositions that like this weapon's handling most, best first */
  features: FeatureId[];
}

const I = BALANCE.combat.impact;
const P = BALANCE.combat.boss.parry;
/** a status leads a lever if it carries at least this share of the strongest status in it */
const LEADS = 0.5;
const EPS = 1e-9;
const starter = (w: WeaponType) => ITEMS[STARTER_WEAPON[w]]!.weapon!;
const firstSkill = (w: WeaponType) => SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(w)).sort((a, b) => a.unlockAt - b.unlockAt)[0]!;
const meets = (w: WeaponType) => weaponParry({ weaponType: w }) >= P.minWeapon;

/** interval change per point, in percent (`swingMs`, `handlingMultiplier`) */
const AGILITY_PCT = 2;
const strengthPct = (w: WeaponType) => 40 * starter(w).strengthScale;

const RAW: Record<WeaponTrait, (w: WeaponType) => number> = {
  speed: (w) => -starter(w).intervalMs,
  power: (w) => starter(w).atk * firstSkill(w).power,
  stance: weaponImpactOf,
  meet: (w) => weaponParry({ weaponType: w }),
  reach: (w) => BALANCE.combat.reach[w],
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const over = (f: (w: WeaponType) => number) => {
  const avg = mean(WEAPON_TYPES.map(f));
  return (w: WeaponType) => f(w) > avg + EPS;
};
const grade = (t: WeaponTrait) => {
  const xs = WEAPON_TYPES.map(RAW[t]);
  const avg = mean(xs);
  const half = Math.sqrt(mean(xs.map((x) => (x - avg) ** 2))) / 2;
  return (w: WeaponType): WeaponGrade => {
    if (t === 'meet' && !meets(w)) return 'none';
    const x = RAW[t](w);
    return x > avg + half ? 'high' : x < avg - half ? 'low' : 'mid';
  };
};
const strongStance = over(RAW.stance);
const strongMeet = over(RAW.meet);
const strongFollow = over((w) => 1 / firstSkill(w).power);

function statusesOf(w: WeaponType): WeaponStatus[] {
  const found = new Map<AttributeKey, WeaponStatus>();
  const add = (key: AttributeKey, by: WeaponLever, core: boolean, swingPct?: number) => {
    const s = found.get(key) ?? { key, core: false, by: [] };
    s.core ||= core;
    s.by.push(by);
    if (swingPct !== undefined) s.swingPct = Math.round(swingPct * 10) / 10;
    found.set(key, s);
  };
  /** a lever that belongs to the weapon: its leading statuses are core; without it the weapon has nothing to add */
  const lever = (by: WeaponLever, shares: Partial<Record<AttributeKey, number>>) => {
    const top = Math.max(...Object.values(shares));
    for (const [key, share] of Object.entries(shares)) add(key as AttributeKey, by, share >= LEADS * top - EPS);
  };
  const s = strengthPct(w);
  add('strength', 'swing', s >= AGILITY_PCT - EPS, s);
  add('agility', 'swing', AGILITY_PCT >= s - EPS, AGILITY_PCT);
  if (strongStance(w)) lever('stance', { strength: I.perStrength, guarding: I.perBalance, skillExecution: I.perExecution });
  if (strongMeet(w)) lever('meet', { strength: P.rating.strength, guarding: P.rating.balance, parrying: P.rating.distance });
  add('combination', 'follow', strongFollow(w));
  for (const key of ['accuracy', 'parrying', 'evasion'] as const) add(key, 'hit', false);
  add('skillExecution', 'learn', false);
  return [...found.values()].sort((a, b) => Number(b.core) - Number(a.core));
}

const TRAITS: readonly HandlingTrait[] = ['short', 'heavy', 'basic', 'evade', 'variety'];
/** how much one disposition likes a weapon's handling (the measure behind the recommendation) */
const liking = (f: FeatureId, w: WeaponType) => TRAITS.reduce((v, t) => v + ((FEATURES[f].preferences as Record<string, number | undefined>)[t] ?? 0) * handlingProfile(w)[t], 0);
const INNATE = [...new Set(innateFeaturePairs().flatMap((p) => p.features))];
/** the weapons a disposition is at home with: its best three, if it cares for how a weapon handles at all */
const FAVOURITES = new Map(INNATE.map((f) => [f, WEAPON_TYPES.map((w) => ({ w, v: liking(f, w) }))
  .filter((x) => x.v >= BALANCE.creation.recommend.featureReasonMin).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => x.w)]));

const GUIDES = Object.fromEntries(WEAPON_TYPES.map((w): [WeaponType, WeaponGuide] => [w, {
  traits: Object.fromEntries((Object.keys(RAW) as WeaponTrait[]).map((t) => [t, grade(t)(w)])) as Record<WeaponTrait, WeaponGrade>,
  statuses: statusesOf(w),
  features: INNATE.filter((f) => FAVOURITES.get(f)!.includes(w)).sort((a, b) => liking(b, w) - liking(a, w)).slice(0, 5),
}])) as Record<WeaponType, WeaponGuide>;

export function weaponGuide(w: WeaponType): WeaponGuide {
  return GUIDES[w];
}

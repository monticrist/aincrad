import { WEAPON_TYPES, FEATURES, type Attributes, type FeatureAction, type FeatureId, type WeaponType } from '@aincrad/shared';
import { BALANCE, ITEMS, STARTER_WEAPON, SWORD_SKILLS, weaponSkillFor, type SwordSkillDef } from '@aincrad/game-data';
import { attackIntervalMs } from './hunting.ts';
import { innateFeaturePairs } from './features.ts';

/**
 * Starting weapon recommendations (advisory). Two separate questions:
 *
 * - Mechanical: attack tempo with this character's attributes and this weapon: agility shortens every weapon's interval by
 *   the same ratio, strength shortens it more for heavier weapons (`strengthScale`). Measured central differences in the
 *   engine (scripts/weapon-aptitude.mjs) found no other attribute that moves the yield of a lone hunt differently from
 *   weapon to weapon, so no other attribute moves the recommendation. What else a status does through a weapon (stance,
 *   blows met together, follow-ups) is described, not scored: `weaponGuide.ts`.
 * - Behavioural: whether the weapon's real handling (starter Sword Skill duration, power, basic tempo, recovery, size of
 *   the skill catalogue) matches what the character's features prefer. Preferences without a weapon difference in the
 *   data (guard, parry, hold, cover, switch) are neutral.
 *
 * Early usability reports the starter weapon's facts for this character. Nothing here changes the character; choosing
 * against the recommendation costs nothing.
 */
export type FitBand = 'high' | 'suitable' | 'neutral' | 'low';
export type HandlingTrait = 'short' | 'heavy' | 'basic' | 'evade' | 'variety';

export interface WeaponFitReason {
  kind: 'tempo' | 'feature';
  /** tempo: % shorter (+) or longer (−) basic attack interval than an average character's with the same weapon */
  pct?: number;
  feature?: FeatureId;
  trait?: HandlingTrait;
  /** feature reasons: + suits the preference, − goes against it */
  sign?: 1 | -1;
}
export interface WeaponFit {
  weapon: WeaponType;
  band: FitBand;
  mechanical: { band: FitBand; tempoPct: number };
  behavioural: { band: FitBand; score: number };
  early: { intervalMs: number; skillId: string; skillMs: number; skillPower: number; atk: number };
  reasons: WeaponFitReason[];
}

const TRAITS: readonly HandlingTrait[] = ['short', 'heavy', 'basic', 'evade', 'variety'];
const R = BALANCE.creation.recommend;

function starterSkill(w: WeaponType): SwordSkillDef {
  return SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(w)).sort((a, b) => a.unlockAt - b.unlockAt)[0]!;
}
/** Raw handling facts per starter weapon, higher = more of the trait. */
function rawTraits(w: WeaponType): Record<HandlingTrait, number> {
  const weapon = ITEMS[STARTER_WEAPON[w]]!.weapon!;
  const skill = starterSkill(w);
  return {
    short: -(skill.startupMs + skill.postMotionDelayMs),
    heavy: skill.power * weapon.atk,
    basic: -weapon.intervalMs,
    evade: -skill.postMotionDelayMs,
    variety: SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(w)).length,
  };
}
/** Standardised across the starting weapons (mean 0, SD 1): a weapon's handling relative to the others. */
const HANDLING: Record<WeaponType, Record<HandlingTrait, number>> = (() => {
  const raw = Object.fromEntries(WEAPON_TYPES.map((w) => [w, rawTraits(w)])) as Record<WeaponType, Record<HandlingTrait, number>>;
  const out = Object.fromEntries(WEAPON_TYPES.map((w) => [w, {}])) as Record<WeaponType, Record<HandlingTrait, number>>;
  for (const t of TRAITS) {
    const xs = WEAPON_TYPES.map((w) => raw[w][t]);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length) || 1;
    for (const w of WEAPON_TYPES) out[w][t] = (raw[w][t] - mean) / sd;
  }
  return out;
})();
export function handlingProfile(w: WeaponType): Readonly<Record<HandlingTrait, number>> {
  return HANDLING[w];
}

/** How much a set of features likes a weapon's handling: preference × standardised trait, summed. */
function preferenceFor(features: readonly FeatureId[], w: WeaponType): number {
  let v = 0;
  for (const f of new Set(features)) for (const t of TRAITS) v += (FEATURES[f]?.preferences[t as FeatureAction] ?? 0) * HANDLING[w][t];
  return v;
}
/**
 * Each weapon's preference score across all new adventurers (exact, over the innate pools). Almost every combat
 * feature likes short techniques, so raw scores would favour the quickest weapon for everyone; a character is judged
 * by how much more than the typical adventurer it would enjoy each weapon.
 */
const POPULATION: Record<WeaponType, { mean: number; sd: number }> = Object.fromEntries(WEAPON_TYPES.map((w) => {
  const pairs = innateFeaturePairs();
  const mean = pairs.reduce((s, x) => s + x.p * preferenceFor(x.features, w), 0);
  const sd = Math.sqrt(pairs.reduce((s, x) => s + x.p * (preferenceFor(x.features, w) - mean) ** 2, 0)) || 1;
  return [w, { mean, sd }];
})) as Record<WeaponType, { mean: number; sd: number }>;

const band = (x: number, cut: readonly [number, number, number]): FitBand => x >= cut[0] ? 'high' : x >= cut[1] ? 'suitable' : x > cut[2] ? 'neutral' : 'low';

export function weaponRecommendations(attrs: Attributes, features: readonly FeatureId[]): WeaponFit[] {
  const average = Object.fromEntries(Object.keys(attrs).map((k) => [k, BALANCE.creation.baseAttribute])) as Attributes;
  const rows = WEAPON_TYPES.map((w) => {
    const weapon = ITEMS[STARTER_WEAPON[w]]!.weapon!;
    const mine = attackIntervalMs(weapon, attrs), avg = attackIntervalMs(weapon, average);
    const tempoPct = Math.round(1000 * (avg / mine - 1)) / 10;
    const contributions: { feature: FeatureId; trait: HandlingTrait; v: number }[] = [];
    for (const f of new Set(features)) {
      const prefs = FEATURES[f]?.preferences ?? {};
      for (const t of TRAITS) {
        const p = prefs[t as FeatureAction] ?? 0;
        if (p) contributions.push({ feature: f, trait: t, v: p * HANDLING[w][t] });
      }
    }
    const behaviour = ((preferenceFor(features, w) - POPULATION[w].mean) / POPULATION[w].sd) * R.preferenceWeight;
    const skill = starterSkill(w);
    return { w, weapon, mine, tempoPct, behaviour, contributions, skill };
  });
  // Only the part of the tempo that differs between weapons can favour one over another.
  const meanTempo = rows.reduce((s, r) => s + r.tempoPct, 0) / rows.length;
  return rows.map((r): WeaponFit => {
    const mechanical = (r.tempoPct - meanTempo) * R.tempoWeight;
    const reasons: WeaponFitReason[] = [];
    if (Math.abs(r.tempoPct - meanTempo) >= R.tempoReasonPct) reasons.push({ kind: 'tempo', pct: r.tempoPct });
    for (const c of [...r.contributions].sort((a, b) => Math.abs(b.v) - Math.abs(a.v))) {
      if (Math.abs(c.v) < R.featureReasonMin || reasons.length >= 3) continue;
      if (reasons.some((x) => x.feature === c.feature)) continue;
      reasons.push({ kind: 'feature', feature: c.feature, trait: c.trait, sign: c.v > 0 ? 1 : -1 });
    }
    return {
      weapon: r.w,
      band: band(mechanical + r.behaviour, R.bands),
      mechanical: { band: band(mechanical, R.bands), tempoPct: r.tempoPct },
      behavioural: { band: band(r.behaviour, R.bands), score: Math.round(r.behaviour * 100) / 100 },
      early: {
        intervalMs: Math.round(r.mine), skillId: r.skill.id, skillMs: r.skill.startupMs + r.skill.postMotionDelayMs,
        skillPower: r.skill.power, atk: r.weapon.atk,
      },
      reasons,
    };
  }).sort((a, b) => order(a) - order(b) || WEAPON_TYPES.indexOf(a.weapon) - WEAPON_TYPES.indexOf(b.weapon));
  function order(f: WeaponFit) { return ['high', 'suitable', 'neutral', 'low'].indexOf(f.band) * 1000 - score(f); }
  function score(f: WeaponFit) {
    const r = rows.find((x) => x.w === f.weapon)!;
    return Math.round(((r.tempoPct - meanTempo) * R.tempoWeight + r.behaviour) * 100) / 100;
  }
}

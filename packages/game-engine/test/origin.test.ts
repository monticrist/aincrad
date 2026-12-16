import { describe, expect, it } from 'vitest';
import { FEATURES, WEAPON_TYPES, type Attributes, type FeatureAction } from '@aincrad/shared';
import { BALANCE, WEAPON_BIAS } from '@aincrad/game-data';
import {
  ORIGIN_KEYS, Rng, attributeTotal, compatibleFeatures, deriveSeed, handlingProfile, originAttributes, originProfile, startingAttributes,
  strengthsAndWeaknesses, weaponRecommendations,
} from '../src/index.ts';

const O = BALANCE.creation.origin;
const base = BALANCE.creation.baseAttribute;
const profiles = Array.from({ length: 3000 }, (_, i) => originProfile(deriveSeed(777, i)));
const flat = (over: Partial<Attributes> = {}) => ({ ...originProfile(1).attributes, ...Object.fromEntries(ORIGIN_KEYS.map((k) => [k, base])), ...over }) as Attributes;

describe('natural capability at character creation', () => {
  it('is a pure function of the origin seed', () => {
    expect(originProfile(42)).toEqual(originProfile(42));
    expect(originProfile(42)).not.toEqual(originProfile(43));
  });

  it('gives every profile the same total within the bounds, and leaves the legacy record at its base', () => {
    const total = ORIGIN_KEYS.length * base + O.bonusPoints + base;
    for (const p of profiles) {
      expect(attributeTotal(p.attributes)).toBe(total);
      expect(p.attributes.positioning).toBe(base);
      for (const k of ORIGIN_KEYS) {
        expect(p.attributes[k]).toBeGreaterThanOrEqual(O.min);
        expect(p.attributes[k]).toBeLessThanOrEqual(O.max);
      }
    }
    // Same total as the weapon-biased start of existing characters: nobody is stronger or weaker overall.
    expect(attributeTotal(startingAttributes('mace', new Rng(3)))).toBe(total);
  });

  it('varies meaningfully between individuals', () => {
    const sd = (a: Attributes) => { const v = ORIGIN_KEYS.map((k) => a[k]); const m = v.reduce((x, y) => x + y, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length); };
    const sds = profiles.map((p) => sd(p.attributes)).sort((a, b) => a - b);
    expect(sds[Math.floor(sds.length / 2)]!).toBeGreaterThan(1.5);
    expect(sds[Math.floor(sds.length * 0.05)]!).toBeGreaterThan(1);
    expect(new Set(profiles.map((p) => JSON.stringify(p.attributes))).size).toBe(profiles.length);
    // Every attribute is sometimes a strength and sometimes a weakness.
    for (const k of ORIGIN_KEYS) {
      expect(profiles.some((p) => p.attributes[k] >= base + 3)).toBe(true);
      expect(profiles.some((p) => p.attributes[k] <= base - 3)).toBe(true);
    }
    const sw = strengthsAndWeaknesses(profiles[0]!.attributes);
    expect(sw.strengths.length).toBeGreaterThan(0);
    expect(sw.weaknesses.length).toBeGreaterThan(0);
    expect(sw.strengths.some((s) => sw.weaknesses.includes(s))).toBe(false);
  });

  it('draws two compatible features independently of capability', () => {
    for (const p of profiles) {
      expect(p.features).toHaveLength(2);
      expect(compatibleFeatures(p.features[0]!, p.features[1]!)).toBe(true);
    }
    // Strong bodies are not steered towards bold personalities: the share of a feature barely moves with strength.
    const strong = profiles.filter((p) => p.attributes.strength >= base + 2), weak = profiles.filter((p) => p.attributes.strength <= base - 2);
    const share = (ps: typeof profiles) => ps.filter((p) => p.features.includes('heavyHitter')).length / ps.length;
    expect(Math.abs(share(strong) - share(weak))).toBeLessThan(0.05);
  });

  it('does not change the legacy generator used by authored NPCs and simulations', () => {
    const a = startingAttributes('spear', new Rng(11));
    for (const [k, v] of Object.entries(WEAPON_BIAS.spear)) expect(a[k as keyof Attributes]).toBeGreaterThanOrEqual(base - 1 + v!);
  });
});

describe('starting weapon recommendations', () => {
  it('credits only the implemented tempo rule to attributes: strength favours heavier weapons, agility favours none', () => {
    const strong = weaponRecommendations(flat({ strength: 14 }), []);
    const fit = (w: string) => strong.find((r) => r.weapon === w)!;
    expect(fit('mace').mechanical.tempoPct).toBeGreaterThan(fit('dagger').mechanical.tempoPct);
    expect(fit('mace').reasons.some((r) => r.kind === 'tempo')).toBe(true);
    const quick = weaponRecommendations(flat({ agility: 14 }), []);
    expect(new Set(quick.map((r) => r.mechanical.tempoPct)).size).toBe(1);
    expect(quick.some((r) => r.reasons.some((x) => x.kind === 'tempo'))).toBe(false);
    // No other attribute moves the mechanical judgement.
    for (const k of ORIGIN_KEYS.filter((k) => k !== 'strength' && k !== 'agility')) {
      expect(weaponRecommendations(flat({ [k]: 14 }), []).every((r) => r.mechanical.tempoPct === 0)).toBe(true);
    }
  });

  it('cites only the character\'s own features and the handling trait each one actually prefers', () => {
    for (const p of profiles.slice(0, 500)) {
      for (const r of weaponRecommendations(p.attributes, p.features)) {
        for (const reason of r.reasons.filter((x) => x.kind === 'feature')) {
          expect(p.features).toContain(reason.feature);
          const pref = FEATURES[reason.feature!].preferences[reason.trait as FeatureAction] ?? 0;
          expect(pref).not.toBe(0);
          expect(Math.sign(pref * handlingProfile(r.weapon)[reason.trait!])).toBe(reason.sign);
        }
      }
    }
  });

  it('a short-technique personality leans to quick weapons and a heavy-blow personality to heavy ones', () => {
    const quick = weaponRecommendations(flat(), ['comboLover', 'intuitive']);
    const heavy = weaponRecommendations(flat(), ['heavyHitter', 'rival']);
    const score = (rs: typeof quick, w: string) => rs.find((r) => r.weapon === w)!.behavioural.score;
    expect(score(quick, 'dagger')).toBeGreaterThan(score(quick, 'mace'));
    expect(score(heavy, 'mace')).toBeGreaterThan(score(heavy, 'dagger'));
  });

  it('no weapon is the top recommendation for nearly everyone, and every weapon is someone\'s', () => {
    const top: Record<string, number> = {};
    for (const p of profiles) { const w = weaponRecommendations(p.attributes, p.features)[0]!.weapon; top[w] = (top[w] ?? 0) + 1; }
    for (const w of WEAPON_TYPES) {
      expect(top[w] ?? 0).toBeGreaterThan(profiles.length * 0.03);
      expect(top[w] ?? 0).toBeLessThan(profiles.length * 0.4);
    }
  });

  it('is advisory: the same profile gets the same recommendations, sorted from most to least suitable', () => {
    const p = profiles[5]!;
    const rs = weaponRecommendations(p.attributes, p.features);
    expect(weaponRecommendations(p.attributes, p.features)).toEqual(rs);
    const rank = ['high', 'suitable', 'neutral', 'low'];
    for (let i = 1; i < rs.length; i++) expect(rank.indexOf(rs[i]!.band)).toBeGreaterThanOrEqual(rank.indexOf(rs[i - 1]!.band));
  });
});

it('originAttributes never leaves points unallocated, even with tight bounds', () => {
  for (let i = 0; i < 200; i++) {
    const a = originAttributes(new Rng(i), { ...O, min: 7, max: 9, spread: 1.5 });
    expect(ORIGIN_KEYS.reduce((s, k) => s + a[k], 0)).toBe(ORIGIN_KEYS.length * base + O.bonusPoints);
  }
});

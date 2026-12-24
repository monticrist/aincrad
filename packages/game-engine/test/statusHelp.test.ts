import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURES, WEAPON_TYPES, ko, type AttributeKey, type Attributes } from '@aincrad/shared';
import { BALANCE, ITEMS, STARTER_WEAPON } from '@aincrad/game-data';
import {
  ORIGIN_KEYS, attackIntervalMs, bodyImpactFactor, estimateSpreadMs, heavyParryRating, homeBouts, judgeShock, maxHpFor, noticeChance, originProfile,
  parryWindowMs, timetablePrecision, trainingAptitude, weaponGuide, weaponParry,
} from '../src/index.ts';
import { awarenessRating, escapeRating, evadeRating, guardActionRating, hitRating, parryRating, selfCareMultiplier } from '../src/statusRules.ts';
import { responseLatency } from '../src/telegraphResponse.ts';

const base = BALANCE.creation.baseAttribute;
const flat = (over: Partial<Attributes> = {}) => ({ ...originProfile(1).attributes, ...Object.fromEntries(ORIGIN_KEYS.map((k) => [k, base])), ...over }) as Attributes;
const mace = ITEMS[STARTER_WEAPON.mace]!.weapon!;

/**
 * Every line the creation screen says about a status (ko.create.help), with the rule behind it. A function: raising the
 * status by three must move it in the promised direction (higher is better). A text: a rule inside the hunt's own loop,
 * which has to be there and to read the status.
 */
type Probe = ((a: Attributes) => number) | string;
const swing = (a: Attributes) => -attackIntervalMs(mace, a);
const answer = (a: Attributes) => -responseLatency(a.reaction, a.judgment, undefined).totalMs;
const estimate = (a: Attributes) => -estimateSpreadMs(a, undefined);
const notice = (a: Attributes) => noticeChance(a, undefined, undefined, false);
const RULES: Partial<Record<AttributeKey, Record<string, Probe>>> = {
  strength: { swing, stance: bodyImpactFactor, meet: heavyParryRating },
  agility: { swing, evade: evadeRating, flee: escapeRating },
  endurance: { hp: (a) => maxHpFor(1, a), effort: '0.04 * d8(a.endurance)' },
  reaction: { dodge: 'H.perPointReaction * d8(a.reaction)', evade: (a) => Math.min(evadeRating(a), parryRating(a)), answer },
  accuracy: { hit: hitRating, parry: parryRating, notice },
  parrying: { hit: (a) => Math.min(hitRating(a), parryRating(a)), estimate, meet: heavyParryRating },
  guarding: { guard: guardActionRating, stance: bodyImpactFactor, meet: heavyParryRating },
  evasion: { evade: (a) => Math.min(evadeRating(a), guardActionRating(a)), hit: hitRating, flee: escapeRating },
  skillExecution: { learn: trainingAptitude, stance: bodyImpactFactor },
  combination: { follow: '0.03 * d8(a.combination)', timing: (a) => timetablePrecision(a), window: parryWindowMs },
  judgment: { react: 'H.perPointJudgment * d8(this.judgmentNow())', guard: guardActionRating, answer },
  anticipation: { known: "attackBonus(this.s.familiarity, attack, 'use', a.anticipation)", estimate },
  composure: { wounded: 'H.composurePenaltyMax - 0.01 * d8(this.a.composure)', shock: (a) => judgeShock(1, a.composure).tolerance, timing: (a) => timetablePrecision(a) },
  cooperation: { hate: 'clamp(d8(a.cooperation) * 0.02, 0, 0.2)', meet: '(a.cooperation - BALANCE.creation.baseAttribute) / ok.length' },
  adaptability: { weak: 'd8(a.adaptability) * 0.01' },
  observation: { record: 'H.perPointObservation * d8(this.a.observation)', learn: "{ side: 'use', attack, swordSkillId: ss?.id }, a.observation", notice },
  detection: { ambush: '0.02 * (d8(a.detection)', ring: 'N.perDetection * (d8(this.a.detection)', road: '0.04 * (d8(this.a.detection)' },
  concealment: { rest: selfCareMultiplier },
  spatialAwareness: { home: (a) => -homeBouts(20, awarenessRating(a) - base), sweep: 'd8(awarenessRating(a)) * 0.015' },
};
/** How far a status is raised to see its rule move: three points, or as far as the screen says it takes ("많이 높으면"). */
const STEP: Record<string, number> = { 'spatialAwareness.home': BALANCE.hunting.travel.surefootedAwareness };
const hunt = readFileSync(resolve(__dirname, '../src/hunting.ts'), 'utf8');

describe('what the creation screen says about statuses', () => {
  it('explains every status one is born with', () => {
    expect(Object.keys(ko.create.help).sort()).toEqual([...ORIGIN_KEYS].sort());
  });
  it.each(Object.entries(ko.create.help))('%s does what is said, and nothing is said without its rule', (key, lines) => {
    const rules = RULES[key as AttributeKey]!;
    expect(Object.keys(lines).sort()).toEqual(Object.keys(rules).sort());
    for (const [line, rule] of Object.entries(rules)) {
      if (typeof rule === 'string') expect(hunt, `${key}.${line}`).toContain(rule);
      else expect(rule(flat({ [key]: base + (STEP[`${key}.${line}`] ?? 3) })), `${key}.${line}`).toBeGreaterThan(rule(flat()));
    }
  });
});

describe('weapon guide', () => {
  const core = (w: (typeof WEAPON_TYPES)[number]) => weaponGuide(w).statuses.filter((s) => s.core).map((s) => s.key);

  it('names strength for the weapons it quickens at least as much as agility does, and agility for the others', () => {
    for (const w of WEAPON_TYPES) {
      const weapon = ITEMS[STARTER_WEAPON[w]]!.weapon!;
      const gain = (k: AttributeKey) => 1 - attackIntervalMs(weapon, flat({ [k]: base + 1 })) / attackIntervalMs(weapon, flat());
      const byStrength = gain('strength') - gain('agility');
      if (Math.abs(byStrength) > 1e-9) expect(core(w).includes('agility')).toBe(byStrength < 0);
      if (byStrength > -1e-9) expect(core(w)).toContain('strength');
      for (const s of weaponGuide(w).statuses.filter((x) => x.swingPct !== undefined)) expect(s.swingPct! / 100).toBeCloseTo(gain(s.key), 3);
    }
  });

  it('claims a part in meeting blows only for weapons that may take part', () => {
    for (const w of WEAPON_TYPES) {
      const may = weaponParry({ weaponType: w }) >= BALANCE.combat.boss.parry.minWeapon;
      expect(weaponGuide(w).traits.meet === 'none').toBe(!may);
      if (!may) expect(weaponGuide(w).statuses.some((s) => s.by.includes('meet'))).toBe(false);
    }
  });

  it('tells the weapons apart, and never marks a status that no rule ties to the weapon', () => {
    const tied: AttributeKey[] = ['strength', 'agility', 'guarding', 'parrying', 'accuracy', 'evasion', 'skillExecution', 'combination'];
    expect(new Set(WEAPON_TYPES.map((w) => core(w).join())).size).toBeGreaterThanOrEqual(5);
    for (const w of WEAPON_TYPES) {
      const { statuses, features } = weaponGuide(w);
      expect(core(w).length).toBeGreaterThan(0);
      expect(core(w).length).toBeLessThan(statuses.length);
      expect(new Set(statuses.map((s) => s.key)).size).toBe(statuses.length);
      for (const s of statuses) expect(tied).toContain(s.key);
      for (const f of features) expect(Object.keys(FEATURES[f].preferences).some((p) => ['short', 'heavy', 'basic', 'evade', 'variety'].includes(p))).toBe(true);
    }
    expect(weaponGuide('mace').features).toContain('heavyHitter');
    expect(weaponGuide('dagger').features).toContain('comboLover');
  });
});

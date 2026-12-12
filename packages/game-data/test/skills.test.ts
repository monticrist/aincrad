import { describe, expect, it } from 'vitest';
import { WEAPON_TYPES } from '@aincrad/shared';
import { BASIC_PATTERNS, playerAttack } from '../src/attacks.ts';
import { SKILLS, SWORD_SKILLS, getSkill, getSwordSkill, weaponSkillFor } from '../src/skills.ts';

describe('weapon types, slottable skills and individual Sword Skills', () => {
  it('links every weapon type to a skill and each technique to exactly one parent', () => {
    const skills = WEAPON_TYPES.map(weaponSkillFor);
    expect(new Set(skills).size).toBe(WEAPON_TYPES.length);
    const ids = Object.values(SKILLS).flatMap((s) => s.swordSkills.map((ss) => ss.id));
    expect(ids).toHaveLength(SWORD_SKILLS.length);
    expect(new Set(ids).size).toBe(ids.length);
    for (const type of WEAPON_TYPES) {
      const def = getSkill(weaponSkillFor(type))!;
      expect(def.kind).toBe('weapon');
      expect(def.weapon).toBe(type);
      expect(def.swordSkills[0]?.unlockAt).toBe(0);
      expect(getSwordSkill(def.id)).toBeUndefined();
      for (const ss of def.swordSkills) {
        expect(getSwordSkill(ss.id)?.weaponSkillId).toBe(def.id);
        expect(getSkill(ss.id)).toBeUndefined();
      }
    }
  });

  it('keeps one-handed sword unlocks independent of action patterns', () => {
    const skill = getSkill(weaponSkillFor('oneHandedSword'))!;
    expect(skill.nameKo).toBe('한손검');
    expect(skill.swordSkills.slice(0, 3).map((s) => [s.id, s.unlockAt])).toEqual([
      ['slant', 0], ['vertical', 40], ['horizontal', 80],
    ]);
    expect(playerAttack('oneHandedSword', 'slant').pattern).toBe('slash');
    expect(playerAttack('oneHandedSword', 'vertical').pattern).toBe('slash');
    expect(playerAttack('oneHandedSword', 'rageSpike').pattern).toBe(BASIC_PATTERNS.rapier);
    expect(getSwordSkill('rageSpike')!.weaponSkillId).toBe(skill.id);
    expect(getSwordSkill('linear')!.weaponSkillId).toBe(weaponSkillFor('rapier'));
  });
});

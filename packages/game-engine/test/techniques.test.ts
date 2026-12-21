import { describe, expect, it } from 'vitest';
import { SWORD_SKILLS, TECHNIQUES, SKILL_SPACE, getSkill, playerAttack, type SwordSkillDef } from '@aincrad/game-data';
import { WEAPON_TYPES } from '@aincrad/shared';
import { fieldLimits, playerCombatant, runCombat, simulateHunting, unlockedSwordSkills } from '../src/index.ts';
import { area, makeState, NO_POLICY } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

const equipment = { oneHandedSword: 'ironSword', rapier: 'ironRapier', dagger: 'ironDagger', mace: 'ironMace', spear: 'ironSpear',
  greatsword: 'ironGreatsword',
  scythe: 'ironScythe',
  battleAxe: 'ironBattleAxe',
  curvedSword: 'ironCurvedSword',
  katana: 'ironKatana',
};

function trial(s: SwordSkillDef) {
  const init = party('f1-e1', { seed: 62, npcs: [] });
  const state = makeState({ weapon: equipment[s.weaponSkillId] });
  init.combatants.splice(2);
  const enemy = init.combatants[1]!;
  Object.assign(enemy, { hp: 30000, maxHp: 30000, atk: 1, def: 5, evade: 0, abilities: [], intervalMs: 100000 });
  init.combatants[0] = playerCombatant({
    id: 'p1', partyId: 'A', nameKo: '시험', role: 'striker', accountId: 'a', characterId: 'c',
    hp: 5000, maxHp: 5000, level: 6, proficiency: 1000, attributes: state.attributes,
    weapon: state.weapon, armorDef: 10, potions: 0, retreatAt: 0, swordSkills: [s],
  }, { x: enemy.pos.x - 1, y: enemy.pos.y }, { techniqueEffects: true });
  init.tactics.A!.swordSkill = 'aggressive';
  init.tactics.A!.timing = 'independent';
  return runCombat(init, [], 200);
}

describe('extended Sword Skill catalogue', () => {
  it('keeps ten weapon progressions with an accessible first-floor addition and late milestones', () => {
    expect(SWORD_SKILLS).toHaveLength(120);
    expect(TECHNIQUES).toHaveLength(99);
    for (const weapon of WEAPON_TYPES) {
      const skills = getSkill(weapon)!.swordSkills;
      expect(skills).toHaveLength(12);
      expect(new Set(skills.map(s => s.unlockAt)).size).toBe(12);
      expect(skills.at(-1)!.unlockAt).toBe(990);
      expect(TECHNIQUES.some(s => s.weaponSkillId === weapon && s.unlockAt < fieldLimits(1).proficiency)).toBe(true);
    }
    for (const s of TECHNIQUES) {
      expect(s.canon).toBe(false);
      expect(playerAttack(s.weaponSkillId, s.id).pattern).toBe(s.pattern);
      expect(!!SKILL_SPACE[s.id]!.multi).toBe(s.hits > 1);
      expect(unlockedSwordSkills(s.weaponSkillId, s.unlockAt - 0.01)).not.toContain(s);
      expect(unlockedSwordSkills(s.weaponSkillId, s.unlockAt)).toContain(s);
    }
  });

  it('reduces armour per hit and keeps old snapshots free of newly applied effects', () => {
    const spear = TECHNIQUES.find(s => s.id === 'spearTorrent')!;
    const first = (s: SwordSkillDef) => {
      const event = trial(s).events.find(e => e.k === 'hit' && e.skill === s.id);
      if (!event || event.k !== 'hit') throw new Error('missing spear contact');
      return event.dmg;
    };
    expect(first(spear)).toBeGreaterThan(first({ ...spear, effect: { kind: 'pierce', pct: 0 } }));
    expect(party('f1-e1').combatants[0]!.skills.every(s => !s.effect)).toBe(true);
  });

  it('executes every new skill in both field and tactical combat', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0 };
    for (const s of TECHNIQUES) {
      const state = makeState({ weapon: equipment[s.weaponSkillId], prof: s.unlockAt, armorDef: 30 });
      const r = simulateHunting(state, field, { ...NO_POLICY, swordSkills: 'aggressive', swordSkillId: s.id },
        12, 42, { traceBouts: 12 });
      expect(r.state.familiarity.swordSkills?.[s.id]?.seen ?? 0, s.id).toBeGreaterThan(0);
      const battle = trial(s);
      expect(battle.events.some(e => e.k === 'hit' && e.skill === s.id && !e.dot), s.id).toBe(true);
      if (s.effect.kind === 'bleed') expect(battle.events.some(e => e.k === 'hit' && e.dot), s.id).toBe(true);
    }
  });
});

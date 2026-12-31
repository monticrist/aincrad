import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS } from '@aincrad/game-data';
import { adventurer, attributeTotal, maxHpFor, npcAlly, npcCombatant, Rng, startingAttributes } from '../src/index.ts';

describe('first floor adventurers', () => {
  it('preserves authored recruitment responsibilities independently of growth-package preferences', () => {
    expect(NPC_ADVENTURERS.map(n => adventurer(n).role)).toEqual([
      'tank', 'tank', 'striker', 'striker', 'support', 'support',
      // the rest of the gate town, Horunka, Razel, Medai, Tolbana, the ferry, the lamp dell; Urbus, Marome, the white hollow (A75), Taran; Zumfut, the charcoal burners, Dessel (A53, A59)
      'support', 'tank', 'striker', 'striker', 'tank', 'striker', 'striker', 'support', 'striker', 'tank', 'support',
      'tank', 'striker', 'support', 'striker', 'support', 'tank', 'striker',
      'tank', 'striker', 'support', 'striker', 'tank', 'striker', 'support', 'striker', 'support', 'tank', 'striker',
      'striker', 'support', 'tank', 'tank', 'striker', 'tank', 'support',
      // Rovia, the locks, Usco; Karluin, the old wall, Mananarena (A60)
      'striker', 'striker', 'support', 'tank', 'striker', 'striker', 'support',
      'striker', 'striker', 'tank', 'tank', 'striker', 'striker', 'support',
    ]);
    for (const n of NPC_ADVENTURERS) {
      const role = adventurer(n).role;
      expect(npcAlly(n).role).toBe(role);
      expect(npcCombatant(n, 'npc', 'team', { x: 2, y: 3 }).role).toBe(role);
    }
  });
  it('uses a legal growth budget and the same equipment, HP, skills and timing across modes', () => {
    const g = BALANCE.growth;
    for (const n of NPC_ADVENTURERS) {
      const a = adventurer(n);
      const initial = startingAttributes(n.weapon, new Rng(n.seed));
      expect(a).toEqual(adventurer(n));
      expect(attributeTotal(a.attributes) - attributeTotal(initial)).toBe((n.level - 1) * (g.primaryPoints + g.secondaryCount * g.secondaryPoints));
      expect(a.hp).toBe(maxHpFor(n.level, a.attributes));
      expect(a.weapon.type).toBe(n.weapon);
      expect(a.skills.every((s) => s.unlockAt <= n.proficiency)).toBe(true);
      const plan = { delayMs: 1500, steps: ['basic', a.skills[0]!.id, 'basic'] };
      const ally = npcAlly(n, plan);
      const unit = npcCombatant(n, 'npc', 'team', { x: 2, y: 3 }, plan);
      expect(ally.maxHp).toBe(unit.maxHp);
      expect(ally.intervalMs).toBe(unit.intervalMs);
      expect(ally.atk).toBe(unit.atk);
      expect(ally.skills.map((s) => s.id)).toEqual(unit.skills.map((s) => s.id));
      expect(ally.chain).toEqual(unit.npcPlan!.steps);
      expect(ally.delayMs).toBe(unit.npcPlan!.delayMs);
      expect(npcAlly(n, null).chain).toEqual(a.plan.steps);
    }
  });
});

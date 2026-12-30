import { describe, expect, it } from 'vitest';
import { BALANCE, COMPANY_TOWNS, COMPANY_WORDS, FLOORS, ITEMS, NPC_ADVENTURERS, QUESTS, SOURCE_PEOPLE, companyOf } from '@aincrad/game-data';
import { npcCombatant } from '../src/index.ts';

/** The people of the towns who go along to the boss's door (A64). */
describe('the towns’ companies', () => {
  const people = COMPANY_TOWNS.flatMap((t) => companyOf(t));

  it('every town of the first floor can send six, whoever of its adventurers is away', () => {
    expect([...COMPANY_TOWNS].sort()).toEqual(FLOORS[1]!.towns.map((t) => t.id).sort());
    // with its own party and all of the towns a raid is full
    expect(COMPANY_TOWNS.length + 1).toBe(BALANCE.capacity.raidParties);
    for (const t of COMPANY_TOWNS) expect(companyOf(t).length, t).toBeGreaterThanOrEqual(BALANCE.raid.companies.size);
  });

  it('they are our own people, each with a name of their own', () => {
    expect(new Set(people.map((n) => n.id)).size).toBe(people.length);
    expect(new Set([...people, ...NPC_ADVENTURERS].map((n) => n.nameKo)).size).toBe(new Set([...people, ...NPC_ADVENTURERS].map((n) => n.id)).size);
    for (const n of people) expect(SOURCE_PEOPLE, n.nameKo).not.toContain(n.nameKo);
    for (const w of Object.values(COMPANY_WORDS)) {
      expect(SOURCE_PEOPLE).not.toContain(w.who);
      for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(w.textKo.includes(who), w.textKo).toBe(false);
    }
  });

  it('a neighbour fights with what the shops of the floor sell, and no better than the adventurers do', () => {
    for (const n of people) {
      expect(ITEMS[n.item]?.kind, n.item).toBe('weapon');
      const c = npcCombatant(n, 'a1', 'p1', { x: 0, y: 0 });
      expect(c.maxHp).toBeGreaterThan(0);
      expect(c.kind).toBe('npc');
    }
    const best = Math.max(...NPC_ADVENTURERS.filter((n) => COMPANY_TOWNS.includes(n.home)).map((n) => n.level));
    expect(BALANCE.raid.companies.level).toBeLessThan(best);
  });

  it('every story of these towns has somebody who says why the town comes', () => {
    const stories = QUESTS.filter((q) => q.lead && q.giver && COMPANY_TOWNS.includes(q.giver.town));
    expect(Object.keys(COMPANY_WORDS).sort()).toEqual(stories.map((q) => q.id).sort());
    for (const t of COMPANY_TOWNS) expect(stories.some((q) => q.giver!.town === t), t).toBe(true);
  });
});

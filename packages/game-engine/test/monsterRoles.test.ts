import { describe, expect, it } from 'vitest';
import { getMonster, habitsOf, MONSTERS, MONSTER_ROLES, monsterRole } from '@aincrad/game-data';
import { monsterCombatant } from '../src/combat.ts';
import { monsterDefense, sidestep } from '../src/monsterDefense.ts';

describe('monster roles', () => {
  it('ties each tactical hint to a discoverable fact', () => {
    const species = Object.values(MONSTERS);
    expect(new Set(species.map(m => m.role))).toEqual(new Set(Object.keys(MONSTER_ROLES)));
    for (const m of species) {
      // A species whose role is known by something else names the fact itself (A86).
      const evidence = m.hintAt ?? monsterRole(m.role).evidence;
      expect(['defense', ...habitsOf(m).map(a => 'ability:' + a.id),
        ...Object.keys(m.affinity ?? {}).map(p => 'affinity:' + p)]).toContain(evidence);
    }
  });

  it('keeps role, movement, attacker agility and attack coverage independent', () => {
    const wolf = getMonster('forestWolf')!;
    const profile = monsterDefense(wolf, 1)!;
    const ordinary = sidestep(profile, 'thrust', 8);
    for (const key of ['footwork','quickness']) {
      const slow = { ...wolf, stats: { ...wolf.stats, [key]: 1 } };
      expect(sidestep(monsterDefense(slow, 1)!, 'thrust', 8)).toBeLessThan(ordinary);
    }
    expect(sidestep(profile, 'thrust', 30)).toBeLessThan(ordinary);
    expect(sidestep(profile, 'sweep', 8)).toBeLessThan(ordinary);
    expect(sidestep(profile, 'thrust', 8, true)).toBe(0);
    for (const floor of [1, 50, 100]) {
      expect(sidestep(monsterDefense(getMonster('littleNepenthes')!, floor)!)).toBe(0);
      expect(sidestep(monsterDefense(wolf, floor)!, 'thrust', 1)).toBeLessThanOrEqual(0.12);
      expect(sidestep(monsterDefense(wolf, floor)!)).toBeGreaterThan(sidestep(monsterDefense(getMonster('ruinKoboldTrooper')!, floor)!));
    }
  });

  it('freezes new responses without rewriting legacy combat snapshots or bosses', () => {
    const build = (id: string, defenseFloor?: number) =>
      monsterCombatant(getMonster(id)!, 'm', { x: 0, y: 0 }, {}, defenseFloor ? { defenseFloor } : {});
    expect(build('forestWolf')).not.toHaveProperty('sidestepProfile');
    expect(build('koboldLord', 1)).not.toHaveProperty('sidestepProfile');
    const frozen = build('forestWolf', 1).sidestepProfile!;
    expect(frozen.exposure).not.toBe(MONSTER_ROLES.skirmisher.exposure);
    expect(sidestep(frozen, 'sweep')).toBeLessThan(sidestep(frozen, 'thrust'));
  });
});

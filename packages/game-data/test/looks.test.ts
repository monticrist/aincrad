import { describe, expect, it } from 'vitest';
import { MONSTER_BODIES, MONSTER_LOOKS } from '@aincrad/shared';
import { HUNTING_AREAS, MONSTERS, habitsOf, motionOf } from '../src/index.ts';

const look = (id: string) => MONSTERS[id]!.art ?? MONSTERS[id]!.sprite;
const met = [...new Set(Object.values(HUNTING_AREAS).filter((a) => a.floor <= 2).flatMap((a) => a.spawns.map((s) => s.monsterId)))];

describe('what the foes look like (A79)', () => {
  it('no two species of the first two floors are drawn alike', () => {
    const by = new Map<string, string[]>();
    for (const id of met) by.set(look(id), [...(by.get(look(id)) ?? []), id]);
    expect([...by.values()].filter((ids) => ids.length > 1)).toEqual([]);
  });

  it('a named one can be told from its own kind', () => {
    for (const id of ['greyMuzzle', 'oldTrapper', 'nameThief', 'oneHorn', 'thirtyNine']) expect(met.map(look), id).not.toContain(look(id));
  });

  it('a look is over a body, which is what one learns to fight', () => {
    const bodies: readonly string[] = MONSTER_BODIES;
    for (const m of Object.values(MONSTERS)) expect(bodies, m.id).toContain(m.sprite);
    for (const l of MONSTER_LOOKS) expect(bodies, l).not.toContain(l);
    const worn = new Set(Object.values(MONSTERS).map((m) => m.art));
    for (const l of MONSTER_LOOKS) expect(worn.has(l), l).toBe(true);
  });

  it('a motion, which everybody is sent, is never called as an ability or a creature is (A86)', () => {
    const all = Object.values(MONSTERS), named = new Set(all.flatMap((m) => [m.id, ...habitsOf(m).map((a) => a.id)]));
    for (const m of all) for (const id of [null, ...m.abilities.map((a) => a.id)]) expect(named, `${m.id} ${id}`).not.toContain(motionOf(m, id));
  });
});

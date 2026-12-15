import type { Attributes } from '@aincrad/shared';
import { HUNTING_AREAS, ITEMS, weaponSkillFor } from '@aincrad/game-data';
import { Rng, maxHpFor, startingAttributes, simulateHunting, type HuntState, type HuntingPolicy } from '../src/index.ts';

export const area = (id: string) => HUNTING_AREAS[id]!;

export function makeState(opts: { level?: number; attrs?: Partial<Attributes>; potions?: number; crystals?: number; prof?: number; weapon?: string; armorDef?: number } = {}): HuntState {
  const weapon = ITEMS[opts.weapon ?? 'smallSword']!.weapon!;
  const base = startingAttributes(weapon.type, new Rng(5));
  const attributes = { ...base, ...opts.attrs } as Attributes;
  const level = opts.level ?? 1;
  const maxHp = maxHpFor(level, attributes);
  return {
    level, xp: 0, hp: maxHp, maxHp, attributes,
    familiarity: { patterns: {}, weapons: {} },
    weapon, armorDef: opts.armorDef ?? 1,
    weaponSkill: { id: weaponSkillFor(weapon.type), proficiency: opts.prof ?? 0, recent: {} },
    searching: null, hiding: null,
    potions: opts.potions ?? 3, crystals: opts.crystals ?? 0,
    phase: 'hunting', returnLeft: 0, hotMs: 0, hotRate: 0,
  };
}

export const NO_POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };

/** A fixed, bounded search for a scenario with exactly one player clash.
 * Select using the emitted combat event, never the resulting durability or
 * checkpoint equality: those remain independently asserted by each test. */
export function singleClashSeed(state: HuntState, field: ReturnType<typeof area>, policy: HuntingPolicy): number {
  for (const seed of [2, 71284, ...Array.from({ length: 512 }, (_, i) => i + 1)]) {
    const result = simulateHunting(state, field, policy, 1, seed, { traceBouts: 1 });
    const contacts = result.trace.flatMap(b => b.ev).filter(e => e.k === 'clash' && !e.i);
    if (contacts.length === 1 && result.outcome === 'continue' && result.state.phase === 'hunting') return seed;
  }
  throw new Error('No single player clash in the deterministic fixture range');
}

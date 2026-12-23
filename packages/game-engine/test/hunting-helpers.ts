import type { Attributes } from '@aincrad/shared';
import { HUNTING_AREAS, ITEMS, weaponSkillFor, type HuntingAreaDef } from '@aincrad/game-data';
import { DEFAULT_POLICY, Rng, gateTown, huntRules, maxHpFor, startingAttributes, simulateHunting, type HuntState, type HuntingPolicy } from '../src/index.ts';

/**
 * Combat tests name a ground for the enemy they need: one kind of it, in groups of its own kind, with a single road home.
 * The real encounter tables, mixed groups and roads are the subject of ground.test.ts, which reads HUNTING_AREAS itself.
 */
const PLAIN: Record<string, { bouts: number; spawns: [string, number][] }> = {
  'f1-west-field': { bouts: 8, spawns: [['frenzyBoar', 1]] },
  'f1-horunka-forest': { bouts: 12, spawns: [['littleNepenthes', 0.6], ['forestWolf', 0.4]] },
  'f1-labyrinth-outskirts': { bouts: 16, spawns: [['ruinKoboldTrooper', 1]] },
};
export const area = (id: string): HuntingAreaDef => {
  const real = HUNTING_AREAS[id]!, plain = PLAIN[id];
  return plain ? { ...real, spawns: plain.spawns.map(([monsterId, weight]) => ({ monsterId, weight })),
    roads: [{ town: gateTown(real.floor), bouts: plain.bouts, cells: 0 }] } : real;
};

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

/**
 * The same character on a hunt the server would start now, under the rules everybody plays by. Whatever says how hunting goes,
 * a measuring script above all, sets out from this one; `makeState` alone runs on the rules of the oldest stored hunts.
 */
export const liveState = (opts?: Parameters<typeof makeState>[0]): HuntState => ({ ...makeState(opts), ...huntRules() });

/** Whoever breaks off goes home (A48: the other choice is to recover outside and hunt on, see rest.test.ts). */
export const NO_POLICY: HuntingPolicy = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced', recoverIn: 'town' };
export const GOING_HOME: HuntingPolicy = { ...DEFAULT_POLICY, recoverIn: 'town' };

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

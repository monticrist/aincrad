import type { Attributes } from '@aincrad/shared';
import { HUNTING_AREAS, ITEMS, weaponSkillFor } from '@aincrad/game-data';
import { Rng, maxHpFor, startingAttributes, type HuntState, type HuntingPolicy } from '../src/index.ts';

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

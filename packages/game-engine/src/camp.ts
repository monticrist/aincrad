/**
 * Rests and camp breaks (A48): where a hunt recovers instead of going home.
 *
 * A character at its rest line (HP) or its stress line withdraws to a camp spot it knows, or hides somewhere, and stays
 * until it is ready again. Finding a place and settling in takes time before any of it does good, so resting at every
 * scratch wastes the hunt. What shortens a break for stress is food and fishing: with the cooking skill it cooks what the
 * hunt brought in, without it it eats what it carries; with the fishing skill it fishes where it knows water. Everything
 * here is pure and kept in the hunt's state, so a hunt settled in one go and one settled every few seconds come out the same.
 */
import { BALANCE, MEALS, RECIPES, type LifeId, type Recipe } from '@aincrad/game-data';

export type CampReason = 'rest' | 'stress';

export interface CampState {
  reason: CampReason;
  /** bouts of preparation still to go */
  setup: number;
  /** bouts spent here so far, preparation included */
  bouts: number;
  /** what is over the fire, and the bouts it still needs */
  cooking?: { recipe: string; left: number };
  /** the meal of this break has been had (or there was nothing to have) */
  fed?: true;
  /** bouts of fishing since the last catch */
  fishing?: number;
}

/** What the camp of one pass came to. */
export interface CampReport {
  /** rests for HP, and breaks at the stress line */
  rests: number;
  breaks: number;
  /** bouts on the ground: spent hunting, preparing a rest, and resting */
  hunted: number;
  settled: number;
  rested: number;
  /** times enemies found the camp */
  found: number;
  /** meals eaten, meals cooked on the spot, fish caught, and what of the pack was used up */
  eaten: Record<string, number>;
  cooked: Record<string, number>;
  caught: Record<string, number>;
  used: Record<string, number>;
  /** rings of enemies a clear head saw coming and slipped out of */
  ringsSlipped: number;
}
export const emptyCampReport = (): CampReport => ({
  rests: 0, breaks: 0, hunted: 0, settled: 0, rested: 0, found: 0, eaten: {}, cooked: {}, caught: {}, used: {}, ringsSlipped: 0,
});
const addInto = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + n;
  return out;
};
export function mergeCampReport(a: CampReport | undefined, b: CampReport): CampReport {
  if (!a) return b;
  return {
    rests: a.rests + b.rests, breaks: a.breaks + b.breaks, found: a.found + b.found,
    hunted: a.hunted + b.hunted, settled: a.settled + b.settled, rested: a.rested + b.rested,
    eaten: addInto(a.eaten, b.eaten), cooked: addInto(a.cooked, b.cooked), caught: addInto(a.caught, b.caught),
    used: addInto(a.used, b.used), ringsSlipped: a.ringsSlipped + b.ringsSlipped,
  };
}

export type Life = Partial<Record<LifeId, number>>;

/** Food a camp can use: the ingredients of cooking recipes, and meals ready to eat. The hunt carries these in `pantry`. */
export const CAMP_FOOD: ReadonlySet<string> = new Set([
  ...MEALS.map((m) => m.id), ...RECIPES.filter((r) => r.skill === 'cooking' && !r.home).flatMap((r) => Object.keys(r.inputs)),
]);

export const recipeBouts = (r: Recipe) => Math.max(1, Math.round(r.minutes * 60 / BALANCE.hunting.boutSeconds));
export const getRecipe = (id: string) => RECIPES.find((r) => r.id === id);
export const mealRelief = (id: string) => MEALS.find((m) => m.id === id)?.relief ?? 0;

/** recipes of a life skill this character has mastered enough to use, easiest first. What is made at home is not made out there (A52). */
function usable(skill: LifeId, life: Life | undefined): Recipe[] {
  const prof = life?.[skill];
  return prof === undefined ? [] : RECIPES.filter((r) => r.skill === skill && !r.home && prof >= r.need).sort((a, b) => a.need - b.need);
}

export const canMake = (r: Recipe, pantry: Record<string, number>) =>
  Object.entries(r.inputs).every(([id, n]) => (pantry[id] ?? 0) >= n);

/** The smallest meal that calms far enough, so a feast is not wasted on a small worry; the strongest one if none does. */
function fitting<T>(options: readonly { of: T; relief: number }[], need: number): T | undefined {
  const byRelief = [...options].sort((a, b) => a.relief - b.relief);
  return (byRelief.find((o) => o.relief >= need) ?? byRelief.at(-1))?.of;
}
/** What to cook over the camp fire, out of what the hunt has brought in. */
export function campDish(life: Life | undefined, pantry: Record<string, number>, need: number): Recipe | undefined {
  return fitting(usable('cooking', life).filter((r) => canMake(r, pantry)).map((r) => ({ of: r, relief: mealRelief(r.output) })), need);
}
/** What to eat of the meals carried along. */
export function carriedMeal(pantry: Record<string, number>, need: number): string | undefined {
  return fitting(MEALS.filter((m) => (pantry[m.id] ?? 0) > 0).map((m) => ({ of: m.id as string, relief: m.relief })), need);
}
/** The deepest water a fisher knows how to work. */
export const campFishing = (life: Life | undefined): Recipe | undefined => usable('fishing', life).at(-1);

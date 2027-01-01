import { BALANCE } from '@aincrad/game-data/public';
import { restLine, type Attributes, type HuntingPolicy } from '@aincrad/shared';

/**
 * What the player's settings mean for rests and camp breaks (A48). Pure and public: the hunt decides by it, and the screens
 * that offer the settings explain them with the same arithmetic.
 */
const H = BALANCE.hunting, CAMP = BALANCE.psyche.camp;
type Lines = Pick<HuntingPolicy, 'restAt' | 'rest' | 'recoverIn' | 'disengageAt' | 'potionAt'>;

/**
 * HP % at or under which a hunter on its ground rests before the next fight. Staying out when hurt, the line below which it
 * takes no new fight is one to rest at. Without a potion left, so is the line at which it would have drunk one.
 */
export function restsBelow(p: Lines, potions: number): number {
  return Math.max(restLine(p), p.recoverIn === 'town' ? 0 : p.disengageAt, potions === 0 && p.disengageAt > 0 ? p.potionAt : 0);
}

/** The HP % a rest is decided by: the hunter's own, or the party's average where that is lower. Each HP is a share of its maximum. */
export const restHp = (own: number, companions: readonly number[]): number =>
  100 * Math.min(own, companions.reduce((sum, hp) => sum + hp, own) / (1 + companions.length));

/** Stress at which the hunter breaks off to rest at a camp; null: the player wants no such break. */
export const breaksAt = (p: Pick<HuntingPolicy, 'breakAt'>): number | null => (p.breakAt === undefined ? CAMP.defaultAt : p.breakAt);
/** Where a break at this stress line stops: far enough below it that the hunt can go on for a while. */
export const calmLine = (line: number) => Math.max(CAMP.floor, line - CAMP.relief);
/** How much faster strain eases for everyone at rest, with this many companions on their feet to share the watch. */
export const sharedWatch = (companions: number) => 1 + CAMP.watch * companions;

/**
 * How much weaker stress makes a fighter in everything, in whole percent (A88): next to nothing while it is calm, and the more the steeper. What the
 * page says is what the fight goes by.
 */
export function strainPercent(stress: number): number {
  const { most, curve } = BALANCE.psyche.weakness, share = Math.max(0, Math.min(1, stress / BALANCE.psyche.max));
  return Math.round(100 * most * Math.expm1(curve * share) / Math.expm1(curve));
}
/** Attributes as they work for somebody this much weaker. */
export const weakened = (a: Attributes, percent: number): Attributes =>
  percent ? Object.fromEntries(Object.entries(a).map(([key, v]) => [key, v * (1 - percent / 100)])) as Attributes : a;

/**
 * What one rest takes that nothing interrupts: seconds of settling in, seconds of resting, and the HP % it ends at. `rate` is
 * the character's natural recovery, `care` how well it looks after itself while resting (1 = the starting character).
 */
export function restForecast(from: number, rate = 1, care = 1): { settling: number; resting: number; to: number } {
  const breath = H.regenPerBout * 100 * rate;
  // The first round of settling in is the one the hunter stopped in; its breath is already counted in `from`.
  let hp = from + breath * (H.rest.setup - 1), bouts = 0;
  do { hp += breath * H.rest.regenMult * care; bouts++; } while (hp < H.rest.until);
  return { settling: H.rest.setup * H.boutSeconds, resting: bouts * H.boutSeconds, to: Math.min(100, Math.round(hp)) };
}

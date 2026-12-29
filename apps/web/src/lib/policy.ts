import type { CharacterView, HuntingPolicy, RiskLevel } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { restsBelow, selfCareMultiplier } from '@aincrad/game-engine/public';
import type { HpThresholds } from '../components/game/HealthBar.tsx';

/** Policy settings as the screens show them. The server acts on the policy itself; nothing here decides anything. */

/** Ground one sets foot on only after saying so. */
export const isRisky = (risk: RiskLevel) => ['high', 'uncertain', 'immediate'].includes(risk);

export const potionsLeft = (c: CharacterView) => c.inventory.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0;

/** other weapons in the pack it could go on with if the one in hand broke (A58) */
export const sparesOf = (c: CharacterView) => c.inventory.filter((i) => i.weapon && !i.equippedSlot && i.weapon.durability > 0 && c.level >= (i.gear?.level ?? 1)).length;

/** no weapon left and not the Col for the simplest: the town gives it one (A58) */
export const weaponless = (c: CharacterView) => c.col < BALANCE.weapon.lend.belowCol && !c.inventory.some((i) => i.weapon);

/** The lines of a policy that do something as things stand, as marks on the HP bar (A48). */
export function hpMarks(p: HuntingPolicy, potions: number): HpThresholds {
  const rest = restsBelow(p, potions);
  return {
    ...(rest > 0 && { rest }),
    ...(potions > 0 && p.potionAt > 0 && { potion: p.potionAt }),
    ...(p.recoverIn === 'town' && { disengage: p.disengageAt }),
    retreat: p.retreatAt,
  };
}

/** How fast this character comes back while resting, for `restForecast`. */
export const recovery = (c: CharacterView): [rate: number, care: number] =>
  [c.familiarity.regen.free / BALANCE.hunting.regen.free, selfCareMultiplier(c.attributes)];

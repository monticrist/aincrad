import type { CharacterView, HuntingPolicy } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { restsBelow, selfCareMultiplier } from '@aincrad/game-engine/public';
import type { HpThresholds } from '../components/game/HealthBar.tsx';

/** Policy settings as the screens show them. The server acts on the policy itself; nothing here decides anything. */

export const potionsLeft = (c: CharacterView) => c.inventory.find((i) => i.itemId === 'healingPotion')?.quantity ?? 0;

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

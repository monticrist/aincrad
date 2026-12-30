import { BALANCE } from '@aincrad/game-data/public';
import { restLine, type HuntingPolicy, type RiskLevel } from '@aincrad/shared';
import { breaksAt } from './restRules.ts';

/**
 * How one goes out (A63): one word for the lines that decide how much is risked, and for what. Pure and public: the page
 * offers the three, and the server judges a departure by the same reading. Choosing one is the player setting these lines; an
 * attitude is never stored and never changes anything by itself, so whoever sets a line by hand simply has none of the three.
 */
export const ATTITUDES = ['careful', 'normal', 'rough'] as const;
export type Attitude = (typeof ATTITUDES)[number];
type Lines = Pick<HuntingPolicy, 'potionAt' | 'disengageAt' | 'retreatAt' | 'crystalAt' | 'restAt' | 'breakAt' | 'groupSearch' | 'chiefs'>;

/** The same settings with the lines of this attitude; everything it does not speak of stays as the player has it. */
export function withAttitude(p: HuntingPolicy, id: Attitude): HuntingPolicy {
  const { rest: _, ...kept } = p;
  return { ...kept, ...(BALANCE.hunting.attitudes[id] satisfies Lines) };
}

/** Which of the three these settings come to, whoever set them; null: something else. */
export const attitudeOf = (p: HuntingPolicy): Attitude | null => ATTITUDES.find((id) => {
  const a: Lines = BALANCE.hunting.attitudes[id];
  return a.potionAt === p.potionAt && a.disengageAt === p.disengageAt && a.retreatAt === p.retreatAt && a.crystalAt === p.crystalAt
    && a.restAt === restLine(p) && a.breakAt === breaksAt(p) && a.groupSearch === (p.groupSearch ?? 'normal') && a.chiefs === (p.chiefs ?? false);
}) ?? null;

/** Alone against groups on purpose: nobody measured came through an hour of it. */
export const seeksDeath = (p: Pick<HuntingPolicy, 'groupSearch' | 'engage'>, hunters: number): boolean =>
  hunters === 1 && p.groupSearch === 'packs' && p.engage !== 'scout';

const WORSE: Partial<Record<RiskLevel, RiskLevel>> = { low: 'uncertain', uncertain: 'high' };
/** What a ground's risk becomes for somebody who goes looking for trouble there. No setting ever makes a ground look safer than it is. */
export function riskWith(risk: RiskLevel, p: Pick<HuntingPolicy, 'groupSearch' | 'chiefs' | 'engage'>, hunters: number): RiskLevel {
  if (risk === 'safeZone') return risk;
  if (seeksDeath(p, hunters)) return 'immediate';
  return p.chiefs && p.engage !== 'scout' ? WORSE[risk] ?? risk : risk;
}

const ORDER: readonly RiskLevel[] = ['safeZone', 'low', 'uncertain', 'high', 'immediate'];
/** Whether these settings make more of a risk of this ground than those a hunt goes by: then one says again that one knows. */
export const goesFurther = (risk: RiskLevel, from: HuntingPolicy, to: HuntingPolicy, hunters: number): boolean =>
  ORDER.indexOf(riskWith(risk, to, hunters)) > ORDER.indexOf(riskWith(risk, from, hunters));

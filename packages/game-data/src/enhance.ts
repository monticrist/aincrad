import { BALANCE } from './balance.ts';
import { lifeGrowth, WEAPON_NEED } from './life.ts';

/**
 * Enhancing a weapon at the smithy (A51). Public rules: what a try costs, what it takes and how likely it is are all
 * shown before it is made. The server alone rolls and applies it (services/workshop.ts).
 */
const E = BALANCE.enhance;

/** where a weapon comes from decides how many tries its blade bears */
export type EnhanceLine = keyof typeof E.line;
export interface Enhanceable {
  line: EnhanceLine;
  /** the floor whose line the weapon belongs to: what it costs, and how good a smith it takes */
  floor: number;
  level: number;
  /** tries spent, whether they took or not */
  used: number;
}

export const enhanceTries = (line: EnhanceLine): number => E.line[line].tries;

export interface EnhancePlan {
  /** the level tried for */
  step: number;
  /** smithing it takes to try it oneself */
  need: number;
  /** 0 to 1 */
  chance: number;
  col: number;
  inputs: Record<string, number>;
  /** a failure also takes a level away */
  drops: boolean;
}

/**
 * The next try, or null when the blade bears no more. `prof`: the smith's own proficiency; null is the smith in town,
 * who works for a fee, only on the first levels, and gives it no more care than it needs. `lucky`: with cake inside one (A70).
 */
export function enhancePlan({ line, floor, level, used }: Enhanceable, prof: number | null, extra = false, lucky = false): EnhancePlan | null {
  if (used >= enhanceTries(line)) return null;
  const i = level, need = WEAPON_NEED[floor]! + E.needPerLevel * i;
  if (prof === null && level >= E.town.upTo) return null;
  const skill = prof === null ? 0 : Math.min(E.skillMax, Math.max(0, prof - need) * E.perPoint);
  const lots = extra ? 2 : 1;
  const own = E.floorMaterial[floor];
  return {
    step: level + 1, need,
    chance: Math.min(E.maxChance, Math.round((E.chance[i]! + skill + (extra ? E.extra : 0) + (lucky ? E.cake.luck : 0)) * 100) / 100),
    col: Math.round(BALANCE.gear.price[floor]!.weapon * E.cost[i]! * (prof === null ? E.town.fee : 1) / 5) * 5,
    inputs: { koboldScrap: E.scrap[i]! * lots, ...(own && E.floorPieces[i]! > 0 && { [own]: E.floorPieces[i]! * lots }) },
    drops: level + 1 >= E.dropsFrom,
  };
}

/** Is there room for luck (A70)? `plan`: the same try without it. A try that is as sure as any can be uses none up. */
export const luckHelps = (plan: Pick<EnhancePlan, 'chance'>): boolean => plan.chance < E.maxChance;

/** What becomes of the weapon. `roll`: a fair draw from [0, 1). Every try is spent; from the higher levels on a miss also costs one. */
export function enhanceResult(level: number, plan: EnhancePlan, roll: number): { level: number; ok: boolean } {
  return roll < plan.chance ? { level: level + 1, ok: true } : { level: plan.drops ? level - 1 : level, ok: false };
}

/** Smithing learnt from one try, whichever way it went. */
export const enhanceGrowth = (prof: number, plan: Pick<EnhancePlan, 'step' | 'need'>): number =>
  lifeGrowth(prof, { need: plan.need, minutes: E.minutes[plan.step - 1]! }, 1);

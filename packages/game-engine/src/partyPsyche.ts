/**
 * Phase 13 — ally protection, self-preservation and party psychology.
 *
 * Pure and deterministic, no RNG. A protective intervention (stepping in front of an endangered partner, taking over
 * its lane) is offered to each eligible member in turn; each one decides from what it can perceive — its own HP and
 * condition, the largest blow it has seen land in this encounter, how hurt the partner is, whether the threat is a move
 * the party knows — and from its features, which bias the decision but never guarantee it.
 *
 * Hard limits no feature or leader can lift: a panicked member cannot intervene, and nobody steps in front of a blow it
 * has already seen could kill it (a selfless member accepts somewhat more risk, never certain death).
 */
import { BALANCE } from '@aincrad/game-data';
import type { FeatureId } from '@aincrad/shared';
import type { PsychCondition } from './psyche.ts';

const PP = BALANCE.partyPsyche;

export interface InterventionInput {
  features: readonly FeatureId[] | undefined;
  condition: PsychCondition;
  /** the would-be protector's HP and share of max HP */
  hp: number;
  hpFrac: number;
  /** the endangered partner's share of max HP */
  victimHpFrac: number;
  /** the largest single blow this member has seen land on anyone in this encounter (0 = none yet) */
  largestBlowSeen: number;
  /** the incoming move is one the party has no knowledge of */
  uncertain: boolean;
  /** if the partner falls, at most two of the party would be left standing */
  isolatedIfLost: boolean;
  /** the partner is the party's leader (for loyal members) */
  victimIsLeader: boolean;
  /** a composed leader is coordinating protective responses (0..1 strength) */
  coordination: number;
}

export type InterventionReason =
  | 'panicked' | 'excessiveRisk' | 'unwilling' | 'shakenHesitation'
  | 'selfless' | 'protective' | 'loyalty' | 'selfInterest' | 'uncertainThreat' | 'practicalValue' | 'independent'
  | 'coordinated' | 'urgent';

export interface InterventionDecision {
  protect: boolean;
  score: number;
  reasons: InterventionReason[];
}

const has = (f: readonly FeatureId[] | undefined, id: FeatureId) => !!f?.includes(id);

/** Whether a member steps in to protect an endangered partner now. */
export function decideIntervention(x: InterventionInput): InterventionDecision {
  if (x.condition === 'panicked') return { protect: false, score: -Infinity, reasons: ['panicked'] };
  // Excessive risk: a blow it has seen could kill it. Selfless members accept a narrower margin, never certain death.
  const margin = has(x.features, 'selfless') ? PP.selflessRiskMargin : 1;
  if (x.largestBlowSeen > 0 && x.hp <= x.largestBlowSeen * margin) return { protect: false, score: -Infinity, reasons: ['excessiveRisk'] };

  const reasons: InterventionReason[] = [];
  let score = PP.baseWillingness;
  const add = (v: number, r: InterventionReason) => { score += v; if (v) reasons.push(r); };
  const W = PP.feature;
  if (has(x.features, 'selfless')) add(W.selfless, 'selfless');
  if (has(x.features, 'protector')) add(W.protector, 'protective');
  if (has(x.features, 'helper')) add(W.helper, 'protective');
  if (has(x.features, 'loyal') && x.victimIsLeader) add(W.loyal, 'loyalty');
  // Survivalists protect when losing the partner would leave them exposed, otherwise they hold back.
  if (has(x.features, 'survivalist')) add(x.isolatedIfLost ? W.survivalistSelfInterest : W.survivalist, x.isolatedIfLost ? 'selfInterest' : 'unwilling');
  if (x.uncertain && has(x.features, 'cautious')) add(W.cautiousUncertain, 'uncertainThreat');
  if (x.uncertain && has(x.features, 'gambler')) add(W.gamblerUncertain, 'uncertainThreat');
  // Pragmatists weigh the trade: a much healthier member covering a badly hurt one is worth it, an even trade is not.
  if (has(x.features, 'pragmatist')) add(x.hpFrac - x.victimHpFrac >= PP.pragmaticGap ? W.pragmatist : -W.pragmatist, 'practicalValue');
  if (has(x.features, 'loneWolf')) add(W.loneWolf, 'independent');
  if (x.victimHpFrac < PP.urgentBelow) add(PP.urgency, 'urgent');
  if (x.coordination > 0) add(PP.coordination * x.coordination, 'coordinated');
  // Own condition: hesitation and own wounds make stepping in less likely.
  if (x.condition === 'shaken') add(-PP.shakenPenalty, 'shakenHesitation');
  score -= PP.ownWoundWeight * (1 - x.hpFrac);
  return { protect: score >= 0, score, reasons: score >= 0 ? reasons : [...reasons, 'unwilling'] };
}

/** How strongly a composed leader coordinates the party (0..1), from its practised leadership rating. */
export function leaderCoordination(leadershipRating: number, condition: PsychCondition): number {
  if (condition !== 'composed') return 0;
  return 1 - Math.exp(-Math.max(0, leadershipRating) / PP.leadershipScale);
}

/** A composed leader steadies shaken members: the shaken state wears off sooner. Panic is not shortened. */
export function rallyShakenMs(ms: number, coordination: number): number {
  return Math.round(ms * (1 - PP.rallyReduction * coordination));
}

export interface PartyPsycheReport {
  protections: number;
  declined: { panicked: number; excessiveRisk: number; unwilling: number };
  /** companions that left the front line in panic */
  allyPanics: number;
  allyShocks: number;
  /** shaken members a leader steadied */
  rallied: number;
}
export const emptyPartyPsycheReport = (): PartyPsycheReport => ({
  protections: 0, declined: { panicked: 0, excessiveRisk: 0, unwilling: 0 }, allyPanics: 0, allyShocks: 0, rallied: 0,
});
export function mergePartyPsycheReport(a: PartyPsycheReport | undefined, b: PartyPsycheReport): PartyPsycheReport {
  if (!a) return b;
  return {
    protections: a.protections + b.protections,
    declined: {
      panicked: a.declined.panicked + b.declined.panicked, excessiveRisk: a.declined.excessiveRisk + b.declined.excessiveRisk,
      unwilling: a.declined.unwilling + b.declined.unwilling,
    },
    allyPanics: a.allyPanics + b.allyPanics, allyShocks: a.allyShocks + b.allyShocks, rallied: a.rallied + b.rallied,
  };
}

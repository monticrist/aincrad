import { BALANCE } from '@aincrad/game-data/public';

/** Fragment confidence, earned by repeated observation (GAME_DESIGN §7). */
export type Confidence = 'observed' | 'inferred' | 'verified';
export type FactKind = keyof typeof BALANCE.knowledge.thresholds;

const K = BALANCE.knowledge;

/**
 * Fragment ids:
 *  map:<area>:visited · map:<area>:<x>.<y>
 *  town:<id>:place
 *  quest:<id>:lead · :step:<step> · :ending:<ending>
 *  errand:<id>:heard
 *  npc:<id>:met · :tale:<part> · :said:<answer>
 *  monster:<id>:sighted · :habitat:<area> · :attack · :interval · :defense · :pursuit · :ability:<id> · :drop:<item>
 *    · :affinity:<pattern> · :break:<ability> · :phase:<phase>
 */
export function factKind(id: string): FactKind | null {
  const p = id.split(':');
  if (p[0] === 'map' && p.length === 3) return p[2] === 'visited' ? 'visited' : /^\d+\.\d+$/.test(p[2]!) ? 'cell' : null;
  if (p[0] === 'town' && p.length === 3) return p[2] === 'place' ? 'place' : null;
  if (p[0] === 'quest') return p[2] === 'lead' && p.length === 3 ? 'lead' : (p[2] === 'step' || p[2] === 'ending') && p.length === 4 ? p[2] : null;
  // one is told once: to know that much of somebody is to know it for sure
  if (p[0] === 'npc') return (p.length === 3 && p[2] === 'met') || (p.length === 4 && (p[2] === 'tale' || p[2] === 'said')) ? 'met' : null;
  if (p[0] === 'sight' && p.length === 3) return /^\d+\.\d+$/.test(p[2]!) ? 'sight' : null;
  if (p[0] === 'errand' && p.length === 3) return p[2] === 'heard' ? 'heard' : null;
  if (p[0] === 'monster' && p[2] && Object.prototype.hasOwnProperty.call(K.thresholds, p[2])) return p[2] as FactKind;
  return null;
}

export function confidenceFor(id: string, observations: number): Confidence {
  const kind = factKind(id);
  const [inferredAt, verifiedAt] = kind ? K.thresholds[kind] : [3, 10];
  return observations >= verifiedAt ? 'verified' : observations >= inferredAt ? 'inferred' : 'observed';
}

/** Purchased (heard, not seen) knowledge arrives at most one observation short of verified. */
export function tradedObservations(id: string, sellerObservations: number): number {
  const kind = factKind(id);
  const verifiedAt = kind ? K.thresholds[kind][1] : 10;
  return Math.max(1, Math.min(sellerObservations, verifiedAt - 1));
}

export const cellFragment = (areaId: string, x: number, y: number) => `map:${areaId}:${x}.${y}`;
/** Having stood at a place of a ground (A77): `id` is the place's own. */
export const sightFragment = (id: string) => `sight:${id}`;
/** Knowing where a town lies: enough to walk there, or to make for it in a retreat (A44). */
export const townFragment = (townId: string) => `town:${townId}:place`;
/** What there is to know of a quest without having lived it: that it exists, what a step takes, how it can end (A46). */
export const questFragment = {
  lead: (questId: string) => `quest:${questId}:lead`,
  step: (questId: string, stepId: string) => `quest:${questId}:step:${stepId}`,
  ending: (questId: string, endingId: string) => `quest:${questId}:ending:${endingId}`,
};
/** Having been told what somebody in a town keeps asking for (A49). */
export const errandFragment = (errandId: string) => `errand:${errandId}:heard`;
/** Having had somebody in one's party: how strong a companion really is (A53). */
export const metFragment = (npcId: string) => `npc:${npcId}:met`;
/** What a companion has told of themselves, part by part, and what one said to it (A73). */
export const taleFragment = {
  part: (npcId: string, part: number) => `npc:${npcId}:tale:${part}`,
  said: (npcId: string, answer: string) => `npc:${npcId}:said:${answer}`,
};

const RANK: Record<Confidence | 'unknown', number> = { unknown: 0, observed: 1, inferred: 2, verified: 3 };
export const atLeast = (c: Confidence | undefined, min: Confidence) => RANK[c ?? 'unknown'] >= RANK[min];
/** the surer of two people's knowledge of the same fact */
export const surer = (a: Confidence | undefined, b: Confidence | undefined) => (RANK[b ?? 'unknown'] > RANK[a ?? 'unknown'] ? b : a);

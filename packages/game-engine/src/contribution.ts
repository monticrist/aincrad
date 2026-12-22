import { BALANCE } from '@aincrad/game-data';
import type { CombatState, Unit } from './combat.ts';

/** One member's part in a raid. Every number is relative to an even share: 1 = what an average member did. */
export interface Contribution {
  score: number;
  offense: number;
  defense: number;
  support: number;
  teamwork: number;
}

const parts = {
  offense: (u: Unit) => u.stats.dmgDealt,
  // the boss's blows kept off the raid. Damage taken is not a merit
  defense: (u: Unit) => u.stats.impactMitigated ?? 0,
  support: (u: Unit) => u.stats.healed,
  teamwork: (u: Unit) => u.stats.switches + (u.stats.rotations ?? 0) + (u.stats.guardSuccesses ?? 0),
} as const;
type Part = keyof typeof parts;

/** What each ally did in a finished battle, for its report. Roles weigh in through what they do, not through damage alone. */
export function raidContributions(s: Pick<CombatState, 'units'>): Record<string, Contribution> {
  const allies = s.units.filter((u) => u.side === 'ally');
  const W = BALANCE.climb.contribution;
  const keys = Object.keys(parts) as Part[];
  const totals = Object.fromEntries(keys.map((k) => [k, allies.reduce((n, u) => n + parts[k](u), 0)])) as Record<Part, number>;
  // a part nobody played (no support in the raid) leaves its weight to the others
  const weight = keys.reduce((n, k) => n + (totals[k] > 0 ? W[k] : 0), 0) || 1;
  return Object.fromEntries(allies.map((u) => {
    const share = Object.fromEntries(keys.map((k) => [k, totals[k] > 0 ? (parts[k](u) / totals[k]) * allies.length : 0])) as Record<Part, number>;
    return [u.id, { ...share, score: keys.reduce((n, k) => n + (totals[k] > 0 ? W[k] * share[k] : 0), 0) / weight }];
  }));
}

import type { BattleEventView, BattleUnitView } from '@aincrad/shared';

export const LAST_ATTACK = {
  leadMs: 500, slowMs: 300, approachRate: 0.6, strikeRate: 0.3, holdMs: 100,
  shatterStartMs: 650, shatterEndMs: 2200, cameraReturnMs: 2400, resultMs: 2600,
} as const;

export interface LastAttackPlan {
  targetId: string;
  attackerId: string;
  attackerName: string;
  skillName: string;
  key: string;
  seed: number;
  hitMs: number;
  endMs: number;
  resultAtMs: number;
  sceneEndMs: number;
  reduced: boolean;
}

export function hashVisualKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Only settled, successful lab replays. Never infer a winner from damage, rounded HP or event order within a tick. */
export function planLastAttack(
  units: readonly BattleUnitView[], events: readonly BattleEventView[], tickMs: number,
  endTick: number, outcome: string, reduced = false,
): LastAttackPlan | null {
  if (outcome !== 'won' || !(tickMs > 0) || !Number.isFinite(endTick) || endTick < 0) return null;
  const byId = new Map(units.map(u => [u.id, u]));
  // stepCombat emits the terminal event before incrementing the state cursor for the last frame.
  const final = events.findLast(e => e.k === 'end');
  if (final?.outcome !== 'won' || (final.t !== endTick && final.t !== endTick-1)) return null;
  const down = events.findLast(e => e.k === 'down' && e.u && byId.get(e.u)?.boss && byId.get(e.u)?.side === 'enemy' && e.t <= final.t);
  const attacker = down?.by && byId.get(down.by);
  if (!down?.u || !down.skillId || !attacker || attacker.side !== 'ally' || !Number.isFinite(down.t) || down.t < 0) return null;
  const hitMs = down.t * tickMs, endMs = endTick * tickMs;
  const key = JSON.stringify([down.u, attacker.id, down.t, down.seq ?? events.indexOf(down)]);
  const resultAtMs = Math.max(endMs, hitMs + (reduced ? 200 : LAST_ATTACK.shatterEndMs));
  return { targetId: down.u, attackerId: attacker.id, attackerName: attacker.nameKo, skillName: down.nameKo || down.skillId, key,
    seed: hashVisualKey(key), hitMs, endMs, resultAtMs, sceneEndMs: resultAtMs + LAST_ATTACK.resultMs, reduced };
}

function segments(p: LastAttackPlan) {
  const start = Math.max(0, p.hitMs - LAST_ATTACK.leadMs);
  const slow = Math.max(start, p.hitMs - LAST_ATTACK.slowMs);
  const approachEnd = start + (slow - start) / LAST_ATTACK.approachRate;
  const contact = approachEnd + (p.hitMs - slow) / LAST_ATTACK.strikeRate;
  return { start, slow, approachEnd, contact, release: contact + LAST_ATTACK.holdMs };
}

/** Canonical time -> presentation time; at the contact instant seek to the start of the held frame. */
export function toPresentationMs(sceneMs: number, p: LastAttackPlan | null): number {
  if (!p || p.reduced) return sceneMs;
  const s = segments(p);
  if (sceneMs <= s.start) return sceneMs;
  if (sceneMs <= s.slow) return s.start + (sceneMs - s.start) / LAST_ATTACK.approachRate;
  if (sceneMs <= p.hitMs) return s.approachEnd + (sceneMs - s.slow) / LAST_ATTACK.strikeRate;
  return s.release + (sceneMs - p.hitMs);
}

/** Presentation time -> canonical scene time. After engine end only the visual clock advances. */
export function toSceneMs(presentationMs: number, p: LastAttackPlan | null): number {
  if (!p || p.reduced) return presentationMs;
  const s = segments(p);
  if (presentationMs <= s.start) return presentationMs;
  if (presentationMs <= s.approachEnd) return s.start + (presentationMs - s.start) * LAST_ATTACK.approachRate;
  if (presentationMs < s.contact) return s.slow + (presentationMs - s.approachEnd) * LAST_ATTACK.strikeRate;
  if (presentationMs <= s.release) return p.hitMs;
  return p.hitMs + (presentationMs - s.release);
}

export function smooth01(x: number): number { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2*t); }

export function lastAttackCameraWeight(p: LastAttackPlan | null, sceneMs: number): number {
  if (!p || p.reduced) return 0;
  const age = sceneMs - p.hitMs;
  if (age < 0) {
    const start = Math.max(0, p.hitMs - LAST_ATTACK.leadMs);
    return smooth01((sceneMs - start) / Math.max(1, Math.min(200, p.hitMs - start)));
  }
  return 1 - smooth01((age - 900)/(LAST_ATTACK.cameraReturnMs - 900));
}

/** Keep the swordsman large through impact, then reveal the stagger and shatter. */
export function finisherFocus(p: LastAttackPlan | null, now: number): number {
  if (!p || p.reduced) return 0;
  return lastAttackCameraWeight(p, now) * (1 - smooth01((now - p.hitMs - 160) / 590));
}
